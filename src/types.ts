export type LanguageCode = 'en' | 'ml';

export type AppView =
  | 'home'
  | 'auth'
  | 'dashboard'
  | 'play-learn'
  | 'classroom'
  | 'pdfs'
  | 'videos'
  | 'quizzes'
  | 'pricing'
  | 'secure-admin';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'student' | 'admin';
  preferredLanguage: LanguageCode;
}

export interface PlanInfo {
  code: 'FREE' | 'PRO' | 'PRO_PLUS';
  name: string;
  price_inr: number;
  billing_label: string;
  max_pdfs: number;
  max_ai_messages_daily: number;
  max_quizzes_daily: number;
  max_videos: number;
  comedy_level: string;
  features: string[];
}

export interface DemoVideo {
  id: string;
  demo_code: string;
  title: string;
  subject: string;
  description: string;
  quality_note: string;
  video_url: string;
  thumbnail_url: string;
  subtitle_en_url: string;
  subtitle_ml_url: string;
}

export interface Course {
  id: string;
  title: string;
  subject: string;
  grade_level: string;
  description: string;
  thumbnail_url: string;
  is_published: number;
}

export interface Lesson {
  id: string;
  course_id: string;
  title: string;
  description: string;
  chapter_number: number;
  video_url: string;
  thumbnail_url: string;
  subtitle_en_url: string;
  subtitle_ml_url: string;
  duration_seconds: number;
  required_plan: 'FREE' | 'PRO' | 'PRO_PLUS';
  is_published: number;
}

export interface StudentReview {
  id: string;
  student_name: string;
  grade_level: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface UploadedPdf {
  id: string;
  original_filename: string;
  file_size_bytes: number;
  page_count: number;
  subject: string;
  is_scanned: number;
  extraction_status: string;
  created_at: string;
}

export interface PdfChapter {
  id: string;
  pdf_id: string;
  chapter_index: number;
  title: string;
  page_start: number;
  page_end: number;
  summary: string;
  extracted_text: string;
}

export type TopicVisualType =
  | 'fractions'
  | 'solar_system'
  | 'fractals'
  | 'solids'
  | 'geometry'
  | 'biology'
  | 'water_cycle'
  | 'atom'
  | 'circuit'
  | 'physics'
  | 'formula'
  | 'diagram'
  | 'summary';

export interface PdfVideoScene {
  sceneNumber: number;
  title: string;
  narration: string;
  subtitleText: string;
  boardBullets: string[];
  visualType: TopicVisualType;
  visualCaption?: string;
  visualLabels?: string[];
  pageRef: string;
  durationSec: number;
}

export interface PdfVideoScript {
  chapterId: string;
  title: string;
  language: LanguageCode;
  scenes: PdfVideoScene[];
}

export interface TikoTurn {
  spokenText: string;
  whiteboardTitle: string;
  whiteboardLines: string[];
  gesture: 'explaining' | 'pointing_board' | 'walking' | 'encouraging' | 'joking';
  expression: 'happy' | 'curious' | 'funny' | 'proud';
  followUpQuestion: string;
  citedPages: string[];
  uncertaintyNote: string;
  visualType?: TopicVisualType;
  visualCaption?: string;
  visualLabels?: string[];
}

export type ActivityMode =
  | 'balloon_pop'
  | 'learn_topic'
  | 'practice_questions'
  | 'quick_quiz'
  | 'flashcards'
  | 'match_answer'
  | 'fill_blanks'
  | 'memory_challenge'
  | 'listen_learn'
  | 'chapter_revision'
  | 'exam_prep'
  | 'daily_brain';

export interface GamificationBadge {
  id: string;
  code: string;
  title: string;
  description: string;
  category: string;
  xp_bonus: number;
  rule_type: string;
  rule_threshold: number;
  is_enabled: number;
  earned?: boolean;
  earned_at?: string | null;
}

export interface DailyMissionItem {
  id: string;
  mission_code: string;
  title: string;
  description: string;
  activity_type: string;
  target_count: number;
  xp_reward: number;
  progress_count: number;
  completed: boolean;
}

export interface LearningPathNode {
  id: string;
  step_order: number;
  subject: string;
  title: string;
  description: string;
  activity_mode: ActivityMode;
  xp_reward: number;
  completed: boolean;
  unlocked: boolean;
}

export interface MiniGameConfig {
  code: string;
  title: string;
  description: string;
  activity_mode: ActivityMode;
  xp_reward: number;
  is_enabled: number;
}

export interface DailyChallengeItem {
  id: string;
  challenge_date: string;
  title: string;
  subject: string;
  prompt: string;
  options: string[];
  xp_reward: number;
  attempted?: boolean;
  isCorrect?: boolean;
  explanation?: string;
}

export interface PlayLearnState {
  gamificationEnabled: boolean;
  xpTotal: number;
  levelNumber: number;
  levelTitle: string;
  nextLevelXp: number | null;
  currentLevelMinXp: number;
  currentStreak: number;
  longestStreak: number;
  weeklyGoalXp: number;
  weeklyXpEarned: number;
  leaderboardOptIn: boolean;
  anonymousLeaderboard: boolean;
  missions: DailyMissionItem[];
  badges: GamificationBadge[];
  learningPath: LearningPathNode[];
  miniGames: MiniGameConfig[];
  dailyChallenge: DailyChallengeItem | null;
  levels: Array<{ level_number: number; title: string; min_xp: number; reward_note: string }>;
  stats: {
    activitiesCompleted: number;
    chaptersCompleted: number;
    quizzesCompleted: number;
    averageAccuracy: number;
    recentXp: Array<{ id: string; source_type: string; xp_amount: number; created_at: string }>;
  };
}

export interface RewardDelta {
  xpAwarded: number;
  xpTotal: number;
  previousLevel: number;
  newLevel: number;
  leveledUp: boolean;
  levelTitle: string;
  currentStreak: number;
  unlockedBadges: Array<{ id: string; title: string; description: string; xp_bonus: number }>;
  completedMissions: string[];
}

export interface PublicBootstrap {
  demos: DemoVideo[];
  plans: PlanInfo[];
  courses: Course[];
  lessons: Lesson[];
  reviews: StudentReview[];
  settings: Record<string, string>;
  integrations: {
    geminiConfigured: boolean;
    paymentGateway: {
      provider: string;
      configured: boolean;
      mode: 'live_or_merchant_test' | 'test_sandbox';
      keyId: string | null;
    };
    database: {
      configured: boolean;
      storageMode: string;
    };
    avatarDriver: {
      active: string;
      externalConfigured: boolean;
    };
  };
}
