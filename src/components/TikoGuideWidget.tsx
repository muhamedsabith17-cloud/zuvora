import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Send, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AppView, LanguageCode } from '../types';

interface TikoGuideWidgetProps {
  language: LanguageCode;
  currentView: AppView;
  isLoggedIn: boolean;
  onLanguageChange: (lang: LanguageCode) => void;
  onNavigate: (view: AppView) => void;
}

interface GuideMessage {
  id: string;
  role: 'user' | 'tiko';
  text: string;
  suggestedView?: AppView;
}

const STARTER_QUESTIONS: Record<LanguageCode, string[]> = {
  en: [
    'I am totally new! How do I start?',
    'How do I upload my textbook PDF?',
    'What is Play & Learn and Tiko Classroom?',
    'How do I upgrade to PRO?',
  ],
  ml: [
    'ഞാൻ പുതിയ ആളാണ്! ഇത് എങ്ങനെ തുടങ്ങും?',
    'പുസ്തകം PDF ആയി എങ്ങനെ അപ്‌ലോഡ് ചെയ്യും?',
    'Play & Learn ഉം ക്ലാസ്സും എങ്ങനെയുണ്ട്?',
    'അപ്‌ഗ്രേഡ് ചെയ്യുന്നത് എങ്ങനെയാണ്?',
  ],
};

const VIEW_LABELS: Record<string, { en: string; ml: string }> = {
  auth: { en: 'Open Sign Up / Login', ml: 'തുടങ്ങാൻ ലോഗിൻ തുറക്കൂ' },
  dashboard: { en: 'Go to Dashboard', ml: 'ഡാഷ്ബോർഡിലേക്ക് പോകാം' },
  'play-learn': { en: 'Open Play & Learn', ml: 'Play & Learn തുറക്കൂ' },
  classroom: { en: 'Open TIKO Classroom', ml: 'ക്ലാസ്സ് റൂം തുറക്കൂ' },
  pdfs: { en: 'Go to PDF Textbooks', ml: 'PDF പേജിലേക്ക് പോകാം' },
  quizzes: { en: 'Open Quizzes', ml: 'ക്വിസ് തുറക്കൂ' },
  pricing: { en: 'View Plans & Upgrade', ml: 'പ്ലാനുകൾ കാണൂ' },
};

export function TikoGuideWidget({
  language,
  currentView,
  isLoggedIn,
  onLanguageChange,
  onNavigate,
}: TikoGuideWidgetProps) {
  const isMl = language === 'ml';
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<GuideMessage[]>([
    {
      id: 'welcome',
      role: 'tiko',
      text: isMl
        ? 'ഹായ്! എന്റെ പേര് ടീക്കോ (Tiko) 🐒! ഈ ആപ്പിനെക്കുറിച്ച് ഒന്നും അറിയാത്ത ആളാണോ? വിഷമിക്കണ്ട! ക്ലാസ്സുകൾ, PDF, ഗെയിംസ്, പ്ലാനുകൾ — പാസ്‌വേഡ് ഒഴികെ എന്തും ചോദിച്ചോളൂ!'
        : 'Hi! My name is Tiko 🐒! Totally new here? Ask me anything about how to use ZUVORA — classes, PDFs, Play & Learn, or upgrades (everything except passwords!).',
    },
  ]);

  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [
          {
            id: 'welcome',
            role: 'tiko',
            text: isMl
              ? 'ഹായ്! എന്റെ പേര് ടീക്കോ (Tiko) 🐒! ഈ ആപ്പിനെക്കുറിച്ച് ഒന്നും അറിയാത്ത ആളാണോ? വിഷമിക്കണ്ട! ക്ലാസ്സുകൾ, PDF, ഗെയിംസ്, പ്ലാനുകൾ — പാസ്‌വേഡ് ഒഴികെ എന്തും ചോദിച്ചോളൂ!'
              : 'Hi! My name is Tiko 🐒! Totally new here? Ask me anything about how to use ZUVORA — classes, PDFs, Play & Learn, or upgrades (everything except passwords!).',
          },
        ];
      }
      return prev;
    });
  }, [isMl]);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, loading]);

  async function askTiko(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    setError('');
    const userMsg: GuideMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await apiFetch<{ reply: string; suggestedView?: AppView }>('/api/ai/guide', {
        method: 'POST',
        body: JSON.stringify({
          question: trimmed,
          language,
          currentView,
          isLoggedIn,
          history: nextHistory
            .filter((m) => m.id !== 'welcome')
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `t-${Date.now()}`,
          role: 'tiko',
          text: res.reply,
          suggestedView: res.suggestedView,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isMl
            ? 'ടീക്കോയ്ക്ക് ഇപ്പോൾ മറുപടി നൽകാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.'
            : 'Tiko could not answer right now. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    askTiko(input);
  }

  return (
    <>
      {/* Left-Side Monkey AI Launcher Opposite Admin Unicorn, with "AI is here" Board Above */}
      <div className="fixed left-3 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-1.5">
        <div className="relative rounded-lg border-2 border-amber-700 bg-amber-300 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-slate-950 shadow-md whitespace-nowrap">
          AI is here
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r-2 border-b-2 border-amber-700 bg-amber-300"
          />
        </div>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="Open Tiko AI Guide"
          title="Tiko AI Guide"
          className="flex flex-col items-center gap-1 rounded-2xl border border-emerald-200 bg-white/95 p-2 shadow-lg backdrop-blur-sm transition-transform hover:scale-105 active:scale-95"
        >
          <img
            src="/assets/aistudio/image_f2f8375c.png"
            alt="Tiko Monkey AI"
            className="h-12 w-12 rounded-xl object-cover"
          />
          <span className="text-[10px] font-bold tracking-tight text-slate-900">Tiko AI</span>
        </button>
      </div>

      {/* Tiko AI Guide Chat Panel */}
      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, x: -20, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -20, scale: 0.96 }}
            aria-label="Tiko AI App Guide"
            className="fixed bottom-4 left-3 z-50 flex max-h-[82vh] w-[min(92vw,390px)] flex-col overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-2xl sm:bottom-6 sm:left-4"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-emerald-100 bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-3 text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/aistudio/image_f2f8375c.png"
                  alt="Tiko"
                  className="h-10 w-10 shrink-0 rounded-xl border border-white/40 object-cover"
                />
                <div className="min-w-0">
                  <p className="font-display truncate text-sm font-bold">
                    Tiko · {isMl ? 'ആപ്പ് സഹായി' : 'ZUVORA AI Guide'}
                  </p>
                  <p className="truncate text-[11px] text-emerald-100">
                    {isMl ? 'പാസ്‌വേഡ് ഒഴികെ എന്തും ചോദിക്കാം' : 'Ask anything except passwords!'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onLanguageChange(isMl ? 'en' : 'ml')}
                  className="rounded-lg border border-white/30 bg-white/15 px-2 py-1 text-[10px] font-bold hover:bg-white/25"
                >
                  {isMl ? 'EN' : 'മലയാളം'}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Tiko Guide"
                  className="rounded-lg p-1 text-white/90 hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4 text-xs">
              {messages.map((msg) => {
                const navLabel = msg.suggestedView ? VIEW_LABELS[msg.suggestedView] : undefined;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-sky-600 font-medium text-white'
                          : 'border border-slate-200 bg-white text-slate-800 shadow-xs'
                      }`}
                    >
                      {msg.text}
                    </div>
                    {msg.role === 'tiko' && msg.suggestedView && navLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate(msg.suggestedView!);
                          setOpen(false);
                        }}
                        className="mt-1.5 inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                      >
                        <span>{isMl ? navLabel.ml : navLabel.en}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              {loading && (
                <div className="flex items-start">
                  <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-500">
                    {isMl ? 'ടീക്കോ ആലോചിക്കുകയാണേ... 🐒' : 'Tiko is thinking... 🐒'}
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">
                  {error}
                </div>
              )}
              <div ref={listEndRef} />
            </div>

            {/* Quick Beginner Prompts */}
            <div className="flex flex-wrap gap-1.5 border-t border-slate-100 bg-white px-3 pt-2.5 pb-1.5">
              {STARTER_QUESTIONS[language].map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => askTiko(q)}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-950 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Input Form */}
            <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-slate-200 bg-white p-3">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={isMl ? 'ടീക്കോയോട് എന്തും ചോദിക്കൂ...' : 'Ask Tiko anything about the app...'}
                maxLength={600}
                className="min-h-[42px] flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send to Tiko"
                className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
