import { useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Globe,
  HelpCircle,
  Play,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { AppView, AuthUser, LanguageCode, PublicBootstrap } from '../types';
import {
  buildTelUpgradeUrl,
  buildWhatsAppUpgradeUrl,
  extractLocalDigits,
} from '../lib/upgradeContact';
import { ThreeSceneStage } from './ThreeSceneStage';
import { TikoAvatar, type TikoExpression, type TikoGesture } from './TikoAvatar';

interface LandingPageProps {
  data: PublicBootstrap | null;
  user: AuthUser | null;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  onNavigate: (view: AppView) => void;
  onSelectPlan: (planCode: 'FREE' | 'PRO' | 'PRO_PLUS') => void;
  onOpenLegal: (doc: 'privacy' | 'terms' | 'parental' | 'support') => void;
}

const FAQS = [
  {
    q: 'How does TIKO teach from my own school textbook PDF?',
    a: 'When you upload a PDF textbook, ZUVORA validates and extracts text page-by-page (using OCR automatically for scanned books), detects chapters, and grounds TIKO’s explanations and quizzes strictly on those pages with clear page references.',
  },
  {
    q: 'Can TIKO explain concepts in both Malayalam and English?',
    a: 'Yes. You can switch between Malayalam and English at any time inside the Interactive Classroom, and TIKO adapts both spoken voice responses and whiteboard notes accordingly.',
  },
  {
    q: 'Do I need to register before watching the Demo Classes?',
    a: 'No. Both Demo 01 (Mathematics – Understanding Fractions) and Demo 02 (Science – Understanding the Solar System) play directly on the homepage with English and Malayalam subtitles.',
  },
  {
    q: 'How do payments and plan limits work?',
    a: 'FREE gives you daily starter access (₹0). PRO (₹100/month) and PRO+ (₹555/month) unlock higher daily AI classroom limits, more PDF uploads, and full practice exams. Paid memberships only activate after server-side Razorpay signature verification.',
  },
  {
    q: 'Are student uploads and personal study data kept private?',
    a: 'Yes. Uploaded PDFs, quiz scores, and notes are scoped strictly to your own account. You can also export or delete your account and uploaded files anytime from Account Settings.',
  },
];

export function LandingPage({
  data,
  user,
  language,
  onLanguageChange,
  onNavigate,
  onSelectPlan,
  onOpenLegal,
}: LandingPageProps) {
  const [previewGesture, setPreviewGesture] = useState<TikoGesture>('explaining');
  const [previewExpression, setPreviewExpression] = useState<TikoExpression>('happy');
  const [previewWalking, setPreviewWalking] = useState(false);
  const [previewSpeaking, setPreviewSpeaking] = useState(false);
  const [stageMode, setStageMode] = useState<'3d' | '2d'>('3d');
  const [activeDemoId, setActiveDemoId] = useState<string | null>('demo-01');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const previewCaptions: Record<TikoGesture, { en: string; ml: string }> = {
    explaining: {
      en: 'Think of a fraction like sharing one Malabar parotta equally with your friend — each piece is 1/2!',
      ml: 'ഒരു അപ്പം തുല്യമായി രണ്ടായി മുറിക്കുമ്പോൾ ഓരോ കഷ്ണവും 1/2 ആണ്. ഇതാണ് ഭിന്നസംഖ്യയുടെ അടിസ്ഥാനം!',
    },
    walking: {
      en: 'Walking across the classroom stage — let us move from formulas to real-world examples.',
      ml: 'ക്ലാസ്സ്മുറിയിലൂടെ നടന്ന് നമുക്ക് ഓരോ ഉദാഹരണവും അടുത്തു നിന്ന് പരിശോധിക്കാം.',
    },
    pointing_board: {
      en: 'Look at line 01 on the board: the denominator always tells us the total equal parts.',
      ml: 'ബോർഡിലെ ഒന്നാമത്തെ വരി നോക്കൂ: ആകെ എത്ര തുല്യ ഭാഗങ്ങളുണ്ടെന്ന് ഛേദം (Denominator) കാണിക്കുന്നു.',
    },
    encouraging: {
      en: 'Great attempt! Getting stuck on step two just means your brain is building a new neural path.',
      ml: 'മികച്ച ശ്രമം! സംശയം വരുന്നത് നമ്മൾ കാര്യങ്ങൾ ആഴത്തിൽ പഠിക്കുന്നു എന്നതിന്റെ തെളിവാണ്.',
    },
    joking: {
      en: 'Why was the fraction 1/2 afraid of 1/4? Because 1/4 was only half as big—wait, no, 1/2 is bigger! Never judge a number by its denominator!',
      ml: '1/2-ഉം 1/4-ഉം തമ്മിൽ കണ്ടപ്പോൾ 1/4 പറഞ്ഞു: എന്റെ താഴെ 4 ഉണ്ട്, ഞാനാണ് വലുത്! അപ്പോൾ 1/2 ചിരിച്ചു: താഴെ സംഖ്യ കൂടുമ്പോൾ കഷ്ണം ചെറുതാകും കൂട്ടുകാരാ!',
    },
  };

  function handlePreviewSpeak(gesture: TikoGesture, expression: TikoExpression, walk = false) {
    setPreviewGesture(gesture);
    setPreviewExpression(expression);
    setPreviewWalking(walk);
    setPreviewSpeaking(true);

    const text = previewCaptions[gesture][language];
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === 'ml' ? 'ml-IN' : 'en-IN';
      utterance.rate = 0.98;
      utterance.onend = () => setPreviewSpeaking(false);
      utterance.onerror = () => setPreviewSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } else {
      setTimeout(() => setPreviewSpeaking(false), 3200);
    }
  }

  const demos = data?.demos ?? [];
  const plans = data?.plans ?? [];
  const reviews = data?.reviews ?? [];

  return (
    <div className="bg-slate-50 text-slate-900">
      {/* 1. HERO SECTION */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl items-stretch gap-10 px-6 py-14 lg:grid-cols-12 lg:py-20">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="mb-3 text-sm font-semibold tracking-wide text-blue-700">
              ZUVORA AI ACADEMY · {data?.settings?.tagline || 'LEARN SMART. GROW BIG.'}
            </p>
            <h1
              className="font-display text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl lg:text-[52px] lg:leading-[1.1]"
              style={{ textWrap: 'balance' }}
            >
              Learn Smarter With Your Personal AI Teacher
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Meet <strong className="font-semibold text-slate-900">TIKO</strong> — your interactive AI
              tutor who walks you through uploaded textbook chapters, explains concepts step by step
              in <strong className="font-semibold text-slate-900">Malayalam &amp; English</strong>,
              writes on the classroom board, and builds grounded practice quizzes.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={() => onNavigate(user ? 'dashboard' : 'auth')}
                className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
              >
                {user ? 'Open My Dashboard' : 'Get Started Free'}
              </button>
              <a
                href="#demos"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4 text-purple-700" />
                Watch Free Demo
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-200 pt-5 text-xs text-slate-600">
              <span>Malayalam &amp; English voice classroom</span>
              <span aria-hidden="true">·</span>
              <span>PDF textbook chapter &amp; OCR analysis</span>
              <span aria-hidden="true">·</span>
              <span>CBSE, ICSE &amp; Kerala State friendly</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[320px] overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
              <img
                src="/src/assets/images/tiko_hero_classroom_1796904031106.jpg"
                alt="TIKO AI Teacher teaching fractions and solar system orbits in the futuristic ZUVORA classroom"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent p-6 text-white">
                <p className="text-xs font-medium text-blue-200">
                  Interactive AI Classroom · Live Whiteboard &amp; Voice
                </p>
                <p className="mt-1 text-base font-semibold">
                  Upload any school textbook PDF and start learning with TIKO in seconds.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. MEET YOUR AI TEACHER (TIKO) */}
      <section id="meet-tiko" className="border-b border-slate-200 bg-slate-50 py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mb-10 grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7">
              <p className="text-sm font-semibold text-purple-700">Meet Your AI Teacher</p>
              <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-slate-950">
                TIKO makes complex chapters feel simple, visual, and memorable
              </h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600">
                Unlike generic text bots, TIKO paces across the digital stage, gestures toward key
                whiteboard formulas, checks whether you understood before moving forward, and adds
                friendly classroom humor in Malayalam or English.
              </p>
            </div>
            <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-5">
              <img
                src="/src/assets/images/tiko_portrait_avatar_1796904030844.jpg"
                alt="TIKO AI Teacher Portrait"
                referrerPolicy="no-referrer"
                className="h-20 w-20 rounded-lg object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="font-display text-base font-bold text-slate-900">TIKO · Personal AI Mentor</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Modular 3D-ready character architecture supporting bilingual speech synthesis and
                  plug-in streaming avatars.
                </p>
              </div>
            </div>
          </div>

          {/* Interactive TIKO Stage Demo */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handlePreviewSpeak('explaining', 'happy', false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    previewGesture === 'explaining'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Explain Concept
                </button>
                <button
                  onClick={() => handlePreviewSpeak('walking', 'happy', true)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    previewGesture === 'walking'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Walk Classroom
                </button>
                <button
                  onClick={() => handlePreviewSpeak('pointing_board', 'curious', false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    previewGesture === 'pointing_board'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Write Glass Board
                </button>
                <button
                  onClick={() => handlePreviewSpeak('joking', 'funny', false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    previewGesture === 'joking'
                      ? 'bg-purple-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Classroom Joke
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex rounded-lg bg-slate-100 p-1">
                  <button
                    onClick={() => setStageMode('3d')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      stageMode === '3d' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    3D Three.js Scenes
                  </button>
                  <button
                    onClick={() => setStageMode('2d')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      stageMode === '2d' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    2D Glass Board
                  </button>
                </div>

                <Globe className="h-4 w-4 text-slate-500" />
                <div className="flex rounded-lg bg-slate-100 p-1">
                  <button
                    onClick={() => onLanguageChange('en')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      language === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    English
                  </button>
                  <button
                    onClick={() => onLanguageChange('ml')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      language === 'ml' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    മലയാളം
                  </button>
                </div>
              </div>
            </div>

            {stageMode === '3d' ? (
              <ThreeSceneStage
                initialMode="classroom"
                isSpeaking={previewSpeaking}
                isWalking={previewWalking}
                gesture={previewGesture}
                whiteboardTitle="Understanding Fractions & Solar Orbits"
                whiteboardLines={[
                  '01. Numerator / Denominator = Equal Parts',
                  '02. Equivalent Rule: 1/2 = 2/4 = 3/6',
                  '03. Glass-Board Notes in English & Malayalam',
                ]}
              />
            ) : (
              <TikoAvatar
                gesture={previewGesture}
                expression={previewExpression}
                isSpeaking={previewSpeaking}
                isWalking={previewWalking}
                language={language}
                caption={previewCaptions[previewGesture][language]}
                whiteboardTitle="Live Smart Board · Understanding Fractions"
                whiteboardLines={[
                  'Numerator (Top) = Equal parts taken',
                  'Denominator (Bottom) = Total equal parts',
                  'Equivalent Rule: 1/2 = 2/4 = 3/6',
                ]}
                visualType="fractions"
                visualCaption="1/2 = 2/4 = 3/6"
                visualLabels={['Numerator', 'Denominator', 'Equal Slices']}
              />
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-700">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-blue-600 shrink-0" />
                <span>{previewCaptions[previewGesture][language]}</span>
              </div>
              <button
                onClick={() => onNavigate(user ? 'classroom' : 'auth')}
                className="rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 whitespace-nowrap shrink-0"
              >
                Enter Full AI Classroom
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. HOW ZUVORA WORKS */}
      <section className="border-b border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <p className="text-sm font-semibold text-blue-700">How ZUVORA Works</p>
          <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-slate-950">
            Four clear steps from textbook PDF to exam confidence
          </h2>

          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                num: '01. Upload Unlimited PDFs',
                desc: 'Upload any digital or scanned school PDF (unlimited MB / GB size across all plans). Automatic chapter indexing & page-number grounding.',
              },
              {
                num: '02. Select Chapter & Language',
                desc: 'Pick any chapter from the extracted table of contents and choose English or Malayalam as your teaching language.',
              },
              {
                num: '03. Learn With TIKO',
                desc: 'Talk via microphone or text chat. TIKO explains concepts step by step on the whiteboard and cites exact textbook page references.',
              },
              {
                num: '04. Quiz & Fix Weak Topics',
                desc: 'Take chapter-grounded MCQs, True/False, and short-answer tests with instant explanations and targeted revision plans.',
              },
            ].map((step) => (
              <div
                key={step.num}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-6"
              >
                <div>
                  <h3 className="font-display text-base font-bold text-slate-950">{step.num}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. FREE DEMO CLASSES (PLAYABLE WITHOUT REGISTRATION) */}
      <section id="demos" className="border-b border-slate-200 bg-slate-50 py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="text-sm font-semibold text-purple-700">Free Demo Classes</p>
              <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-slate-950">
                Watch real lessons now — no sign-up required
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                Experience ZUVORA’s visual clarity, structured pacing, and bilingual English &amp;
                Malayalam subtitles before creating an account. Demo videos showcase visual
                animations and on-screen captions only (no AI teacher voice narration).
              </p>
            </div>
            <button
              onClick={() => onNavigate(user ? 'dashboard' : 'auth')}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              Join ZUVORA
            </button>
          </div>

          <div className="mt-10 grid gap-8 lg:grid-cols-2">
            {demos.map((demo) => {
              const isPlaying = activeDemoId === demo.id;
              return (
                <div
                  key={demo.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <div className="relative aspect-video bg-slate-900">
                    {isPlaying ? (
                      <video
                        key={demo.video_url}
                        controls
                        playsInline
                        poster={demo.thumbnail_url}
                        className="h-full w-full object-cover"
                      >
                        <source src={demo.video_url} type="video/mp4" />
                        <track
                          kind="subtitles"
                          src={demo.subtitle_en_url}
                          srcLang="en"
                          label="English"
                          default={language === 'en'}
                        />
                        <track
                          kind="subtitles"
                          src={demo.subtitle_ml_url}
                          srcLang="ml"
                          label="Malayalam"
                          default={language === 'ml'}
                        />
                      </video>
                    ) : (
                      <>
                        <img
                          src={demo.thumbnail_url}
                          alt={demo.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/40">
                          <button
                            onClick={() => setActiveDemoId(demo.id)}
                            className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-slate-950 shadow-sm hover:bg-blue-50"
                          >
                            <Play className="h-4 w-4 text-blue-600" />
                            Watch Demo
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="p-6">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-blue-700">{demo.demo_code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{demo.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>Subtitles &amp; Visuals (No AI Voice)</span>
                    </div>
                    <h3 className="font-display mt-2 text-xl font-bold text-slate-950">
                      {demo.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {demo.description}
                    </p>
                    <p className="mt-3 text-xs text-slate-500">{demo.quality_note}</p>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                      <button
                        onClick={() => setActiveDemoId(demo.id)}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Play className="h-3.5 w-3.5 text-purple-700" />
                        {isPlaying ? 'Player Active' : 'Watch Demo'}
                      </button>
                      <button
                        onClick={() => onNavigate(user ? 'classroom' : 'auth')}
                        className="text-xs font-semibold text-blue-700 hover:underline"
                      >
                        Join ZUVORA to ask TIKO questions →
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. FEATURES & BENEFITS */}
      <section className="border-b border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <p className="text-sm font-semibold text-blue-700">Platform Capabilities</p>
          <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-slate-950">
            Built for genuine school mastery
          </h2>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 lg:col-span-2">
              <BookOpen className="h-5 w-5 text-blue-600" />
              <h3 className="font-display mt-3 text-lg font-bold text-slate-950">
                Textbook-Grounded AI (Never Invents Facts)
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Every chapter explanation and quiz question prioritizes your uploaded PDF textbook
                and shows page references. If a question falls outside your uploaded chapter, TIKO
                explicitly flags that boundary instead of guessing.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6">
              <Sparkles className="h-5 w-5 text-purple-700" />
              <h3 className="font-display mt-3 text-lg font-bold text-slate-950">
                Voice + Digital Whiteboard
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Speak via microphone, hear TIKO respond in English or Malayalam, and follow live
                step-by-step equations on the classroom board.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6">
              <HelpCircle className="h-5 w-5 text-blue-600" />
              <h3 className="font-display mt-3 text-lg font-bold text-slate-950">
                Adaptive Quizzes &amp; Weak-Topic Repair
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Combine MCQs, True/False, and Short Answers. ZUVORA identifies weak topics
                automatically and suggests what to revise next.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 lg:col-span-2">
              <ShieldCheck className="h-5 w-5 text-purple-700" />
              <h3 className="font-display mt-3 text-lg font-bold text-slate-950">
                Private Student Workspace &amp; Parental Peace of Mind
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Per-student textbook isolation, optional parent email linking, clear daily study
                planning, saved study notes, and instant account deletion controls.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. MEMBERSHIP PLANS */}
      <section id="pricing" className="border-b border-slate-200 bg-slate-50 py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-purple-700">Membership Plans</p>
            <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-slate-950">
              Transparent pricing with clear daily AI limits
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Start free with real TIKO lessons, and upgrade via Indian UPI, Cards, or Net Banking
              whenever you need higher daily limits.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {plans.map((plan) => {
              const isPro = plan.code === 'PRO';
              return (
                <div
                  key={plan.code}
                  className={`flex flex-col justify-between rounded-xl border p-6 ${
                    isPro
                      ? 'border-blue-600 bg-white shadow-sm'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">{plan.code.replace('_', '+')}</span>
                      <span>{isPro ? 'Most Popular' : plan.comedy_level}</span>
                    </div>
                    <h3 className="font-display mt-2 text-xl font-bold text-slate-950">
                      {plan.name}
                    </h3>
                    <div className="mt-4 flex items-baseline gap-2">
                      <span className="font-mono-num text-3xl font-bold text-slate-950">
                        ₹{plan.price_inr}
                      </span>
                      <span className="text-xs text-slate-500">
                        {plan.price_inr === 0 ? '/ forever' : '/ month'}
                      </span>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-2 border-y border-slate-100 py-3 text-xs text-slate-600">
                      <div>
                        PDFs:{' '}
                        <strong className="font-mono-num text-slate-900">
                          {plan.max_pdfs < 0 ? 'Unlimited (MB/GB)' : plan.max_pdfs}
                        </strong>
                      </div>
                      <div>
                        AI / day:{' '}
                        <strong className="font-mono-num text-slate-900">
                          {plan.max_ai_messages_daily}
                        </strong>
                      </div>
                      <div>
                        Quizzes / day:{' '}
                        <strong className="font-mono-num text-slate-900">
                          {plan.max_quizzes_daily}
                        </strong>
                      </div>
                      <div>
                        Videos:{' '}
                        <strong className="font-mono-num text-slate-900">{plan.max_videos}</strong>
                      </div>
                    </div>

                    <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                      {plan.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <Check className="mt-0.5 h-4 w-4 text-blue-600 shrink-0" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {plan.price_inr === 0 ? (
                    <button
                      onClick={() => onSelectPlan(plan.code)}
                      className="mt-7 w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50"
                    >
                      Start Free
                    </button>
                  ) : (
                    <div className="mt-7 space-y-2">
                      <a
                        href={buildWhatsAppUpgradeUrl({
                          phone: data?.settings?.upgrade_contact_number,
                          planName: plan.name,
                          priceInr: plan.price_inr,
                          studentName: user?.fullName,
                          studentEmail: user?.email,
                          language,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`block w-full rounded-lg px-4 py-2.5 text-center text-sm font-semibold transition-colors ${
                          isPro
                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        Upgrade {plan.code.replace('_', '+')} ({extractLocalDigits(data?.settings?.upgrade_contact_number)})
                      </a>
                      <a
                        href={buildTelUpgradeUrl(data?.settings?.upgrade_contact_number)}
                        className="block w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Call {extractLocalDigits(data?.settings?.upgrade_contact_number)}
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. GENUINE STUDENT REVIEWS */}
      <section className="border-b border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-blue-700">Student Reviews</p>
              <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-slate-950">
                Genuine feedback from verified learners
              </h2>
            </div>
            <button
              onClick={() => onNavigate(user ? 'dashboard' : 'auth')}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              {user ? 'Write Your Review' : 'Sign In to Leave a Review'}
            </button>
          </div>

          {reviews.length === 0 ? (
            <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-8">
              <p className="text-sm font-semibold text-slate-900">
                Verified Reviews Appear Here Only From Real Student Accounts
              </p>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                ZUVORA never publishes fabricated testimonials. Once students complete lessons in
                their dashboard and submit a review, their verified feedback appears here
                automatically.
              </p>
            </div>
          ) : (
            <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-slate-200 bg-slate-50 p-6">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">{rev.student_name}</span>
                    <span className="font-mono-num">{rev.rating}/5</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{rev.grade_level}</p>
                  <p className="mt-3 text-sm leading-relaxed text-slate-700">“{rev.comment}”</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 8. FAQ SECTION */}
      <section id="faq" className="border-b border-slate-200 bg-slate-50 py-16">
        <div className="mx-auto max-w-4xl px-6">
          <p className="text-sm font-semibold text-purple-700">Frequently Asked Questions</p>
          <h2 className="font-display mt-2 text-3xl font-bold tracking-tight text-slate-950">
            Everything students and parents ask first
          </h2>

          <div className="mt-8 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {FAQS.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div key={idx}>
                  <button
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
                  >
                    <span className="text-sm font-semibold text-slate-950">{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-500 transition-transform shrink-0 ${
                        open ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {open && (
                    <div className="px-6 pb-5 text-sm leading-relaxed text-slate-600">{item.a}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 9. FOOTER */}
      <footer className="bg-slate-950 py-12 text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-8 px-6 md:grid-cols-3">
          <div>
            <p className="font-display text-lg font-bold text-white">ZUVORA AI ACADEMY</p>
            <p className="mt-1 text-xs text-blue-300">LEARN SMART. GROW BIG.</p>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Personal AI tuition with TIKO in Malayalam and English. Built for honest,
              textbook-grounded school learning.
            </p>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-semibold text-white">Policies &amp; Safety</p>
            <div className="flex flex-col items-start gap-1.5 text-xs text-slate-400">
              <button onClick={() => onOpenLegal('privacy')} className="hover:text-white">
                Privacy Policy
              </button>
              <button onClick={() => onOpenLegal('terms')} className="hover:text-white">
                Terms of Service
              </button>
              <button onClick={() => onOpenLegal('parental')} className="hover:text-white">
                Parental Guidance &amp; Student Safety
              </button>
            </div>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-semibold text-white">Contact &amp; Support</p>
            <p className="text-xs text-slate-400">
              Email: {data?.settings?.support_email || 'support@zuvora.academy'}
            </p>
            <button
              onClick={() => onOpenLegal('support')}
              className="mt-2 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Contact Support Team
            </button>
          </div>
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-slate-800 px-6 pt-6 text-xs text-slate-500">
          © {new Date().getFullYear()} ZUVORA AI ACADEMY. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
