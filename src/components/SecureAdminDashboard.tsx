import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Lock, LogOut, MessageCircle, Phone, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { apiFetch, getAdminToken, setAdminToken } from '../lib/api';
import {
  buildTelUpgradeUrl,
  buildWhatsAppUpgradeUrl,
  DEFAULT_UPGRADE_NUMBER,
  extractLocalDigits,
} from '../lib/upgradeContact';

type AdminModule =
  | 'overview'
  | 'students'
  | 'courses'
  | 'tiko'
  | 'gamification'
  | 'pdfs'
  | 'videos'
  | 'demos'
  | 'quizzes'
  | 'memberships'
  | 'payments'
  | 'revenue'
  | 'settings'
  | 'support'
  | 'security';

export function SecureAdminDashboard({
  onExit,
  onSettingsChanged,
}: {
  onExit: () => void;
  onSettingsChanged?: () => void;
}) {
  const [status, setStatus] = useState<{
    requiresInitialSetup: boolean;
    envPasscodeConfigured: boolean;
    mfaEnabled: boolean;
  } | null>(null);
  const [adminUser, setAdminUser] = useState<{ email: string; fullName: string } | null>(null);
  const [module, setModule] = useState<AdminModule>('overview');

  // Auth form
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('ZUVORA Administrator');
  const [password, setPassword] = useState('');
  const [mfaPin, setMfaPin] = useState('');
  const [authError, setAuthError] = useState('');

  // Module data
  const [overview, setOverview] = useState<{
    metrics: Record<string, number>;
    revenueByPlan: Array<{ plan_code: string; count: number; total_inr: number }>;
    recentEntries?: Array<{
      id: string;
      event_type: string;
      details: string;
      created_at: string;
      full_name: string | null;
      email: string | null;
      active_plan: string | null;
    }>;
  } | null>(null);
  const [students, setStudents] = useState<Array<Record<string, string>>>([]);
  const [courses, setCourses] = useState<Array<Record<string, unknown>>>([]);
  const [lessons, setLessons] = useState<Array<Record<string, unknown>>>([]);
  const [demos, setDemos] = useState<Array<Record<string, unknown>>>([]);
  const [pdfs, setPdfs] = useState<Array<Record<string, unknown>>>([]);
  const [quizzes, setQuizzes] = useState<Array<Record<string, unknown>>>([]);
  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [tickets, setTickets] = useState<Array<Record<string, string>>>([]);
  const [logs, setLogs] = useState<Array<Record<string, string>>>([]);

  // Forms
  const [newCourse, setNewCourse] = useState({ title: '', subject: 'Mathematics', gradeLevel: 'Grade 8', description: '' });
  const [newLesson, setNewLesson] = useState({
    courseId: '',
    title: '',
    description: '',
    chapterNumber: '1',
    videoUrl: '',
    requiredPlan: 'FREE',
  });
  const [playLearnCfg, setPlayLearnCfg] = useState<{
    levels: Array<Record<string, unknown>>;
    badges: Array<Record<string, unknown>>;
    missions: Array<Record<string, unknown>>;
    challenges: Array<Record<string, unknown>>;
    learningPaths: Array<Record<string, unknown>>;
    miniGames: Array<Record<string, unknown>>;
  } | null>(null);
  const [newChallenge, setNewChallenge] = useState({
    title: '',
    subject: 'Mathematics',
    prompt: '',
    optionsCsv: '',
    correctAnswer: '',
    explanation: '',
    xpReward: '45',
  });
  const [newBadge, setNewBadge] = useState({
    title: '',
    description: '',
    xpBonus: '30',
    ruleType: 'activities_completed',
    ruleThreshold: '3',
  });
  const [msg, setMsg] = useState('');

  useEffect(() => {
    apiFetch<{ requiresInitialSetup: boolean; envPasscodeConfigured: boolean; mfaEnabled: boolean }>(
      '/api/admin/status'
    )
      .then(setStatus)
      .catch(() => {});

    if (getAdminToken()) {
      apiFetch<{ admin: { email: string; fullName?: string } }>('/api/admin/me', {
        useAdminToken: true,
      })
        .then((res) => {
          setAdminUser({
            email: res.admin.email,
            fullName: res.admin.fullName || 'ZUVORA Administrator',
          });
          return loadAllAdminData();
        })
        .catch(() => {
          setAdminToken(null);
        });
    }
  }, []);

  async function loadAllAdminData() {
    const [ov, st, co, pd, qz, py, sup, lg, pub, pl] = await Promise.all([
      apiFetch<{
        metrics: Record<string, number>;
        revenueByPlan: Array<{ plan_code: string; count: number; total_inr: number }>;
        recentEntries?: Array<{
          id: string;
          event_type: string;
          details: string;
          created_at: string;
          full_name: string | null;
          email: string | null;
          active_plan: string | null;
        }>;
      }>('/api/admin/overview', { useAdminToken: true }),
      apiFetch<{ students: Array<Record<string, string>> }>('/api/admin/students', { useAdminToken: true }),
      apiFetch<{ courses: Array<Record<string, unknown>>; lessons: Array<Record<string, unknown>>; demos: Array<Record<string, unknown>> }>('/api/admin/courses', { useAdminToken: true }),
      apiFetch<{ pdfs: Array<Record<string, unknown>> }>('/api/admin/pdfs', { useAdminToken: true }),
      apiFetch<{ quizzes: Array<Record<string, unknown>> }>('/api/admin/quizzes', { useAdminToken: true }),
      apiFetch<{ payments: Array<Record<string, unknown>> }>('/api/admin/payments', { useAdminToken: true }),
      apiFetch<{ tickets: Array<Record<string, string>> }>('/api/admin/support', { useAdminToken: true }),
      apiFetch<{ logs: Array<Record<string, string>> }>('/api/admin/security-logs', { useAdminToken: true }),
      apiFetch<{ plans: Array<Record<string, unknown>>; settings: Record<string, string> }>('/api/public/bootstrap'),
      apiFetch<{
        levels: Array<Record<string, unknown>>;
        badges: Array<Record<string, unknown>>;
        missions: Array<Record<string, unknown>>;
        challenges: Array<Record<string, unknown>>;
        learningPaths: Array<Record<string, unknown>>;
        miniGames: Array<Record<string, unknown>>;
      }>('/api/admin/play-learn', { useAdminToken: true }),
    ]);
    setOverview(ov);
    setStudents(st.students);
    setCourses(co.courses);
    setLessons(co.lessons);
    setDemos(co.demos);
    if (!newLesson.courseId && co.courses[0]) {
      setNewLesson((l) => ({ ...l, courseId: String(co.courses[0].id) }));
    }
    setPdfs(pd.pdfs);
    setQuizzes(qz.quizzes);
    setPayments(py.payments);
    setTickets(sup.tickets);
    setLogs(lg.logs);
    setPlans(pub.plans);
    setSettings(pub.settings);
    setPlayLearnCfg(pl);
  }

  async function handleAdminAuth(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    try {
      const endpoint = status?.requiresInitialSetup ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await apiFetch<{ token: string; admin: { email: string; fullName: string } }>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify({ email, fullName, password, mfaPin }),
        }
      );
      setAdminToken(res.token);
      setAdminUser(res.admin);
      await loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    }
  }

  async function handleVideoFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('video', file);
    const token = getAdminToken();
    const resp = await fetch('/api/admin/videos/upload', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const data = (await resp.json()) as { videoUrl?: string; error?: string };
    if (resp.ok && data.videoUrl) {
      setNewLesson((l) => ({ ...l, videoUrl: data.videoUrl! }));
      setMsg('Video file uploaded cleanly and attached to lesson URL.');
    } else {
      setMsg(data.error || 'Video upload failed.');
    }
  }

  if (!adminUser) {
    return (
      <div className="min-h-screen bg-slate-950 px-6 py-16 text-white">
        <div className="mx-auto max-w-md rounded-xl border border-slate-800 bg-slate-900 p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white p-1.5">
              <img
                src="/assets/aistudio/image_5a722bfc.png"
                alt="Unicorn Admin"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-blue-400">
                <Lock className="h-3.5 w-3.5" />
                <span className="text-xs font-semibold">Unicorn Admin Portal</span>
              </div>
              <h1 className="font-display text-xl font-bold">
                {status?.requiresInitialSetup
                  ? 'First-Run Admin Setup'
                  : 'ZUVORA Admin Sign In'}
              </h1>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">
            {status?.requiresInitialSetup
              ? 'Claim administrator ownership once by setting a strong password and optional 6-digit MFA PIN.'
              : 'Sign in to see who entered, total students, and total money received.'}
          </p>

          {authError && (
            <div className="mt-4 rounded-lg border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-300">
              {authError}
            </div>
          )}

          <form onSubmit={handleAdminAuth} className="mt-5 space-y-4">
            {status?.requiresInitialSetup && (
              <div>
                <label className="block text-xs font-semibold text-slate-300">Admin Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-300">
                {status?.requiresInitialSetup ? 'Admin Email' : 'Admin Email (Optional)'}
              </label>
              <input
                type="email"
                required={Boolean(status?.requiresInitialSetup)}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={status?.requiresInitialSetup ? 'admin@example.com' : 'Optional — or enter password below'}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300">
                {status?.envPasscodeConfigured ? 'Admin Passcode (from Secrets)' : 'Admin Password (6+ chars)'}
              </label>
              <input
                type="password"
                required
                minLength={status?.envPasscodeConfigured ? 1 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            {(status?.requiresInitialSetup || status?.mfaEnabled) && (
              <div>
                <label className="block text-xs font-semibold text-slate-300">
                  6-Digit MFA PIN {status?.requiresInitialSetup ? '(Optional)' : '(Required)'}
                </label>
                <input
                  type="password"
                  maxLength={6}
                  value={mfaPin}
                  onChange={(e) => setMfaPin(e.target.value)}
                  placeholder="6 digits"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            )}
            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              {status?.requiresInitialSetup ? 'Claim Admin Access' : 'Verify & Enter Console'}
            </button>
          </form>

          <button onClick={onExit} className="mt-4 w-full text-center text-xs text-slate-400 hover:text-white">
            ← Exit to ZUVORA Home
          </button>
        </div>
      </div>
    );
  }

  const modules: Array<{ id: AdminModule; label: string }> = [
    { id: 'overview', label: '01. Overview & Analytics' },
    { id: 'students', label: '02. Student Management' },
    { id: 'courses', label: '03. Course Management' },
    { id: 'tiko', label: '04. AI Teacher & Voice' },
    { id: 'gamification', label: '05. Play & Learn Controls' },
    { id: 'pdfs', label: '06. PDF Library' },
    { id: 'videos', label: '07. Video Management' },
    { id: 'demos', label: '08. Demo Class Management' },
    { id: 'quizzes', label: '09. Quiz & Exam Management' },
    { id: 'memberships', label: '10. Membership Management' },
    { id: 'payments', label: '11. Payment Records' },
    { id: 'revenue', label: '12. Revenue Reports' },
    { id: 'settings', label: '13. Website Settings' },
    { id: 'support', label: '14. User Support' },
    { id: 'security', label: '15. Security Logs' },
  ];

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-950 px-6 py-3.5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white p-1">
            <img
              src="/assets/aistudio/image_5a722bfc.png"
              alt="Unicorn Admin"
              className="h-full w-full object-contain"
            />
          </div>
          <span className="font-display text-sm font-bold">ZUVORA Admin Console</span>
          <span className="text-xs text-slate-400">· {adminUser.email}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={onExit}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-800"
          >
            ← Back to App
          </button>
          <button
            onClick={() => {
              setAdminToken(null);
              setAdminUser(null);
              onExit();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Secure Logout
          </button>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 px-6 py-6 lg:grid-cols-12">
        <aside className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 lg:col-span-3 h-fit">
          {modules.map((m) => (
            <button
              key={m.id}
              onClick={() => {
                setModule(m.id);
                setMsg('');
              }}
              className={`w-full rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                module === m.id ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {m.label}
            </button>
          ))}
        </aside>

        <main className="space-y-4 lg:col-span-9">
          {msg && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-800">
              {msg}
            </div>
          )}

          {module === 'overview' && overview && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  {
                    label: 'Total Students',
                    sub: `${overview.metrics.paidStudents ?? 0} Paid · ${overview.metrics.freeStudents ?? 0} Free`,
                    val: overview.metrics.totalStudents,
                  },
                  {
                    label: 'Total Money Received',
                    sub: 'Verified Earnings',
                    val: `₹${overview.metrics.totalRevenue}`,
                  },
                  {
                    label: 'Total Logins / Entries',
                    sub: 'Student Sign-ins',
                    val: overview.metrics.totalLogins ?? 0,
                  },
                  { label: 'Uploaded PDFs', sub: 'Study Material', val: overview.metrics.totalPdfs },
                  { label: 'Quiz Attempts', sub: 'Practice Runs', val: overview.metrics.totalAttempts },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-xs font-medium text-slate-500">{stat.label}</p>
                    <p className="font-mono-num mt-1 text-2xl font-bold text-slate-950">{stat.val}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{stat.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                {/* Who Entered / Logged In */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-sm font-bold text-slate-950">
                        Who Entered &amp; Signed In ({overview.recentEntries?.length ?? 0})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Live activity of everyone who joined or logged into ZUVORA
                      </p>
                    </div>
                    <button
                      onClick={() => setModule('students')}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      All Students →
                    </button>
                  </div>

                  {!overview.recentEntries || overview.recentEntries.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">
                      No student logins recorded yet.
                    </p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="py-2 pr-3">Student</th>
                            <th className="py-2 pr-3">Event</th>
                            <th className="py-2 pr-3">Plan</th>
                            <th className="py-2">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {overview.recentEntries.map((entry) => (
                            <tr key={entry.id}>
                              <td className="py-2 pr-3">
                                <p className="font-semibold text-slate-900">
                                  {entry.full_name || 'Student'}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {entry.email || entry.details}
                                </p>
                              </td>
                              <td className="py-2 pr-3">
                                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                  {entry.event_type === 'STUDENT_REGISTERED'
                                    ? 'New Sign Up'
                                    : entry.event_type === 'ADMIN_LOGIN'
                                      ? 'Admin Sign In'
                                      : 'Signed In'}
                                </span>
                              </td>
                              <td className="py-2 pr-3 font-semibold text-blue-700">
                                {(entry.active_plan || 'FREE').replace('_', '+')}
                              </td>
                              <td className="font-mono-num py-2 text-[11px] text-slate-500">
                                {new Date(entry.created_at).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Money Received Breakdown */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-sm font-bold text-slate-950">
                        Money Received Summary
                      </h2>
                      <p className="text-xs text-slate-500">
                        Verified earnings across plans
                      </p>
                    </div>
                    <button
                      onClick={() => setModule('payments')}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Payments →
                    </button>
                  </div>

                  <p className="font-mono-num mt-3 text-3xl font-bold text-emerald-700">
                    ₹{overview.metrics.totalRevenue}
                  </p>

                  <div className="mt-4 space-y-2 text-xs">
                    {overview.revenueByPlan.length === 0 ? (
                      <p className="text-slate-500">
                        No verified payments yet. Upgrade payments verified by gateway or admin appear here automatically.
                      </p>
                    ) : (
                      overview.revenueByPlan.map((r) => (
                        <div
                          key={r.plan_code}
                          className="flex items-center justify-between rounded-lg bg-slate-50 px-3.5 py-2.5"
                        >
                          <span className="font-semibold text-slate-800">
                            {r.plan_code.replace('_', '+')} ({r.count} paid)
                          </span>
                          <span className="font-mono-num font-bold text-slate-950">₹{r.total_inr}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {module === 'students' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Student Accounts ({students.length})</h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2">Name</th>
                      <th className="py-2">Email</th>
                      <th className="py-2">Plan</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((st) => (
                      <tr key={st.id}>
                        <td className="py-2.5 font-semibold">{st.full_name}</td>
                        <td className="py-2.5">{st.email}</td>
                        <td className="py-2.5">
                          <select
                            value={st.active_plan || 'FREE'}
                            onChange={async (e) => {
                              await apiFetch(`/api/admin/students/${st.id}`, {
                                method: 'PATCH',
                                useAdminToken: true,
                                body: JSON.stringify({ planCode: e.target.value }),
                              });
                              loadAllAdminData();
                            }}
                            className="rounded border border-slate-300 px-2 py-1"
                          >
                            <option value="FREE">FREE</option>
                            <option value="PRO">PRO</option>
                            <option value="PRO_PLUS">PRO_PLUS</option>
                          </select>
                        </td>
                        <td className="py-2.5">{st.status}</td>
                        <td className="py-2.5 flex flex-wrap items-center gap-2.5">
                          <a
                            href={buildWhatsAppUpgradeUrl({
                              phone: settings.upgrade_contact_number,
                              planName: 'ZUVORA PRO',
                              studentName: st.full_name,
                              studentEmail: st.email,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-emerald-700 hover:underline"
                          >
                            Upgrade ({extractLocalDigits(settings.upgrade_contact_number)})
                          </a>
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/admin/students/${st.id}`, {
                                method: 'PATCH',
                                useAdminToken: true,
                                body: JSON.stringify({ planCode: 'PRO', recordPayment: true }),
                              });
                              setMsg(`Recorded paid PRO upgrade for ${st.full_name}.`);
                              loadAllAdminData();
                            }}
                            className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            +Paid PRO
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/admin/students/${st.id}`, {
                                method: 'PATCH',
                                useAdminToken: true,
                                body: JSON.stringify({
                                  status: st.status === 'active' ? 'suspended' : 'active',
                                }),
                              });
                              loadAllAdminData();
                            }}
                            className="text-blue-700 hover:underline"
                          >
                            {st.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/admin/students/${st.id}`, {
                                method: 'DELETE',
                                useAdminToken: true,
                              });
                              loadAllAdminData();
                            }}
                            className="text-red-600 hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {module === 'courses' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Course Management</h2>
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  placeholder="Course Title"
                  value={newCourse.title}
                  onChange={(e) => setNewCourse((c) => ({ ...c, title: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  placeholder="Subject"
                  value={newCourse.subject}
                  onChange={(e) => setNewCourse((c) => ({ ...c, subject: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  placeholder="Grade Level"
                  value={newCourse.gradeLevel}
                  onChange={(e) => setNewCourse((c) => ({ ...c, gradeLevel: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  onClick={async () => {
                    await apiFetch('/api/admin/courses', {
                      method: 'POST',
                      useAdminToken: true,
                      body: JSON.stringify(newCourse),
                    });
                    setNewCourse({ title: '', subject: 'Mathematics', gradeLevel: 'Grade 8', description: '' });
                    loadAllAdminData();
                  }}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Add Course
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {courses.map((c) => (
                  <div key={String(c.id)} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-bold">{String(c.title)}</p>
                      <p className="text-slate-500">
                        {String(c.subject)} · {String(c.grade_level)}
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/courses/${c.id}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ isPublished: !c.is_published }),
                          });
                          loadAllAdminData();
                        }}
                        className="text-blue-700"
                      >
                        {c.is_published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/courses/${c.id}`, {
                            method: 'DELETE',
                            useAdminToken: true,
                          });
                          loadAllAdminData();
                        }}
                        className="text-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(module === 'tiko' || module === 'settings') && (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">
                {module === 'tiko' ? 'AI Teacher & Voice Rules Configuration' : 'Website & Safety Settings'}
              </h2>

              <div className="grid gap-4 rounded-lg border border-blue-200 bg-blue-50/50 p-4 sm:grid-cols-2 text-xs">
                <label className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                  <span>Demo Video AI Voice (Recommended: OFF)</span>
                  <select
                    value={settings.demo_video_ai_voice || 'false'}
                    onChange={(e) => setSettings((s) => ({ ...s, demo_video_ai_voice: e.target.value }))}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1"
                  >
                    <option value="false">OFF (Subtitles & Visuals Only)</option>
                    <option value="true">ON</option>
                  </select>
                </label>

                <label className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                  <span>PDF Teaching AI Voice Default (Recommended: ON)</span>
                  <select
                    value={settings.pdf_teaching_ai_voice_default || 'true'}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, pdf_teaching_ai_voice_default: e.target.value }))
                    }
                    className="rounded border border-slate-300 bg-white px-2.5 py-1"
                  >
                    <option value="true">ON by Default</option>
                    <option value="false">OFF (Text-Only Default)</option>
                  </select>
                </label>

                <label className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                  <span>Supported Voice Languages</span>
                  <select
                    value={settings.supported_voice_languages || 'en,ml'}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, supported_voice_languages: e.target.value }))
                    }
                    className="rounded border border-slate-300 bg-white px-2.5 py-1"
                  >
                    <option value="en,ml">English &amp; Malayalam (en,ml)</option>
                    <option value="en">English Only (en)</option>
                    <option value="ml">Malayalam Only (ml)</option>
                  </select>
                </label>

                <label className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                  <span>Play &amp; Learn Gamification</span>
                  <select
                    value={settings.gamification_enabled || 'true'}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, gamification_enabled: e.target.value }))
                    }
                    className="rounded border border-slate-300 bg-white px-2.5 py-1"
                  >
                    <option value="true">Enabled</option>
                    <option value="false">Disabled</option>
                  </select>
                </label>

                <label className="flex items-center justify-between gap-2 font-semibold text-slate-900 sm:col-span-2">
                  <span>Upgrade Contact Number (WhatsApp &amp; Call)</span>
                  <input
                    type="tel"
                    value={settings.upgrade_contact_number ?? DEFAULT_UPGRADE_NUMBER}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, upgrade_contact_number: e.target.value }))
                    }
                    placeholder="9656773532"
                    className="w-48 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono-num"
                  />
                </label>
              </div>

              {Object.entries(settings).map(([k, v]) => (
                <div key={k}>
                  <label className="block text-xs font-semibold text-slate-600">{k}</label>
                  <input
                    value={v}
                    onChange={(e) => setSettings((s) => ({ ...s, [k]: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              ))}
              <button
                onClick={async () => {
                  await apiFetch('/api/admin/settings', {
                    method: 'PATCH',
                    useAdminToken: true,
                    body: JSON.stringify(settings),
                  });
                  onSettingsChanged?.();
                  setMsg('Settings saved to database.');
                }}
                className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white"
              >
                Save All Settings
              </button>
            </div>
          )}

          {module === 'gamification' && playLearnCfg && (
            <div className="space-y-6">
              {/* XP Rewards & Gamification Toggle */}
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="font-display text-base font-bold">
                  XP Rewards &amp; Gamification Controls
                </h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-5 text-xs">
                  <label>
                    Gamification Status
                    <select
                      value={settings.gamification_enabled || 'true'}
                      onChange={(e) => setSettings((s) => ({ ...s, gamification_enabled: e.target.value }))}
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                    >
                      <option value="true">Enabled</option>
                      <option value="false">Disabled</option>
                    </select>
                  </label>
                  {[
                    { k: 'xp_per_lesson', label: 'XP / Lesson' },
                    { k: 'xp_per_activity', label: 'XP / Activity' },
                    { k: 'xp_per_quiz_pass', label: 'XP / Quiz Pass' },
                    { k: 'xp_per_chapter_complete', label: 'XP / Chapter Done' },
                  ].map((item) => (
                    <label key={item.k}>
                      {item.label}
                      <input
                        type="number"
                        value={settings[item.k] || '25'}
                        onChange={(e) => setSettings((s) => ({ ...s, [item.k]: e.target.value }))}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 font-mono-num"
                      />
                    </label>
                  ))}
                </div>
                <button
                  onClick={async () => {
                    await apiFetch('/api/admin/settings', {
                      method: 'PATCH',
                      useAdminToken: true,
                      body: JSON.stringify(settings),
                    });
                    setMsg('XP rewards and gamification controls saved.');
                  }}
                  className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Save XP Rules
                </button>
              </div>

              {/* Create Daily Challenge */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs">
                <h2 className="font-display text-base font-bold">Daily Brain Challenges</h2>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <input
                    placeholder="Challenge Title"
                    value={newChallenge.title}
                    onChange={(e) => setNewChallenge((c) => ({ ...c, title: e.target.value }))}
                    className="rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    placeholder="Subject"
                    value={newChallenge.subject}
                    onChange={(e) => setNewChallenge((c) => ({ ...c, subject: e.target.value }))}
                    className="rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    type="number"
                    placeholder="XP Reward"
                    value={newChallenge.xpReward}
                    onChange={(e) => setNewChallenge((c) => ({ ...c, xpReward: e.target.value }))}
                    className="rounded border border-slate-300 px-3 py-2 font-mono-num"
                  />
                  <input
                    placeholder="Question Prompt"
                    value={newChallenge.prompt}
                    onChange={(e) => setNewChallenge((c) => ({ ...c, prompt: e.target.value }))}
                    className="sm:col-span-3 rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    placeholder="Options (comma separated, e.g. 1/4, 1/2, 3/4, 1/8)"
                    value={newChallenge.optionsCsv}
                    onChange={(e) => setNewChallenge((c) => ({ ...c, optionsCsv: e.target.value }))}
                    className="sm:col-span-2 rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    placeholder="Exact Correct Option"
                    value={newChallenge.correctAnswer}
                    onChange={(e) => setNewChallenge((c) => ({ ...c, correctAnswer: e.target.value }))}
                    className="rounded border border-slate-300 px-3 py-2"
                  />
                  <input
                    placeholder="Explanation shown after submission"
                    value={newChallenge.explanation}
                    onChange={(e) => setNewChallenge((c) => ({ ...c, explanation: e.target.value }))}
                    className="sm:col-span-2 rounded border border-slate-300 px-3 py-2"
                  />
                  <button
                    onClick={async () => {
                      const opts = newChallenge.optionsCsv
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);
                      await apiFetch('/api/admin/gamification/challenges', {
                        method: 'POST',
                        useAdminToken: true,
                        body: JSON.stringify({
                          ...newChallenge,
                          options: opts,
                          xpReward: Number(newChallenge.xpReward),
                        }),
                      });
                      setNewChallenge({
                        title: '',
                        subject: 'Mathematics',
                        prompt: '',
                        optionsCsv: '',
                        correctAnswer: '',
                        explanation: '',
                        xpReward: '45',
                      });
                      setMsg('Daily Brain Challenge created.');
                      loadAllAdminData();
                    }}
                    className="rounded-lg bg-purple-700 px-4 py-2 font-semibold text-white"
                  >
                    Publish Daily Challenge
                  </button>
                </div>

                <div className="mt-4 divide-y divide-slate-100">
                  {playLearnCfg.challenges.map((ch) => (
                    <div key={String(ch.id)} className="flex items-center justify-between py-2">
                      <div>
                        <span className="font-bold">{String(ch.title)}</span> ({String(ch.challenge_date)} ·{' '}
                        {String(ch.xp_reward)} XP)
                      </div>
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/gamification/challenges/${ch.id}`, {
                            method: 'DELETE',
                            useAdminToken: true,
                          });
                          loadAllAdminData();
                        }}
                        className="text-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Manage Badges & Mini Games */}
              <div className="grid gap-6 lg:grid-cols-2 text-xs">
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="font-display text-base font-bold">Manage Achievement Badges</h2>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <input
                      placeholder="Badge Title"
                      value={newBadge.title}
                      onChange={(e) => setNewBadge((b) => ({ ...b, title: e.target.value }))}
                      className="rounded border border-slate-300 px-2.5 py-1.5"
                    />
                    <input
                      placeholder="Bonus XP"
                      type="number"
                      value={newBadge.xpBonus}
                      onChange={(e) => setNewBadge((b) => ({ ...b, xpBonus: e.target.value }))}
                      className="rounded border border-slate-300 px-2.5 py-1.5 font-mono-num"
                    />
                    <input
                      placeholder="Description"
                      value={newBadge.description}
                      onChange={(e) => setNewBadge((b) => ({ ...b, description: e.target.value }))}
                      className="sm:col-span-2 rounded border border-slate-300 px-2.5 py-1.5"
                    />
                    <select
                      value={newBadge.ruleType}
                      onChange={(e) => setNewBadge((b) => ({ ...b, ruleType: e.target.value }))}
                      className="rounded border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="activities_completed">Activities Completed</option>
                      <option value="streak_days">Streak Days</option>
                      <option value="xp_total">Total XP</option>
                      <option value="high_score_sessions">80%+ Score Sessions</option>
                    </select>
                    <button
                      onClick={async () => {
                        await apiFetch('/api/admin/gamification/badges', {
                          method: 'POST',
                          useAdminToken: true,
                          body: JSON.stringify(newBadge),
                        });
                        setNewBadge({
                          title: '',
                          description: '',
                          xpBonus: '30',
                          ruleType: 'activities_completed',
                          ruleThreshold: '3',
                        });
                        loadAllAdminData();
                      }}
                      className="rounded bg-blue-600 py-1.5 font-semibold text-white"
                    >
                      Add Badge
                    </button>
                  </div>
                  <div className="mt-4 divide-y divide-slate-100">
                    {playLearnCfg.badges.map((b) => (
                      <div key={String(b.id)} className="flex items-center justify-between py-2">
                        <span>
                          <strong>{String(b.title)}</strong> (+{String(b.xp_bonus)} XP)
                        </span>
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/admin/gamification/badges/${b.id}`, {
                              method: 'PATCH',
                              useAdminToken: true,
                              body: JSON.stringify({ isEnabled: !b.is_enabled }),
                            });
                            loadAllAdminData();
                          }}
                          className="font-semibold text-blue-700"
                        >
                          {b.is_enabled ? 'Enabled' : 'Disabled'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="font-display text-base font-bold">Mini Games &amp; Learning Path</h2>
                  <div className="mt-3 divide-y divide-slate-100">
                    {playLearnCfg.miniGames.map((mg) => (
                      <div key={String(mg.code)} className="flex items-center justify-between py-2">
                        <span>
                          <strong>{String(mg.title)}</strong> ({String(mg.xp_reward)} XP)
                        </span>
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/admin/gamification/mini-games/${mg.code}`, {
                              method: 'PATCH',
                              useAdminToken: true,
                              body: JSON.stringify({ isEnabled: !mg.is_enabled }),
                            });
                            loadAllAdminData();
                          }}
                          className="font-semibold text-blue-700"
                        >
                          {mg.is_enabled ? 'Active' : 'Paused'}
                        </button>
                      </div>
                    ))}
                  </div>
                  <h3 className="font-display mt-5 text-sm font-bold">Learning Path Steps</h3>
                  <div className="mt-2 divide-y divide-slate-100">
                    {playLearnCfg.learningPaths.map((lp) => (
                      <div key={String(lp.id)} className="flex items-center justify-between py-2">
                        <span>
                          0{String(lp.step_order)}. {String(lp.title)} (+{String(lp.xp_reward)} XP)
                        </span>
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/admin/gamification/paths/${lp.id}`, {
                              method: 'PATCH',
                              useAdminToken: true,
                              body: JSON.stringify({ isActive: !lp.is_active }),
                            });
                            loadAllAdminData();
                          }}
                          className="font-semibold text-purple-700"
                        >
                          {lp.is_active ? 'Active' : 'Hidden'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Student Levels */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs">
                <h2 className="font-display text-base font-bold">Manage Student Levels</h2>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {playLearnCfg.levels.map((lvl) => (
                    <div key={String(lvl.level_number)} className="rounded-lg border border-slate-200 p-3">
                      <p className="font-bold text-slate-900">Level {String(lvl.level_number)}</p>
                      <input
                        defaultValue={String(lvl.title)}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/gamification/levels/${lvl.level_number}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ title: e.target.value }),
                          });
                          setMsg(`Updated Level ${lvl.level_number} title.`);
                        }}
                        className="mt-1.5 w-full rounded border border-slate-300 px-2 py-1"
                      />
                      <input
                        type="number"
                        defaultValue={Number(lvl.min_xp)}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/gamification/levels/${lvl.level_number}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ minXp: Number(e.target.value) }),
                          });
                          setMsg(`Updated Level ${lvl.level_number} XP threshold.`);
                        }}
                        className="mt-1.5 w-full rounded border border-slate-300 px-2 py-1 font-mono-num"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {module === 'pdfs' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Student PDF Library ({pdfs.length})</h2>
              <div className="mt-4 divide-y divide-slate-100 text-xs">
                {pdfs.map((p) => (
                  <div key={String(p.id)} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="font-semibold">{String(p.original_filename)}</p>
                      <p className="text-slate-500">
                        {String(p.student_email)} · {String(p.page_count)} pages
                      </p>
                    </div>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/pdfs/${p.id}`, {
                          method: 'DELETE',
                          useAdminToken: true,
                        });
                        loadAllAdminData();
                      }}
                      className="text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {module === 'videos' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Video Management</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  value={newLesson.courseId}
                  onChange={(e) => setNewLesson((l) => ({ ...l, courseId: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {courses.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.title)}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="Lesson Title"
                  value={newLesson.title}
                  onChange={(e) => setNewLesson((l) => ({ ...l, title: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  placeholder="Video URL (or upload .mp4/.webm)"
                  value={newLesson.videoUrl}
                  onChange={(e) => setNewLesson((l) => ({ ...l, videoUrl: e.target.value }))}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-blue-400 px-3 py-2 text-xs font-semibold text-blue-700">
                  <Upload className="h-3.5 w-3.5" />
                  Upload MP4 / WebM
                  <input type="file" accept=".mp4,.webm" onChange={handleVideoFileUpload} className="hidden" />
                </label>
              </div>
              <button
                onClick={async () => {
                  await apiFetch('/api/admin/lessons', {
                    method: 'POST',
                    useAdminToken: true,
                    body: JSON.stringify(newLesson),
                  });
                  setNewLesson((l) => ({ ...l, title: '', videoUrl: '' }));
                  loadAllAdminData();
                }}
                className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white"
              >
                Publish Video Lesson
              </button>

              <div className="divide-y divide-slate-100 pt-2 text-xs">
                {lessons.map((l) => (
                  <div key={String(l.id)} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="font-semibold">{String(l.title)}</p>
                      <p className="text-slate-500">
                        {String(l.required_plan)} · {String(l.video_url)}
                      </p>
                    </div>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/lessons/${l.id}`, {
                          method: 'DELETE',
                          useAdminToken: true,
                        });
                        loadAllAdminData();
                      }}
                      className="text-red-600"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {module === 'demos' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Demo Class Management</h2>
              {demos.map((d) => (
                <div key={String(d.id)} className="rounded-lg border border-slate-200 p-4 text-xs">
                  <p className="font-bold">{String(d.demo_code)}: {String(d.title)}</p>
                  <p className="mt-1 text-slate-600">{String(d.description)}</p>
                  <p className="mt-1 font-mono-num text-slate-500">Source: {String(d.video_url)}</p>
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/admin/demos/${d.id}`, {
                        method: 'PATCH',
                        useAdminToken: true,
                        body: JSON.stringify({ isPublished: !d.is_published }),
                      });
                      loadAllAdminData();
                    }}
                    className="mt-2 font-semibold text-blue-700"
                  >
                    {d.is_published ? 'Published (Click to Unpublish)' : 'Unpublished (Click to Publish)'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {module === 'quizzes' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Quiz &amp; Exam Management</h2>
              <div className="mt-4 divide-y divide-slate-100 text-xs">
                {quizzes.map((q) => (
                  <div key={String(q.id)} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="font-semibold">{String(q.title)}</p>
                      <p className="text-slate-500">{String(q.subject)} · {String(q.question_count)} Qs</p>
                    </div>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/quizzes/${q.id}`, {
                          method: 'DELETE',
                          useAdminToken: true,
                        });
                        loadAllAdminData();
                      }}
                      className="text-red-600"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {module === 'memberships' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-xs">
                <div>
                  <p className="font-bold text-slate-950">
                    Direct Upgrade Routing Number ({extractLocalDigits(settings.upgrade_contact_number)})
                  </p>
                  <p className="mt-0.5 text-slate-600">
                    Anyone pressing Upgrade across the portal goes straight to this number via WhatsApp or Call.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="tel"
                    value={settings.upgrade_contact_number ?? DEFAULT_UPGRADE_NUMBER}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, upgrade_contact_number: e.target.value }))
                    }
                    className="w-36 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-xs"
                  />
                  <button
                    onClick={async () => {
                      const cleanNumber =
                        (settings.upgrade_contact_number || '').trim() || DEFAULT_UPGRADE_NUMBER;
                      await apiFetch('/api/admin/settings', {
                        method: 'PATCH',
                        useAdminToken: true,
                        body: JSON.stringify({ upgrade_contact_number: cleanNumber }),
                      });
                      onSettingsChanged?.();
                      setMsg(`Upgrade routing updated to ${cleanNumber}.`);
                    }}
                    className="rounded bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
                  >
                    Save Number
                  </button>
                  <a
                    href={buildWhatsAppUpgradeUrl({
                      phone: settings.upgrade_contact_number,
                      planName: 'ZUVORA PRO',
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Upgrade ({extractLocalDigits(settings.upgrade_contact_number)})
                  </a>
                  <a
                    href={buildTelUpgradeUrl(settings.upgrade_contact_number)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Phone className="h-3.5 w-3.5 text-blue-600" />
                    Call
                  </a>
                </div>
              </div>

              <h2 className="font-display text-base font-bold">Configurable Membership Limits</h2>
              {plans.map((p) => (
                <div key={String(p.code)} className="rounded-lg border border-slate-200 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-slate-950">{String(p.code)} — ₹{String(p.price_inr)}</p>
                    {Number(p.price_inr) > 0 && (
                      <a
                        href={buildWhatsAppUpgradeUrl({
                          phone: settings.upgrade_contact_number,
                          planName: String(p.name || p.code),
                          priceInr: Number(p.price_inr),
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3 w-3" />
                        Upgrade to {String(p.code)} ({extractLocalDigits(settings.upgrade_contact_number)})
                      </a>
                    )}
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-4">
                    <label>
                      Price (₹)
                      <input
                        type="number"
                        defaultValue={Number(p.price_inr)}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/plans/${p.code}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ priceInr: Number(e.target.value) }),
                          });
                          setMsg(`Updated ${p.code} price.`);
                        }}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                      />
                    </label>
                    <label>
                      Max PDFs (-1 = Unlimited)
                      <input
                        type="number"
                        defaultValue={Number(p.max_pdfs)}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/plans/${p.code}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ maxPdfs: Number(e.target.value) }),
                          });
                          setMsg(`Updated ${p.code} PDF limit.`);
                        }}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                      />
                    </label>
                    <label>
                      AI Msgs/Day
                      <input
                        type="number"
                        defaultValue={Number(p.max_ai_messages_daily)}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/plans/${p.code}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ maxAiMessagesDaily: Number(e.target.value) }),
                          });
                          setMsg(`Updated ${p.code} AI limit.`);
                        }}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                      />
                    </label>
                    <label>
                      Quizzes/Day
                      <input
                        type="number"
                        defaultValue={Number(p.max_quizzes_daily)}
                        onBlur={async (e) => {
                          await apiFetch(`/api/admin/plans/${p.code}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ maxQuizzesDaily: Number(e.target.value) }),
                          });
                          setMsg(`Updated ${p.code} quiz limit.`);
                        }}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          {module === 'payments' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Payment Records ({payments.length})</h2>
              <div className="mt-4 overflow-x-auto text-xs">
                <table className="w-full text-left">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2">Student</th>
                      <th className="py-2">Plan</th>
                      <th className="py-2">Amount</th>
                      <th className="py-2">Order ID</th>
                      <th className="py-2">Mode</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map((pay) => (
                      <tr key={String(pay.id)}>
                        <td className="py-2">{String(pay.student_email)}</td>
                        <td className="py-2 font-semibold">{String(pay.plan_code)}</td>
                        <td className="font-mono-num py-2">₹{String(pay.amount_inr)}</td>
                        <td className="font-mono-num py-2">{String(pay.gateway_order_id)}</td>
                        <td className="py-2 uppercase">{String(pay.mode)}</td>
                        <td className="py-2 font-semibold uppercase">{String(pay.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {module === 'revenue' && overview && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Verified Revenue Report</h2>
              <p className="mt-2 font-mono-num text-3xl font-bold text-slate-950">
                ₹{overview.metrics.totalRevenue}
              </p>
              <div className="mt-4 space-y-2 text-xs">
                {overview.revenueByPlan.map((r) => (
                  <div key={r.plan_code} className="flex justify-between rounded bg-slate-50 px-4 py-2.5">
                    <span className="font-semibold">{r.plan_code} ({r.count} verified)</span>
                    <span className="font-mono-num font-bold">₹{r.total_inr}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {module === 'support' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">User Support Tickets ({tickets.length})</h2>
              <div className="mt-4 space-y-3 text-xs">
                {tickets.map((t) => (
                  <div key={t.id} className="rounded-lg border border-slate-200 p-4">
                    <p className="font-bold">{t.subject} — {t.email}</p>
                    <p className="mt-1 text-slate-600">{t.message}</p>
                    <div className="mt-2 flex items-center gap-3">
                      <span className="uppercase font-semibold text-blue-700">{t.status}</span>
                      {t.status !== 'resolved' && (
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/admin/support/${t.id}`, {
                              method: 'PATCH',
                              useAdminToken: true,
                              body: JSON.stringify({ status: 'resolved' }),
                            });
                            loadAllAdminData();
                          }}
                          className="text-emerald-700 font-semibold"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {module === 'security' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display text-base font-bold">Security Audit Logs</h2>
              <div className="mt-4 max-h-96 space-y-2 overflow-y-auto text-xs">
                {logs.map((l) => (
                  <div key={l.id} className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="flex justify-between font-semibold text-slate-900">
                      <span>{l.event_type}</span>
                      <span className="font-mono-num text-slate-500">{l.created_at.slice(0, 19)}</span>
                    </div>
                    <p className="mt-0.5 text-slate-600">{l.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
