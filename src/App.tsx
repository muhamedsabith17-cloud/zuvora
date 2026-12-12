import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, CheckSquare, Gamepad2, GraduationCap, LayoutDashboard, X } from 'lucide-react';
import { AuthView } from './components/AuthView';
import { ClassroomView } from './components/ClassroomView';
import { LandingPage } from './components/LandingPage';
import { PdfLibraryView } from './components/PdfLibraryView';
import { PlayLearnView } from './components/PlayLearnView';
import { PricingCheckoutView } from './components/PricingCheckoutView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { QuizCenterView } from './components/QuizCenterView';
import { SecureAdminDashboard } from './components/SecureAdminDashboard';
import { StudentDashboard } from './components/StudentDashboard';
import { TikoGuideWidget } from './components/TikoGuideWidget';
import { VideoLibraryView } from './components/VideoLibraryView';
import { apiFetch, setStudentToken } from './lib/api';
import type { ActivityMode, AppView, AuthUser, LanguageCode, PdfChapter, PublicBootstrap } from './types';

export default function App() {
  const [bootstrap, setBootstrap] = useState<PublicBootstrap | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [userPlan, setUserPlan] = useState<'FREE' | 'PRO' | 'PRO_PLUS'>('FREE');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [view, setView] = useState<AppView>(() =>
    typeof window !== 'undefined' && window.location.pathname === '/secure-admin'
      ? 'secure-admin'
      : 'home'
  );
  const [selectedChapter, setSelectedChapter] = useState<PdfChapter | null>(null);
  const [classroomStageMode, setClassroomStageMode] = useState<'2d' | '3d' | 'video'>('2d');
  const [quizChapter, setQuizChapter] = useState<PdfChapter | null>(null);
  const [playLearnLaunch, setPlayLearnLaunch] = useState<{
    mode?: ActivityMode;
    tab?: 'path' | 'activities' | 'badges' | 'leaderboard';
  }>({});
  const [preferredCheckoutPlan, setPreferredCheckoutPlan] = useState<'FREE' | 'PRO' | 'PRO_PLUS'>('PRO');
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | 'parental' | 'support' | null>(
    null
  );
  const [supportForm, setSupportForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [supportStatus, setSupportStatus] = useState('');

  async function loadBootstrap() {
    try {
      const data = await apiFetch<PublicBootstrap>('/api/public/bootstrap');
      setBootstrap(data);
    } catch {
      // ignore initial error
    }
  }

  async function refreshUserPlan() {
    try {
      const me = await apiFetch<{
        subscription: { planCode: 'FREE' | 'PRO' | 'PRO_PLUS' };
      }>('/api/auth/me');
      setUserPlan(me.subscription.planCode);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname === '/secure-admin') {
        setView('secure-admin');
      } else if (view === 'secure-admin') {
        setView('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [view]);

  function navigateTo(next: AppView) {
    if (
      (next === 'dashboard' ||
        next === 'play-learn' ||
        next === 'classroom' ||
        next === 'pdfs' ||
        next === 'quizzes' ||
        next === 'videos') &&
      !user
    ) {
      setView('auth');
      return;
    }
    if (next !== 'secure-admin' && window.location.pathname === '/secure-admin') {
      window.history.pushState({}, '', '/');
    }
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleLogout() {
    setStudentToken(null);
    setUser(null);
    setUserPlan('FREE');
    setSelectedChapter(null);
    setView('home');
  }

  async function handleSupportSubmit(e: FormEvent) {
    e.preventDefault();
    setSupportStatus('');
    try {
      const res = await apiFetch<{ message: string }>('/api/support', {
        method: 'POST',
        body: JSON.stringify({ ...supportForm, userId: user?.id }),
      });
      setSupportStatus(res.message);
      setSupportForm({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      setSupportStatus(err instanceof Error ? err.message : 'Failed to send request.');
    }
  }

  // Dedicated Hidden Admin Route (/secure-admin) — isolated from student/public navigation
  if (view === 'secure-admin') {
    return (
      <SecureAdminDashboard
        onSettingsChanged={loadBootstrap}
        onExit={() => {
          window.history.pushState({}, '', '/');
          loadBootstrap();
          setView('home');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Announcement Banner if set by Admin */}
      {bootstrap?.settings?.announcement_banner && (
        <div className="bg-blue-700 px-4 py-1.5 text-center text-xs font-medium text-white">
          {bootstrap.settings.announcement_banner}
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            onClick={() => navigateTo('home')}
            className="font-display text-lg font-extrabold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
          >
            ZUVORA
          </button>

          {/* Zone 2: 4-5 Concise Single-Line Navigation Links */}
          {user ? (
            <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
              <button
                onClick={() => navigateTo('dashboard')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-950 ${
                  view === 'dashboard' ? 'font-semibold text-blue-700' : ''
                }`}
              >
                Dashboard
              </button>
              <button
                onClick={() => {
                  setPlayLearnLaunch({ tab: 'path' });
                  navigateTo('play-learn');
                }}
                className={`whitespace-nowrap shrink-0 hover:text-slate-950 ${
                  view === 'play-learn' ? 'font-semibold text-purple-700' : ''
                }`}
              >
                Play &amp; Learn
              </button>
              <button
                onClick={() => navigateTo('classroom')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-950 ${
                  view === 'classroom' ? 'font-semibold text-blue-700' : ''
                }`}
              >
                TIKO Classroom
              </button>
              <button
                onClick={() => navigateTo('pdfs')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-950 ${
                  view === 'pdfs' ? 'font-semibold text-blue-700' : ''
                }`}
              >
                PDF Textbooks
              </button>
              <button
                onClick={() => navigateTo('quizzes')}
                className={`whitespace-nowrap shrink-0 hover:text-slate-950 ${
                  view === 'quizzes' ? 'font-semibold text-blue-700' : ''
                }`}
              >
                Quizzes
              </button>
            </nav>
          ) : (
            <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
              <a
                href="#meet-tiko"
                onClick={() => setView('home')}
                className="whitespace-nowrap shrink-0 hover:text-slate-950"
              >
                Meet TIKO
              </a>
              <a
                href="#demos"
                onClick={() => setView('home')}
                className="whitespace-nowrap shrink-0 hover:text-slate-950"
              >
                Free Demos
              </a>
              <button
                onClick={() => navigateTo('pricing')}
                className="whitespace-nowrap shrink-0 hover:text-slate-950"
              >
                Pricing
              </button>
              <a
                href="#faq"
                onClick={() => setView('home')}
                className="whitespace-nowrap shrink-0 hover:text-slate-950"
              >
                FAQ
              </a>
            </nav>
          )}

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {user ? (
              <button
                onClick={handleLogout}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Sign Out
              </button>
            ) : (
              <button
                onClick={() => navigateTo('auth')}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                Get Started
              </button>
            )}
          </div>
        </div>

      </header>

      {/* Android / Mobile PWA Install Prompt Banner */}
      <PWAInstallButton language={language} />

      {/* Main Content */}
      <main className="pb-20 md:pb-0">
        {view === 'home' && (
          <LandingPage
            data={bootstrap}
            user={user}
            language={language}
            onLanguageChange={setLanguage}
            onNavigate={navigateTo}
            onSelectPlan={(code) => {
              setPreferredCheckoutPlan(code);
              navigateTo('pricing');
            }}
            onOpenLegal={setLegalModal}
          />
        )}

        {view === 'auth' && (
          <AuthView
            onSuccess={(u) => {
              setUser(u);
              setLanguage(u.preferredLanguage);
              refreshUserPlan();
              setView('dashboard');
            }}
            onCancel={() => setView('home')}
          />
        )}

        {view === 'dashboard' && user && (
          <StudentDashboard
            courses={bootstrap?.courses ?? []}
            lessons={bootstrap?.lessons ?? []}
            language={language}
            upgradePhone={bootstrap?.settings?.upgrade_contact_number}
            onLanguageChange={setLanguage}
            onNavigate={navigateTo}
            onLaunchPlayLearn={(mode, tab) => {
              setPlayLearnLaunch({ mode, tab });
              navigateTo('play-learn');
            }}
            onLogout={handleLogout}
          />
        )}

        {view === 'play-learn' && user && (
          <PlayLearnView
            language={language}
            onLanguageChange={setLanguage}
            initialMode={playLearnLaunch.mode}
            initialTab={playLearnLaunch.tab}
            onOpenClassroom={() => navigateTo('classroom')}
            pdfVoiceDefault={bootstrap?.settings?.pdf_teaching_ai_voice_default !== 'false'}
            supportedVoiceLanguages={
              (bootstrap?.settings?.supported_voice_languages || 'en,ml')
                .split(',')
                .map((s) => (s.trim() === 'ml' ? 'ml' : 'en')) as LanguageCode[]
            }
          />
        )}

        {view === 'classroom' && user && (
          <ClassroomView
            studentName={user.fullName}
            language={language}
            onLanguageChange={setLanguage}
            selectedChapter={selectedChapter}
            onSelectChapter={setSelectedChapter}
            onGoToPdfs={() => navigateTo('pdfs')}
            onLaunchQuizFromChapter={(ch) => {
              setQuizChapter(ch);
              navigateTo('quizzes');
            }}
            initialStageMode={classroomStageMode}
            pdfVoiceDefault={bootstrap?.settings?.pdf_teaching_ai_voice_default !== 'false'}
            supportedVoiceLanguages={
              (bootstrap?.settings?.supported_voice_languages || 'en,ml')
                .split(',')
                .map((s) => (s.trim() === 'ml' ? 'ml' : 'en')) as LanguageCode[]
            }
          />
        )}

        {view === 'pdfs' && user && (
          <PdfLibraryView
            language={language}
            onLanguageChange={setLanguage}
            onTeachChapter={(ch) => {
              setSelectedChapter(ch);
              setClassroomStageMode('2d');
              navigateTo('classroom');
            }}
            onWatchVideo={(ch) => {
              setSelectedChapter(ch);
              setClassroomStageMode('video');
              navigateTo('classroom');
            }}
            onGenerateQuiz={(ch) => {
              setQuizChapter(ch);
              navigateTo('quizzes');
            }}
          />
        )}

        {view === 'videos' && user && (
          <VideoLibraryView
            courses={bootstrap?.courses ?? []}
            lessons={bootstrap?.lessons ?? []}
            userPlan={userPlan}
            language={language}
            upgradePhone={bootstrap?.settings?.upgrade_contact_number}
            onLanguageChange={setLanguage}
            onUpgradePrompt={() => navigateTo('pricing')}
            pdfVoiceDefault={bootstrap?.settings?.pdf_teaching_ai_voice_default !== 'false'}
            supportedVoiceLanguages={
              (bootstrap?.settings?.supported_voice_languages || 'en,ml')
                .split(',')
                .map((s) => (s.trim() === 'ml' ? 'ml' : 'en')) as LanguageCode[]
            }
          />
        )}

        {view === 'quizzes' && user && (
          <QuizCenterView language={language} initialChapter={quizChapter} />
        )}

        {view === 'pricing' && (
          <PricingCheckoutView
            plans={bootstrap?.plans ?? []}
            user={user}
            gatewayConfigured={Boolean(bootstrap?.integrations.paymentGateway.configured)}
            initialPlan={preferredCheckoutPlan}
            upgradePhone={bootstrap?.settings?.upgrade_contact_number}
            language={language}
            onRequireAuth={() => navigateTo('auth')}
            onPlanActivated={() => refreshUserPlan()}
          />
        )}
      </main>

      {/* Legal, Parental Guidance & Support Modal */}
      {legalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-950 capitalize">
                {legalModal === 'parental'
                  ? 'Parental Guidance & Safety'
                  : legalModal === 'support'
                    ? 'Contact ZUVORA Support'
                    : legalModal === 'privacy'
                      ? 'Privacy Policy'
                      : 'Terms of Service'}
              </h2>
              <button onClick={() => setLegalModal(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            {legalModal === 'privacy' && (
              <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-600">
                <p>
                  ZUVORA AI ACADEMY collects only the minimum profile details required to deliver
                  personalized lessons, save quiz progress, and manage memberships.
                </p>
                <p>
                  Uploaded textbook PDFs are strictly scoped to your student account and never shared
                  with other students. You may delete your account and all files permanently from
                  Account Settings at any time.
                </p>
              </div>
            )}

            {legalModal === 'terms' && (
              <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-600">
                <p>
                  AI explanations are grounded on uploaded textbook chapters where provided and
                  never replace official school examinations or certified teachers.
                </p>
                <p>
                  Paid plans (PRO and PRO+) are activated only after server-side Razorpay signature
                  verification and remain active for 30 days per billing cycle.
                </p>
              </div>
            )}

            {legalModal === 'parental' && (
              <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-600">
                <p>
                  {bootstrap?.settings?.parental_guidance_notice ||
                    'Students under 13 should use ZUVORA with parental supervision.'}
                </p>
                <p>
                  Parents can link an optional guardian email during registration or inside Account
                  Settings.
                </p>
              </div>
            )}

            {legalModal === 'support' && (
              <form onSubmit={handleSupportSubmit} className="mt-4 space-y-3">
                <input
                  required
                  placeholder="Your Name"
                  value={supportForm.name}
                  onChange={(e) => setSupportForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  type="email"
                  placeholder="Email Address"
                  value={supportForm.email}
                  onChange={(e) => setSupportForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Subject"
                  value={supportForm.subject}
                  onChange={(e) => setSupportForm((f) => ({ ...f, subject: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <textarea
                  required
                  rows={3}
                  placeholder="How can our team help?"
                  value={supportForm.message}
                  onChange={(e) => setSupportForm((f) => ({ ...f, message: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                {supportStatus && <p className="text-xs font-semibold text-blue-700">{supportStatus}</p>}
                <button
                  type="submit"
                  className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Send Support Request
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Mobile & Android Thumb-Zone Bottom Tab Bar */}
      {user && (
        <nav
          aria-label="Mobile Navigation"
          className="fixed right-0 bottom-0 left-0 z-40 grid h-[60px] grid-cols-5 items-center border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
        >
          <button
            onClick={() => navigateTo('dashboard')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'dashboard' ? 'text-sky-600 font-semibold' : 'text-slate-600'
            }`}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span className="truncate">{language === 'ml' ? 'ഹോം' : 'Home'}</span>
          </button>
          <button
            onClick={() => navigateTo('classroom')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'classroom' ? 'text-sky-600 font-semibold' : 'text-slate-600'
            }`}
          >
            <GraduationCap className="h-5 w-5" />
            <span className="truncate">{language === 'ml' ? 'ക്ലാസ്സ്' : 'Class'}</span>
          </button>
          <button
            onClick={() => navigateTo('pdfs')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'pdfs' ? 'text-sky-600 font-semibold' : 'text-slate-600'
            }`}
          >
            <BookOpen className="h-5 w-5" />
            <span className="truncate">PDF</span>
          </button>
          <button
            onClick={() => {
              setPlayLearnLaunch({ tab: 'path' });
              navigateTo('play-learn');
            }}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'play-learn' ? 'text-sky-600 font-semibold' : 'text-slate-600'
            }`}
          >
            <Gamepad2 className="h-5 w-5" />
            <span className="truncate">{language === 'ml' ? 'കളി' : 'Play'}</span>
          </button>
          <button
            onClick={() => navigateTo('quizzes')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'quizzes' ? 'text-sky-600 font-semibold' : 'text-slate-600'
            }`}
          >
            <CheckSquare className="h-5 w-5" />
            <span className="truncate">{language === 'ml' ? 'ക്വിസ്' : 'Quiz'}</span>
          </button>
        </nav>
      )}

      {/* Floating Side Unicorn Admin Launcher */}
      <button
        type="button"
        onClick={() => {
          window.history.pushState({}, '', '/secure-admin');
          setView('secure-admin');
        }}
        aria-label="Open Admin Console"
        title="Admin Panel"
        className="fixed right-3 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-1 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur-sm transition-transform hover:scale-105 active:scale-95"
      >
        <img
          src="/assets/aistudio/image_5a722bfc.png"
          alt="Unicorn Admin Icon"
          className="h-11 w-11 object-contain"
        />
        <span className="text-[10px] font-bold tracking-tight text-slate-800">Admin</span>
      </button>

      {/* Floating Side Monkey AI Guide Launcher (Opposite Admin Unicorn) */}
      <TikoGuideWidget
        language={language}
        currentView={view}
        isLoggedIn={Boolean(user)}
        onLanguageChange={setLanguage}
        onNavigate={navigateTo}
      />

      <OfflineIndicator language={language} />
    </div>
  );
}
