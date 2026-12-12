import fs from 'fs';
import path from 'path';
import initSqlJs, { type Database } from 'sql.js';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'eduvio.sqlite');
export const PDF_UPLOAD_DIR = path.join(DATA_DIR, 'uploads', 'pdfs');
export const VIDEO_UPLOAD_DIR = path.join(DATA_DIR, 'uploads', 'videos');

let dbInstance: Database | null = null;

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PDF_UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(VIDEO_UPLOAD_DIR, { recursive: true });
}

export function persistDb() {
  if (!dbInstance) return;
  const data = dbInstance.export();
  fs.writeFileSync(DB_FILE, Buffer.from(data));
}

export async function getDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  ensureDirs();
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_FILE)) {
    const buffer = fs.readFileSync(DB_FILE);
    dbInstance = new SQL.Database(buffer);
  } else {
    dbInstance = new SQL.Database();
  }
  initSchema(dbInstance);
  seedDefaults(dbInstance);
  persistDb();
  return dbInstance;
}

export function queryAll<T = Record<string, unknown>>(
  db: Database,
  sql: string,
  params: (string | number | null)[] = []
): T[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return rows;
}

export function queryOne<T = Record<string, unknown>>(
  db: Database,
  sql: string,
  params: (string | number | null)[] = []
): T | null {
  const rows = queryAll<T>(db, sql, params);
  return rows[0] ?? null;
}

export function execSql(
  db: Database,
  sql: string,
  params: (string | number | null)[] = []
): void {
  db.run(sql, params);
  persistDb();
}

function initSchema(db: Database) {
  db.run(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      preferred_language TEXT NOT NULL DEFAULT 'en',
      parent_email TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'student',
      assigned_at TEXT NOT NULL,
      UNIQUE(user_id, role)
    );

    CREATE TABLE IF NOT EXISTS student_profiles (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      grade_level TEXT NOT NULL DEFAULT 'Grade 8',
      school_name TEXT DEFAULT '',
      board TEXT DEFAULT 'CBSE / Kerala State',
      learning_goal TEXT DEFAULT '',
      daily_study_minutes INTEGER NOT NULL DEFAULT 30
    );

    CREATE TABLE IF NOT EXISTS membership_plans (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price_inr INTEGER NOT NULL,
      billing_label TEXT NOT NULL,
      max_pdfs INTEGER NOT NULL,
      max_ai_messages_daily INTEGER NOT NULL,
      max_quizzes_daily INTEGER NOT NULL,
      max_videos INTEGER NOT NULL,
      comedy_level TEXT NOT NULL,
      features_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      plan_code TEXT NOT NULL DEFAULT 'FREE',
      status TEXT NOT NULL DEFAULT 'active',
      started_at TEXT NOT NULL,
      expires_at TEXT,
      auto_renew INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      plan_code TEXT NOT NULL,
      amount_inr INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      gateway TEXT NOT NULL DEFAULT 'razorpay',
      payment_method TEXT NOT NULL DEFAULT 'upi',
      gateway_order_id TEXT NOT NULL,
      gateway_payment_id TEXT,
      gateway_signature TEXT,
      status TEXT NOT NULL DEFAULT 'created',
      mode TEXT NOT NULL DEFAULT 'test',
      created_at TEXT NOT NULL,
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      grade_level TEXT NOT NULL,
      description TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      chapter_number INTEGER NOT NULL DEFAULT 1,
      video_url TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL,
      subtitle_en_url TEXT DEFAULT '',
      subtitle_ml_url TEXT DEFAULT '',
      duration_seconds INTEGER NOT NULL DEFAULT 18,
      required_plan TEXT NOT NULL DEFAULT 'FREE',
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demo_videos (
      id TEXT PRIMARY KEY,
      demo_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      quality_note TEXT NOT NULL,
      video_url TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL,
      subtitle_en_url TEXT NOT NULL,
      subtitle_ml_url TEXT NOT NULL,
      is_published INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS uploaded_pdfs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      original_filename TEXT NOT NULL,
      storage_filename TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 1,
      subject TEXT NOT NULL DEFAULT 'General',
      is_scanned INTEGER NOT NULL DEFAULT 0,
      extraction_status TEXT NOT NULL DEFAULT 'ready',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pdf_chapters (
      id TEXT PRIMARY KEY,
      pdf_id TEXT NOT NULL REFERENCES uploaded_pdfs(id) ON DELETE CASCADE,
      chapter_index INTEGER NOT NULL,
      title TEXT NOT NULL,
      page_start INTEGER NOT NULL,
      page_end INTEGER NOT NULL,
      summary TEXT NOT NULL,
      extracted_text TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quizzes (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
      pdf_id TEXT REFERENCES uploaded_pdfs(id) ON DELETE SET NULL,
      chapter_id TEXT REFERENCES public_chapters_placeholder,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      quiz_type TEXT NOT NULL DEFAULT 'chapter_test',
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quiz_questions (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      question_type TEXT NOT NULL,
      prompt TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      explanation TEXT NOT NULL,
      topic_tag TEXT NOT NULL,
      page_ref TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      score INTEGER NOT NULL,
      total INTEGER NOT NULL,
      weak_topics_json TEXT NOT NULL,
      revision_plan TEXT NOT NULL,
      answers_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS learning_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      chapter_id TEXT,
      course_id TEXT,
      title TEXT NOT NULL,
      progress_percent INTEGER NOT NULL DEFAULT 0,
      last_accessed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      pdf_id TEXT,
      chapter_id TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      messages_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_usage_daily (
      user_id TEXT NOT NULL,
      usage_date TEXT NOT NULL,
      ai_messages INTEGER NOT NULL DEFAULT 0,
      quizzes_generated INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, usage_date)
    );

    CREATE TABLE IF NOT EXISTS video_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      lesson_id TEXT NOT NULL,
      watched_seconds INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS study_planner_tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT 'General',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      student_name TEXT NOT NULL,
      grade_level TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      is_published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      event_type TEXT NOT NULL,
      detail TEXT NOT NULL,
      ip_address TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id TEXT PRIMARY KEY,
      passcode_hash TEXT NOT NULL,
      mfa_enabled INTEGER NOT NULL DEFAULT 0,
      mfa_code_hash TEXT DEFAULT '',
      claimed_by_email TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_gamification (
      user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      xp_total INTEGER NOT NULL DEFAULT 0,
      level_number INTEGER NOT NULL DEFAULT 1,
      current_streak INTEGER NOT NULL DEFAULT 0,
      longest_streak INTEGER NOT NULL DEFAULT 0,
      last_activity_date TEXT DEFAULT '',
      weekly_goal_xp INTEGER NOT NULL DEFAULT 250,
      weekly_xp_earned INTEGER NOT NULL DEFAULT 0,
      weekly_reset_date TEXT DEFAULT '',
      leaderboard_opt_in INTEGER NOT NULL DEFAULT 0,
      anonymous_leaderboard INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS xp_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      source_type TEXT NOT NULL,
      source_id TEXT DEFAULT '',
      xp_amount INTEGER NOT NULL,
      meta_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gamification_levels (
      level_number INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      min_xp INTEGER NOT NULL,
      reward_note TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS badges (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'milestone',
      xp_bonus INTEGER NOT NULL DEFAULT 25,
      rule_type TEXT NOT NULL,
      rule_threshold INTEGER NOT NULL DEFAULT 1,
      is_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS student_badges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      badge_id TEXT NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
      earned_at TEXT NOT NULL,
      UNIQUE(user_id, badge_id)
    );

    CREATE TABLE IF NOT EXISTS daily_missions (
      id TEXT PRIMARY KEY,
      mission_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      activity_type TEXT NOT NULL,
      target_count INTEGER NOT NULL DEFAULT 1,
      xp_reward INTEGER NOT NULL DEFAULT 30,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_mission_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      mission_id TEXT NOT NULL REFERENCES daily_missions(id) ON DELETE CASCADE,
      mission_date TEXT NOT NULL,
      progress_count INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      claimed INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id, mission_id, mission_date)
    );

    CREATE TABLE IF NOT EXISTS daily_challenges (
      id TEXT PRIMARY KEY,
      challenge_date TEXT NOT NULL,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      prompt TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_answer TEXT NOT NULL,
      explanation TEXT NOT NULL,
      xp_reward INTEGER NOT NULL DEFAULT 45,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_challenge_attempts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      challenge_id TEXT NOT NULL REFERENCES daily_challenges(id) ON DELETE CASCADE,
      is_correct INTEGER NOT NULL DEFAULT 0,
      xp_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, challenge_id)
    );

    CREATE TABLE IF NOT EXISTS learning_paths (
      id TEXT PRIMARY KEY,
      step_order INTEGER NOT NULL,
      subject TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      activity_mode TEXT NOT NULL,
      xp_reward INTEGER NOT NULL DEFAULT 30,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS student_path_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      path_id TEXT NOT NULL REFERENCES learning_paths(id) ON DELETE CASCADE,
      completed INTEGER NOT NULL DEFAULT 1,
      completed_at TEXT NOT NULL,
      UNIQUE(user_id, path_id)
    );

    CREATE TABLE IF NOT EXISTS mini_games_config (
      code TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      activity_mode TEXT NOT NULL,
      xp_reward INTEGER NOT NULL DEFAULT 25,
      is_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS learning_activity_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      activity_mode TEXT NOT NULL,
      chapter_id TEXT DEFAULT '',
      score INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL DEFAULT 0,
      xp_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pdf_video_scripts (
      chapter_id TEXT NOT NULL REFERENCES pdf_chapters(id) ON DELETE CASCADE,
      language TEXT NOT NULL,
      script_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (chapter_id, language)
    );

    CREATE TABLE IF NOT EXISTS tts_audio_cache (
      cache_key TEXT PRIMARY KEY,
      audio_base64 TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      voice_used TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `.replace('REFERENCES public_chapters_placeholder', 'REFERENCES pdf_chapters(id) ON DELETE SET NULL'));
}

function seedDefaults(db: Database) {
  const now = new Date().toISOString();

  // Seed Membership Plans
  const unlimitedPlans = [
    {
      code: 'FREE',
      name: 'Free Starter',
      price_inr: 0,
      billing_label: '₹0 / forever',
      max_pdfs: -1,
      max_ai_messages_daily: 15,
      max_quizzes_daily: 2,
      max_videos: 2,
      comedy_level: 'Standard (1 joke per lesson)',
      features: [
        'TIKO AI Teacher access in English & Malayalam',
        'Unlimited textbook PDFs for class (Unlimited MB / GB)',
        '15 AI explanations & Q&A messages per day',
        '2 chapter quizzes per day & basic reports',
        '2 free starter video lessons',
      ],
    },
    {
      code: 'PRO',
      name: 'Pro Scholar',
      price_inr: 100,
      billing_label: '₹100 / month',
      max_pdfs: -1,
      max_ai_messages_daily: 120,
      max_quizzes_daily: 15,
      max_videos: 20,
      comedy_level: 'Enhanced (Interactive humor & stories)',
      features: [
        'All Free features included',
        'Unlimited textbook PDFs & OCR (Unlimited MB / GB)',
        '120 TIKO AI lessons & voice conversations/day',
        '15 chapter quizzes & practice tests/day',
        'Full chapter-wise video library & personalized study planner',
      ],
    },
    {
      code: 'PRO_PLUS',
      name: 'Pro+ Academy',
      price_inr: 555,
      billing_label: '₹555 / month',
      max_pdfs: -1,
      max_ai_messages_daily: 500,
      max_quizzes_daily: 60,
      max_videos: 100,
      comedy_level: 'Full Classroom Theater & Characters',
      features: [
        'All Pro features included',
        'Unlimited textbook PDFs & synthesis (Unlimited MB / GB)',
        '500 extended AI voice & glass-board interactions/day',
        '60 advanced practice exams & weak-topic remediation',
        'Detailed performance reports & personalized learning paths',
      ],
    },
  ];

  const existingPlans = queryAll(db, 'SELECT code FROM membership_plans');
  if (existingPlans.length === 0) {
    for (const p of unlimitedPlans) {
      db.run(
        `INSERT INTO membership_plans (code, name, price_inr, billing_label, max_pdfs, max_ai_messages_daily, max_quizzes_daily, max_videos, comedy_level, features_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          p.code,
          p.name,
          p.price_inr,
          p.billing_label,
          p.max_pdfs,
          p.max_ai_messages_daily,
          p.max_quizzes_daily,
          p.max_videos,
          p.comedy_level,
          JSON.stringify(p.features),
        ]
      );
    }
  } else {
    // Ensure existing persisted SQLite plans also reflect unlimited PDF uploads across all tiers
    for (const p of unlimitedPlans) {
      db.run(
        `UPDATE membership_plans SET max_pdfs = -1, features_json = ? WHERE code = ?`,
        [JSON.stringify(p.features), p.code]
      );
    }
  }

  // Seed Demo Videos (playable without login)
  const existingDemos = queryAll(db, 'SELECT id FROM demo_videos');
  if (existingDemos.length === 0) {
    db.run(
      `INSERT INTO demo_videos (id, demo_code, title, subject, description, quality_note, video_url, thumbnail_url, subtitle_en_url, subtitle_ml_url, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        'demo-01',
        'DEMO 01',
        'Mathematics – Understanding Fractions',
        'Mathematics',
        'Learn how numerators, denominators, and equivalent fractions work through visual blocks and real-world pizza & ribbon slices with TIKO.',
        'Includes step-by-step whiteboard geometry and bilingual English + Malayalam subtitles.',
        '/media/demo-fractions.mp4',
        '/src/assets/images/demo_math_fractions_1796904033279.jpg',
        '/media/demo-fractions-en.vtt',
        '/media/demo-fractions-ml.vtt',
      ]
    );
    db.run(
      `INSERT INTO demo_videos (id, demo_code, title, subject, description, quality_note, video_url, thumbnail_url, subtitle_en_url, subtitle_ml_url, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        'demo-02',
        'DEMO 02',
        'Science – Understanding the Solar System',
        'Science',
        'Explore the Sun, the four rocky inner planets, the asteroid belt, and the outer gas and ice giants orbiting under gravity.',
        'Visual animations, orbital diagrams, and bilingual English + Malayalam subtitles (no AI voice narration).',
        '/media/demo-solar-system.mp4',
        '/src/assets/images/demo_solar_system_1796904029951.jpg',
        '/media/demo-solar-en.vtt',
        '/media/demo-solar-ml.vtt',
      ]
    );
  } else {
    db.run(
      `UPDATE demo_videos SET quality_note = ? WHERE demo_code = 'DEMO 02'`,
      ['Visual animations, orbital diagrams, and bilingual English + Malayalam subtitles (no AI voice narration).']
    );
  }

  // Seed Courses & Lessons
  const existingCourses = queryAll(db, 'SELECT id FROM courses');
  if (existingCourses.length === 0) {
    db.run(
      `INSERT INTO courses (id, title, subject, grade_level, description, thumbnail_url, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        'course-math-foundations',
        'Visual Mathematics Foundations',
        'Mathematics',
        'Grades 5–9',
        'Core arithmetic, fractions, ratios, and linear algebra taught visually with TIKO.',
        '/src/assets/images/demo_math_fractions_1796904033279.jpg',
        now,
      ]
    );
    db.run(
      `INSERT INTO courses (id, title, subject, grade_level, description, thumbnail_url, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        'course-science-cosmos',
        'Exploring Space & Physical Science',
        'Science',
        'Grades 5–9',
        'Solar system dynamics, planetary orbits, forces, and core physics principles.',
        '/src/assets/images/demo_solar_system_1796904029951.jpg',
        now,
      ]
    );

    db.run(
      `INSERT INTO lessons (id, course_id, title, description, chapter_number, video_url, thumbnail_url, subtitle_en_url, subtitle_ml_url, duration_seconds, required_plan, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        'lesson-fractions-1',
        'course-math-foundations',
        'Chapter 1: Understanding Fractions & Equivalence',
        'Visual breakdown of numerators, denominators, and equivalent fractions.',
        1,
        '/media/demo-fractions.mp4',
        '/src/assets/images/demo_math_fractions_1796904033279.jpg',
        '/media/demo-fractions-en.vtt',
        '/media/demo-fractions-ml.vtt',
        18,
        'FREE',
        now,
      ]
    );
    db.run(
      `INSERT INTO lessons (id, course_id, title, description, chapter_number, video_url, thumbnail_url, subtitle_en_url, subtitle_ml_url, duration_seconds, required_plan, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        'lesson-algebra-2',
        'course-math-foundations',
        'Chapter 2: Balancing Linear Equations',
        'Step-by-step variable isolation with TIKO on the digital whiteboard.',
        2,
        '/media/lesson-algebra.mp4',
        '/src/assets/images/tiko_hero_classroom_1796904031106.jpg',
        '/media/demo-fractions-en.vtt',
        '/media/demo-fractions-ml.vtt',
        15,
        'PRO',
        now,
      ]
    );
    db.run(
      `INSERT INTO lessons (id, course_id, title, description, chapter_number, video_url, thumbnail_url, subtitle_en_url, subtitle_ml_url, duration_seconds, required_plan, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        'lesson-solar-1',
        'course-science-cosmos',
        'Chapter 1: Our Solar System & Planetary Orbits',
        'Explore the inner rocky worlds and outer gas giants with bilingual subtitles.',
        1,
        '/media/demo-solar-system.mp4',
        '/src/assets/images/demo_solar_system_1796904029951.jpg',
        '/media/demo-solar-en.vtt',
        '/media/demo-solar-ml.vtt',
        18,
        'FREE',
        now,
      ]
    );
  }

  // Seed a public curated Practice Quiz so students can try Quizzes immediately even before uploading a PDF
  const existingQuizzes = queryAll(db, 'SELECT id FROM quizzes');
  if (existingQuizzes.length === 0) {
    db.run(
      `INSERT INTO quizzes (id, user_id, pdf_id, chapter_id, title, subject, quiz_type, is_published, created_at)
       VALUES ('quiz-fractions-starter', NULL, NULL, NULL, 'Fractions & Solar System Starter Assessment', 'Mathematics & Science', 'practice_exam', 1, ?)`,
      [now]
    );
    const qs = [
      {
        id: 'qq-1',
        type: 'mcq',
        prompt: 'In the fraction 3/4, what does the denominator 4 represent?',
        options: ['Total equal parts in one whole', 'Number of shaded parts', 'The whole number part', 'The remainder'],
        correct: 'Total equal parts in one whole',
        explanation: 'The denominator (bottom number) tells how many equal parts make up one complete whole.',
        tag: 'Fractions Basics',
        ref: 'Demo 01',
      },
      {
        id: 'qq-2',
        type: 'true_false',
        prompt: 'True or False: 1/2 and 2/4 are equivalent fractions representing the same quantity.',
        options: ['True', 'False'],
        correct: 'True',
        explanation: 'Multiplying numerator and denominator of 1/2 by 2 gives 2/4, which covers the same portion.',
        tag: 'Equivalent Fractions',
        ref: 'Demo 01',
      },
      {
        id: 'qq-3',
        type: 'mcq',
        prompt: 'Which planets lie inside the Asteroid Belt as rocky inner planets?',
        options: ['Mercury, Venus, Earth, Mars', 'Jupiter, Saturn, Uranus, Neptune', 'Earth, Mars, Jupiter, Saturn', 'Mercury, Earth, Uranus, Neptune'],
        correct: 'Mercury, Venus, Earth, Mars',
        explanation: 'The four inner terrestrial planets are Mercury, Venus, Earth, and Mars.',
        tag: 'Solar System Structure',
        ref: 'Demo 02',
      },
      {
        id: 'qq-4',
        type: 'short_answer',
        prompt: 'Briefly explain what force keeps all eight planets orbiting around the Sun.',
        options: [],
        correct: 'Gravity (gravitational pull of the Sun)',
        explanation: 'The Sun’s gravitational pull acts as the centripetal force keeping planets in elliptical orbits.',
        tag: 'Orbital Gravity',
        ref: 'Demo 02',
      },
    ];
    for (const q of qs) {
      db.run(
        `INSERT INTO quiz_questions (id, quiz_id, question_type, prompt, options_json, correct_answer, explanation, topic_tag, page_ref)
         VALUES (?, 'quiz-fractions-starter', ?, ?, ?, ?, ?, ?, ?)`,
        [q.id, q.type, q.prompt, JSON.stringify(q.options), q.correct, q.explanation, q.tag, q.ref]
      );
    }
  }

  // Seed Website, Voice & Gamification Settings (idempotent for existing DB upgrades)
  const settingsDefaults: Record<string, string> = {
    platform_name: 'ZUVORA AI ACADEMY',
    tagline: 'LEARN SMART. GROW BIG.',
    support_email: 'support@zuvora.academy',
    upgrade_contact_number: '9656773532',
    tiko_system_tone: 'Warm, patient, humorous young mentor who uses everyday Kerala & Indian school examples.',
    tiko_comedy_enabled: 'true',
    tiko_default_language: 'en',
    external_avatar_driver: 'built-in-3d-svg',
    parental_guidance_notice: 'Students under 13 should use ZUVORA with parental supervision. Uploaded textbooks remain strictly private to each student account.',
    announcement_banner: '',
    gamification_enabled: 'true',
    xp_per_lesson: '25',
    xp_per_activity: '20',
    xp_per_chapter_complete: '60',
    xp_per_quiz_pass: '40',
    demo_video_ai_voice: 'false',
    pdf_teaching_ai_voice_default: 'true',
    supported_voice_languages: 'en,ml',
    voice_tts_model: 'gemini-3.8-flash-lite-tts',
  };
  for (const [k, v] of Object.entries(settingsDefaults)) {
    db.run('INSERT OR IGNORE INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)', [k, v, now]);
  }
  // Ensure brand rename carries forward cleanly on existing SQLite databases
  db.run("UPDATE platform_settings SET value = 'ZUVORA AI ACADEMY', updated_at = ? WHERE key = 'platform_name' AND value LIKE '%EDUVIO%'", [now]);
  db.run("UPDATE platform_settings SET value = 'support@zuvora.academy', updated_at = ? WHERE key = 'support_email' AND value LIKE '%eduvio%'", [now]);
  db.run("UPDATE platform_settings SET value = replace(value, 'EDUVIO', 'ZUVORA'), updated_at = ? WHERE key = 'parental_guidance_notice' AND value LIKE '%EDUVIO%'", [now]);
  // Always ensure demo_video_ai_voice exists with explicit string if untouched
  const demoVoiceRow = queryOne<{ value: string }>(db, "SELECT value FROM platform_settings WHERE key = 'demo_video_ai_voice'");
  if (!demoVoiceRow) {
    db.run("INSERT INTO platform_settings (key, value, updated_at) VALUES ('demo_video_ai_voice', 'false', ?)", [now]);
  }

  // Seed Gamification Levels (Levels 1-10)
  const levels = [
    { level: 1, title: 'Curious Explorer', minXp: 0, note: 'Begin your ZUVORA Play & Learn path' },
    { level: 2, title: 'Concept Seeker', minXp: 100, note: 'Unlocked Starter Scholar Emblem' },
    { level: 3, title: 'Board Apprentice', minXp: 250, note: 'Consistent daily learner' },
    { level: 4, title: 'Chapter Builder', minXp: 450, note: 'Strong multi-topic grasp' },
    { level: 5, title: 'Quiz Strategist', minXp: 750, note: 'Halfway to Master Tier' },
    { level: 6, title: 'Bilingual Thinker', minXp: 1100, note: 'Fluent across English & Malayalam' },
    { level: 7, title: 'Exam Ace', minXp: 1550, note: 'High accuracy on revision drills' },
    { level: 8, title: 'Knowledge Pioneer', minXp: 2100, note: 'Deep textbook mastery' },
    { level: 9, title: 'Academy Fellow', minXp: 2800, note: 'Mentor-ready subject command' },
    { level: 10, title: 'ZUVORA Grand Scholar', minXp: 3600, note: 'Maximum Academy Prestige' },
  ];
  for (const lvl of levels) {
    db.run(
      'INSERT OR IGNORE INTO gamification_levels (level_number, title, min_xp, reward_note) VALUES (?, ?, ?, ?)',
      [lvl.level, lvl.title, lvl.minXp, lvl.note]
    );
  }
  db.run("UPDATE gamification_levels SET title = replace(title, 'EDUVIO', 'ZUVORA'), reward_note = replace(reward_note, 'EDUVIO', 'ZUVORA') WHERE title LIKE '%EDUVIO%' OR reward_note LIKE '%EDUVIO%'");

  // Seed Achievement Badges
  const defaultBadges = [
    { id: 'badge-first-step', code: 'FIRST_SPARK', title: 'First Spark', desc: 'Complete your first interactive Play & Learn activity.', cat: 'milestone', bonus: 20, rule: 'activities_completed', threshold: 1 },
    { id: 'badge-streak-3', code: 'STREAK_3', title: '3-Day Habit', desc: 'Maintain a 3-day active study streak.', cat: 'streak', bonus: 35, rule: 'streak_days', threshold: 3 },
    { id: 'badge-streak-7', code: 'STREAK_7', title: 'Week Warrior', desc: 'Keep learning 7 days in a row.', cat: 'streak', bonus: 75, rule: 'streak_days', threshold: 7 },
    { id: 'badge-xp-250', code: 'XP_250', title: 'Rising Star', desc: 'Earn 250 total XP across lessons, games, and quizzes.', cat: 'xp', bonus: 30, rule: 'xp_total', threshold: 250 },
    { id: 'badge-xp-1000', code: 'XP_1000', title: 'Thousand Club', desc: 'Reach 1,000 verified XP.', cat: 'xp', bonus: 80, rule: 'xp_total', threshold: 1000 },
    { id: 'badge-quiz-master', code: 'QUIZ_ACE', title: 'Accuracy Ace', desc: 'Score 80%+ in 3 quizzes or Play & Learn drills.', cat: 'mastery', bonus: 50, rule: 'high_score_sessions', threshold: 3 },
    { id: 'badge-chapter-finisher', code: 'CHAPTER_PRO', title: 'Chapter Finisher', desc: 'Complete a full textbook chapter mastery session.', cat: 'mastery', bonus: 60, rule: 'chapters_completed', threshold: 1 },
  ];
  for (const b of defaultBadges) {
    db.run(
      `INSERT OR IGNORE INTO badges (id, code, title, description, category, xp_bonus, rule_type, rule_threshold, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [b.id, b.code, b.title, b.desc, b.cat, b.bonus, b.rule, b.threshold]
    );
  }

  // Seed Daily Missions
  const defaultMissions = [
    { id: 'mission-activity', code: 'DAILY_ACTIVITY_1', title: 'Play 1 Learning Mode', desc: 'Finish any Play & Learn game, flashcards, or drill today.', type: 'activity', target: 1, xp: 25 },
    { id: 'mission-tiko', code: 'DAILY_TIKO_2', title: 'Ask TIKO 2 Questions', desc: 'Interact with TIKO in the AI Classroom twice today.', type: 'classroom_turn', target: 2, xp: 30 },
    { id: 'mission-quiz', code: 'DAILY_QUIZ_1', title: 'Complete a Quiz or Drill', desc: 'Submit a Quick Quiz, Exam Prep, or Chapter Quiz today.', type: 'quiz_or_exam', target: 1, xp: 35 },
    { id: 'mission-challenge', code: 'DAILY_BRAIN_1', title: 'Solve Daily Brain Challenge', desc: 'Answer today’s featured Daily Brain Challenge.', type: 'daily_challenge', target: 1, xp: 40 },
  ];
  for (const m of defaultMissions) {
    db.run(
      `INSERT OR IGNORE INTO daily_missions (id, mission_code, title, description, activity_type, target_count, xp_reward, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [m.id, m.code, m.title, m.desc, m.type, m.target, m.xp, now]
    );
  }

  // Seed Daily Brain Challenge (active curated default + dated challenge)
  const todayStr = now.slice(0, 10);
  const existingChallenges = queryAll(db, 'SELECT id FROM daily_challenges');
  if (existingChallenges.length === 0) {
    db.run(
      `INSERT INTO daily_challenges (id, challenge_date, title, subject, prompt, options_json, correct_answer, explanation, xp_reward, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 45, 1, ?)`,
      [
        'dc-starter-1',
        todayStr,
        'Equivalent Ratio & Gravity Puzzle',
        'Mathematics & Science',
        'If you cut one whole pizza into 8 equal slices and eat 6 slices, which simplified fraction represents what remains?',
        JSON.stringify(['1/4', '3/4', '1/8', '2/6']),
        '1/4',
        '8 - 6 = 2 slices remain out of 8 total slices. 2/8 simplifies to 1/4!',
        now,
      ]
    );
  }

  // Seed Progressive Learning Path
  const pathNodes = [
    { id: 'path-1', order: 1, subject: 'Foundation', title: 'Learn a New Topic', desc: 'Walk through core concept pillars step by step with TIKO.', mode: 'learn_topic', xp: 25 },
    { id: 'path-2', order: 2, subject: 'Active Recall', title: 'Flashcards Sprint', desc: 'Flip key terms and definitions until every concept sticks.', mode: 'flashcards', xp: 20 },
    { id: 'path-3', order: 3, subject: 'Concept Linking', title: 'Match the Answer', desc: 'Pair concepts, formulas, and examples accurately.', mode: 'match_answer', xp: 25 },
    { id: 'path-4', order: 4, subject: 'Precision', title: 'Fill in the Blanks', desc: 'Complete textbook statements with exact scientific & math terms.', mode: 'fill_blanks', xp: 25 },
    { id: 'path-5', order: 5, subject: 'Audio Mastery', title: 'Listen and Learn', desc: 'Hear TIKO’s bilingual spoken clue and select the true takeaway.', mode: 'listen_learn', xp: 30 },
    { id: 'path-6', order: 6, subject: 'Visual Memory', title: 'Memory Challenge', desc: 'Uncover matching concept cards in minimal flips.', mode: 'memory_challenge', xp: 30 },
    { id: 'path-7', order: 7, subject: 'Speed Check', title: 'Quick Quiz & Practice', desc: 'Test timing and reasoning with rapid-fire practice questions.', mode: 'quick_quiz', xp: 35 },
    { id: 'path-8', order: 8, subject: 'Exam Readiness', title: 'Chapter Revision & Exam Prep', desc: 'Complete high-yield revision notes and exam-style mixed problems.', mode: 'exam_prep', xp: 50 },
  ];
  for (const node of pathNodes) {
    db.run(
      `INSERT OR IGNORE INTO learning_paths (id, step_order, subject, title, description, activity_mode, xp_reward, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [node.id, node.order, node.subject, node.title, node.desc, node.mode, node.xp]
    );
  }

  // Seed Mini Games Config
  const miniGames = [
    { code: 'flashcards', title: 'Flashcards Flip', desc: 'Self-paced active recall deck generated from your textbook or subject.', mode: 'flashcards', xp: 20 },
    { code: 'match_answer', title: 'Match the Answer', desc: 'Connect terms on the left to their matching explanations on the right.', mode: 'match_answer', xp: 25 },
    { code: 'fill_blanks', title: 'Fill in the Blanks', desc: 'Type or choose the missing keyword inside key textbook sentences.', mode: 'fill_blanks', xp: 25 },
    { code: 'memory_challenge', title: 'Memory Pair Grid', desc: 'Flip cards to pair related concepts and train visual recall.', mode: 'memory_challenge', xp: 30 },
    { code: 'quick_quiz', title: 'Quick Quiz Blitz', desc: 'Timed 5-question sprint for fast confidence checks.', mode: 'quick_quiz', xp: 30 },
    { code: 'listen_learn', title: 'Listen & Learn Audio', desc: 'Listen to TIKO speak a bite-sized lesson and answer comprehension prompts.', mode: 'listen_learn', xp: 30 },
    { code: 'daily_brain', title: 'Daily Brain Challenge', desc: 'One high-yield puzzle each day to protect and grow your streak.', mode: 'daily_brain', xp: 45 },
  ];
  for (const mg of miniGames) {
    db.run(
      `INSERT OR IGNORE INTO mini_games_config (code, title, description, activity_mode, xp_reward, is_enabled)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [mg.code, mg.title, mg.desc, mg.mode, mg.xp]
    );
  }
}
