import { useEffect, useState, type ChangeEvent } from 'react';
import { BookOpen, FileText, GraduationCap, Play, Trash2, Upload } from 'lucide-react';
import { apiFetch, getStudentToken } from '../lib/api';
import type { LanguageCode, PdfChapter, UploadedPdf } from '../types';

interface PdfLibraryViewProps {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  onTeachChapter: (chapter: PdfChapter) => void;
  onWatchVideo: (chapter: PdfChapter) => void;
  onGenerateQuiz: (chapter: PdfChapter) => void;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function PdfLibraryView({
  language,
  onLanguageChange,
  onTeachChapter,
  onWatchVideo,
  onGenerateQuiz,
}: PdfLibraryViewProps) {
  const [pdfs, setPdfs] = useState<UploadedPdf[]>([]);
  const [selectedPdf, setSelectedPdf] = useState<UploadedPdf | null>(null);
  const [chapters, setChapters] = useState<PdfChapter[]>([]);
  const [activeChapter, setActiveChapter] = useState<PdfChapter | null>(null);
  const [subject, setSubject] = useState('Mathematics');
  const [uploading, setUploading] = useState(false);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  async function loadPdfs() {
    try {
      const res = await apiFetch<{ pdfs: UploadedPdf[] }>('/api/pdfs');
      setPdfs(res.pdfs);
      if (res.pdfs.length > 0 && !selectedPdf) {
        selectPdf(res.pdfs[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PDFs.');
    }
  }

  useEffect(() => {
    loadPdfs();
  }, []);

  async function selectPdf(pdf: UploadedPdf) {
    setSelectedPdf(pdf);
    setActiveChapter(null);
    setLoadingChapters(true);
    try {
      const res = await apiFetch<{ pdf: UploadedPdf; chapters: PdfChapter[] }>(
        `/api/pdfs/${pdf.id}/chapters`
      );
      setChapters(res.chapters);
      if (res.chapters.length > 0) setActiveChapter(res.chapters[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chapters.');
    } finally {
      setLoadingChapters(false);
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setStatusMsg('');

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Only .pdf textbook files are supported.');
      return;
    }

    setUploading(true);
    setStatusMsg('Validating PDF, extracting pages (with automatic OCR if scanned), and detecting chapters...');

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('subject', subject);

      const token = getStudentToken();
      const resp = await fetch('/api/pdfs/upload', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = (await resp.json()) as {
        error?: string;
        pdf?: UploadedPdf;
        chapters?: PdfChapter[];
      };
      if (!resp.ok) {
        throw new Error(data.error || 'PDF upload failed.');
      }
      setStatusMsg(`Extracted ${data.chapters?.length ?? 0} chapters from "${file.name}".`);
      await loadPdfs();
      if (data.pdf) {
        await selectPdf(data.pdf);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process PDF.');
      setStatusMsg('');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleDeletePdf(id: string) {
    try {
      await apiFetch(`/api/pdfs/${id}`, { method: 'DELETE' });
      const remaining = pdfs.filter((p) => p.id !== id);
      setPdfs(remaining);
      if (selectedPdf?.id === id) {
        setSelectedPdf(remaining[0] ?? null);
        if (remaining[0]) selectPdf(remaining[0]);
        else {
          setChapters([]);
          setActiveChapter(null);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete PDF.');
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-blue-700">PDF Textbook Analyzer &amp; OCR</p>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-950">
            Your Private Textbook Library
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload digital or scanned school PDFs (Unlimited files &amp; unlimited MB / GB size
            across all plans). ZUVORA extracts chapters, cites pages, and keeps TIKO strictly inside your syllabus.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-lg bg-slate-100 p-1">
          <button
            onClick={() => onLanguageChange('en')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              language === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            English
          </button>
          <button
            onClick={() => onLanguageChange('ml')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
              language === 'ml' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            മലയാളം
          </button>
        </div>
      </div>

      {/* Upload Box */}
      <div className="mb-8 rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700">Textbook Subject</label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option>Mathematics</option>
              <option>Science</option>
              <option>Physics</option>
              <option>Chemistry</option>
              <option>Biology</option>
              <option>Social Science</option>
              <option>English</option>
              <option>Malayalam</option>
            </select>
          </div>
          <div className="md:col-span-8">
            <label className="flex cursor-pointer items-center justify-center gap-3 rounded-lg border border-dashed border-blue-400 bg-blue-50/40 px-4 py-3 text-sm font-semibold text-blue-800 hover:bg-blue-50">
              <Upload className="h-4 w-4" />
              {uploading ? 'Analyzing PDF Textbook...' : 'Select PDF Textbook to Upload & Analyze'}
              <input
                type="file"
                accept=".pdf,application/pdf"
                disabled={uploading}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>
        {statusMsg && <p className="mt-3 text-xs font-medium text-blue-700">{statusMsg}</p>}
        {error && <p className="mt-3 text-xs font-medium text-red-700">{error}</p>}
      </div>

      {/* Library & Chapter Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Uploaded Books List */}
        <div className="space-y-3 lg:col-span-4">
          <h2 className="font-display text-sm font-bold text-slate-900">
            Uploaded Textbooks ({pdfs.length})
          </h2>
          {pdfs.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
              Upload your first textbook PDF above to automatically extract chapters and start
              TIKO lessons.
            </div>
          ) : (
            pdfs.map((pdf) => {
              const active = selectedPdf?.id === pdf.id;
              return (
                <div
                  key={pdf.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    active ? 'border-blue-600 bg-white shadow-sm' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      onClick={() => selectPdf(pdf)}
                      className="flex items-start gap-2.5 text-left"
                    >
                      <FileText className="mt-0.5 h-4 w-4 text-blue-600 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-slate-950 break-all">
                          {pdf.original_filename}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {pdf.subject} · {pdf.page_count} pages ·{' '}
                          <span className="font-mono-num">{formatFileSize(pdf.file_size_bytes)}</span> ·{' '}
                          {pdf.is_scanned ? 'OCR Extracted' : 'Digital Text'}
                        </p>
                      </div>
                    </button>
                    <button
                      onClick={() => handleDeletePdf(pdf.id)}
                      title="Delete PDF"
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Chapters & Preview */}
        <div className="space-y-4 lg:col-span-8">
          {selectedPdf ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="border-b border-slate-100 pb-4">
                <p className="text-xs font-semibold text-purple-700">{selectedPdf.subject}</p>
                <h2 className="font-display mt-1 text-lg font-bold text-slate-950">
                  Detected Chapters · {selectedPdf.original_filename}
                </h2>
              </div>

              {loadingChapters ? (
                <p className="py-6 text-xs text-slate-500">Loading textbook chapters...</p>
              ) : (
                <div className="mt-4 grid gap-4 md:grid-cols-12">
                  <div className="space-y-2 md:col-span-5">
                    {chapters.map((ch) => (
                      <button
                        key={ch.id}
                        onClick={() => setActiveChapter(ch)}
                        className={`w-full rounded-lg border p-3 text-left ${
                          activeChapter?.id === ch.id
                            ? 'border-blue-600 bg-blue-50/50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-900">
                          {ch.chapter_index}. {ch.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Pages {ch.page_start}–{ch.page_end}
                        </p>
                      </button>
                    ))}
                  </div>

                  <div className="md:col-span-7">
                    {activeChapter ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                        <p className="text-xs font-semibold text-blue-700">
                          Chapter {activeChapter.chapter_index} · Pages {activeChapter.page_start}–
                          {activeChapter.page_end}
                        </p>
                        <h3 className="font-display mt-1 text-base font-bold text-slate-950">
                          {activeChapter.title}
                        </h3>
                        <p className="mt-2 text-xs leading-relaxed text-slate-700">
                          {activeChapter.summary}
                        </p>

                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            onClick={() => onWatchVideo(activeChapter)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            <Play className="h-3.5 w-3.5" />
                            Watch Video Lesson
                          </button>
                          <button
                            onClick={() => onTeachChapter(activeChapter)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            Start TIKO Lesson
                          </button>
                          <button
                            onClick={() => onGenerateQuiz(activeChapter)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800"
                          >
                            <GraduationCap className="h-3.5 w-3.5" />
                            Generate Chapter Quiz
                          </button>
                        </div>

                        <div className="mt-4 max-h-56 overflow-y-auto rounded border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
                          {activeChapter.extracted_text.slice(0, 2200)}
                          {activeChapter.extracted_text.length > 2200 ? '...' : ''}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">Select a chapter to inspect.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Select a textbook on the left or upload a new PDF to explore chapters.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
