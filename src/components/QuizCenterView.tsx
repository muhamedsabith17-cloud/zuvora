import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardCheck, Sparkles, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { LanguageCode, PdfChapter, UploadedPdf } from '../types';

interface QuizSummary {
  id: string;
  title: string;
  subject: string;
  quiz_type: string;
  question_count: number;
  created_at: string;
}

interface QuizQuestion {
  id: string;
  questionType: 'mcq' | 'true_false' | 'short_answer';
  prompt: string;
  options: string[];
  topicTag: string;
  pageRef: string;
}

interface GradedResult {
  attemptId: string;
  score: number;
  total: number;
  weakTopics: string[];
  revisionPlan: string;
  results: Array<{
    questionId: string;
    prompt: string;
    studentAnswer: string;
    correctAnswer: string;
    isCorrect: boolean;
    explanation: string;
    topicTag: string;
    pageRef: string;
  }>;
}

interface QuizCenterViewProps {
  language: LanguageCode;
  initialChapter: PdfChapter | null;
}

export function QuizCenterView({ language, initialChapter }: QuizCenterViewProps) {
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [pdfs, setPdfs] = useState<UploadedPdf[]>([]);
  const [chapters, setChapters] = useState<PdfChapter[]>([]);
  const [selectedPdfId, setSelectedPdfId] = useState(initialChapter?.pdf_id || '');
  const [selectedChapterId, setSelectedChapterId] = useState(initialChapter?.id || '');
  const [quizType, setQuizType] = useState<'chapter_test' | 'practice_exam'>('chapter_test');
  const [generating, setGenerating] = useState(false);

  const [activeQuiz, setActiveQuiz] = useState<QuizSummary | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [report, setReport] = useState<GradedResult | null>(null);
  const [error, setError] = useState('');

  async function loadQuizzes() {
    try {
      const [qRes, pRes] = await Promise.all([
        apiFetch<{ quizzes: QuizSummary[] }>('/api/quizzes'),
        apiFetch<{ pdfs: UploadedPdf[] }>('/api/pdfs'),
      ]);
      setQuizzes(qRes.quizzes);
      setPdfs(pRes.pdfs);
      if (!selectedPdfId && pRes.pdfs.length > 0) {
        setSelectedPdfId(pRes.pdfs[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load quizzes.');
    }
  }

  useEffect(() => {
    loadQuizzes();
  }, []);

  useEffect(() => {
    if (!selectedPdfId) return;
    apiFetch<{ chapters: PdfChapter[] }>(`/api/pdfs/${selectedPdfId}/chapters`)
      .then((res) => {
        setChapters(res.chapters);
        if (!selectedChapterId && res.chapters.length > 0) {
          setSelectedChapterId(res.chapters[0].id);
        }
      })
      .catch(() => {});
  }, [selectedPdfId]);

  async function openQuiz(quiz: QuizSummary) {
    setError('');
    setReport(null);
    setAnswers({});
    try {
      const res = await apiFetch<{ quiz: QuizSummary; questions: QuizQuestion[] }>(
        `/api/quizzes/${quiz.id}`
      );
      setActiveQuiz(res.quiz);
      setQuestions(res.questions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load quiz questions.');
    }
  }

  async function handleGenerateChapterQuiz() {
    if (!selectedChapterId) {
      setError('Select an uploaded PDF chapter first.');
      return;
    }
    setGenerating(true);
    setError('');
    try {
      const res = await apiFetch<{ quizId: string }>('/api/quizzes/generate', {
        method: 'POST',
        body: JSON.stringify({ chapterId: selectedChapterId, quizType, language }),
      });
      await loadQuizzes();
      const loaded = await apiFetch<{ quiz: QuizSummary; questions: QuizQuestion[] }>(
        `/api/quizzes/${res.quizId}`
      );
      setActiveQuiz(loaded.quiz);
      setQuestions(loaded.questions);
      setReport(null);
      setAnswers({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quiz generation failed.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSubmitQuiz() {
    if (!activeQuiz) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<GradedResult>(`/api/quizzes/${activeQuiz.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers, language }),
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6">
        <p className="text-xs font-semibold text-purple-700">Quiz &amp; Exam Center</p>
        <h1 className="font-display mt-1 text-2xl font-bold text-slate-950">
          Chapter Tests, Practice Exams &amp; Weak-Topic Repair
        </h1>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Generator Card */}
      <div className="mb-8 rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-sm font-bold text-slate-950">
          Generate Grounded Quiz From Textbook Chapter
        </h2>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <select
            value={selectedPdfId}
            onChange={(e) => {
              setSelectedPdfId(e.target.value);
              setSelectedChapterId('');
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="">Select Textbook PDF</option>
            {pdfs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.original_filename}
              </option>
            ))}
          </select>
          <select
            value={selectedChapterId}
            onChange={(e) => setSelectedChapterId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="">Select Chapter</option>
            {chapters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.chapter_index}. {c.title}
              </option>
            ))}
          </select>
          <select
            value={quizType}
            onChange={(e) =>
              setQuizType(e.target.value === 'practice_exam' ? 'practice_exam' : 'chapter_test')
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="chapter_test">Chapter Test (5 Qs)</option>
            <option value="practice_exam">Practice Exam (6 Qs)</option>
          </select>
          <button
            onClick={handleGenerateChapterQuiz}
            disabled={generating || !selectedChapterId}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {generating ? 'Generating...' : 'Create Quiz'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Quiz List */}
        <div className="space-y-3 lg:col-span-4">
          <h2 className="font-display text-sm font-bold text-slate-900">Available Assessments</h2>
          {quizzes.map((q) => (
            <button
              key={q.id}
              onClick={() => openQuiz(q)}
              className={`w-full rounded-xl border p-4 text-left transition-colors ${
                activeQuiz?.id === q.id
                  ? 'border-blue-600 bg-white shadow-sm'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{q.subject}</span>
                <span className="font-mono-num">{q.question_count} Qs</span>
              </div>
              <p className="mt-1 text-sm font-semibold text-slate-950">{q.title}</p>
            </button>
          ))}
        </div>

        {/* Active Quiz Runner or Report */}
        <div className="lg:col-span-8">
          {!activeQuiz ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Select an assessment on the left or generate a chapter quiz above to begin.
            </div>
          ) : report ? (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-semibold text-blue-700">Assessment Score Report</p>
                  <h2 className="font-display text-2xl font-bold text-slate-950">
                    <span className="font-mono-num">
                      {report.score} / {report.total}
                    </span>{' '}
                    ({Math.round((report.score / Math.max(1, report.total)) * 100)}%)
                  </h2>
                </div>
                <button
                  onClick={() => {
                    setReport(null);
                    setAnswers({});
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Retake Quiz
                </button>
              </div>

              {report.weakTopics.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertCircle className="h-4 w-4" />
                    Weak Topics Identified: {report.weakTopics.join(', ')}
                  </p>
                  <p className="mt-1.5 leading-relaxed">{report.revisionPlan}</p>
                </div>
              )}

              <div className="space-y-4">
                {report.results.map((r, i) => (
                  <div key={r.questionId} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold text-slate-950">
                        {i + 1}. {r.prompt}
                      </p>
                      {r.isCorrect ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                          <CheckCircle2 className="h-4 w-4" /> Correct
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 shrink-0">
                          <XCircle className="h-4 w-4" /> Review
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-slate-600">
                      Your answer: <strong>{r.studentAnswer || '(blank)'}</strong> · Expected:{' '}
                      <strong>{r.correctAnswer}</strong>
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                      Explanation: {r.explanation}{' '}
                      {r.pageRef && <span className="text-blue-700">[{r.pageRef}]</span>}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
              <div className="border-b border-slate-100 pb-4">
                <p className="text-xs font-semibold text-blue-700">{activeQuiz.subject}</p>
                <h2 className="font-display text-xl font-bold text-slate-950">{activeQuiz.title}</h2>
              </div>

              {questions.map((q, idx) => (
                <div key={q.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      Question {idx + 1} · {q.topicTag}
                    </span>
                    {q.pageRef && <span>Ref: {q.pageRef}</span>}
                  </div>
                  <p className="text-sm font-semibold text-slate-950">{q.prompt}</p>

                  {q.questionType === 'short_answer' ? (
                    <textarea
                      rows={3}
                      value={answers[q.id] || ''}
                      onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                      placeholder="Write your short answer here..."
                      className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  ) : (
                    <div className="mt-3 space-y-2">
                      {q.options.map((opt) => {
                        const checked = answers[q.id] === opt;
                        return (
                          <label
                            key={opt}
                            className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${
                              checked
                                ? 'border-blue-600 bg-blue-50 text-slate-950'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name={q.id}
                              checked={checked}
                              onChange={() => setAnswers((a) => ({ ...a, [q.id]: opt }))}
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}

              <button
                onClick={handleSubmitQuiz}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <ClipboardCheck className="h-4 w-4" />
                {submitting ? 'Grading Answers...' : 'Submit Assessment'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
