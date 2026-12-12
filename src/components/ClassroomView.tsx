import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTikoVoice, type TikoVoiceName } from '../hooks/useTikoVoice';
import { apiFetch } from '../lib/api';
import type { LanguageCode, PdfChapter, RewardDelta, TikoTurn, TopicVisualType, UploadedPdf } from '../types';
import { PdfVideoPlayer } from './PdfVideoPlayer';
import { ThreeSceneStage } from './ThreeSceneStage';
import { TikoAvatar } from './TikoAvatar';
import { TopicIllustrationCard } from './TopicIllustrationCard';

interface ClassroomViewProps {
  studentName: string;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  selectedChapter: PdfChapter | null;
  onSelectChapter: (ch: PdfChapter | null) => void;
  onGoToPdfs: () => void;
  onLaunchQuizFromChapter: (chapter: PdfChapter) => void;
  initialStageMode?: '2d' | '3d' | 'video';
  pdfVoiceDefault?: boolean;
  supportedVoiceLanguages?: LanguageCode[];
}

interface ChatMessage {
  role: 'student' | 'tiko';
  text: string;
  whiteboardTitle?: string;
  notes?: string[];
  visualType?: TopicVisualType;
  visualCaption?: string;
  visualLabels?: string[];
  citedPages?: string[];
  uncertaintyNote?: string;
  followUpQuestion?: string;
}

function buildIntroTurn(
  language: LanguageCode,
  studentName: string,
  chapter: PdfChapter | null
): TikoTurn {
  if (language === 'ml') {
    if (chapter) {
      return {
        spokenText: `നമസ്കാരം ${studentName}! ഇന്ന് നമ്മൾ "${chapter.title}" (പേജുകൾ ${chapter.page_start}–${chapter.page_end}) രസകരമായി പഠിക്കാം. "ആഴത്തിൽ പഠിപ്പിക്കുക" അല്ലെങ്കിൽ "PDF വീഡിയോ ക്ലാസ്സ്" ക്ലിക്ക് ചെയ്യൂ!`,
        whiteboardTitle: chapter.title,
        whiteboardLines: [
          `പേജുകൾ ${chapter.page_start}–${chapter.page_end}`,
          'താഴെയുള്ള "ആഴത്തിൽ പഠിപ്പിക്കുക" അമർത്തൂ.',
          'കുറിപ്പുകളും ചിത്രങ്ങളും ഇവിടെ കാണാം.',
        ],
        gesture: 'pointing_board',
        expression: 'happy',
        followUpQuestion: '',
        citedPages: [`പേജുകൾ ${chapter.page_start}-${chapter.page_end}`],
        uncertaintyNote: '',
        visualType: 'diagram',
        visualCaption: `${chapter.title} · പാഠചിത്രം`,
        visualLabels: [`പേജുകൾ ${chapter.page_start}-${chapter.page_end}`, 'പ്രധാന ആശയം', 'ഉദാഹരണം'],
      };
    }
    return {
      spokenText: `നമസ്കാരം ${studentName}! സുവോറ മലയാളം AI ക്ലാസ്സ്മുറിയിലേക്ക് സ്വാഗതം. ഇടതുവശത്ത് നിന്ന് ഒരു പാഠഭാഗം തിരഞ്ഞെടുക്കുകയോ നിങ്ങളുടെ സംശയം ചോദിക്കുകയോ ചെയ്യൂ.`,
      whiteboardTitle: 'സുവോറ സ്മാർട്ട് ക്ലാസ്സ്മുറി',
      whiteboardLines: [
        'പാഠപുസ്തക കുറിപ്പുകൾ മലയാളത്തിൽ',
        'വിഷയത്തിന്റെ വ്യക്തമായ ചിത്രങ്ങൾ',
        'തമാശയും കഥകളും ചേർന്ന പഠനം',
      ],
      gesture: 'pointing_board',
      expression: 'happy',
      followUpQuestion: '',
      citedPages: [],
      uncertaintyNote: '',
      visualType: 'diagram',
      visualCaption: 'പാഠഭാഗ ആശയ ചിത്രം',
      visualLabels: ['കുറിപ്പുകൾ', 'ചിത്രം', 'ഉദാഹരണം'],
    };
  }

  if (chapter) {
    return {
      spokenText: `Hello ${studentName}! Today we are learning ${chapter.title}, pages ${chapter.page_start} to ${chapter.page_end}. Click Teach Chapter Deeply or Play PDF Video to start!`,
      whiteboardTitle: chapter.title,
      whiteboardLines: [
        `Pages ${chapter.page_start}–${chapter.page_end}`,
        'Key study notes appear here cleanly',
        'Topic picture updates as TIKO points',
      ],
      gesture: 'pointing_board',
      expression: 'happy',
      followUpQuestion: '',
      citedPages: [`Pages ${chapter.page_start}-${chapter.page_end}`],
      uncertaintyNote: '',
      visualType: 'diagram',
      visualCaption: `${chapter.title} · Topic Picture`,
      visualLabels: [`Pages ${chapter.page_start}-${chapter.page_end}`, 'Key Idea', 'Example'],
    };
  }

  return {
    spokenText: 'Welcome to the ZUVORA AI Classroom! Pick a chapter or ask any question to begin.',
    whiteboardTitle: 'ZUVORA AI Classroom',
    whiteboardLines: [
      'Short key study notes on the board',
      'Clear topic pictures for each idea',
      'Natural voice in English & Malayalam',
    ],
    gesture: 'pointing_board',
    expression: 'happy',
    followUpQuestion: '',
    citedPages: [],
    uncertaintyNote: '',
    visualType: 'diagram',
    visualCaption: 'Interactive Concept Visual',
    visualLabels: ['Key Notes', 'Visual Picture', 'Examples'],
  };
}

export function ClassroomView({
  studentName,
  language,
  onLanguageChange,
  selectedChapter,
  onSelectChapter,
  onGoToPdfs,
  onLaunchQuizFromChapter,
  initialStageMode = '2d',
  pdfVoiceDefault = true,
  supportedVoiceLanguages = ['en', 'ml'],
}: ClassroomViewProps) {
  const isMl = language === 'ml';
  const [pdfs, setPdfs] = useState<UploadedPdf[]>([]);
  const [chapters, setChapters] = useState<PdfChapter[]>([]);
  const [selectedPdfId, setSelectedPdfId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [classroomMode, setClassroomMode] = useState<'2d' | '3d' | 'video'>(initialStageMode);
  const [usageInfo, setUsageInfo] = useState<{ used: number; max: number } | null>(null);
  const [lastReward, setLastReward] = useState<RewardDelta | null>(null);
  const [lastTurn, setLastTurn] = useState<TikoTurn>(() =>
    buildIntroTurn(language, studentName, selectedChapter)
  );

  const voice = useTikoVoice({
    language,
    defaultEnabled: pdfVoiceDefault,
    supportedLanguages: supportedVoiceLanguages,
  });

  const inputRef = useRef<HTMLInputElement | null>(null);
  const selectedChapterRef = useRef(selectedChapter);
  selectedChapterRef.current = selectedChapter;

  useEffect(() => {
    apiFetch<{ pdfs: UploadedPdf[] }>('/api/pdfs')
      .then((res) => {
        setPdfs(res.pdfs);
        const curCh = selectedChapterRef.current;
        if (curCh) {
          setSelectedPdfId(curCh.pdf_id);
        } else if (res.pdfs.length > 0) {
          setSelectedPdfId(res.pdfs[0].id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedPdfId) {
      setChapters([]);
      return;
    }
    apiFetch<{ chapters: PdfChapter[] }>(`/api/pdfs/${selectedPdfId}/chapters`)
      .then((res) => {
        setChapters(res.chapters);
        if (
          res.chapters.length > 0 &&
          (!selectedChapterRef.current || selectedChapterRef.current.pdf_id !== selectedPdfId)
        ) {
          onSelectChapter(res.chapters[0]);
        }
      })
      .catch(() => {});
  }, [selectedPdfId, onSelectChapter]);

  useEffect(() => {
    setClassroomMode(initialStageMode);
  }, [initialStageMode]);

  // Keep intro whiteboard synced to language/chapter before student starts chatting
  useEffect(() => {
    if (messages.length === 0) {
      setLastTurn(buildIntroTurn(language, studentName, selectedChapter));
    }
  }, [selectedChapter, studentName, language, messages.length]);

  async function sendToTiko(
    text: string,
    actionMode: 'explain' | 'ask' | 'repeat' | 'joke' | 'answer_check' = 'explain'
  ) {
    if (!text.trim() || loading) return;
    setError('');
    setLoading(true);
    setLastReward(null);

    const nextHistory: ChatMessage[] = [...messages, { role: 'student', text: text.trim() }];
    setMessages(nextHistory);
    setInput('');

    try {
      const res = await apiFetch<{
        reply: TikoTurn;
        reward?: RewardDelta;
        usage: { aiMessagesToday: number; maxAiMessagesDaily: number };
      }>('/api/classroom/teach', {
        method: 'POST',
        body: JSON.stringify({
          message: text.trim(),
          language,
          chapterId: selectedChapter?.id,
          actionMode,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      setLastTurn(res.reply);
      if (res.reward) setLastReward(res.reward);
      setUsageInfo({
        used: res.usage.aiMessagesToday,
        max: res.usage.maxAiMessagesDaily,
      });

      const tikoMsg: ChatMessage = {
        role: 'tiko',
        text: res.reply.spokenText,
        whiteboardTitle: res.reply.whiteboardTitle,
        notes: res.reply.whiteboardLines,
        visualType: res.reply.visualType,
        visualCaption: res.reply.visualCaption,
        visualLabels: res.reply.visualLabels,
        citedPages: res.reply.citedPages,
        uncertaintyNote: res.reply.uncertaintyNote,
        followUpQuestion: res.reply.followUpQuestion,
      };
      setMessages((prev) => [...prev, tikoMsg]);

      const fullSpoken = res.reply.followUpQuestion
        ? `${res.reply.spokenText} ${res.reply.followUpQuestion}`
        : res.reply.spokenText;
      voice.speak(fullSpoken, language);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isMl
            ? 'ടിക്കോയ്ക്ക് ഇപ്പോൾ മറുപടി നൽകാൻ കഴിഞ്ഞില്ല.'
            : 'TIKO could not respond right now.'
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendToTiko(input, 'ask');
  }

  const chapterProgressPct =
    chapters.length > 0 && selectedChapter
      ? Math.round((selectedChapter.chapter_index / chapters.length) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Modern Classroom Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline gap-3">
          <div>
            <p className="text-xs font-medium text-sky-700">
              {isMl ? 'ആധുനിക മലയാളം സ്മാർട്ട് ക്ലാസ്സ്മുറി' : 'Modern AI Smart Classroom'}
            </p>
            <h1 className="font-display text-xl font-bold text-slate-950 sm:text-2xl">
              {isMl ? `ടിക്കോ അധ്യാപകനോടൊപ്പം · ${studentName}` : `Classroom with TIKO · ${studentName}`}
            </h1>
          </div>
          {usageInfo && (
            <span className="font-mono-num text-xs text-slate-500">
              · {usageInfo.used}/{usageInfo.max}{' '}
              {isMl ? 'ഇന്നത്തെ ക്ലാസ്സുകൾ' : 'lessons today'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1">
            <button
              onClick={() => onLanguageChange('en')}
              className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                language === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              onClick={() => onLanguageChange('ml')}
              className={`min-h-[38px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                language === 'ml' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              മലയാളം
            </button>
          </div>

          <button
            onClick={() => voice.setTextOnlyMode(!voice.textOnlyMode)}
            className={`min-h-[42px] rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              voice.textOnlyMode
                ? 'border-slate-400 bg-slate-100 text-slate-800'
                : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
            }`}
          >
            {voice.textOnlyMode
              ? isMl
                ? 'വായന മാത്രം'
                : 'Text-Only Mode'
              : isMl
                ? 'മലയാളം ശബ്ദം സജീവം'
                : 'Teacher Voice Active'}
          </button>
        </div>
      </div>

      {/* Dedicated Teacher Voice Dock */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => voice.speak(lastTurn.spokenText, language)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0"
          >
            <Volume2 className="h-3.5 w-3.5" />
            {isMl ? 'അധ്യാപകനെ കേൾക്കൂ' : 'Hear Teacher'}
          </button>

          <button
            onClick={voice.togglePauseResume}
            disabled={!voice.isSpeaking && !voice.paused}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {voice.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {voice.paused
              ? isMl
                ? 'തുടരുക'
                : 'Resume'
              : isMl
                ? 'നിർത്തുക'
                : 'Pause'}
          </button>

          <button
            onClick={voice.replay}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isMl ? 'വീണ്ടും' : 'Replay'}
          </button>

          <button
            onClick={() => voice.setMuted(!voice.muted)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {voice.muted ? <VolumeX className="h-3.5 w-3.5 text-red-600" /> : <Volume2 className="h-3.5 w-3.5 text-sky-600" />}
            {voice.muted ? (isMl ? 'മ്യൂട്ട് ആണ്' : 'Muted') : isMl ? 'മ്യൂട്ട്' : 'Mute'}
          </button>

          <span className="ml-1 text-slate-500">
            {voice.isLoadingAudio
              ? isMl
                ? 'മലയാളം ശബ്ദം തയ്യാറാക്കുന്നു...'
                : 'Preparing voice...'
              : voice.isSpeaking
                ? isMl
                  ? 'അധ്യാപകൻ സംസാരിക്കുന്നു'
                  : 'Speaking live'
                : voice.textOnlyMode
                  ? isMl
                    ? 'വായനാ മോഡ്'
                    : 'Text-only mode'
                  : isMl
                    ? 'ശബ്ദം തയ്യാർ'
                    : 'Voice ready'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-slate-600">
            <span>{isMl ? 'വേഗത' : 'Speed'}</span>
            <select
              value={voice.speed}
              onChange={(e) => voice.setSpeed(Number(e.target.value))}
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono-num text-xs text-slate-900"
            >
              <option value={0.7}>0.7x</option>
              <option value={0.85}>0.85x</option>
              <option value={1}>1x</option>
              <option value={1.15}>1.15x</option>
              <option value={1.3}>1.3x</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-slate-600">
            <span>{isMl ? 'ശബ്ദം' : 'Voice'}</span>
            <select
              value={voice.voiceName === 'Zephyr' || voice.voiceName === 'Kore' ? 'Charon' : voice.voiceName}
              onChange={(e) => voice.setVoiceName(e.target.value as TikoVoiceName)}
              className="min-h-[38px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900"
            >
              <option value="Charon">{isMl ? 'മിഥുൻ · പുരുഷ ശബ്ദം (സ്വാഭാവികം)' : 'Male Teacher · Warm'}</option>
              <option value="Fenrir">{isMl ? 'ഗംഭീര പുരുഷ ശബ്ദം' : 'Male Mentor · Deep'}</option>
              <option value="Puck">{isMl ? 'സൗഹൃദ പുരുഷ ശബ്ദം' : 'Male Tutor · Friendly'}</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-slate-600">
            <span>{isMl ? 'വോളിയം' : 'Vol'}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={voice.volume}
              onChange={(e) => voice.setVolume(Number(e.target.value))}
              className="w-20 accent-sky-600"
            />
          </label>
        </div>
      </div>

      {voice.voiceError && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <span>{voice.voiceError}</span>
          <button
            onClick={() => voice.setTextOnlyMode(true)}
            className="font-semibold text-amber-950 underline"
          >
            {isMl ? 'ടെക്സ്റ്റ് മോഡിലേക്ക് മാറുക' : 'Switch to Text-Only Mode'}
          </button>
        </div>
      )}

      {lastReward && lastReward.xpAwarded > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900">
          <span className="font-semibold">
            +{lastReward.xpAwarded} XP · {isMl ? 'സ്ട്രീക്ക്' : 'Streak'}: {lastReward.currentStreak}{' '}
            {isMl ? 'ദിവസം' : 'days'} · Level {lastReward.newLevel} ({lastReward.levelTitle})
          </span>
          {lastReward.unlockedBadges.length > 0 && (
            <span className="font-semibold text-purple-800">
              {isMl ? 'പുതിയ ബാഡ്ജ്:' : 'Badge Unlocked:'}{' '}
              {lastReward.unlockedBadges.map((b) => b.title).join(', ')}
            </span>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Chapter Selector + Lesson Source */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-slate-950">
                {isMl ? 'പാഠപുസ്തക സിലബസ് (PDF)' : 'Textbook Source'}
              </h2>
              <button
                onClick={onGoToPdfs}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                {isMl ? '+ പുതിയ PDF' : '+ Upload PDF'}
              </button>
            </div>

            {pdfs.length === 0 ? (
              <div className="mt-3 rounded-lg bg-slate-50 p-4 text-xs text-slate-600">
                {isMl
                  ? 'ഇതുവരെ PDF പാഠപുസ്തകം അപ്‌ലോഡ് ചെയ്തിട്ടില്ല. നിങ്ങൾക്ക് ഇപ്പോൾ പൊതുവായ ചോദ്യങ്ങൾ ചോദിക്കാം, അല്ലെങ്കിൽ നിങ്ങളുടെ പാഠപുസ്തകം അപ്‌ലോഡ് ചെയ്യാം.'
                  : 'No PDF textbooks uploaded yet. You can still ask TIKO general questions, or upload a textbook PDF for page-referenced spoken lessons.'}
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <select
                  value={selectedPdfId}
                  onChange={(e) => {
                    setSelectedPdfId(e.target.value);
                    onSelectChapter(null);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900"
                >
                  {pdfs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.original_filename} ({p.page_count}p)
                    </option>
                  ))}
                </select>

                {selectedChapter && (
                  <div className="rounded-lg bg-slate-50 p-3">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>{isMl ? 'പാഠഭാഗ പുരോഗതി' : 'Chapter Progress'}</span>
                      <span className="font-mono-num font-semibold text-blue-700">
                        {chapterProgressPct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full bg-blue-600 transition-all"
                        style={{ width: `${chapterProgressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                  {chapters.map((ch) => {
                    const active = selectedChapter?.id === ch.id;
                    return (
                      <button
                        key={ch.id}
                        onClick={() => {
                          onSelectChapter(ch);
                          setLastTurn(buildIntroTurn(language, studentName, ch));
                        }}
                        className={`w-full rounded-lg border p-3 text-left transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50/60'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-900">
                          {ch.chapter_index}. {ch.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {isMl ? `പേജുകൾ ${ch.page_start}–${ch.page_end}` : `Pages ${ch.page_start}–${ch.page_end}`}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {selectedChapter && (
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button
                      onClick={() =>
                        sendToTiko(
                          isMl
                            ? `"${selectedChapter.title}" എന്ന പാഠഭാഗത്തിലെ എല്ലാ പോയിന്റുകളും നിയമങ്ങളും ഉദാഹരണങ്ങളും സാധാരണ ഒരു മലയാളി അധ്യാപകനെപ്പോലെ പൂർണ്ണമായും മലയാളത്തിൽ വളരെ ആഴത്തിൽ ഘട്ടം ഘട്ടമായി പഠിപ്പിച്ചു തരൂ.`
                            : `Teach "${selectedChapter.title}" in deep detail, explaining every single point, definition, rule, construction step, and example from the PDF chapter.`,
                          'explain'
                        )
                      }
                      className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      {isMl ? 'ആഴത്തിൽ പഠിപ്പിക്കുക' : 'Teach Chapter Deeply'}
                    </button>
                    <button
                      onClick={() => onLaunchQuizFromChapter(selectedChapter)}
                      className="rounded-lg border border-purple-300 bg-purple-50 px-3 py-2 text-xs font-semibold text-purple-800 hover:bg-purple-100"
                    >
                      {isMl ? 'പാഠഭാഗ ക്വിസ്' : 'Chapter Quiz'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Right: TIKO Avatar Stage + Synchronized Read-Along + Conversation */}
        <section className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between">
            <div className="flex rounded-lg bg-slate-100 p-1">
              <button
                onClick={() => setClassroomMode('2d')}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  classroomMode === '2d' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {isMl ? 'ഗ്ലാസ് ബോർഡും ടിക്കോയും' : 'Whiteboard & TIKO'}
              </button>
              <button
                onClick={() => setClassroomMode('3d')}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  classroomMode === '3d' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {isMl ? '3D ക്ലാസ്സ് ലാബ്' : 'Three.js 3D Lab'}
              </button>
              <button
                onClick={() => setClassroomMode('video')}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  classroomMode === 'video' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {isMl ? 'PDF വീഡിയോ ക്ലാസ്സ്' : 'PDF Video Lesson'}
              </button>
            </div>
          </div>

          {classroomMode === 'video' ? (
            selectedChapter ? (
              <PdfVideoPlayer
                chapter={selectedChapter}
                language={language}
                onLanguageChange={onLanguageChange}
                voiceDefault={pdfVoiceDefault}
                supportedVoiceLanguages={supportedVoiceLanguages}
              />
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
                <p className="text-sm font-semibold text-slate-900">
                  {isMl
                    ? 'വീഡിയോ ക്ലാസ്സ് കാണാൻ ഇടതുവശത്ത് നിന്ന് ഒരു പാഠഭാഗം തിരഞ്ഞെടുക്കുകയോ PDF അപ്‌ലോഡ് ചെയ്യുകയോ ചെയ്യൂ.'
                    : 'Select a chapter from the left panel (or upload a PDF) to play its video lesson.'}
                </p>
                <button
                  onClick={onGoToPdfs}
                  className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {isMl ? 'PDF പാഠപുസ്തകങ്ങൾ തുറക്കുക' : 'Open PDF Textbooks'}
                </button>
              </div>
            )
          ) : classroomMode === '3d' ? (
            <ThreeSceneStage
              initialMode="classroom"
              isSpeaking={voice.isSpeaking && !voice.paused}
              isWalking={lastTurn.gesture === 'walking' && !voice.paused}
              gesture={voice.paused ? 'encouraging' : lastTurn.gesture}
              whiteboardTitle={lastTurn.whiteboardTitle}
              whiteboardLines={lastTurn.whiteboardLines}
              heightClass="h-[380px]"
            />
          ) : (
            <TikoAvatar
              gesture={voice.paused ? 'encouraging' : lastTurn.gesture}
              expression={lastTurn.expression}
              isSpeaking={voice.isSpeaking && !voice.paused}
              isWalking={!voice.paused && (voice.isSpeaking || lastTurn.gesture === 'walking' || lastTurn.gesture === 'pointing_board')}
              language={language}
              whiteboardTitle={lastTurn.whiteboardTitle}
              whiteboardLines={lastTurn.whiteboardLines}
              visualType={lastTurn.visualType}
              visualCaption={lastTurn.visualCaption}
              visualLabels={lastTurn.visualLabels}
              onPlayVoice={() => voice.speak(lastTurn.spokenText, language)}
            />
          )}

          {/* Quick Classroom Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => inputRef.current?.focus()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap shrink-0"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              {isMl ? 'ചോദ്യം ചോദിക്കുക' : 'Ask a Question'}
            </button>
            <button
              onClick={() =>
                sendToTiko(
                  selectedChapter
                    ? isMl
                      ? `"${selectedChapter.title}" എന്ന പാഠഭാഗത്തിലെ പ്രധാന ആശയങ്ങൾ ഒരു ഉദാഹരണ സഹിതം വളരെ ലളിതമായ മലയാളത്തിൽ ഒരിക്കൽ കൂടി പഠിപ്പിച്ചു തരൂ.`
                      : `Explain the key idea of ${selectedChapter.title} again more simply.`
                    : isMl
                      ? 'രസകരമായ ഒരു ശാസ്ത്ര അല്ലെങ്കിൽ ഗണിത ആശയം വളരെ ലളിതമായി മലയാളത്തിൽ പറഞ്ഞു തരൂ.'
                      : 'Teach me an interesting science or math trick step by step.',
                  'repeat'
                )
              }
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-3.5 w-3.5 text-sky-600" />
              {isMl ? 'ലളിതമായി വിശദീകരിക്കുക' : 'Simplify Explanation'}
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Study Notes & Topic Visuals (No Spoken Transcript Text Wall) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="max-h-96 space-y-4 overflow-y-auto pr-1">
              {messages.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {isMl ? (
                    <>
                      താഴെ ടിക്കോയോട് മലയാളത്തിൽ ചോദ്യം ചോദിക്കുകയോ, മൈക്രോഫോൺ ബട്ടൺ ക്ലിക്ക് ചെയ്ത് സംസാരിക്കുകയോ, ഇടതുവശത്തെ{' '}
                      <strong>ആഴത്തിൽ പഠിപ്പിക്കുക</strong> ക്ലിക്ക് ചെയ്യുകയോ ചെയ്യൂ.
                    </>
                  ) : (
                    <>
                      Start by asking TIKO a question below, clicking the microphone button to speak, or
                      clicking <strong>Teach Chapter Deeply</strong> on the left.
                    </>
                  )}
                </p>
              ) : (
                messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl p-4 text-sm ${
                      m.role === 'student'
                        ? 'ml-8 bg-sky-50 text-slate-900'
                        : 'mr-4 border border-slate-200 bg-slate-50/70 text-slate-800'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-500">
                      <span>
                        {m.role === 'student'
                          ? studentName
                          : m.whiteboardTitle || (isMl ? 'പ്രധാന കുറിപ്പുകളും ചിത്രവും' : 'Key Notes & Picture')}
                      </span>
                      {m.role === 'tiko' && (
                        <button
                          onClick={() => voice.speak(m.text, language)}
                          className="inline-flex min-h-[32px] items-center gap-1 text-sky-700 hover:underline"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          {isMl ? 'കേൾക്കുക' : 'Listen'}
                        </button>
                      )}
                    </div>

                    {m.role === 'student' ? (
                      <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-12 sm:items-start">
                        <div className="sm:col-span-7">
                          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            {isMl ? 'കുറിപ്പുകൾ' : 'Key Notes'}
                          </p>
                          {m.notes && m.notes.length > 0 ? (
                            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-800 sm:text-sm">
                              {m.notes.slice(0, 5).map((note, nIdx) => (
                                <li key={nIdx} className="flex items-start gap-2">
                                  <span className="font-mono-num mt-0.5 text-[11px] font-bold text-sky-700">
                                    {nIdx + 1}.
                                  </span>
                                  <span>{note}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-600">
                              {isMl
                                ? 'മുകളിലെ ശബ്ദ ബട്ടൺ അമർത്തി വിശദീകരണം കേൾക്കൂ.'
                                : 'Tap Listen above to hear the spoken explanation.'}
                            </p>
                          )}
                        </div>
                        <div className="sm:col-span-5">
                          <TopicIllustrationCard
                            compact
                            dark={false}
                            visualType={m.visualType}
                            caption={m.visualCaption || m.whiteboardTitle}
                            labels={m.visualLabels}
                            language={language}
                          />
                        </div>
                      </div>
                    )}

                    {m.followUpQuestion && (
                      <p className="mt-2.5 border-t border-slate-200 pt-2 text-xs font-semibold text-sky-800">
                        {isMl ? 'ചോദ്യം:' : 'Check-in:'} {m.followUpQuestion}
                      </p>
                    )}
                    {m.citedPages && m.citedPages.length > 0 && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-sky-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isMl ? 'പാഠപുസ്തക പേജുകൾ:' : 'Textbook references:'} {m.citedPages.join(', ')}
                      </p>
                    )}
                    {m.uncertaintyNote && (
                      <p className="mt-1.5 rounded bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
                        {isMl ? 'സിലബസ് കുറിപ്പ്:' : 'Source boundary note:'} {m.uncertaintyNote}
                      </p>
                    )}
                  </div>
                ))
              )}
              {loading && (
                <div className="mr-8 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-500">
                  {isMl
                    ? 'അധ്യാപകൻ കുറിപ്പുകളും ചിത്രവും ശബ്ദവും തയ്യാറാക്കുന്നു...'
                    : 'Teacher is preparing key notes, topic picture, and clear audio...'}
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit} className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() =>
                  voice.startVoiceRecording((transcript) => {
                    setInput(transcript);
                  })
                }
                title={
                  voice.isRecording
                    ? isMl
                      ? 'റെക്കോർഡിംഗ് നിർത്തുക'
                      : 'Stop recording'
                    : isMl
                      ? 'ടിക്കോയോട് സംസാരിക്കൂ'
                      : 'Speak your question to TIKO'
                }
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  voice.isRecording
                    ? 'border-red-500 bg-red-50 text-red-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {voice.isRecording ? (
                  <>
                    <MicOff className="h-4 w-4" />
                    {isMl ? 'നിർത്തുക' : 'Stop'}
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    {isMl ? 'സംസാരിക്കൂ' : 'Speak'}
                  </>
                )}
              </button>
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  isMl
                    ? 'അധ്യാപകനോട് മലയാളത്തിൽ സംശയം ചോദിക്കൂ...'
                    : 'Ask your teacher a question or click Speak...'
                }
                className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-sky-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="h-4 w-4" />
                {isMl ? 'അയയ്ക്കുക' : 'Send'}
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
