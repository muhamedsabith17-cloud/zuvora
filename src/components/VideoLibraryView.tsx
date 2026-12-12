import { useEffect, useMemo, useState } from 'react';
import { FileText, Lock, Play } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  buildTelUpgradeUrl,
  buildWhatsAppUpgradeUrl,
  extractLocalDigits,
} from '../lib/upgradeContact';
import type { Course, LanguageCode, Lesson, PdfChapter } from '../types';
import { PdfVideoPlayer } from './PdfVideoPlayer';

interface VideoLibraryViewProps {
  courses: Course[];
  lessons: Lesson[];
  userPlan: 'FREE' | 'PRO' | 'PRO_PLUS';
  language: LanguageCode;
  upgradePhone?: string;
  onLanguageChange?: (lang: LanguageCode) => void;
  onUpgradePrompt: () => void;
  pdfVoiceDefault?: boolean;
  supportedVoiceLanguages?: LanguageCode[];
}

interface PdfChapterWithSource extends PdfChapter {
  original_filename?: string;
  subject?: string;
}

const PLAN_RANK: Record<'FREE' | 'PRO' | 'PRO_PLUS', number> = {
  FREE: 0,
  PRO: 1,
  PRO_PLUS: 2,
};

export function VideoLibraryView({
  courses,
  lessons,
  userPlan,
  language,
  upgradePhone,
  onLanguageChange,
  onUpgradePrompt,
  pdfVoiceDefault = true,
  supportedVoiceLanguages = ['en', 'ml'],
}: VideoLibraryViewProps) {
  const [subjectFilter, setSubjectFilter] = useState<string>('All');
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(lessons[0] ?? null);
  const [pdfChapters, setPdfChapters] = useState<PdfChapterWithSource[]>([]);
  const [selectedPdfChapter, setSelectedPdfChapter] = useState<PdfChapterWithSource | null>(null);

  useEffect(() => {
    apiFetch<{ chapters: PdfChapterWithSource[] }>('/api/pdfs/chapters/all')
      .then((res) => setPdfChapters(res.chapters))
      .catch(() => {});
  }, []);

  const subjects = useMemo(() => {
    const s = new Set(courses.map((c) => c.subject));
    return ['All', ...Array.from(s)];
  }, [courses]);

  const filteredCourses = useMemo(
    () =>
      subjectFilter === 'All'
        ? courses
        : courses.filter((c) => c.subject === subjectFilter),
    [courses, subjectFilter]
  );

  const visibleLessons = useMemo(() => {
    const courseIds = new Set(filteredCourses.map((c) => c.id));
    return lessons.filter((l) => courseIds.has(l.course_id));
  }, [filteredCourses, lessons]);

  const relatedLessons = useMemo(() => {
    if (!selectedLesson) return [];
    return lessons.filter((l) => l.id !== selectedLesson.id).slice(0, 4);
  }, [lessons, selectedLesson]);

  function canAccess(lesson: Lesson) {
    return PLAN_RANK[userPlan] >= PLAN_RANK[lesson.required_plan];
  }

  function handleTimeUpdate(lesson: Lesson, currentTime: number, duration: number) {
    if (!duration || currentTime < 2) return;
    const completed = currentTime / duration >= 0.85;
    if (Math.floor(currentTime) % 5 === 0 || completed) {
      apiFetch('/api/videos/progress', {
        method: 'POST',
        body: JSON.stringify({
          lessonId: lesson.id,
          watchedSeconds: Math.floor(currentTime),
          completed,
        }),
      }).catch(() => {});
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-blue-700">Video Learning Library</p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-950">
            Chapter-Wise Visual &amp; PDF Video Lessons
          </h1>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
          {subjects.map((sub) => (
            <button
              key={sub}
              onClick={() => setSubjectFilter(sub)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                subjectFilter === sub ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {sub}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Player */}
        <div className="space-y-4 lg:col-span-8">
          {selectedPdfChapter ? (
            <PdfVideoPlayer
              chapter={selectedPdfChapter}
              language={language}
              onLanguageChange={onLanguageChange}
              voiceDefault={pdfVoiceDefault}
              supportedVoiceLanguages={supportedVoiceLanguages}
            />
          ) : selectedLesson ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              {canAccess(selectedLesson) ? (
                <div className="aspect-video bg-slate-950">
                  <video
                    key={selectedLesson.id}
                    controls
                    playsInline
                    poster={selectedLesson.thumbnail_url}
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget;
                      handleTimeUpdate(selectedLesson, v.currentTime, v.duration);
                    }}
                    className="h-full w-full object-cover"
                  >
                    <source src={selectedLesson.video_url} type="video/mp4" />
                    {selectedLesson.subtitle_en_url && (
                      <track
                        kind="subtitles"
                        src={selectedLesson.subtitle_en_url}
                        srcLang="en"
                        label="English"
                        default={language === 'en'}
                      />
                    )}
                    {selectedLesson.subtitle_ml_url && (
                      <track
                        kind="subtitles"
                        src={selectedLesson.subtitle_ml_url}
                        srcLang="ml"
                        label="Malayalam"
                        default={language === 'ml'}
                      />
                    )}
                  </video>
                </div>
              ) : (
                <div className="flex aspect-video flex-col items-center justify-center bg-slate-900 p-8 text-center text-white">
                  <Lock className="h-8 w-8 text-purple-300" />
                  <p className="mt-3 text-base font-bold">
                    Requires {selectedLesson.required_plan.replace('_', '+')} Membership
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-300">
                    Upgrade your plan to unlock this video lesson and full chapter-wise library.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    <a
                      href={buildWhatsAppUpgradeUrl({
                        phone: upgradePhone,
                        planName: `ZUVORA ${selectedLesson.required_plan.replace('_', '+')}`,
                        language,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Upgrade via WhatsApp ({extractLocalDigits(upgradePhone)})
                    </a>
                    <a
                      href={buildTelUpgradeUrl(upgradePhone)}
                      className="rounded-lg border border-slate-600 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Call {extractLocalDigits(upgradePhone)}
                    </a>
                    <button
                      onClick={onUpgradePrompt}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      View Plans
                    </button>
                  </div>
                </div>
              )}

              <div className="p-6">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>Chapter {selectedLesson.chapter_number}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedLesson.required_plan.replace('_', '+')} Tier</span>
                </div>
                <h2 className="font-display mt-1 text-xl font-bold text-slate-950">
                  {selectedLesson.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {selectedLesson.description}
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
              Select a video lesson or an uploaded PDF chapter to start watching.
            </div>
          )}

          {/* Related Videos */}
          {relatedLessons.length > 0 && (
            <div>
              <h3 className="font-display mb-3 text-sm font-bold text-slate-900">
                Related Lessons
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                {relatedLessons.map((rel) => (
                  <button
                    key={rel.id}
                    onClick={() => {
                      setSelectedPdfChapter(null);
                      setSelectedLesson(rel);
                    }}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:bg-slate-50"
                  >
                    <img
                      src={rel.thumbnail_url}
                      alt={rel.title}
                      referrerPolicy="no-referrer"
                      className="h-14 w-24 rounded object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">{rel.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Ch {rel.chapter_number} · {rel.required_plan.replace('_', '+')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Lesson & Uploaded PDF Video List */}
        <div className="space-y-5 lg:col-span-4">
          {pdfChapters.length > 0 && (
            <div className="space-y-2">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Your Uploaded PDF Video Lessons ({pdfChapters.length})
              </h2>
              {pdfChapters.map((ch) => {
                const active = selectedPdfChapter?.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    onClick={() => setSelectedPdfChapter(ch)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      active ? 'border-blue-600 bg-blue-50/40 shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-950">{ch.title}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Play className="h-3 w-3 text-blue-600" />
                        <span className="truncate">
                          {ch.original_filename || ch.subject} · p.{ch.page_start}–{ch.page_end}
                        </span>
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="space-y-3">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Academy Course Videos ({visibleLessons.length})
            </h2>
            {visibleLessons.map((lesson) => {
              const active = !selectedPdfChapter && selectedLesson?.id === lesson.id;
              const unlocked = canAccess(lesson);
              return (
                <button
                  key={lesson.id}
                  onClick={() => {
                    setSelectedPdfChapter(null);
                    setSelectedLesson(lesson);
                  }}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                    active ? 'border-blue-600 bg-white shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="relative h-14 w-20 overflow-hidden rounded bg-slate-900 shrink-0">
                    <img
                      src={lesson.thumbnail_url}
                      alt={lesson.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-950">{lesson.title}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                      {unlocked ? (
                        <Play className="h-3 w-3 text-blue-600" />
                      ) : (
                        <Lock className="h-3 w-3 text-purple-700" />
                      )}
                      <span>
                        Ch {lesson.chapter_number} · {lesson.required_plan.replace('_', '+')}
                      </span>
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
