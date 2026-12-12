import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Award,
  CheckCircle2,
  Flame,
  Gamepad2,
  Headphones,
  Laugh,
  Lock,
  Music,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useTikoVoice } from '../hooks/useTikoVoice';
import { apiFetch } from '../lib/api';
import { playFunSound } from '../lib/funSounds';
import type {
  ActivityMode,
  LanguageCode,
  PlayLearnState,
  RewardDelta,
} from '../types';

interface PlayLearnViewProps {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  initialMode?: ActivityMode;
  initialTab?: 'path' | 'activities' | 'badges' | 'leaderboard';
  onOpenClassroom?: () => void;
  pdfVoiceDefault?: boolean;
  supportedVoiceLanguages?: LanguageCode[];
}

interface ChapterOption {
  id: string;
  pdf_id: string;
  chapter_index: number;
  title: string;
  page_start: number;
  page_end: number;
  summary: string;
  original_filename: string;
  subject: string;
}

interface ActivityDeck {
  mode: string;
  title: string;
  topicSummary: string;
  citedPages: string[];
  topicPillars: Array<{ heading: string; explanation: string; realWorldExample: string }>;
  flashcards: Array<{ front: string; back: string; pageRef: string }>;
  matchPairs: Array<{ id: string; left: string; right: string }>;
  blanks: Array<{ id: string; sentence: string; missingWord: string; choices: string[]; hint: string }>;
  questions: Array<{
    id: string;
    prompt: string;
    options: string[];
    correctAnswer: string;
    explanation: string;
    spokenClue?: string;
    pageRef: string;
  }>;
  memoryCards: Array<{ id: string; pairId: string; label: string }>;
  revisionHighlights: string[];
}

interface LeaderboardEntry {
  rank: number;
  displayName: string;
  gradeLevel: string;
  xpTotal: number;
  levelNumber: number;
  currentStreak: number;
  isCurrentUser: boolean;
}

type MascotMood = 'happy' | 'laugh' | 'cheer' | 'oops';

const TIKO_JOKES: Record<LanguageCode, string[]> = {
  en: [
    'Why was the math book so sad? Because it had way too many problems! Haha!',
    'What did zero say to eight? Nice belt, buddy! Ha ha ha!',
    'Why did the student eat his homework? Because the teacher told him it was a piece of cake!',
    'Why do elephants never use computers? Because they are scared of the mouse! Trumpets!',
    'What kind of tree fits right inside your school bag? A palm tree! Hehe!',
    'Why did the science teacher break up with the biology book? There was no chemistry!',
  ],
  ml: [
    'ഗണിത പുസ്തകം എന്തിനാ കരഞ്ഞത്? അതിൽ നിറയെ "പ്രോബ്ലംസ്" ഉള്ളതുകൊണ്ട്! ഹഹഹ!',
    'പൂജ്യം (0) എട്ടിനോട് (8) എന്താ പറഞ്ഞത്? "നല്ല ബെൽറ്റ് ആണല്ലോ മച്ചാനേ!" ഹഹ!',
    'ടിങ്കു എന്തിനാ ഹോംവർക്ക് കഴിച്ചത്? ടീച്ചർ പറഞ്ഞു ഇത് "ഒരു പീസ് കേക്ക്" പോലെ എളുപ്പമാണെന്ന്!',
    'ആനയ്ക്ക് എന്തിനാ കമ്പ്യൂട്ടർ പേടി? അതിന്റെ കൂടെ ഒരു "മൗസ്" (എലി) ഉള്ളതുകൊണ്ട്! പൊട്ടിച്ചിരി!',
    'ഒരു പുസ്തകം ഇലക്ട്രിക് ഷോക്ക് അടിച്ച പോലെ തിളങ്ങുന്നത് എപ്പോൾ? അതിൽ "കറന്റ് അഫയേഴ്സ്" പഠിക്കുമ്പോൾ!',
    'ചെമ്പൻ മാവ് എന്തിനാ സ്കൂളിൽ പോയത്? "മാങ്ങാ മാർക്ക്" അല്ല, നൂറിൽ നൂറ് മേടിക്കാൻ!',
  ],
};

const CORRECT_QUIPS: Record<LanguageCode, string[]> = {
  en: [
    'BOOM! Brain power unlocked! My elephant ears are clapping for you!',
    'Woohoo! Smarter than a rocket-powered mango! Keep rolling!',
    'Ding-ding-ding! You nailed it faster than I can munch a banana!',
    'Superstar move! Even Einstein would high-five your notebook right now!',
  ],
  ml: [
    'സൂപ്പർ! നിന്റെ ബുദ്ധി റോക്കറ്റ് പോലെ കുതിക്കുകയാണല്ലോ! തുമ്പിക്കൈ കൊണ്ട് ഒരു സല്യൂട്ട്!',
    'അടിപൊളി! പഴുത്ത മാങ്ങ വീഴും പോലെ ഉത്തരം കറക്റ്റായി വീണല്ലോ!',
    'വൗ! ടിങ്കു ആനയ്ക്ക് പോലും ഇത്ര സ്പീഡിൽ ഉത്തരം കിട്ടില്ല! പൊളിച്ചു!',
    'മിടുക്കൻ / മിടുക്കി! അടുത്ത ചോദ്യത്തിലേക്ക് തുള്ളിച്ചാടി പോകാം!',
  ],
};

const OOPS_QUIPS: Record<LanguageCode, string[]> = {
  en: [
    'Boing! Oopsie-daisy! Even bouncy elephants trip on bananas sometimes — try another one!',
    'Close, buddy! That answer slipped on a mango peel! Take another peek!',
    'Haha, almost! My trunk wiggled the wrong button too — give it another tap!',
  ],
  ml: [
    'അയ്യോടാ ബോയിംഗ്! കുഴപ്പമില്ല, ആനയ്ക്കും തുമ്പിക്കൈ ഒന്ന് തെന്നിപ്പോയി — വേറെ ഒന്ന് നോക്കൂ!',
    'ഏകദേശം അടുത്തെത്തി! ഉത്തരം മാങ്ങാ തൊലിയിൽ തെന്നിപ്പോയി, ഒരിക്കൽ കൂടി ശ്രമിക്കൂ!',
    'ഹഹ, സാരമില്ല കൂട്ടുകാരാ! തെറ്റുകൾ വരുന്നത് സൂപ്പർ ഹീറോകൾക്കും പതിവാണ് — അടുത്തത് തട്ടൂ!',
  ],
};

const WIN_QUIPS: Record<LanguageCode, string[]> = {
  en: [
    'VICTORY TRUMPET! You crushed the game and scooped up shiny XP!',
    'CHAMPION ALERT! That was pure fun + 100% brainy magic!',
  ],
  ml: [
    'വിജയഭേരി! കളി പൊളിച്ചടുക്കി, ഇഷ്ടം പോലെ XP പോക്കറ്റിലാക്കിയില്ലേ!',
    'ചാമ്പ്യൻ സ്റ്റാർ! ചിരിച്ചുകൊണ്ട് ഇത്രയും വലിയ നേട്ടം ഉണ്ടാക്കിയത് കലക്കി!',
  ],
};

const MEMORY_EMBLEMS = ['🐘', '🥭', '🚀', '🌟', '🎈', '🎯', '🦄', '🍉', '🎨', '🧩', '🐼', '⚡'];

const BALLOON_PALETTES = [
  { bg: 'bg-rose-500 hover:bg-rose-600 border-rose-700', string: 'bg-rose-400', shadow: 'shadow-rose-200' },
  { bg: 'bg-sky-500 hover:bg-sky-600 border-sky-700', string: 'bg-sky-400', shadow: 'shadow-sky-200' },
  { bg: 'bg-amber-500 hover:bg-amber-600 border-amber-700', string: 'bg-amber-400', shadow: 'shadow-amber-200' },
  { bg: 'bg-emerald-500 hover:bg-emerald-600 border-emerald-700', string: 'bg-emerald-400', shadow: 'shadow-emerald-200' },
];

const LEARNING_MODES: Array<{
  mode: ActivityMode;
  emoji: string;
  titleEn: string;
  titleMl: string;
  descEn: string;
  descMl: string;
  kind: 'learn' | 'practice' | 'game' | 'exam';
}> = [
  {
    mode: 'balloon_pop',
    emoji: '🎈',
    titleEn: 'Balloon Pop Arcade',
    titleMl: 'ബലൂൺ പൊട്ടിക്കൽ ഗെയിം',
    descEn: 'Pop the right bouncing balloon before Tiko giggles!',
    descMl: 'കുലുങ്ങുന്ന ശരി-ബലൂൺ തട്ടിപ്പൊട്ടിച്ച് പോയിന്റ് വാങ്ങാം!',
    kind: 'game',
  },
  {
    mode: 'memory_challenge',
    emoji: '🧩',
    titleEn: 'Memory Flip Party',
    titleMl: 'മെമ്മറി കാർഡ് കളി',
    descEn: 'Flip fun cards and pair matching brain buddies!',
    descMl: 'ചിത്രകാർഡുകൾ മറിച്ച് ജോഡികളെ കണ്ടെത്താം!',
    kind: 'game',
  },
  {
    mode: 'match_answer',
    emoji: '🎯',
    titleEn: 'Match the Buddies',
    titleMl: 'ജോഡി ചേർക്കൽ',
    descEn: 'Connect silly clues to their true partners!',
    descMl: 'ഇടത്തും വലത്തുമുള്ള ശരിയായ ജോഡികൾ ബന്ധിപ്പിക്കാം!',
    kind: 'game',
  },
  {
    mode: 'flashcards',
    emoji: '⚡',
    titleEn: 'Magic Flip Cards',
    titleMl: 'മാജിക് ഫ്ലിപ്പ് കാർഡുകൾ',
    descEn: 'Tap to flip and shout the answer out loud!',
    descMl: 'തട്ടി മറിച്ച് ഉത്തരങ്ങൾ വേഗം ഓർത്തെടുക്കാം!',
    kind: 'game',
  },
  {
    mode: 'quick_quiz',
    emoji: '🚀',
    titleEn: 'Rocket Speed Quiz',
    titleMl: 'റോക്കറ്റ് സ്പീഡ് ക്വിസ്',
    descEn: 'Beat the fun clock with lightning taps!',
    descMl: 'സമയവുമായി മത്സരിച്ച് വേഗത്തിൽ ഉത്തരങ്ങൾ നൽകാം!',
    kind: 'practice',
  },
  {
    mode: 'fill_blanks',
    emoji: '✏️',
    titleEn: 'Silly Story Blanks',
    titleMl: 'വിട്ട ഭാഗം പൂരിപ്പിക്കാം',
    descEn: 'Drop the missing magic word into fun sentences!',
    descMl: 'രസകരമായ വാക്യങ്ങളിലെ വിട്ടുപോയ വാക്ക് നിറയ്ക്കാം!',
    kind: 'practice',
  },
  {
    mode: 'listen_learn',
    emoji: '🎧',
    titleEn: 'Listen & Laugh',
    titleMl: 'കേട്ടു പഠിക്കാം',
    descEn: 'Hear Tiko tell funny voice clues!',
    descMl: 'ടീക്കോ ആന പറയുന്ന തമാശ സൂചനകൾ കേട്ട് ഉത്തരം പറയൂ!',
    kind: 'learn',
  },
  {
    mode: 'learn_topic',
    emoji: '🐘',
    titleEn: 'Story Time Topic',
    titleMl: 'കഥ പോലെ പഠിക്കാം',
    descEn: 'Giggle-filled stories & everyday examples!',
    descMl: 'ചിരിച്ചുകൊണ്ട് പുതിയ കാര്യങ്ങൾ കഥ പോലെ പഠിക്കാം!',
    kind: 'learn',
  },
  {
    mode: 'practice_questions',
    emoji: '🌟',
    titleEn: 'Star Practice Arena',
    titleMl: 'സ്റ്റാർ പ്രാക്ടീസ്',
    descEn: 'Chill practice with cheerful instant cheers!',
    descMl: 'ഓരോ ചോദ്യത്തിനും കൈയടിയോടെയുള്ള പ്രാക്ടീസ്!',
    kind: 'practice',
  },
  {
    mode: 'chapter_revision',
    emoji: '📚',
    titleEn: 'Super Recap',
    titleMl: 'സൂപ്പർ റിവിഷൻ',
    descEn: 'Quick golden bites for super memory!',
    descMl: 'പ്രധാന കാര്യങ്ങൾ വേഗം ഓർക്കാൻ കുറുക്കുവഴികൾ!',
    kind: 'exam',
  },
  {
    mode: 'exam_prep',
    emoji: '🏆',
    titleEn: 'Champion Boss Battle',
    titleMl: 'ചാമ്പ്യൻ ബോസ് ബാറ്റിൽ',
    descEn: 'Power-up drill to conquer every exam!',
    descMl: 'പരീക്ഷയെ ചിരിച്ചുകൊണ്ട് ജയിക്കാൻ സൂപ്പർ ട്രെയിനിംഗ്!',
    kind: 'exam',
  },
  {
    mode: 'daily_brain',
    emoji: '🧠',
    titleEn: 'Daily Brain Riddle',
    titleMl: 'ഇന്നത്തെ ബ്രെയിൻ കടങ്കഥ',
    descEn: 'One sneaky daily puzzle for extra XP!',
    descMl: 'എല്ലാ ദിവസവും ഒരു കുസൃതി ചോദ്യം!',
    kind: 'game',
  },
];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function PlayLearnView({
  language,
  onLanguageChange,
  initialMode,
  initialTab = 'activities',
  onOpenClassroom,
  pdfVoiceDefault = true,
  supportedVoiceLanguages = ['en', 'ml'],
}: PlayLearnViewProps) {
  const isMl = language === 'ml';

  const [state, setState] = useState<PlayLearnState | null>(null);
  const [chapters, setChapters] = useState<ChapterOption[]>([]);
  const [selectedChapterId, setSelectedChapterId] = useState<string>('');
  const [subjectInput, setSubjectInput] = useState(
    isMl ? 'ഗണിതവും ശാസ്ത്രവും (Fun Math & Science)' : 'Fun Math & Science'
  );
  const [tab, setTab] = useState<'path' | 'activities' | 'badges' | 'leaderboard'>(initialTab);
  const [activeMode, setActiveMode] = useState<ActivityMode>(initialMode || 'balloon_pop');
  const [activePathNodeId, setActivePathNodeId] = useState<string | undefined>(undefined);
  const [deck, setDeck] = useState<ActivityDeck | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [rewardBanner, setRewardBanner] = useState<RewardDelta | null>(null);

  // Fun Kids Playground State
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [jokeIdx, setJokeIdx] = useState(0);
  const [mascotMood, setMascotMood] = useState<MascotMood>('happy');
  const [mascotSpeech, setMascotSpeech] = useState<string>('');
  const [comboStreak, setComboStreak] = useState(0);

  // Balloon Pop Arcade State
  const [balloonIdx, setBalloonIdx] = useState(0);
  const [poppedCorrect, setPoppedCorrect] = useState(false);
  const [wrongBalloons, setWrongBalloons] = useState<string[]>([]);
  const [balloonFirstTryHits, setBalloonFirstTryHits] = useState(0);
  const [balloonFinished, setBalloonFinished] = useState(false);
  const balloonTimerRef = useRef<number | null>(null);

  // Interactive Mode States
  const [flashIdx, setFlashIdx] = useState(0);
  const [flashFlipped, setFlashFlipped] = useState(false);
  const [flashKnown, setFlashKnown] = useState(0);

  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [matchErrors, setMatchErrors] = useState(0);

  const [blankAnswers, setBlankAnswers] = useState<Record<string, string>>({});
  const [blankSubmitted, setBlankSubmitted] = useState(false);

  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [timerSec, setTimerSec] = useState(0);

  const [flippedMemIds, setFlippedMemIds] = useState<string[]>([]);
  const [solvedMemPairs, setSolvedMemPairs] = useState<string[]>([]);
  const [memMoves, setMemMoves] = useState(0);

  const [dailyOption, setDailyOption] = useState('');
  const [dailyFeedback, setDailyFeedback] = useState<{
    isCorrect: boolean;
    correctAnswer: string;
    explanation: string;
  } | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [goalInput, setGoalInput] = useState(250);

  const voice = useTikoVoice({
    language,
    defaultEnabled: pdfVoiceDefault,
    supportedLanguages: supportedVoiceLanguages,
  });

  const defaultWelcome = isMl
    ? 'ഹായ് കൂട്ടുകാരേ! ഞാൻ ടീക്കോ ആന! ഇന്ന് ബലൂൺ പൊട്ടിച്ചും തമാശ കേട്ടും കളിച്ചു പഠിക്കാം!'
    : 'Hey buddy! I am Tiko the Elephant! Let us pop balloons, giggle, and win shiny stars today!';

  useEffect(() => {
    setMascotSpeech(defaultWelcome);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  useEffect(() => {
    return () => {
      if (balloonTimerRef.current !== null) {
        window.clearTimeout(balloonTimerRef.current);
      }
    };
  }, []);

  function reactMascot(mood: MascotMood, text: string, soundKind?: 'pop' | 'correct' | 'oops' | 'flip' | 'win' | 'laugh') {
    setMascotMood(mood);
    setMascotSpeech(text);
    if (soundKind) {
      playFunSound(soundKind, sfxEnabled);
    }
  }

  function handleTellJoke() {
    const list = TIKO_JOKES[language];
    const nextJoke = list[jokeIdx % list.length];
    setJokeIdx((i) => i + 1);
    reactMascot('laugh', nextJoke, 'laugh');
    if (!voice.textOnlyMode && !voice.muted) {
      voice.speak(nextJoke, language);
    }
  }

  async function refreshState() {
    const res = await apiFetch<{ state: PlayLearnState; chapters: ChapterOption[] }>(
      '/api/play-learn/state'
    );
    setState(res.state);
    setGoalInput(res.state.weeklyGoalXp);
    setChapters(res.chapters);
    if (!selectedChapterId && res.chapters.length > 0) {
      setSelectedChapterId(res.chapters[0].id);
    }
  }

  async function refreshLeaderboard() {
    try {
      const res = await apiFetch<{ entries: LeaderboardEntry[] }>('/api/play-learn/leaderboard');
      setLeaderboard(res.entries);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    refreshState().catch((e) => setError(e instanceof Error ? e.message : 'Failed to load.'));
    refreshLeaderboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialMode) {
      setActiveMode(initialMode);
      setTab('activities');
    }
  }, [initialMode]);

  // Quick Quiz countdown timer
  useEffect(() => {
    if (!deck || activeMode !== 'quick_quiz' || quizSubmitted) return;
    const id = setInterval(() => setTimerSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [deck, activeMode, quizSubmitted]);

  const shuffledRightPairs = useMemo(() => {
    if (!deck) return [];
    return [...deck.matchPairs].sort((a, b) => a.right.localeCompare(b.right));
  }, [deck]);

  const shuffledMemoryCards = useMemo(() => {
    if (!deck) return [];
    return [...deck.memoryCards].sort((a, b) => a.label.localeCompare(b.label));
  }, [deck]);

  async function startActivity(mode: ActivityMode, pathNodeId?: string) {
    if (balloonTimerRef.current !== null) {
      window.clearTimeout(balloonTimerRef.current);
      balloonTimerRef.current = null;
    }

    setActiveMode(mode);
    setActivePathNodeId(pathNodeId);
    setTab('activities');
    setError('');
    setRewardBanner(null);
    setComboStreak(0);

    playFunSound('pop', sfxEnabled);

    if (mode === 'daily_brain') {
      setDeck(null);
      reactMascot(
        'happy',
        isMl ? 'ഇന്നത്തെ കുസൃതി കടങ്കഥ റെഡിയാണ്! ആലോചിച്ച് ഉത്തരം തട്ടൂ!' : 'Today’s sneaky brain riddle is waiting! Can you crack it?'
      );
      return;
    }

    setGenerating(true);
    setBalloonIdx(0);
    setPoppedCorrect(false);
    setWrongBalloons([]);
    setBalloonFirstTryHits(0);
    setBalloonFinished(false);

    setFlashIdx(0);
    setFlashFlipped(false);
    setFlashKnown(0);
    setSelectedLeftId(null);
    setMatchedIds([]);
    setMatchErrors(0);
    setBlankAnswers({});
    setBlankSubmitted(false);
    setQuizAnswers({});
    setQuizSubmitted(false);
    setTimerSec(0);
    setFlippedMemIds([]);
    setSolvedMemPairs([]);
    setMemMoves(0);

    reactMascot(
      'happy',
      isMl
        ? 'ടീക്കോ ആന നിനക്കായി സൂപ്പർ തമാശ ഗെയിം ഒരുക്കുകയാണേ...'
        : 'Tiko is packing funny clues and bouncy balloons for you...'
    );

    try {
      const res = await apiFetch<{ deck: ActivityDeck }>('/api/play-learn/activity/generate', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          language,
          subject: subjectInput,
          chapterId: selectedChapterId || undefined,
        }),
      });
      setDeck(res.deck);

      reactMascot(
        'cheer',
        mode === 'balloon_pop'
          ? isMl
            ? 'ബലൂൺ പൊട്ടിക്കൽ തുടങ്ങി! ശരിയായ ഉത്തരമുള്ള ബലൂണിൽ തട്ടൂ!'
            : 'Balloon Pop is LIVE! Tap the balloon with the right answer!'
          : res.deck.topicSummary || defaultWelcome
      );

      if (mode === 'listen_learn' && res.deck.questions[0]?.spokenClue) {
        voice.speak(res.deck.questions[0].spokenClue, language);
      } else if (mode === 'learn_topic' && res.deck.topicSummary && selectedChapterId && pdfVoiceDefault) {
        voice.speak(res.deck.topicSummary, language);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build activity.');
    } finally {
      setGenerating(false);
    }
  }

  async function submitActivityCompletion(score: number, total: number) {
    reactMascot('cheer', pickRandom(WIN_QUIPS[language]), 'win');
    try {
      const res = await apiFetch<{ reward: RewardDelta; state: PlayLearnState }>(
        '/api/play-learn/activity/complete',
        {
          method: 'POST',
          body: JSON.stringify({
            mode: activeMode,
            score,
            total,
            chapterId: selectedChapterId || undefined,
            pathNodeId: activePathNodeId,
          }),
        }
      );
      setState(res.state);
      setRewardBanner(res.reward);
      setActivePathNodeId(undefined);
      refreshLeaderboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save progress.');
    }
  }

  async function handleDailyChallengeSubmit() {
    if (!state?.dailyChallenge || !dailyOption) return;
    setError('');
    try {
      const res = await apiFetch<{
        isCorrect: boolean;
        correctAnswer: string;
        explanation: string;
        reward: RewardDelta;
        state: PlayLearnState;
      }>('/api/play-learn/daily-challenge/submit', {
        method: 'POST',
        body: JSON.stringify({
          challengeId: state.dailyChallenge.id,
          selectedOption: dailyOption,
        }),
      });
      setDailyFeedback({
        isCorrect: res.isCorrect,
        correctAnswer: res.correctAnswer,
        explanation: res.explanation,
      });
      setState(res.state);
      setRewardBanner(res.reward);
      reactMascot(
        res.isCorrect ? 'cheer' : 'oops',
        res.isCorrect ? pickRandom(CORRECT_QUIPS[language]) : pickRandom(OOPS_QUIPS[language]),
        res.isCorrect ? 'win' : 'oops'
      );
      refreshLeaderboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit challenge.');
    }
  }

  async function savePreferences(updates: {
    weeklyGoalXp?: number;
    leaderboardOptIn?: boolean;
    anonymousLeaderboard?: boolean;
  }) {
    const res = await apiFetch<{ state: PlayLearnState }>('/api/play-learn/preferences', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    setState(res.state);
    refreshLeaderboard();
  }

  function handleBalloonPick(opt: string) {
    if (!deck || balloonFinished || poppedCorrect) return;
    const currentQ = deck.questions[balloonIdx];
    if (!currentQ) return;

    if (opt === currentQ.correctAnswer) {
      const hitFirstTry = wrongBalloons.length === 0;
      const nextHits = hitFirstTry ? balloonFirstTryHits + 1 : balloonFirstTryHits;
      const nextCombo = comboStreak + 1;
      setBalloonFirstTryHits(nextHits);
      setComboStreak(nextCombo);
      setPoppedCorrect(true);

      playFunSound('pop', sfxEnabled);
      window.setTimeout(() => playFunSound('correct', sfxEnabled), 75);

      reactMascot(
        'cheer',
        nextCombo >= 2
          ? isMl
            ? `🔥 ${nextCombo}x കോംബോ! ${pickRandom(CORRECT_QUIPS.ml)}`
            : `🔥 ${nextCombo}x COMBO! ${pickRandom(CORRECT_QUIPS.en)}`
          : pickRandom(CORRECT_QUIPS[language])
      );

      balloonTimerRef.current = window.setTimeout(() => {
        if (balloonIdx + 1 < deck.questions.length) {
          setBalloonIdx((i) => i + 1);
          setPoppedCorrect(false);
          setWrongBalloons([]);
        } else {
          setBalloonFinished(true);
          submitActivityCompletion(Math.max(1, nextHits), deck.questions.length);
        }
      }, 900);
    } else {
      if (!wrongBalloons.includes(opt)) {
        setWrongBalloons((prev) => [...prev, opt]);
      }
      setComboStreak(0);
      reactMascot('oops', pickRandom(OOPS_QUIPS[language]), 'oops');
    }
  }

  function handleMemoryClick(cardId: string, pairId: string) {
    if (solvedMemPairs.includes(pairId) || flippedMemIds.includes(cardId) || flippedMemIds.length >= 2) {
      return;
    }
    playFunSound('flip', sfxEnabled);
    const next = [...flippedMemIds, cardId];
    setFlippedMemIds(next);

    if (next.length === 2 && deck) {
      setMemMoves((m) => m + 1);
      const c1 = deck.memoryCards.find((c) => c.id === next[0]);
      const c2 = deck.memoryCards.find((c) => c.id === next[1]);
      if (c1 && c2 && c1.pairId === c2.pairId) {
        const updatedSolved = [...solvedMemPairs, c1.pairId];
        const nextCombo = comboStreak + 1;
        setComboStreak(nextCombo);
        setSolvedMemPairs(updatedSolved);
        setFlippedMemIds([]);
        reactMascot('cheer', pickRandom(CORRECT_QUIPS[language]), 'correct');
        if (updatedSolved.length === deck.matchPairs.length) {
          const score = Math.max(1, deck.matchPairs.length - Math.max(0, memMoves - deck.matchPairs.length));
          submitActivityCompletion(score, deck.matchPairs.length);
        }
      } else {
        setComboStreak(0);
        reactMascot('oops', pickRandom(OOPS_QUIPS[language]), 'oops');
        setTimeout(() => setFlippedMemIds([]), 750);
      }
    }
  }

  if (!state) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-12 text-sm font-medium text-slate-600">
        {isMl ? 'ടീക്കോയുടെ കളിസ്ഥലം തുറക്കുന്നു...' : 'Opening Tiko’s Play & Learn Playground...'}
      </div>
    );
  }

  const levelSpan =
    state.nextLevelXp !== null
      ? Math.max(1, state.nextLevelXp - state.currentLevelMinXp)
      : 1;
  const levelPct =
    state.nextLevelXp !== null
      ? Math.min(100, Math.round(((state.xpTotal - state.currentLevelMinXp) / levelSpan) * 100))
      : 100;
  const weeklyPct = Math.min(100, Math.round((state.weeklyXpEarned / Math.max(1, state.weeklyGoalXp)) * 100));

  const activeModeInfo = LEARNING_MODES.find((m) => m.mode === activeMode);
  const currentBalloonQ = deck?.questions[balloonIdx];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Celebration Reward Banner with Bouncing Stars */}
      <AnimatePresence>
        {rewardBanner && rewardBanner.xpAwarded > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12 }}
            className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-gradient-to-r from-sky-600 via-blue-600 to-purple-600 px-6 py-4 text-white shadow-md"
          >
            <div className="flex items-center gap-4">
              <motion.div
                animate={{ rotate: [0, -12, 12, 0], scale: [1, 1.15, 1] }}
                transition={{ duration: 0.9, repeat: 2 }}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-2xl text-slate-950 shadow-sm"
              >
                🎉
              </motion.div>
              <div>
                <p className="font-display text-lg font-bold">
                  +{rewardBanner.xpAwarded} XP {isMl ? 'ലഭിച്ചു!' : 'Woohoo!'} {' '}
                  {rewardBanner.leveledUp
                    ? `${isMl ? 'പുതിയ ലെവൽ' : 'Level Up'} → Lv ${rewardBanner.newLevel} (${rewardBanner.levelTitle})!`
                    : ''}
                </p>
                <p className="text-xs text-sky-100">
                  {isMl ? 'ആകെ XP' : 'Total XP'}: {rewardBanner.xpTotal} · {isMl ? 'സ്ട്രീക്ക്' : 'Streak'}:{' '}
                  {rewardBanner.currentStreak}d
                  {rewardBanner.completedMissions.length > 0
                    ? ` · ${isMl ? 'മിഷൻ' : 'Mission'}: ${rewardBanner.completedMissions.join(', ')}`
                    : ''}
                  {rewardBanner.unlockedBadges.length > 0
                    ? ` · ${isMl ? 'പുതിയ ബാഡ്ജ്' : 'New Badge'}: ${rewardBanner.unlockedBadges.map((b) => b.title).join(', ')}`
                    : ''}
                </p>
              </div>
            </div>
            <button
              onClick={() => setRewardBanner(null)}
              className="min-h-[44px] rounded-xl border border-white/40 bg-white/10 px-4 py-2 text-xs font-bold hover:bg-white/20"
            >
              {isMl ? 'ശരി!' : 'Yay, Got It!'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tiko the Elephant's Funny Kids Playground Studio Hero */}
      <div className="mb-6 grid gap-5 rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-amber-50/70 p-5 shadow-sm lg:grid-cols-12 lg:items-center sm:p-6">
        <div className="flex flex-col items-center gap-4 sm:flex-row lg:col-span-7">
          <motion.div
            key={mascotMood}
            animate={
              mascotMood === 'laugh' || mascotMood === 'cheer'
                ? { y: [0, -8, 0], rotate: [0, -2, 2, 0] }
                : mascotMood === 'oops'
                  ? { x: [0, -5, 5, -3, 0] }
                  : { y: [0, -4, 0] }
            }
            transition={{ duration: mascotMood === 'happy' ? 2.8 : 0.7, repeat: mascotMood === 'happy' ? Infinity : 1 }}
            className="shrink-0"
          >
            <img
              src="/assets/aistudio/image_4dd9b68c.png"
              alt="Tiko the Elephant Teacher"
              className="h-28 w-28 object-contain mix-blend-multiply sm:h-32 sm:w-32"
            />
          </motion.div>

          <div className="flex-1 text-center sm:text-left">
            <p className="text-xs font-bold tracking-wide text-sky-700">
              {isMl ? 'ടീക്കോ ആനയുടെ തമാശ ക്ലാസ്സ് റൂം · PLAY & LEARN' : 'TIKO’S FUNNY PLAYGROUND · LEARN WITH GIGGLES'}
            </p>
            <motion.div
              key={mascotSpeech}
              initial={{ opacity: 0.6, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-2 rounded-2xl border border-sky-200 bg-white px-4 py-3 text-sm font-semibold leading-relaxed text-slate-900 shadow-xs"
            >
              “{mascotSpeech}”
            </motion.div>
            <div className="mt-3 flex flex-wrap justify-center gap-2.5 sm:justify-start">
              <button
                onClick={() => startActivity('balloon_pop')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition-transform hover:scale-[1.02] hover:bg-sky-700"
              >
                <span>🎈</span>
                <span>{isMl ? 'ബലൂൺ പൊട്ടിക്കൽ കളിക്കാം!' : 'Play Balloon Pop Now!'}</span>
              </button>
              <button
                onClick={handleTellJoke}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-100 px-4 py-2 text-xs font-bold text-amber-950 transition-transform hover:scale-[1.02] hover:bg-amber-200"
              >
                <Laugh className="h-4 w-4 text-amber-700" />
                <span>{isMl ? 'ഒരു തമാശ കേൾക്കാം!' : 'Tell a Funny Joke!'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Kid-Friendly XP & Star Stats */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-display text-lg font-bold text-slate-950">
                Lv {state.levelNumber} · {state.levelTitle}
              </p>
              <p className="font-mono-num text-xs font-semibold text-sky-700">
                ⭐ {state.xpTotal} XP {state.nextLevelXp !== null ? `· ${state.nextLevelXp - state.xpTotal} XP to next rank` : '· Max Rank!'}
              </p>
            </div>
            {comboStreak >= 2 && (
              <span className="font-display text-sm font-bold text-orange-600">
                🔥 {comboStreak}x Combo
              </span>
            )}
          </div>

          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200/80">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${levelPct}%` }}
              className="h-full rounded-full bg-gradient-to-r from-sky-500 via-blue-600 to-purple-600"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-orange-200 bg-white p-3">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Flame className="h-3.5 w-3.5 text-orange-500" />
                <span>{isMl ? 'സ്ട്രീക്ക്' : 'Streak'}</span>
              </div>
              <p className="font-mono-num mt-0.5 text-lg font-bold text-slate-950">{state.currentStreak}d</p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-white p-3">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Target className="h-3.5 w-3.5 text-sky-600" />
                <span>{isMl ? 'ലക്ഷ്യം' : 'Weekly'}</span>
              </div>
              <p className="font-mono-num mt-0.5 text-lg font-bold text-slate-950">
                {weeklyPct}%
              </p>
            </div>
            <div className="rounded-xl border border-purple-200 bg-white p-3">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Trophy className="h-3.5 w-3.5 text-purple-600" />
                <span>{isMl ? 'കളികൾ' : 'Games'}</span>
              </div>
              <p className="font-mono-num mt-0.5 text-lg font-bold text-slate-950">
                {state.stats.activitiesCompleted}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Topic Picker + Sound & Language Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="font-bold text-slate-700">
            {isMl ? 'പാഠം തിരഞ്ഞെടുക്കൂ:' : 'Topic / Chapter:'}
            <select
              value={selectedChapterId}
              onChange={(e) => setSelectedChapterId(e.target.value)}
              className="ml-2 min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
            >
              <option value="">
                {isMl ? `രസകരമായ പൊതു വിഷയം (${subjectInput})` : `Fun General Mode (${subjectInput})`}
              </option>
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.original_filename} · Ch {ch.chapter_index}: {ch.title}
                </option>
              ))}
            </select>
          </label>
          {!selectedChapterId && (
            <input
              type="text"
              value={subjectInput}
              onChange={(e) => setSubjectInput(e.target.value)}
              placeholder={isMl ? 'വിഷയം ടൈപ്പ് ചെയ്യൂ...' : 'Animals, Space, Math...'}
              className="min-h-[40px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => {
                playFunSound('flip', sfxEnabled);
                onLanguageChange('en');
              }}
              className={`min-h-[36px] rounded-lg px-3 py-1 font-bold ${
                language === 'en' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
              }`}
            >
              English
            </button>
            <button
              onClick={() => {
                playFunSound('flip', sfxEnabled);
                onLanguageChange('ml');
              }}
              className={`min-h-[36px] rounded-lg px-3 py-1 font-bold ${
                language === 'ml' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600'
              }`}
            >
              മലയാളം
            </button>
          </div>

          <button
            onClick={() => {
              const next = !sfxEnabled;
              setSfxEnabled(next);
              if (next) playFunSound('pop', true);
            }}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 font-bold ${
              sfxEnabled ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-300 text-slate-600'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            <span>{sfxEnabled ? (isMl ? 'ശബ്ദം: ഓൺ' : 'SFX On') : isMl ? 'ശബ്ദം: ഓഫ്' : 'SFX Off'}</span>
          </button>

          <button
            onClick={() => voice.setTextOnlyMode(!voice.textOnlyMode)}
            className={`min-h-[40px] rounded-xl border px-3 py-1.5 font-bold ${
              voice.textOnlyMode ? 'border-purple-400 bg-purple-50 text-purple-900' : 'border-slate-300 text-slate-700'
            }`}
          >
            {voice.textOnlyMode ? (isMl ? 'വായന മാത്രം' : 'Text-Only') : isMl ? 'AI ശബ്ദം ഓൺ' : 'AI Voice On'}
          </button>

          <button
            onClick={() => voice.setMuted(!voice.muted)}
            className="min-h-[40px] rounded-xl border border-slate-300 px-2.5 text-slate-700 hover:bg-slate-50"
            title={voice.muted ? 'Unmute Voice' : 'Mute Voice'}
          >
            {voice.muted ? <VolumeX className="h-4 w-4 text-red-600" /> : <Volume2 className="h-4 w-4 text-sky-600" />}
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="mb-6 flex w-fit flex-wrap gap-1.5 rounded-2xl bg-slate-100 p-1.5">
        {[
          { id: 'activities', label: isMl ? '🎮 12 രസകരമായ കളികൾ' : '🎮 12 Fun Games & Modes' },
          { id: 'path', label: isMl ? '🗺️ യാത്രയും മിഷനും' : '🗺️ Adventure Path & Missions' },
          { id: 'badges', label: isMl ? '🏅 ബാഡ്ജുകൾ' : '🏅 Badges & Stars' },
          { id: 'leaderboard', label: isMl ? '🏆 ടോപ്പ് സ്കോർ' : '🏆 Friends Board' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => {
              playFunSound('flip', sfxEnabled);
              setTab(t.id as typeof tab);
            }}
            className={`min-h-[40px] rounded-xl px-4 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* TAB 1: 12 FUN GAMES & ACTIVITIES */}
      {tab === 'activities' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <aside className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-4 h-fit">
            <h2 className="font-display px-2 text-base font-bold text-slate-950">
              {isMl ? 'ഇഷ്ടമുള്ള കളി തിരഞ്ഞെടുക്കൂ!' : 'Pick Any Fun Game!'}
            </h2>
            <p className="px-2 pb-2 text-xs text-slate-500">
              {isMl ? 'ഓരോ കളിയിലും തമാശയും സമ്മാനവും കാത്തിരിക്കുന്നു.' : 'Every tap brings laughs, cheers, and XP stars.'}
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {LEARNING_MODES.map((m) => {
                const active = activeMode === m.mode;
                return (
                  <button
                    key={m.mode}
                    onClick={() => startActivity(m.mode)}
                    className={`flex min-h-[54px] w-full items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-sky-600 bg-sky-50 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-sky-50/40'
                    }`}
                  >
                    <span className="text-2xl shrink-0">{m.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-slate-950">
                        {isMl ? m.titleMl : m.titleEn}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                        {isMl ? m.descMl : m.descEn}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="space-y-4 lg:col-span-8">
            {generating && (
              <div className="rounded-2xl border border-sky-200 bg-white p-10 text-center">
                <motion.div
                  animate={{ y: [0, -10, 0], rotate: [0, 8, -8, 0] }}
                  transition={{ duration: 0.9, repeat: Infinity }}
                  className="mx-auto text-5xl"
                >
                  🎈
                </motion.div>
                <p className="font-display mt-4 text-base font-bold text-slate-900">
                  {isMl
                    ? `ടീക്കോ ആന ${activeModeInfo?.titleMl} ഒരുക്കുകയാണേ...`
                    : `Tiko is blowing up balloons for ${activeModeInfo?.titleEn}...`}
                </p>
              </div>
            )}

            {/* DAILY BRAIN CHALLENGE MODE */}
            {!generating && activeMode === 'daily_brain' && state.dailyChallenge && (
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex items-center justify-between text-xs font-bold text-purple-700">
                  <span>🧠 {state.dailyChallenge.subject}</span>
                  <span className="font-mono-num text-sky-700">+{state.dailyChallenge.xp_reward} XP</span>
                </div>
                <h2 className="font-display mt-2 text-xl font-bold text-slate-950">
                  {state.dailyChallenge.title}
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-800">{state.dailyChallenge.prompt}</p>

                {state.dailyChallenge.attempted || dailyFeedback ? (
                  <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs text-slate-800">
                    <p className="font-bold text-sky-900">
                      {dailyFeedback?.isCorrect || state.dailyChallenge.isCorrect
                        ? isMl
                          ? '🎉 സൂപ്പർ! ഇന്നത്തെ കടങ്കഥ ശരിയാക്കി!'
                          : '🎉 Nailed it! You solved today’s Daily Riddle!'
                        : isMl
                          ? 'ഇന്നത്തെ ഉത്തരം രേഖപ്പെടുത്തി!'
                          : 'Daily Riddle Completed'}
                    </p>
                    <p className="mt-1">{dailyFeedback?.explanation || state.dailyChallenge.explanation}</p>
                  </div>
                ) : (
                  <div className="mt-5 space-y-2.5">
                    {state.dailyChallenge.options.map((opt) => (
                      <button
                        key={opt}
                        onClick={() => {
                          playFunSound('flip', sfxEnabled);
                          setDailyOption(opt);
                        }}
                        className={`min-h-[48px] w-full rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors ${
                          dailyOption === opt
                            ? 'border-sky-600 bg-sky-50 font-bold text-sky-950'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                    <button
                      onClick={handleDailyChallengeSubmit}
                      disabled={!dailyOption}
                      className="mt-3 min-h-[48px] rounded-xl bg-sky-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      {isMl ? 'ഉത്തരം ഉറപ്പിക്കാം!' : 'Lock My Funny Answer!'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* PROMPT TO GENERATE WHEN NO DECK YET */}
            {!generating && activeMode !== 'daily_brain' && !deck && (
              <div className="rounded-2xl border border-sky-200 bg-white p-10 text-center">
                <div className="mx-auto text-5xl">{activeModeInfo?.emoji || '🎈'}</div>
                <h3 className="font-display mt-3 text-xl font-bold text-slate-950">
                  {isMl ? activeModeInfo?.titleMl : activeModeInfo?.titleEn}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
                  {isMl ? activeModeInfo?.descMl : activeModeInfo?.descEn}
                </p>
                <button
                  onClick={() => startActivity(activeMode, activePathNodeId)}
                  className="mt-5 min-h-[48px] rounded-xl bg-sky-600 px-7 py-3 text-sm font-bold text-white shadow-xs hover:bg-sky-700"
                >
                  {isMl ? 'കളി തുടങ്ങാം! 🚀' : 'Start Playing Now! 🚀'}
                </button>
              </div>
            )}

            {/* ACTIVE GENERATED DECK */}
            {!generating && deck && activeMode !== 'daily_brain' && (
              <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-xs font-bold text-purple-700">
                      {activeModeInfo?.emoji} {isMl ? activeModeInfo?.titleMl : activeModeInfo?.titleEn}
                    </p>
                    <h2 className="font-display mt-1 text-xl font-bold text-slate-950">{deck.title}</h2>
                    <p className="mt-1 text-xs text-slate-600">{deck.topicSummary}</p>
                    {deck.citedPages.length > 0 && (
                      <p className="mt-1 text-[11px] font-semibold text-sky-700">
                        📖 {deck.citedPages.join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => voice.speak(deck.topicSummary, language)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-sky-600" />
                      {isMl ? 'കേൾക്കാം' : 'Hear Intro'}
                    </button>
                    {voice.isSpeaking && (
                      <button
                        onClick={voice.togglePauseResume}
                        className="min-h-[40px] rounded-xl border border-slate-300 p-2 text-slate-700"
                      >
                        {voice.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                      </button>
                    )}
                    <button
                      onClick={() => startActivity(activeMode, activePathNodeId)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-1.5 text-xs font-bold text-sky-900 hover:bg-sky-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {isMl ? 'പുതിയ കളി' : 'Fresh Round'}
                    </button>
                  </div>
                </div>

                {/* NEW ARCADE MODE: BALLOON POP */}
                {activeMode === 'balloon_pop' && deck.questions.length > 0 && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 px-4 py-2.5 text-xs font-bold text-sky-950">
                      <span>
                        🎈 {isMl ? `ബലൂൺ റൗണ്ട് ${balloonIdx + 1} / ${deck.questions.length}` : `Round ${balloonIdx + 1} of ${deck.questions.length}`}
                      </span>
                      <span className="font-mono-num text-emerald-700">
                        ⭐ {isMl ? 'ആദ്യ തവണ ശരി' : 'First-Try Pops'}: {balloonFirstTryHits}
                      </span>
                    </div>

                    {balloonFinished ? (
                      <motion.div
                        initial={{ scale: 0.94, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="rounded-2xl border border-emerald-300 bg-emerald-50 p-8 text-center"
                      >
                        <div className="text-5xl">🏆🎈🎉</div>
                        <h3 className="font-display mt-3 text-xl font-bold text-emerald-950">
                          {isMl ? 'എല്ലാ ബലൂണുകളും പൊട്ടിച്ചു!' : 'You Popped Every Question!'}
                        </h3>
                        <p className="mt-1 text-sm font-medium text-emerald-800">
                          {isMl
                            ? `${deck.questions.length} ചോദ്യങ്ങളിൽ ${balloonFirstTryHits} എണ്ണം ഒറ്റയടിക്ക് ശരിയാക്കി!`
                            : `First-try accuracy: ${balloonFirstTryHits} out of ${deck.questions.length}!`}
                        </p>
                        <button
                          onClick={() => startActivity('balloon_pop', activePathNodeId)}
                          className="mt-5 min-h-[48px] rounded-xl bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          {isMl ? 'വീണ്ടും കളിക്കാം 🎈' : 'Play Another Round! 🎈'}
                        </button>
                      </motion.div>
                    ) : currentBalloonQ ? (
                      <div className="space-y-5">
                        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-center">
                          <p className="font-display text-lg font-bold text-slate-950 sm:text-xl">
                            {currentBalloonQ.prompt}
                          </p>
                          {currentBalloonQ.spokenClue && (
                            <button
                              onClick={() => voice.speak(currentBalloonQ.spokenClue || currentBalloonQ.prompt, language)}
                              className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 hover:underline"
                            >
                              <Headphones className="h-3.5 w-3.5" />
                              {isMl ? 'ടീക്കോയുടെ സൂചന കേൾക്കാം' : 'Hear Tiko’s Funny Clue'}
                            </button>
                          )}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          {currentBalloonQ.options.map((opt, idx) => {
                            const palette = BALLOON_PALETTES[idx % BALLOON_PALETTES.length];
                            const isWrong = wrongBalloons.includes(opt);
                            const isPoppedWin = poppedCorrect && opt === currentBalloonQ.correctAnswer;

                            return (
                              <div key={opt} className="flex flex-col items-center">
                                <motion.button
                                  type="button"
                                  disabled={poppedCorrect}
                                  onClick={() => handleBalloonPick(opt)}
                                  animate={
                                    isPoppedWin
                                      ? { scale: [1, 1.25, 0], opacity: [1, 1, 0] }
                                      : isWrong
                                        ? { x: [0, -8, 8, -5, 5, 0], opacity: 0.55 }
                                        : { y: [0, idx % 2 === 0 ? -7 : -5, 0] }
                                  }
                                  transition={
                                    isPoppedWin
                                      ? { duration: 0.45 }
                                      : isWrong
                                        ? { duration: 0.35 }
                                        : { duration: 2.2 + idx * 0.25, repeat: Infinity, ease: 'easeInOut' }
                                  }
                                  className={`flex min-h-[76px] w-full items-center justify-center rounded-full border-b-4 px-5 py-4 text-center text-sm font-bold text-white shadow-md transition-colors ${
                                    isWrong
                                      ? 'border-slate-400 bg-slate-400 line-through'
                                      : `${palette.bg} ${palette.shadow}`
                                  }`}
                                >
                                  <span>{isPoppedWin ? '💥 POP!' : `🎈 ${opt}`}</span>
                                </motion.button>
                                <div className={`h-4 w-0.5 ${isWrong ? 'bg-slate-300' : palette.string}`} />
                              </div>
                            );
                          })}
                        </div>

                        {poppedCorrect && (
                          <motion.div
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-center text-xs font-bold text-emerald-900"
                          >
                            ✨ {currentBalloonQ.explanation}
                          </motion.div>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}

                {/* LEARN A NEW TOPIC */}
                {activeMode === 'learn_topic' && (
                  <div className="space-y-4">
                    {deck.topicPillars.map((p, idx) => (
                      <div key={idx} className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-display text-base font-bold text-slate-950">
                            🌟 0{idx + 1}. {p.heading}
                          </h3>
                          <button
                            onClick={() => voice.speak(`${p.heading}. ${p.explanation} Example: ${p.realWorldExample}`, language)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-white px-3 py-1 text-xs font-bold text-sky-700 hover:bg-sky-50"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                            {isMl ? 'ഉറക്കെ വായിക്കൂ' : 'Explain Aloud'}
                          </button>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-700">{p.explanation}</p>
                        <p className="mt-2 rounded-xl bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700">
                          <strong className="text-sky-800">{isMl ? 'തമാശ ഉദാഹരണം:' : 'Fun Example:'}</strong> {p.realWorldExample}
                        </p>
                      </div>
                    ))}
                    <button
                      onClick={() => submitActivityCompletion(deck.topicPillars.length, deck.topicPillars.length)}
                      className="min-h-[48px] rounded-xl bg-sky-600 px-6 py-3 text-xs font-bold text-white hover:bg-sky-700"
                    >
                      {isMl ? 'പഠിച്ചു കഴിഞ്ഞു! സ്റ്റാർ തരൂ 🌟' : 'Topic Mastered! Claim My XP 🌟'}
                    </button>
                  </div>
                )}

                {/* CHAPTER REVISION */}
                {activeMode === 'chapter_revision' && (
                  <div className="space-y-4">
                    <ul className="space-y-2.5">
                      {deck.revisionHighlights.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm text-slate-900">
                          <span className="font-mono-num text-xs font-bold text-purple-700">⭐ 0{idx + 1}</span>
                          <span className="flex-1">{item}</span>
                          <button
                            onClick={() => voice.speak(item, language)}
                            className="text-sky-600 hover:text-sky-800"
                          >
                            <Volume2 className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button
                      onClick={() =>
                        submitActivityCompletion(
                          deck.revisionHighlights.length,
                          Math.max(1, deck.revisionHighlights.length)
                        )
                      }
                      className="min-h-[48px] rounded-xl bg-purple-700 px-6 py-3 text-xs font-bold text-white hover:bg-purple-800"
                    >
                      {isMl ? 'റിവിഷൻ പൂർത്തിയായി! ബോണസ് തരൂ 🏆' : 'Complete Super Recap & Claim Bonus 🏆'}
                    </button>
                  </div>
                )}

                {/* FLASHCARDS */}
                {activeMode === 'flashcards' && deck.flashcards.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                      <span>⚡ {isMl ? `കാർഡ് ${flashIdx + 1} / ${deck.flashcards.length}` : `Card ${flashIdx + 1} of ${deck.flashcards.length}`}</span>
                      <span className="font-mono-num text-emerald-700">
                        {isMl ? 'ശരിയാക്കിയവ' : 'Mastered'}: {flashKnown}
                      </span>
                    </div>
                    <motion.button
                      key={`${flashIdx}-${flashFlipped ? 'back' : 'front'}`}
                      initial={{ opacity: 0.75, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      onClick={() => {
                        playFunSound('flip', sfxEnabled);
                        setFlashFlipped((f) => !f);
                      }}
                      className={`flex min-h-[210px] w-full flex-col items-center justify-center rounded-2xl border-2 p-6 text-center transition-colors ${
                        flashFlipped
                          ? 'border-emerald-400 bg-emerald-50/70'
                          : 'border-sky-300 bg-sky-50/60 hover:bg-sky-50'
                      }`}
                    >
                      <span className="text-xs font-bold uppercase tracking-wide text-purple-700">
                        {flashFlipped
                          ? isMl
                            ? '🎉 ഉത്തരം ഇതാ!'
                            : '🎉 Answer Reveal!'
                          : isMl
                            ? '🤔 ചോദ്യം (മറിക്കാൻ തട്ടൂ!)'
                            : '🤔 Prompt (Tap to Flip!)'}
                      </span>
                      <p className="font-display mt-3 text-xl font-bold text-slate-950">
                        {flashFlipped ? deck.flashcards[flashIdx].back : deck.flashcards[flashIdx].front}
                      </p>
                      {deck.flashcards[flashIdx].pageRef && (
                        <span className="mt-3 text-xs font-medium text-slate-500">
                          📖 {deck.flashcards[flashIdx].pageRef}
                        </span>
                      )}
                    </motion.button>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        onClick={() =>
                          voice.speak(
                            flashFlipped ? deck.flashcards[flashIdx].back : deck.flashcards[flashIdx].front,
                            language
                          )
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-800"
                      >
                        <Volume2 className="h-4 w-4 text-sky-600" />
                        {isMl ? 'ഉറക്കെ വായിക്കൂ' : 'Read Card'}
                      </button>
                      <button
                        onClick={() => {
                          const nextKnown = flashKnown + 1;
                          setFlashKnown(nextKnown);
                          reactMascot('cheer', pickRandom(CORRECT_QUIPS[language]), 'correct');
                          if (flashIdx + 1 < deck.flashcards.length) {
                            setFlashIdx((i) => i + 1);
                            setFlashFlipped(false);
                          } else {
                            submitActivityCompletion(nextKnown, deck.flashcards.length);
                          }
                        }}
                        className="min-h-[44px] rounded-xl bg-sky-600 px-5 py-2 text-xs font-bold text-white hover:bg-sky-700"
                      >
                        {flashIdx + 1 < deck.flashcards.length
                          ? isMl
                            ? 'കിട്ടി! അടുത്ത കാർഡ് →'
                            : 'Got It! Next Card →'
                          : isMl
                            ? 'എല്ലാം കഴിഞ്ഞു! സ്റ്റാർ വാങ്ങാം 🎉'
                            : 'Finish Deck & Win XP 🎉'}
                      </button>
                    </div>
                  </div>
                )}

                {/* MATCH THE ANSWER */}
                {activeMode === 'match_answer' && (
                  <div className="space-y-4">
                    <p className="text-xs font-semibold text-slate-700">
                      🎯{' '}
                      {isMl
                        ? `ഇടതുവശത്തെ ഒരു കാർഡ് തട്ടിയിട്ട്, വലതുവശത്തെ ശരിയായ കൂട്ടുകാരനെ തട്ടൂ! (${matchedIds.length}/${deck.matchPairs.length} ജോഡി)`
                        : `Tap a buddy on the left, then tap its matching partner on the right (${matchedIds.length}/${deck.matchPairs.length} matched).`}
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2.5">
                        {deck.matchPairs.map((pair) => {
                          const done = matchedIds.includes(pair.id);
                          const selected = selectedLeftId === pair.id;
                          return (
                            <button
                              key={pair.id}
                              disabled={done}
                              onClick={() => {
                                playFunSound('flip', sfxEnabled);
                                setSelectedLeftId(pair.id);
                              }}
                              className={`min-h-[52px] w-full rounded-xl border p-3.5 text-left text-xs font-bold transition-all ${
                                done
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                  : selected
                                    ? 'border-sky-600 bg-sky-50 text-sky-950 scale-[1.01]'
                                    : 'border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {done ? '✅ ' : selected ? '👉 ' : ''}
                              {pair.left}
                            </button>
                          );
                        })}
                      </div>
                      <div className="space-y-2.5">
                        {shuffledRightPairs.map((pair) => {
                          const done = matchedIds.includes(pair.id);
                          return (
                            <button
                              key={pair.id}
                              disabled={done || !selectedLeftId}
                              onClick={() => {
                                if (!selectedLeftId) return;
                                if (selectedLeftId === pair.id) {
                                  const nextMatched = [...matchedIds, pair.id];
                                  setMatchedIds(nextMatched);
                                  setSelectedLeftId(null);
                                  reactMascot('cheer', pickRandom(CORRECT_QUIPS[language]), 'correct');
                                  if (nextMatched.length === deck.matchPairs.length) {
                                    const score = Math.max(1, deck.matchPairs.length - matchErrors);
                                    submitActivityCompletion(score, deck.matchPairs.length);
                                  }
                                } else {
                                  setMatchErrors((e) => e + 1);
                                  setSelectedLeftId(null);
                                  reactMascot('oops', pickRandom(OOPS_QUIPS[language]), 'oops');
                                }
                              }}
                              className={`min-h-[52px] w-full rounded-xl border p-3.5 text-left text-xs font-semibold transition-all ${
                                done
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 hover:border-sky-300 hover:bg-sky-50/40'
                              }`}
                            >
                              {done ? '🎉 ' : ''}
                              {pair.right}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* FILL IN THE BLANKS */}
                {activeMode === 'fill_blanks' && (
                  <div className="space-y-4">
                    {deck.blanks.map((b, idx) => {
                      const picked = blankAnswers[b.id] || '';
                      const correct = picked.trim().toLowerCase() === b.missingWord.trim().toLowerCase();
                      return (
                        <div key={b.id} className="rounded-2xl border border-slate-200 p-4">
                          <p className="text-sm font-bold text-slate-950">
                            {idx + 1}. {b.sentence}
                          </p>
                          <p className="mt-1 text-xs font-medium text-amber-700">
                            💡 {isMl ? 'സൂചന' : 'Clue'}: {b.hint}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {b.choices.map((ch) => (
                              <button
                                key={ch}
                                disabled={blankSubmitted}
                                onClick={() => {
                                  playFunSound('pop', sfxEnabled);
                                  setBlankAnswers((prev) => ({ ...prev, [b.id]: ch }));
                                }}
                                className={`min-h-[44px] rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
                                  picked === ch
                                    ? 'border-sky-600 bg-sky-600 text-white'
                                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                                }`}
                              >
                                {ch}
                              </button>
                            ))}
                          </div>
                          {blankSubmitted && (
                            <p className={`mt-2 text-xs font-bold ${correct ? 'text-emerald-700' : 'text-red-600'}`}>
                              {correct
                                ? isMl
                                  ? '🎉 കറക്റ്റ്! സൂപ്പർ!'
                                  : '🎉 Spot on!'
                                : `${isMl ? 'ശരിയുത്തരം' : 'Answer'}: ${b.missingWord}`}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {!blankSubmitted && (
                      <button
                        onClick={() => {
                          setBlankSubmitted(true);
                          const score = deck.blanks.filter(
                            (b) => (blankAnswers[b.id] || '').trim().toLowerCase() === b.missingWord.trim().toLowerCase()
                          ).length;
                          submitActivityCompletion(score, Math.max(1, deck.blanks.length));
                        }}
                        className="min-h-[48px] rounded-xl bg-sky-600 px-6 py-3 text-xs font-bold text-white hover:bg-sky-700"
                      >
                        {isMl ? 'ഉത്തരങ്ങൾ നോക്കി XP വാങ്ങാം! 🚀' : 'Check Stories & Claim XP! 🚀'}
                      </button>
                    )}
                  </div>
                )}

                {/* MEMORY CHALLENGE */}
                {activeMode === 'memory_challenge' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>
                        🧩 {isMl ? 'ജോഡികൾ' : 'Pairs Found'}: {solvedMemPairs.length}/{deck.matchPairs.length}
                      </span>
                      <span className="font-mono-num">
                        {isMl ? 'നീക്കങ്ങൾ' : 'Moves'}: {memMoves}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {shuffledMemoryCards.map((card, idx) => {
                        const revealed = flippedMemIds.includes(card.id) || solvedMemPairs.includes(card.pairId);
                        const solved = solvedMemPairs.includes(card.pairId);
                        const emblem = MEMORY_EMBLEMS[idx % MEMORY_EMBLEMS.length];
                        return (
                          <motion.button
                            key={card.id}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => handleMemoryClick(card.id, card.pairId)}
                            className={`flex min-h-[110px] flex-col items-center justify-center rounded-2xl border-2 p-3 text-center text-xs font-bold transition-colors ${
                              solved
                                ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                                : revealed
                                  ? 'border-sky-500 bg-sky-50 text-slate-950'
                                  : 'border-indigo-700 bg-indigo-900 text-amber-200 hover:bg-indigo-800'
                            }`}
                          >
                            {revealed ? (
                              <span>{card.label}</span>
                            ) : (
                              <>
                                <span className="text-2xl">{emblem}</span>
                                <span className="mt-1 text-[11px] font-bold">
                                  {isMl ? 'തുറക്കൂ' : 'FLIP!'}
                                </span>
                              </>
                            )}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* PRACTICE QUESTIONS, QUICK QUIZ, LISTEN & LEARN, EXAM PREP */}
                {(activeMode === 'practice_questions' ||
                  activeMode === 'quick_quiz' ||
                  activeMode === 'listen_learn' ||
                  activeMode === 'exam_prep') && (
                  <div className="space-y-4">
                    {activeMode === 'quick_quiz' && (
                      <div className="flex items-center justify-between rounded-xl bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-950">
                        <span>⏱️ {isMl ? 'റോക്കറ്റ് ടൈമർ' : 'Rocket Speed Timer'}</span>
                        <span className="font-mono-num text-sm text-sky-700">{timerSec}s</span>
                      </div>
                    )}

                    {deck.questions.map((q, idx) => {
                      const picked = quizAnswers[q.id] || '';
                      const isCorrect = picked === q.correctAnswer;
                      return (
                        <div key={q.id} className="rounded-2xl border border-slate-200 p-4">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-bold text-slate-950">
                              Q{idx + 1}. {q.prompt}
                            </p>
                            {(activeMode === 'listen_learn' || q.spokenClue) && (
                              <button
                                onClick={() => voice.speak(q.spokenClue || q.prompt, language)}
                                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-800"
                              >
                                <Headphones className="h-3.5 w-3.5" />
                                {isMl ? 'സൂചന കേൾക്കൂ' : 'Hear Clue'}
                              </button>
                            )}
                          </div>
                          {q.pageRef && (
                            <p className="mt-1 text-[11px] font-medium text-slate-500">📖 {q.pageRef}</p>
                          )}

                          <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt) => (
                              <button
                                key={opt}
                                disabled={quizSubmitted}
                                onClick={() => {
                                  playFunSound('pop', sfxEnabled);
                                  setQuizAnswers((prev) => ({ ...prev, [q.id]: opt }));
                                }}
                                className={`min-h-[48px] w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                                  picked === opt
                                    ? 'border-sky-600 bg-sky-50 font-bold text-sky-950'
                                    : 'border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>

                          {quizSubmitted && (
                            <div
                              className={`mt-3 rounded-xl p-3 text-xs ${
                                isCorrect ? 'bg-emerald-50 text-emerald-950' : 'bg-amber-50 text-amber-950'
                              }`}
                            >
                              <p className="font-bold">
                                {isCorrect
                                  ? isMl
                                    ? '🎉 പൊളിച്ചു! ശരിയുത്തരം!'
                                    : '🎉 Awesome! Correct!'
                                  : `${isMl ? 'ശരിയുത്തരം' : 'Right Answer'}: ${q.correctAnswer}`}
                              </p>
                              <p className="mt-1">{q.explanation}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {!quizSubmitted && (
                      <button
                        onClick={() => {
                          setQuizSubmitted(true);
                          const score = deck.questions.filter(
                            (q) => (quizAnswers[q.id] || '') === q.correctAnswer
                          ).length;
                          submitActivityCompletion(score, Math.max(1, deck.questions.length));
                        }}
                        className="min-h-[48px] rounded-xl bg-sky-600 px-6 py-3 text-xs font-bold text-white hover:bg-sky-700"
                      >
                        {isMl ? 'ഉത്തരങ്ങൾ സമർപ്പിച്ച് XP വാങ്ങൂ! 🏆' : 'Finish & Claim XP! 🏆'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: LEARNING PATH & DAILY MISSIONS */}
      {tab === 'path' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-950">
                  {isMl ? 'ടീക്കോയുടെ സാഹസിക യാത്ര 🗺️' : 'Tiko’s Adventure Learning Path 🗺️'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isMl
                    ? 'ഓരോ സ്റ്റെപ്പും കളിച്ച് അടുത്ത രഹസ്യ സ്റ്റേജ് തുറക്കൂ!'
                    : 'Clear each fun island step-by-step to unlock cooler adventures!'}
                </p>
              </div>
              {onOpenClassroom && (
                <button
                  onClick={onOpenClassroom}
                  className="text-xs font-bold text-sky-700 hover:underline"
                >
                  {isMl ? 'വോയ്‌സ് ക്ലാസ്സിലേക്ക് പോകാം →' : 'Open Voice Classroom →'}
                </button>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {state.learningPath.map((node) => (
                <div
                  key={node.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                    node.completed
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : node.unlocked
                        ? 'border-sky-200 bg-white'
                        : 'border-slate-200 bg-slate-50 opacity-75'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono-num font-bold text-sky-700">
                        Step 0{node.step_order} · {node.subject}
                      </span>
                      <span className="font-mono-num font-bold text-purple-700">+{node.xp_reward} XP</span>
                    </div>
                    <h3 className="font-display mt-1.5 text-sm font-bold text-slate-950">{node.title}</h3>
                    <p className="mt-1 text-xs text-slate-600">{node.description}</p>
                  </div>

                  <div className="mt-4">
                    {node.completed ? (
                      <button
                        onClick={() => startActivity(node.activity_mode, node.id)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isMl ? 'വീണ്ടും കളിക്കാം' : 'Completed · Replay'}
                      </button>
                    ) : node.unlocked ? (
                      <button
                        onClick={() => startActivity(node.activity_mode, node.id)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {isMl ? 'കളി തുടങ്ങാം!' : 'Play Step'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                        <Lock className="h-3.5 w-3.5" />
                        {isMl ? `സ്റ്റെപ്പ് 0${node.step_order - 1} തീർത്താൽ തുറക്കും` : `Finish Step 0${node.step_order - 1} to unlock`}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-6 lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-display text-base font-bold text-slate-950">
                🎯 {isMl ? 'ഇന്നത്തെ മിഷനുകൾ' : 'Daily Fun Missions'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {isMl ? 'എല്ലാ ദിവസവും പുതിയ ടാർഗറ്റുകൾ!' : 'Fresh targets every single day!'}
              </p>
              <div className="mt-4 space-y-3">
                {state.missions.map((m) => {
                  const pct = Math.min(100, Math.round((m.progress_count / Math.max(1, m.target_count)) * 100));
                  return (
                    <div key={m.id} className="rounded-xl border border-slate-200 p-3">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-900">{m.title}</span>
                        <span className="font-mono-num text-sky-700">+{m.xp_reward} XP</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{m.description}</p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                        <div className="mr-3 h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full ${m.completed ? 'bg-emerald-600' : 'bg-sky-600'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono-num font-bold">
                          {Math.min(m.progress_count, m.target_count)}/{m.target_count}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {state.dailyChallenge && (
              <div className="rounded-2xl border border-purple-200 bg-white p-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-purple-700">
                    🧠 {isMl ? 'ഇന്നത്തെ കടങ്കഥ' : 'Daily Brain Riddle'}
                  </span>
                  <span className="font-mono-num font-bold text-sky-700">
                    +{state.dailyChallenge.xp_reward} XP
                  </span>
                </div>
                <h3 className="font-display mt-1.5 text-sm font-bold text-slate-950">
                  {state.dailyChallenge.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-700">{state.dailyChallenge.prompt}</p>
                <button
                  onClick={() => startActivity('daily_brain')}
                  className="mt-4 min-h-[44px] w-full rounded-xl bg-purple-700 py-2 text-xs font-bold text-white hover:bg-purple-800"
                >
                  {state.dailyChallenge.attempted
                    ? isMl
                      ? 'ഉത്തരം കാണാം'
                      : 'View Today’s Solution'
                    : isMl
                      ? 'കടങ്കഥ സോൾവ് ചെയ്യാം!'
                      : 'Solve Daily Riddle!'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BADGES, ACHIEVEMENTS & WEEKLY GOAL */}
      {tab === 'badges' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-purple-700" />
                <h2 className="font-display text-lg font-bold text-slate-950">
                  {isMl ? 'എന്റെ സ്റ്റാർ ബാഡ്ജുകൾ 🏅' : 'My Trophy Badges & Stars 🏅'}
                </h2>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {state.badges.map((b) => (
                  <div
                    key={b.id}
                    className={`rounded-2xl border p-4 ${
                      b.earned ? 'border-sky-300 bg-sky-50/50' : 'border-slate-200 bg-slate-50/60 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-950">
                        {b.earned ? '🌟 ' : '🔒 '}
                        {b.title}
                      </span>
                      <span className={`font-mono-num font-bold ${b.earned ? 'text-emerald-700' : 'text-slate-500'}`}>
                        {b.earned ? (isMl ? 'കിട്ടി!' : 'Unlocked') : `+${b.xp_bonus} XP`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{b.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold text-slate-950">
                {isMl ? 'സമീപകാല XP ചരിത്രം' : 'Recent XP Stars & Stats'}
              </h2>
              <div className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-slate-500">{isMl ? 'പാഠങ്ങൾ' : 'Chapters'}</p>
                  <p className="font-mono-num mt-1 text-xl font-bold text-slate-950">
                    {state.stats.chaptersCompleted}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-slate-500">{isMl ? 'ക്വിസുകൾ' : 'Quizzes'}</p>
                  <p className="font-mono-num mt-1 text-xl font-bold text-slate-950">
                    {state.stats.quizzesCompleted}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-slate-500">{isMl ? 'കളിച്ച കളികൾ' : 'Games Played'}</p>
                  <p className="font-mono-num mt-1 text-xl font-bold text-slate-950">
                    {state.stats.activitiesCompleted}
                  </p>
                </div>
              </div>

              <div className="mt-4 divide-y divide-slate-100 text-xs">
                {state.stats.recentXp.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between py-2.5">
                    <span className="font-medium capitalize text-slate-800">
                      {tx.source_type.replace('_', ' ')}
                    </span>
                    <span className="font-mono-num font-bold text-sky-700">+{tx.xp_amount} XP</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold text-slate-950">
                {isMl ? 'ആഴ്ചയിലെ ലക്ഷ്യം 🎯' : 'Weekly Star Goal 🎯'}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {isMl ? 'എല്ലാ ആഴ്ചയും നേടേണ്ട XP ലക്ഷ്യം സെറ്റ് ചെയ്യൂ.' : 'Set how many XP stars you want to win each week!'}
              </p>
              <div className="mt-4 flex items-center gap-2">
                <input
                  type="number"
                  min={50}
                  max={2500}
                  step={25}
                  value={goalInput}
                  onChange={(e) => setGoalInput(Number(e.target.value))}
                  className="min-h-[44px] w-28 rounded-xl border border-slate-300 px-3 py-2 font-mono-num text-xs"
                />
                <button
                  onClick={() => savePreferences({ weeklyGoalXp: goalInput })}
                  className="min-h-[44px] rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700"
                >
                  {isMl ? 'സേവ് ചെയ്യൂ' : 'Save Goal'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold text-slate-950">
                {isMl ? 'ലെവലുകൾ' : 'Playground Ranks'}
              </h2>
              <div className="mt-3 space-y-2 text-xs">
                {state.levels.map((lvl) => (
                  <div
                    key={lvl.level_number}
                    className={`flex items-center justify-between rounded-xl px-3 py-2 ${
                      lvl.level_number === state.levelNumber
                        ? 'bg-sky-50 font-bold text-sky-900'
                        : 'text-slate-600'
                    }`}
                  >
                    <span>
                      Lv {lvl.level_number} · {lvl.title}
                    </span>
                    <span className="font-mono-num">{lvl.min_xp} XP</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FRIENDS LEADERBOARD */}
      {tab === 'leaderboard' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="h-fit rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-sky-600" />
              <h2 className="font-display text-base font-bold text-slate-950">
                {isMl ? 'സ്വകാര്യത നിയന്ത്രണം' : 'Friends Board Privacy'}
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {isMl
                ? 'ലീഡർബോർഡിൽ വരുന്നത് 100% നിങ്ങളുടെ ഇഷ്ടമാണ്. വേണമെങ്കിൽ രഹസ്യ പേര് ഉപയോഗിക്കാം.'
                : 'Joining the friends scoreboard is 100% optional, and you can play under a secret nickname!'}
            </p>
            <div className="mt-4 space-y-3 text-xs">
              <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                <span className="font-bold text-slate-800">
                  {isMl ? 'ഫ്രണ്ട്സ് ബോർഡിൽ ചേരൂ' : 'Join Optional Friends Board'}
                </span>
                <input
                  type="checkbox"
                  checked={state.leaderboardOptIn}
                  onChange={(e) => savePreferences({ leaderboardOptIn: e.target.checked })}
                  className="h-4 w-4 accent-sky-600"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                <span className="font-bold text-slate-800">
                  {isMl ? 'രഹസ്യ സ്റ്റുഡന്റ് പേര് ഉപയോഗിക്കൂ' : 'Use Secret Nickname'}
                </span>
                <input
                  type="checkbox"
                  checked={state.anonymousLeaderboard}
                  onChange={(e) => savePreferences({ anonymousLeaderboard: e.target.checked })}
                  className="h-4 w-4 accent-purple-700"
                />
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
            <h2 className="font-display text-base font-bold text-slate-950">
              🏆 {isMl ? 'മിടുക്കരായ കൂട്ടുകാർ' : 'Happy Learners Board'}
            </h2>
            {leaderboard.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                {isMl
                  ? 'ഇതുവരെ ആരും ഫ്രണ്ട്സ് ബോർഡിൽ ചേർന്നിട്ടില്ല. ഇടതുവശത്തെ ബട്ടൺ ഓൺ ആക്കി ഒന്നാമനാകൂ!'
                  : 'Nobody has hopped onto the board yet. Flip the switch on the left to be #1!'}
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-100 text-xs">
                {leaderboard.map((entry) => (
                  <div
                    key={`${entry.rank}-${entry.displayName}`}
                    className={`flex items-center justify-between py-3 ${
                      entry.isCurrentUser ? 'font-bold text-sky-800' : 'text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono-num w-6 text-slate-500">#{entry.rank}</span>
                      <span>
                        {entry.displayName} {entry.isCurrentUser ? (isMl ? '(നീ)' : '(You)') : ''}
                      </span>
                      <span className="text-[11px] text-slate-500">· {entry.gradeLevel}</span>
                    </div>
                    <div className="flex items-center gap-4 font-mono-num">
                      <span>Lv {entry.levelNumber}</span>
                      <span>{entry.currentStreak}d 🔥</span>
                      <span className="font-bold text-sky-700">{entry.xpTotal} XP</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
