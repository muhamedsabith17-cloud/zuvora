import { useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  BookOpen,
  CalendarCheck,
  Check,
  FileText,
  Flame,
  Gamepad2,
  GraduationCap,
  NotebookPen,
  Play,
  Settings,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  buildTelUpgradeUrl,
  buildWhatsAppUpgradeUrl,
  extractLocalDigits,
} from '../lib/upgradeContact';
import type {
  ActivityMode,
  AppView,
  Course,
  LanguageCode,
  Lesson,
  PlayLearnState,
  UploadedPdf,
} from '../types';

interface StudentDashboardProps {
  courses: Course[];
  lessons: Lesson[];
  language: LanguageCode;
  upgradePhone?: string;
  onLanguageChange: (lang: LanguageCode) => void;
  onNavigate: (view: AppView) => void;
  onLaunchPlayLearn: (mode?: ActivityMode, tab?: 'path' | 'activities' | 'badges' | 'leaderboard') => void;
  onLogout: () => void;
}

interface MePayload {
  user: { id: string; email: string; fullName: string; preferredLanguage: LanguageCode };
  profile: {
    full_name: string;
    email: string;
    preferred_language: LanguageCode;
    parent_email: string;
    grade_level: string;
    school_name: string;
    board: string;
    learning_goal: string;
  };
  subscription: {
    planCode: 'FREE' | 'PRO' | 'PRO_PLUS';
    expiresAt: string | null;
    limits: {
      name: string;
      maxPdfs: number;
      maxAiMessagesDaily: number;
      maxQuizzesDaily: number;
    };
  };
  usage: { aiMessagesToday: number; quizzesToday: number; uploadedPdfs: number };
}

interface DashboardPayload {
  pdfs: UploadedPdf[];
  recentProgress: Array<{ id: string; title: string; progress_percent: number; last_accessed_at: string }>;
  quizAttempts: Array<{
    id: string;
    quiz_title: string;
    subject: string;
    score: number;
    total: number;
    weak_topics_json: string;
    created_at: string;
  }>;
  plannerTasks: Array<{
    id: string;
    title: string;
    subject: string;
    scheduled_date: string;
    completed: number;
  }>;
  savedNotes: Array<{ id: string; title: string; content: string; subject: string; created_at: string }>;
}

export function StudentDashboard({
  courses,
  lessons,
  language,
  upgradePhone,
  onLanguageChange,
  onNavigate,
  onLaunchPlayLearn,
  onLogout,
}: StudentDashboardProps) {
  const [me, setMe] = useState<MePayload | null>(null);
  const [dash, setDash] = useState<DashboardPayload | null>(null);
  const [playLearn, setPlayLearn] = useState<PlayLearnState | null>(null);
  const [tab, setTab] = useState<'overview' | 'planner' | 'notes' | 'settings'>('overview');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskSubject, setTaskSubject] = useState('Mathematics');
  const [taskDate, setTaskDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSent, setReviewSent] = useState('');
  const [settingsForm, setSettingsForm] = useState({
    fullName: '',
    gradeLevel: '',
    schoolName: '',
    parentEmail: '',
    learningGoal: '',
  });
  const [saveMsg, setSaveMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function refresh() {
    const [m, d, pl] = await Promise.all([
      apiFetch<MePayload>('/api/auth/me'),
      apiFetch<DashboardPayload>('/api/student/dashboard'),
      apiFetch<{ state: PlayLearnState }>('/api/play-learn/state'),
    ]);
    setMe(m);
    setDash(d);
    setPlayLearn(pl.state);
    setSettingsForm({
      fullName: m.profile?.full_name || '',
      gradeLevel: m.profile?.grade_level || 'Grade 8',
      schoolName: m.profile?.school_name || '',
      parentEmail: m.profile?.parent_email || '',
      learningGoal: m.profile?.learning_goal || '',
    });
  }

  useEffect(() => {
    refresh().catch(() => {});
  }, []);

  async function handleAddTask(e: FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    await apiFetch('/api/student/planner', {
      method: 'POST',
      body: JSON.stringify({ title: taskTitle, subject: taskSubject, scheduledDate: taskDate }),
    });
    setTaskTitle('');
    refresh();
  }

  async function handleToggleTask(id: string, current: number) {
    await apiFetch(`/api/student/planner/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed: current === 0 }),
    });
    refresh();
  }

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    await apiFetch('/api/student/notes', {
      method: 'POST',
      body: JSON.stringify({ title: noteTitle, content: noteContent, subject: 'Study Note' }),
    });
    setNoteTitle('');
    setNoteContent('');
    refresh();
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSaveMsg('');
    await apiFetch('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ ...settingsForm, preferredLanguage: language }),
    });
    setSaveMsg('Account preferences updated.');
    refresh();
  }

  async function handleSubmitReview(e: FormEvent) {
    e.preventDefault();
    setReviewSent('');
    await apiFetch('/api/student/reviews', {
      method: 'POST',
      body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
    });
    setReviewComment('');
    setReviewSent('Thank you! Your verified review is now published on the homepage.');
  }

  async function handleDeleteAccount() {
    await apiFetch('/api/auth/account', { method: 'DELETE' });
    onLogout();
  }

  if (!me || !dash) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12 text-sm text-slate-500">
        Loading your ZUVORA student workspace...
      </div>
    );
  }

  const earnedBadges = playLearn?.badges.filter((b) => b.earned) ?? [];
  const nextPathNode =
    playLearn?.learningPath.find((n) => n.unlocked && !n.completed) ?? playLearn?.learningPath[0];
  const weeklyPct = playLearn
    ? Math.min(100, Math.round((playLearn.weeklyXpEarned / Math.max(1, playLearn.weeklyGoalXp)) * 100))
    : 0;

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      {/* Header Summary */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
        <div>
          <p className="text-xs font-semibold text-blue-700">
            {me.subscription.limits.name} · {me.profile.grade_level}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-950">
            Welcome back, {me.profile.full_name}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            AI Interactions Today:{' '}
            <strong className="font-mono-num text-slate-900">
              {me.usage.aiMessagesToday}/{me.subscription.limits.maxAiMessagesDaily}
            </strong>{' '}
            · PDFs:{' '}
            <strong className="font-mono-num text-slate-900">
              {me.usage.uploadedPdfs}/
              {me.subscription.limits.maxPdfs < 0 ? 'Unlimited (MB/GB)' : me.subscription.limits.maxPdfs}
            </strong>{' '}
            · Quizzes Today:{' '}
            <strong className="font-mono-num text-slate-900">
              {me.usage.quizzesToday}/{me.subscription.limits.maxQuizzesDaily}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onLaunchPlayLearn(undefined, 'path')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 whitespace-nowrap shrink-0"
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            Play &amp; Learn
          </button>
          <button
            onClick={() => onNavigate('classroom')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Ask TIKO AI
          </button>
          <button
            onClick={() => onNavigate('pdfs')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5 text-purple-700" />
            Upload PDF
          </button>
          <button
            onClick={() => onNavigate('videos')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5 text-blue-600" />
            Videos
          </button>
          {me.subscription.planCode === 'FREE' ? (
            <>
              <a
                href={buildWhatsAppUpgradeUrl({
                  phone: upgradePhone,
                  planName: 'ZUVORA PRO',
                  studentName: me.profile.full_name,
                  studentEmail: me.profile.email,
                  language,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                Upgrade ({extractLocalDigits(upgradePhone)})
              </a>
              <a
                href={buildTelUpgradeUrl(upgradePhone)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Call {extractLocalDigits(upgradePhone)}
              </a>
            </>
          ) : (
            <button
              onClick={() => onNavigate('pricing')}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Billing &amp; Plan
            </button>
          )}
        </div>
      </div>

      {/* Gamification KPI Row: XP Balance, Current Streak, Weekly Goals, Learning Statistics */}
      {playLearn && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>XP Balance</span>
              <Zap className="h-4 w-4 text-blue-600" />
            </div>
            <p className="font-mono-num mt-1 text-2xl font-bold text-slate-950">
              {playLearn.xpTotal} XP
            </p>
            <p className="mt-1 text-xs text-purple-700 font-semibold">
              Level {playLearn.levelNumber} · {playLearn.levelTitle}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Current Streak</span>
              <Flame className="h-4 w-4 text-orange-500" />
            </div>
            <p className="font-mono-num mt-1 text-2xl font-bold text-slate-950">
              {playLearn.currentStreak} Days
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Longest Streak: <span className="font-mono-num">{playLearn.longestStreak} days</span>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Weekly Goals</span>
              <Target className="h-4 w-4 text-purple-700" />
            </div>
            <p className="font-mono-num mt-1 text-2xl font-bold text-slate-950">
              {playLearn.weeklyXpEarned}/{playLearn.weeklyGoalXp} XP
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-blue-600" style={{ width: `${weeklyPct}%` }} />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Learning Statistics</span>
              <Trophy className="h-4 w-4 text-blue-600" />
            </div>
            <p className="font-mono-num mt-1 text-2xl font-bold text-slate-950">
              {playLearn.stats.averageAccuracy}% Avg
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {playLearn.stats.activitiesCompleted} activities · {playLearn.stats.quizzesCompleted} quizzes
            </p>
          </div>
        </div>
      )}

      {/* Dashboard Navigation Tabs */}
      <div className="mb-6 flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {[
          { id: 'overview', label: 'Learning Overview' },
          { id: 'planner', label: 'Study Planner' },
          { id: 'notes', label: 'Saved Notes' },
          { id: 'settings', label: 'Account Settings' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column */}
          <div className="space-y-6 lg:col-span-8">
            {/* My Learning Path & Daily Missions */}
            {playLearn && (
              <div className="grid gap-6 md:grid-cols-2">
                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
                  <div>
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-base font-bold text-slate-950">
                        My Learning Path
                      </h2>
                      <button
                        onClick={() => onLaunchPlayLearn(undefined, 'path')}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        Full Map →
                      </button>
                    </div>
                    {nextPathNode && (
                      <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3.5">
                        <p className="text-[11px] font-semibold text-blue-700">
                          Up Next · Step 0{nextPathNode.step_order}
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-slate-950">
                          {nextPathNode.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-600">{nextPathNode.description}</p>
                      </div>
                    )}
                    <p className="mt-3 text-xs text-slate-500">
                      Completed {playLearn.learningPath.filter((n) => n.completed).length} of{' '}
                      {playLearn.learningPath.length} guided milestones.
                    </p>
                  </div>
                  {nextPathNode && (
                    <button
                      onClick={() => onLaunchPlayLearn(nextPathNode.activity_mode, 'activities')}
                      className="mt-4 w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Continue Path (+{nextPathNode.xp_reward} XP)
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-slate-950">
                      Daily Missions
                    </h2>
                    <button
                      onClick={() => onLaunchPlayLearn(undefined, 'path')}
                      className="text-xs font-semibold text-purple-700 hover:underline"
                    >
                      Details →
                    </button>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {playLearn.missions.map((m) => (
                      <div key={m.id} className="rounded-lg border border-slate-200 p-2.5 text-xs">
                        <div className="flex items-center justify-between font-semibold">
                          <span className={m.completed ? 'text-emerald-700' : 'text-slate-900'}>
                            {m.completed ? '✓ ' : ''}
                            {m.title}
                          </span>
                          <span className="font-mono-num text-blue-700">
                            {Math.min(m.progress_count, m.target_count)}/{m.target_count}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Mini Games, Practice Zone, Revision Center & Exam Preparation */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-2">
                  <Gamepad2 className="h-4 w-4 text-purple-700" />
                  <h2 className="font-display text-sm font-bold text-slate-950">Mini Games</h2>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Short interactive games built from your textbooks.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    { mode: 'flashcards' as ActivityMode, label: 'Flashcards' },
                    { mode: 'match_answer' as ActivityMode, label: 'Match Answer' },
                    { mode: 'memory_challenge' as ActivityMode, label: 'Memory Grid' },
                    { mode: 'daily_brain' as ActivityMode, label: 'Brain Challenge' },
                  ].map((g) => (
                    <button
                      key={g.mode}
                      onClick={() => onLaunchPlayLearn(g.mode, 'activities')}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-blue-50 hover:text-blue-800"
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-blue-600" />
                  <h2 className="font-display text-sm font-bold text-slate-950">Practice Zone</h2>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Strengthen recall with speaking &amp; targeted drills.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    { mode: 'practice_questions' as ActivityMode, label: 'Practice Qs' },
                    { mode: 'quick_quiz' as ActivityMode, label: 'Quick Quiz' },
                    { mode: 'fill_blanks' as ActivityMode, label: 'Fill Blanks' },
                    { mode: 'listen_learn' as ActivityMode, label: 'Listen & Learn' },
                  ].map((p) => (
                    <button
                      key={p.mode}
                      onClick={() => onLaunchPlayLearn(p.mode, 'activities')}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-purple-50 hover:text-purple-800"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-2">
                  <NotebookPen className="h-4 w-4 text-blue-600" />
                  <h2 className="font-display text-sm font-bold text-slate-950">Revision Center</h2>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Review chapter key takeaways, saved notes ({dash.savedNotes.length}), and weak topics.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={() => onLaunchPlayLearn('chapter_revision', 'activities')}
                    className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Start Chapter Revision
                  </button>
                  <button
                    onClick={() => setTab('notes')}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800"
                  >
                    View Saved Notes
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-4 w-4 text-purple-700" />
                  <h2 className="font-display text-sm font-bold text-slate-950">Exam Preparation</h2>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Timed practice tests and textbook-grounded exam preparation sprints.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={() => onLaunchPlayLearn('exam_prep', 'activities')}
                    className="rounded-lg bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800"
                  >
                    Exam Prep Drill
                  </button>
                  <button
                    onClick={() => onNavigate('quizzes')}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800"
                  >
                    Full Quizzes
                  </button>
                </div>
              </div>
            </div>

            {/* Continue Learning */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-950">
                  Continue Learning &amp; Chapter Progress
                </h2>
                <button
                  onClick={() => onNavigate('classroom')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Open Classroom →
                </button>
              </div>
              {dash.recentProgress.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  Start a TIKO textbook chapter lesson or watch a video to see your chapter
                  completion progress here.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {dash.recentProgress.map((prog) => (
                    <div key={prog.id} className="rounded-lg border border-slate-200 p-3.5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                        <span>{prog.title}</span>
                        <span className="font-mono-num text-blue-700">{prog.progress_percent}%</span>
                      </div>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{ width: `${prog.progress_percent}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* My Courses & Recommended Lessons */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-950">
                  My Courses &amp; Recommended Lessons
                </h2>
                <button
                  onClick={() => onNavigate('videos')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Full Video Library →
                </button>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {courses.map((c) => (
                  <div key={c.id} className="rounded-lg border border-slate-200 p-4">
                    <p className="text-xs font-semibold text-purple-700">
                      {c.subject} · {c.grade_level}
                    </p>
                    <h3 className="mt-1 text-sm font-bold text-slate-950">{c.title}</h3>
                    <p className="mt-1 text-xs text-slate-600">{c.description}</p>
                    <button
                      onClick={() => onNavigate('videos')}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Watch Course Videos
                    </button>
                  </div>
                ))}
              </div>
              {lessons.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <p className="text-xs font-semibold text-slate-700">Recommended Next Lesson</p>
                  <button
                    onClick={() => onNavigate('videos')}
                    className="mt-2 flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-left text-xs font-semibold text-slate-900 hover:bg-slate-100"
                  >
                    <span>{lessons[0].title}</span>
                    <span className="text-blue-700">Play →</span>
                  </button>
                </div>
              )}
            </div>

            {/* Quiz Scores */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-950">Recent Quiz Scores</h2>
                <button
                  onClick={() => onNavigate('quizzes')}
                  className="text-xs font-semibold text-purple-700 hover:underline"
                >
                  Take a Quiz →
                </button>
              </div>
              {dash.quizAttempts.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  No quiz attempts recorded yet. Try the starter assessment or generate a chapter
                  quiz!
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {dash.quizAttempts.map((qa) => (
                    <div key={qa.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{qa.quiz_title}</p>
                        <p className="text-slate-500">{qa.subject}</p>
                      </div>
                      <span className="font-mono-num font-bold text-blue-700">
                        {qa.score}/{qa.total}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: My Badges, My Achievements, Uploaded PDFs & Verified Review */}
          <div className="space-y-6 lg:col-span-4">
            {playLearn && (
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-purple-700" />
                    <h2 className="font-display text-sm font-bold text-slate-950">
                      My Badges &amp; Achievements ({earnedBadges.length}/{playLearn.badges.length})
                    </h2>
                  </div>
                  <button
                    onClick={() => onLaunchPlayLearn(undefined, 'badges')}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    View All
                  </button>
                </div>
                <div className="mt-3 space-y-2">
                  {playLearn.badges.slice(0, 4).map((b) => (
                    <div
                      key={b.id}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                        b.earned ? 'border-blue-200 bg-blue-50/50 text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      <span className="font-semibold">{b.title}</span>
                      <span className="font-mono-num">
                        {b.earned ? 'Earned' : `+${b.xp_bonus} XP`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-950">
                  Uploaded Textbooks ({dash.pdfs.length})
                </h2>
                <button
                  onClick={() => onNavigate('pdfs')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Manage
                </button>
              </div>
              {dash.pdfs.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No PDF textbooks uploaded yet.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-xs">
                  {dash.pdfs.slice(0, 5).map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                    >
                      <span className="truncate font-medium text-slate-800">{p.original_filename}</span>
                      <span className="font-mono-num ml-2 text-slate-500">{p.page_count}p</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-sm font-bold text-slate-950">
                Share Genuine Student Feedback
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Verified reviews from real accounts appear on the ZUVORA homepage.
              </p>
              <form onSubmit={handleSubmitReview} className="mt-3 space-y-3">
                <select
                  value={reviewRating}
                  onChange={(e) => setReviewRating(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {[5, 4, 3, 2, 1].map((r) => (
                    <option key={r} value={r}>
                      {r} / 5 Stars
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="How has TIKO helped your study routine?"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-purple-700 py-2 text-xs font-semibold text-white hover:bg-purple-800"
                >
                  Publish Verified Review
                </button>
                {reviewSent && <p className="text-xs text-emerald-700">{reviewSent}</p>}
              </form>
            </div>
          </div>
        </div>
      )}

      {tab === 'planner' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <CalendarCheck className="h-5 w-5 text-blue-600" />
            <h2 className="font-display text-lg font-bold text-slate-950">Personal Study Planner</h2>
          </div>
          <form onSubmit={handleAddTask} className="mt-4 grid gap-3 sm:grid-cols-4">
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="e.g. Revise Chapter 2 Fractions"
              className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="date"
              value={taskDate}
              onChange={(e) => setTaskDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Add Study Task
            </button>
          </form>

          <div className="mt-6 space-y-2">
            {dash.plannerTasks.length === 0 ? (
              <p className="text-xs text-slate-500">No study tasks scheduled yet.</p>
            ) : (
              dash.plannerTasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-xs"
                >
                  <button
                    onClick={() => handleToggleTask(t.id, t.completed)}
                    className="flex items-center gap-3 text-left"
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        t.completed
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {t.completed ? <Check className="h-3 w-3" /> : null}
                    </span>
                    <span className={t.completed ? 'line-through text-slate-400' : 'font-semibold text-slate-900'}>
                      {t.title}
                    </span>
                    <span className="font-mono-num text-slate-500">{t.scheduled_date}</span>
                  </button>
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/student/planner/${t.id}`, { method: 'DELETE' });
                      refresh();
                    }}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'notes' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <NotebookPen className="h-5 w-5 text-purple-700" />
            <h2 className="font-display text-lg font-bold text-slate-950">Saved Study Notes</h2>
          </div>
          <form onSubmit={handleAddNote} className="mt-4 space-y-3">
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Note Title (e.g. Newton's Second Law Formula)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Key summary, definitions, or formulas..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800"
            >
              Save Note
            </button>
          </form>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {dash.savedNotes.map((n) => (
              <div key={n.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-950">{n.title}</h3>
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/student/notes/${n.id}`, { method: 'DELETE' });
                      refresh();
                    }}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                  {n.content}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7"
          >
            <div className="flex items-center gap-2">
              <Settings className="h-5 w-5 text-blue-600" />
              <h2 className="font-display text-lg font-bold text-slate-950">Account Settings</h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  type="text"
                  value={settingsForm.fullName}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, fullName: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Teaching Language</label>
                <select
                  value={language}
                  onChange={(e) => onLanguageChange(e.target.value === 'ml' ? 'ml' : 'en')}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="en">English</option>
                  <option value="ml">Malayalam (മലയാളം)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Grade Level</label>
                <input
                  type="text"
                  value={settingsForm.gradeLevel}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, gradeLevel: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Parent Email</label>
                <input
                  type="email"
                  value={settingsForm.parentEmail}
                  onChange={(e) => setSettingsForm((s) => ({ ...s, parentEmail: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Learning Goal</label>
              <input
                type="text"
                value={settingsForm.learningGoal}
                onChange={(e) => setSettingsForm((s) => ({ ...s, learningGoal: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {saveMsg && <p className="text-xs font-medium text-emerald-700">{saveMsg}</p>}
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Save Changes
            </button>
          </form>

          <div className="rounded-xl border border-red-200 bg-white p-6 lg:col-span-5">
            <h2 className="font-display text-base font-bold text-red-700">Delete Account &amp; Data</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Permanently deletes your profile, uploaded PDFs, quiz attempts, and saved notes. This
              cannot be undone.
            </p>
            {!confirmDelete ? (
              <button
                onClick={() => setConfirmDelete(true)}
                className="mt-4 rounded-lg border border-red-300 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                Request Account Deletion
              </button>
            ) : (
              <div className="mt-4 flex items-center gap-2">
                <button
                  onClick={handleDeleteAccount}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Confirm Permanent Delete
                </button>
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
