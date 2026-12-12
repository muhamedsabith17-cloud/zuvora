import crypto from 'crypto';
import type { Database } from 'sql.js';
import { execSql, queryAll, queryOne } from './db.ts';
import type { ActivityMode, PlayLearnState, RewardDelta } from '../types.ts';

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayIso(todayIso: string): string {
  const d = new Date(`${todayIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function getMondayOfWeekIso(todayIso: string): string {
  const d = new Date(`${todayIso}T00:00:00Z`);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function getSetting(db: Database, key: string, fallback: string): string {
  const row = queryOne<{ value: string }>(db, 'SELECT value FROM platform_settings WHERE key = ?', [key]);
  return row ? row.value : fallback;
}

export function getNumericSetting(db: Database, key: string, fallback: number): number {
  const raw = Number(getSetting(db, key, String(fallback)));
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
}

export function ensureStudentGamificationRow(db: Database, userId: string) {
  const today = getTodayIso();
  const weekStart = getMondayOfWeekIso(today);
  const existing = queryOne<{
    user_id: string;
    xp_total: number;
    level_number: number;
    current_streak: number;
    longest_streak: number;
    last_activity_date: string;
    weekly_goal_xp: number;
    weekly_xp_earned: number;
    weekly_reset_date: string;
    leaderboard_opt_in: number;
    anonymous_leaderboard: number;
  }>(db, 'SELECT * FROM student_gamification WHERE user_id = ?', [userId]);

  if (!existing) {
    const now = new Date().toISOString();
    execSql(
      db,
      `INSERT INTO student_gamification
       (user_id, xp_total, level_number, current_streak, longest_streak, last_activity_date, weekly_goal_xp, weekly_xp_earned, weekly_reset_date, leaderboard_opt_in, anonymous_leaderboard, updated_at)
       VALUES (?, 0, 1, 0, 0, '', 250, 0, ?, 0, 1, ?)`,
      [userId, weekStart, now]
    );
    return ensureStudentGamificationRow(db, userId);
  }

  // Reset weekly XP counter if new week started
  if (existing.weekly_reset_date !== weekStart) {
    execSql(
      db,
      'UPDATE student_gamification SET weekly_xp_earned = 0, weekly_reset_date = ?, updated_at = ? WHERE user_id = ?',
      [weekStart, new Date().toISOString(), userId]
    );
    existing.weekly_xp_earned = 0;
    existing.weekly_reset_date = weekStart;
  }

  return existing;
}

function computeLevelForXp(db: Database, xpTotal: number): { levelNumber: number; title: string } {
  const levels = queryAll<{ level_number: number; title: string; min_xp: number }>(
    db,
    'SELECT level_number, title, min_xp FROM gamification_levels ORDER BY min_xp ASC'
  );
  let current = { levelNumber: 1, title: 'Curious Explorer' };
  for (const lvl of levels) {
    if (xpTotal >= lvl.min_xp) {
      current = { levelNumber: lvl.level_number, title: lvl.title };
    }
  }
  return current;
}

function advanceMissionProgress(
  db: Database,
  userId: string,
  activityType: 'activity' | 'classroom_turn' | 'quiz_or_exam' | 'daily_challenge'
): { completedTitles: string[]; missionXpBonus: number } {
  const today = getTodayIso();
  const activeMissions = queryAll<{
    id: string;
    title: string;
    activity_type: string;
    target_count: number;
    xp_reward: number;
  }>(db, 'SELECT * FROM daily_missions WHERE is_active = 1 AND activity_type = ?', [activityType]);

  const completedTitles: string[] = [];
  let missionXpBonus = 0;

  for (const m of activeMissions) {
    const prog = queryOne<{
      id: string;
      progress_count: number;
      completed: number;
      claimed: number;
    }>(
      db,
      'SELECT * FROM student_mission_progress WHERE user_id = ? AND mission_id = ? AND mission_date = ?',
      [userId, m.id, today]
    );

    const nextCount = (prog?.progress_count ?? 0) + 1;
    const isNowComplete = nextCount >= m.target_count ? 1 : 0;

    if (!prog) {
      const claimNow = isNowComplete;
      execSql(
        db,
        `INSERT INTO student_mission_progress (id, user_id, mission_id, mission_date, progress_count, completed, claimed)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), userId, m.id, today, nextCount, isNowComplete, claimNow]
      );
      if (isNowComplete && claimNow) {
        completedTitles.push(m.title);
        missionXpBonus += m.xp_reward;
      }
    } else {
      const newlyCompleted = isNowComplete === 1 && prog.claimed === 0;
      execSql(
        db,
        `UPDATE student_mission_progress SET progress_count = ?, completed = ?, claimed = ? WHERE id = ?`,
        [nextCount, Math.max(prog.completed, isNowComplete), newlyCompleted ? 1 : prog.claimed, prog.id]
      );
      if (newlyCompleted) {
        completedTitles.push(m.title);
        missionXpBonus += m.xp_reward;
      }
    }
  }

  return { completedTitles, missionXpBonus };
}

function evaluateAndUnlockBadges(
  db: Database,
  userId: string,
  stats: {
    xpTotal: number;
    currentStreak: number;
    activitiesCompleted: number;
    highScoreSessions: number;
    chaptersCompleted: number;
  }
): Array<{ id: string; title: string; description: string; xp_bonus: number }> {
  const enabledBadges = queryAll<{
    id: string;
    title: string;
    description: string;
    xp_bonus: number;
    rule_type: string;
    rule_threshold: number;
  }>(db, 'SELECT * FROM badges WHERE is_enabled = 1');

  const earnedRows = queryAll<{ badge_id: string }>(
    db,
    'SELECT badge_id FROM student_badges WHERE user_id = ?',
    [userId]
  );
  const alreadyOwned = new Set(earnedRows.map((r) => r.badge_id));
  const unlocked: Array<{ id: string; title: string; description: string; xp_bonus: number }> = [];
  const now = new Date().toISOString();

  for (const b of enabledBadges) {
    if (alreadyOwned.has(b.id)) continue;
    let qualifies = false;
    if (b.rule_type === 'activities_completed' && stats.activitiesCompleted >= b.rule_threshold) qualifies = true;
    if (b.rule_type === 'streak_days' && stats.currentStreak >= b.rule_threshold) qualifies = true;
    if (b.rule_type === 'xp_total' && stats.xpTotal >= b.rule_threshold) qualifies = true;
    if (b.rule_type === 'high_score_sessions' && stats.highScoreSessions >= b.rule_threshold) qualifies = true;
    if (b.rule_type === 'chapters_completed' && stats.chaptersCompleted >= b.rule_threshold) qualifies = true;

    if (qualifies) {
      execSql(
        db,
        'INSERT OR IGNORE INTO student_badges (id, user_id, badge_id, earned_at) VALUES (?, ?, ?, ?)',
        [crypto.randomUUID(), userId, b.id, now]
      );
      unlocked.push({
        id: b.id,
        title: b.title,
        description: b.description,
        xp_bonus: b.xp_bonus,
      });
    }
  }
  return unlocked;
}

/**
 * Authoritative server-side XP, streak, mission, level & badge engine.
 * Never trusts client-provided XP amounts.
 */
export function recordLearningEvent(
  db: Database,
  params: {
    userId: string;
    sourceType: 'classroom_turn' | 'activity' | 'quiz' | 'chapter_complete' | 'daily_challenge' | 'learning_path';
    sourceId?: string;
    baseXp: number;
    missionTrigger?: 'activity' | 'classroom_turn' | 'quiz_or_exam' | 'daily_challenge';
    pathNodeId?: string;
    chapterCompletedId?: string;
  }
): RewardDelta {
  const gamificationEnabled = getSetting(db, 'gamification_enabled', 'true') !== 'false';
  const row = ensureStudentGamificationRow(db, params.userId);
  const previousLevel = row.level_number;

  if (!gamificationEnabled) {
    const curLvl = computeLevelForXp(db, row.xp_total);
    return {
      xpAwarded: 0,
      xpTotal: row.xp_total,
      previousLevel,
      newLevel: curLvl.levelNumber,
      leveledUp: false,
      levelTitle: curLvl.title,
      currentStreak: row.current_streak,
      unlockedBadges: [],
      completedMissions: [],
    };
  }

  const today = getTodayIso();
  const yesterday = getYesterdayIso(today);
  const now = new Date().toISOString();

  // Update streak strictly from server clock dates
  let nextStreak = row.current_streak;
  if (row.last_activity_date === today) {
    nextStreak = Math.max(1, row.current_streak);
  } else if (row.last_activity_date === yesterday) {
    nextStreak = row.current_streak + 1;
  } else {
    nextStreak = 1;
  }
  const longestStreak = Math.max(row.longest_streak, nextStreak);

  // Advance matching daily missions
  let completedMissions: string[] = [];
  let missionBonus = 0;
  if (params.missionTrigger) {
    const mRes = advanceMissionProgress(db, params.userId, params.missionTrigger);
    completedMissions = mRes.completedTitles;
    missionBonus = mRes.missionXpBonus;
  }

  // Mark learning path node completed if applicable (reward once per node)
  let pathBonus = 0;
  if (params.pathNodeId) {
    const existingNode = queryOne<{ id: string }>(
      db,
      'SELECT id FROM student_path_progress WHERE user_id = ? AND path_id = ?',
      [params.userId, params.pathNodeId]
    );
    if (!existingNode) {
      const pathDef = queryOne<{ xp_reward: number }>(
        db,
        'SELECT xp_reward FROM learning_paths WHERE id = ? AND is_active = 1',
        [params.pathNodeId]
      );
      if (pathDef) {
        execSql(
          db,
          'INSERT INTO student_path_progress (id, user_id, path_id, completed, completed_at) VALUES (?, ?, ?, 1, ?)',
          [crypto.randomUUID(), params.userId, params.pathNodeId, now]
        );
        pathBonus = pathDef.xp_reward;
      }
    }
  }

  const totalBaseAndBonuses = Math.max(0, Math.round(params.baseXp + missionBonus + pathBonus));

  // Record base XP transaction
  if (totalBaseAndBonuses > 0) {
    execSql(
      db,
      `INSERT INTO xp_transactions (id, user_id, source_type, source_id, xp_amount, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        params.userId,
        params.sourceType,
        params.sourceId || '',
        totalBaseAndBonuses,
        JSON.stringify({ missionBonus, pathBonus }),
        now,
      ]
    );
  }

  let runningXp = row.xp_total + totalBaseAndBonuses;

  // Gather badge qualification counts
  const actCount =
    queryOne<{ c: number }>(db, 'SELECT COUNT(*) as c FROM learning_activity_sessions WHERE user_id = ?', [
      params.userId,
    ])?.c ?? 0;
  const highActCount =
    queryOne<{ c: number }>(
      db,
      'SELECT COUNT(*) as c FROM learning_activity_sessions WHERE user_id = ? AND total > 0 AND (score * 100 / total) >= 80',
      [params.userId]
    )?.c ?? 0;
  const highQuizCount =
    queryOne<{ c: number }>(
      db,
      'SELECT COUNT(*) as c FROM quiz_attempts WHERE user_id = ? AND total > 0 AND (score * 100 / total) >= 80',
      [params.userId]
    )?.c ?? 0;
  const completedChCount =
    queryOne<{ c: number }>(
      db,
      'SELECT COUNT(*) as c FROM learning_progress WHERE user_id = ? AND progress_percent >= 100',
      [params.userId]
    )?.c ?? 0;

  const unlockedBadges = evaluateAndUnlockBadges(db, params.userId, {
    xpTotal: runningXp,
    currentStreak: nextStreak,
    activitiesCompleted: actCount,
    highScoreSessions: highActCount + highQuizCount,
    chaptersCompleted: completedChCount,
  });

  let badgeBonus = 0;
  for (const b of unlockedBadges) {
    badgeBonus += b.xp_bonus;
    if (b.xp_bonus > 0) {
      execSql(
        db,
        `INSERT INTO xp_transactions (id, user_id, source_type, source_id, xp_amount, meta_json, created_at)
         VALUES (?, ?, 'badge_bonus', ?, ?, ?, ?)`,
        [crypto.randomUUID(), params.userId, b.id, b.xp_bonus, JSON.stringify({ badgeTitle: b.title }), now]
      );
    }
  }

  runningXp += badgeBonus;
  const totalAwarded = totalBaseAndBonuses + badgeBonus;
  const lvlInfo = computeLevelForXp(db, runningXp);

  execSql(
    db,
    `UPDATE student_gamification
     SET xp_total = ?, level_number = ?, current_streak = ?, longest_streak = ?,
         last_activity_date = ?, weekly_xp_earned = weekly_xp_earned + ?, updated_at = ?
     WHERE user_id = ?`,
    [runningXp, lvlInfo.levelNumber, nextStreak, longestStreak, today, totalAwarded, now, params.userId]
  );

  return {
    xpAwarded: totalAwarded,
    xpTotal: runningXp,
    previousLevel,
    newLevel: lvlInfo.levelNumber,
    leveledUp: lvlInfo.levelNumber > previousLevel,
    levelTitle: lvlInfo.title,
    currentStreak: nextStreak,
    unlockedBadges,
    completedMissions,
  };
}

export function buildPlayLearnState(db: Database, userId: string): PlayLearnState {
  const gamificationEnabled = getSetting(db, 'gamification_enabled', 'true') !== 'false';
  const row = ensureStudentGamificationRow(db, userId);
  const today = getTodayIso();

  const levels = queryAll<{ level_number: number; title: string; min_xp: number; reward_note: string }>(
    db,
    'SELECT level_number, title, min_xp, reward_note FROM gamification_levels ORDER BY level_number ASC'
  );
  const currentLvl = computeLevelForXp(db, row.xp_total);
  const currentLvlDef = levels.find((l) => l.level_number === currentLvl.levelNumber);
  const nextLvlDef = levels.find((l) => l.min_xp > row.xp_total) || null;

  // Daily Missions with today's progress
  const missionsRaw = queryAll<{
    id: string;
    mission_code: string;
    title: string;
    description: string;
    activity_type: string;
    target_count: number;
    xp_reward: number;
  }>(db, 'SELECT * FROM daily_missions WHERE is_active = 1 ORDER BY created_at ASC');

  const missionProgRows = queryAll<{
    mission_id: string;
    progress_count: number;
    completed: number;
  }>(
    db,
    'SELECT mission_id, progress_count, completed FROM student_mission_progress WHERE user_id = ? AND mission_date = ?',
    [userId, today]
  );
  const progMap = new Map(missionProgRows.map((p) => [p.mission_id, p]));
  const missions = missionsRaw.map((m) => {
    const p = progMap.get(m.id);
    return {
      ...m,
      progress_count: p?.progress_count ?? 0,
      completed: Boolean(p?.completed),
    };
  });

  // Badges with earned status
  const badgesRaw = queryAll<{
    id: string;
    code: string;
    title: string;
    description: string;
    category: string;
    xp_bonus: number;
    rule_type: string;
    rule_threshold: number;
    is_enabled: number;
  }>(db, 'SELECT * FROM badges WHERE is_enabled = 1 ORDER BY xp_bonus ASC');
  const earnedRows = queryAll<{ badge_id: string; earned_at: string }>(
    db,
    'SELECT badge_id, earned_at FROM student_badges WHERE user_id = ?',
    [userId]
  );
  const earnedMap = new Map(earnedRows.map((r) => [r.badge_id, r.earned_at]));
  const badges = badgesRaw.map((b) => ({
    ...b,
    earned: earnedMap.has(b.id),
    earned_at: earnedMap.get(b.id) ?? null,
  }));

  // Learning Path progressive unlock
  const pathRaw = queryAll<{
    id: string;
    step_order: number;
    subject: string;
    title: string;
    description: string;
    activity_mode: ActivityMode;
    xp_reward: number;
  }>(db, 'SELECT * FROM learning_paths WHERE is_active = 1 ORDER BY step_order ASC');
  const pathProgRows = queryAll<{ path_id: string }>(
    db,
    'SELECT path_id FROM student_path_progress WHERE user_id = ? AND completed = 1',
    [userId]
  );
  const completedPaths = new Set(pathProgRows.map((p) => p.path_id));
  let previousCompleted = true;
  const learningPath = pathRaw.map((node, idx) => {
    const done = completedPaths.has(node.id);
    const unlocked = idx === 0 || done || previousCompleted;
    previousCompleted = done;
    return {
      ...node,
      completed: done,
      unlocked,
    };
  });

  // Mini games
  const miniGames = queryAll<{
    code: string;
    title: string;
    description: string;
    activity_mode: ActivityMode;
    xp_reward: number;
    is_enabled: number;
  }>(db, 'SELECT * FROM mini_games_config WHERE is_enabled = 1 ORDER BY code ASC');

  // Today's active Daily Challenge (fallback to latest active challenge)
  let challengeRow = queryOne<{
    id: string;
    challenge_date: string;
    title: string;
    subject: string;
    prompt: string;
    options_json: string;
    correct_answer: string;
    explanation: string;
    xp_reward: number;
  }>(db, 'SELECT * FROM daily_challenges WHERE is_active = 1 AND challenge_date = ? ORDER BY created_at DESC LIMIT 1', [
    today,
  ]);
  if (!challengeRow) {
    challengeRow = queryOne(
      db,
      'SELECT * FROM daily_challenges WHERE is_active = 1 ORDER BY challenge_date DESC, created_at DESC LIMIT 1'
    );
  }
  let dailyChallenge: PlayLearnState['dailyChallenge'] = null;
  if (challengeRow) {
    const attempt = queryOne<{ is_correct: number }>(
      db,
      'SELECT is_correct FROM daily_challenge_attempts WHERE user_id = ? AND challenge_id = ?',
      [userId, challengeRow.id]
    );
    dailyChallenge = {
      id: challengeRow.id,
      challenge_date: challengeRow.challenge_date,
      title: challengeRow.title,
      subject: challengeRow.subject,
      prompt: challengeRow.prompt,
      options: JSON.parse(challengeRow.options_json || '[]') as string[],
      xp_reward: challengeRow.xp_reward,
      attempted: Boolean(attempt),
      isCorrect: attempt ? Boolean(attempt.is_correct) : undefined,
      explanation: attempt ? challengeRow.explanation : undefined,
    };
  }

  // Learning Stats
  const activitiesCompleted =
    queryOne<{ c: number }>(db, 'SELECT COUNT(*) as c FROM learning_activity_sessions WHERE user_id = ?', [
      userId,
    ])?.c ?? 0;
  const chaptersCompleted =
    queryOne<{ c: number }>(
      db,
      'SELECT COUNT(*) as c FROM learning_progress WHERE user_id = ? AND progress_percent >= 100',
      [userId]
    )?.c ?? 0;
  const quizzesCompleted =
    queryOne<{ c: number }>(db, 'SELECT COUNT(*) as c FROM quiz_attempts WHERE user_id = ?', [userId])?.c ?? 0;

  const avgQuiz = queryOne<{ avg_pct: number | null }>(
    db,
    'SELECT AVG(CASE WHEN total > 0 THEN (score * 100.0 / total) ELSE 0 END) as avg_pct FROM quiz_attempts WHERE user_id = ?',
    [userId]
  )?.avg_pct;
  const avgAct = queryOne<{ avg_pct: number | null }>(
    db,
    'SELECT AVG(CASE WHEN total > 0 THEN (score * 100.0 / total) ELSE 0 END) as avg_pct FROM learning_activity_sessions WHERE user_id = ?',
    [userId]
  )?.avg_pct;
  const avgList = [avgQuiz, avgAct].filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  const averageAccuracy =
    avgList.length > 0 ? Math.round(avgList.reduce((a, b) => a + b, 0) / avgList.length) : 0;

  const recentXp = queryAll<{ id: string; source_type: string; xp_amount: number; created_at: string }>(
    db,
    'SELECT id, source_type, xp_amount, created_at FROM xp_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 8',
    [userId]
  );

  return {
    gamificationEnabled,
    xpTotal: row.xp_total,
    levelNumber: currentLvl.levelNumber,
    levelTitle: currentLvl.title,
    nextLevelXp: nextLvlDef ? nextLvlDef.min_xp : null,
    currentLevelMinXp: currentLvlDef?.min_xp ?? 0,
    currentStreak: row.current_streak,
    longestStreak: row.longest_streak,
    weeklyGoalXp: row.weekly_goal_xp,
    weeklyXpEarned: row.weekly_xp_earned,
    leaderboardOptIn: Boolean(row.leaderboard_opt_in),
    anonymousLeaderboard: Boolean(row.anonymous_leaderboard),
    missions,
    badges,
    learningPath,
    miniGames,
    dailyChallenge,
    levels,
    stats: {
      activitiesCompleted,
      chaptersCompleted,
      quizzesCompleted,
      averageAccuracy,
      recentXp,
    },
  };
}
