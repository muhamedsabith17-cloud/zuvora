import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  getUserActivePlan,
  hashPassword,
  logSecurityEvent,
  requireAdmin,
  requireAuth,
  signToken,
  verifyPassword,
  type AuthRequest,
} from './src/server/auth.ts';
import { execSql, getDb, PDF_UPLOAD_DIR, queryAll, queryOne, VIDEO_UPLOAD_DIR } from './src/server/db.ts';
import {
  evaluateShortAnswersAndRevision,
  generateAppGuideReply,
  generatePdfVideoScript,
  generatePlayLearnActivity,
  generateQuizFromChapter,
  generateTikoLessonTurn,
  synthesizeTikoSpeech,
  transcribeStudentAudio,
} from './src/server/gemini.ts';
import {
  buildPlayLearnState,
  getNumericSetting,
  getSetting,
  recordLearningEvent,
} from './src/server/gamification.ts';
import {
  createRazorpayOrTestOrder,
  generateTestSandboxSignature,
  getPaymentGatewayStatus,
  verifyGatewaySignature,
} from './src/server/payments.ts';
import {
  deletePdfSafely,
  extractPdfPagesAndChaptersFromFile,
  generatePdfStorageFilename,
  validatePdfFile,
} from './src/server/pdf.ts';
import { getSupabaseStatus } from './src/server/supabase.ts';

dotenv.config();

const PORT = 3000;
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '4mb' }));

// Static media files (generated demo MP4s & WebVTT subtitles)
app.use('/media', express.static(path.resolve(process.cwd(), 'public', 'media')));

// Serve admin-uploaded video files safely
app.get('/api/media/video/:filename', (req, res) => {
  const safeBase = path.basename(req.params.filename);
  const baseDir = path.resolve(VIDEO_UPLOAD_DIR);
  const target = path.resolve(baseDir, safeBase);
  if (!target.startsWith(baseDir + path.sep) || !fs.existsSync(target)) {
    res.status(404).json({ error: 'Video asset not found.' });
    return;
  }
  res.sendFile(target);
});

const pdfUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(PDF_UPLOAD_DIR, { recursive: true });
      cb(null, PDF_UPLOAD_DIR);
    },
    filename: (_req, _file, cb) => {
      cb(null, generatePdfStorageFilename());
    },
  }),
});

const videoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 80 * 1024 * 1024 },
});

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// ==========================================
// 1. PUBLIC BOOTSTRAP & HEALTH
// ==========================================
app.get('/api/public/bootstrap', async (_req, res) => {
  try {
    const db = await getDb();
    const demos = queryAll(db, 'SELECT * FROM demo_videos WHERE is_published = 1 ORDER BY demo_code ASC');
    const plansRaw = queryAll<{
      code: string;
      name: string;
      price_inr: number;
      billing_label: string;
      max_pdfs: number;
      max_ai_messages_daily: number;
      max_quizzes_daily: number;
      max_videos: number;
      comedy_level: string;
      features_json: string;
    }>(db, 'SELECT * FROM membership_plans ORDER BY price_inr ASC');

    const plans = plansRaw.map((p) => ({
      ...p,
      features: JSON.parse(p.features_json || '[]') as string[],
    }));

    const courses = queryAll(db, 'SELECT * FROM courses WHERE is_published = 1 ORDER BY created_at DESC');
    const lessons = queryAll(db, 'SELECT * FROM lessons WHERE is_published = 1 ORDER BY chapter_number ASC');
    const reviews = queryAll(
      db,
      'SELECT id, student_name, grade_level, rating, comment, created_at FROM student_reviews WHERE is_published = 1 ORDER BY created_at DESC LIMIT 12'
    );
    const settingsRows = queryAll<{ key: string; value: string }>(
      db,
      'SELECT key, value FROM platform_settings'
    );
    const settings: Record<string, string> = {};
    for (const row of settingsRows) {
      settings[row.key] = row.value;
    }

    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );

    res.json({
      demos,
      plans,
      courses,
      lessons,
      reviews,
      settings,
      integrations: {
        geminiConfigured,
        paymentGateway: getPaymentGatewayStatus(),
        database: getSupabaseStatus(),
        avatarDriver: {
          active: settings.external_avatar_driver || 'built-in-3d-svg',
          externalConfigured: Boolean(process.env.AVATAR_PROVIDER_URL),
        },
      },
    });
  } catch (err) {
    console.error('Bootstrap error:', err);
    res.status(500).json({ error: 'Failed to load ZUVORA platform data.' });
  }
});

app.post('/api/support', async (req, res) => {
  try {
    const { name, email, subject, message, userId } = req.body as Record<string, string>;
    if (!name?.trim() || !email?.trim() || !subject?.trim() || !message?.trim()) {
      res.status(400).json({ error: 'Name, email, subject, and message are required.' });
      return;
    }
    const db = await getDb();
    execSql(
      db,
      `INSERT INTO support_tickets (id, user_id, name, email, subject, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
      [
        crypto.randomUUID(),
        userId || null,
        name.trim(),
        email.trim().toLowerCase(),
        subject.trim(),
        message.trim(),
        new Date().toISOString(),
      ]
    );
    res.json({ ok: true, message: 'Support request submitted. Our team will respond shortly.' });
  } catch (err) {
    console.error('Support submit error:', err);
    res.status(500).json({ error: 'Could not submit support request.' });
  }
});

// ==========================================
// 2. AUTHENTICATION & ACCOUNT MANAGEMENT
// ==========================================
app.post('/api/auth/register', async (req, res) => {
  try {
    const { fullName, email, password, gradeLevel, preferredLanguage, parentEmail } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      gradeLevel?: string;
      preferredLanguage?: string;
      parentEmail?: string;
    };

    if (!fullName?.trim() || !email?.trim() || !password || password.length < 6) {
      res.status(400).json({ error: 'Provide full name, valid email, and a password of at least 6 characters.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const db = await getDb();
    const existing = queryOne(db, 'SELECT id FROM profiles WHERE email = ?', [cleanEmail]);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const lang = preferredLanguage === 'ml' ? 'ml' : 'en';

    execSql(
      db,
      `INSERT INTO profiles (id, full_name, email, password_hash, preferred_language, parent_email, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
      [userId, fullName.trim(), cleanEmail, hashPassword(password), lang, (parentEmail || '').trim(), now]
    );
    execSql(db, 'INSERT INTO user_roles (id, user_id, role, assigned_at) VALUES (?, ?, ?, ?)', [
      crypto.randomUUID(),
      userId,
      'student',
      now,
    ]);
    execSql(
      db,
      'INSERT INTO student_profiles (user_id, grade_level, school_name, board, learning_goal) VALUES (?, ?, ?, ?, ?)',
      [userId, gradeLevel?.trim() || 'Grade 8', '', 'CBSE / Kerala State', 'Build strong fundamentals with TIKO']
    );
    execSql(
      db,
      `INSERT INTO subscriptions (id, user_id, plan_code, status, started_at, expires_at, auto_renew)
       VALUES (?, ?, 'FREE', 'active', ?, NULL, 0)`,
      [crypto.randomUUID(), userId, now]
    );

    await logSecurityEvent('STUDENT_REGISTERED', `Registered student ${cleanEmail}`, userId, req.ip ?? '');

    const token = signToken({ sub: userId, email: cleanEmail, role: 'student' });
    res.status(201).json({
      token,
      user: {
        id: userId,
        email: cleanEmail,
        fullName: fullName.trim(),
        role: 'student',
        preferredLanguage: lang,
      },
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const db = await getDb();
    const profile = queryOne<{
      id: string;
      email: string;
      full_name: string;
      password_hash: string;
      preferred_language: string;
      status: string;
    }>(db, 'SELECT * FROM profiles WHERE email = ?', [cleanEmail]);

    if (!profile || !verifyPassword(password, profile.password_hash)) {
      await logSecurityEvent('LOGIN_FAILED', `Failed login attempt for ${cleanEmail}`, null, req.ip ?? '');
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (profile.status !== 'active') {
      res.status(403).json({ error: 'This account is suspended. Contact ZUVORA support.' });
      return;
    }

    await logSecurityEvent('STUDENT_LOGIN', `Signed in ${cleanEmail}`, profile.id, req.ip ?? '');
    const token = signToken({ sub: profile.id, email: profile.email, role: 'student' });
    res.json({
      token,
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
        role: 'student',
        preferredLanguage: profile.preferred_language === 'ml' ? 'ml' : 'en',
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign in failed.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const userId = req.authUser!.id;
    const profile = queryOne(
      db,
      `SELECT p.id, p.full_name, p.email, p.preferred_language, p.parent_email, p.created_at,
              sp.grade_level, sp.school_name, sp.board, sp.learning_goal, sp.daily_study_minutes
       FROM profiles p LEFT JOIN student_profiles sp ON p.id = sp.user_id WHERE p.id = ?`,
      [userId]
    );
    const activePlan = await getUserActivePlan(userId);
    const today = new Date().toISOString().slice(0, 10);
    const usage = queryOne<{ ai_messages: number; quizzes_generated: number }>(
      db,
      'SELECT ai_messages, quizzes_generated FROM ai_usage_daily WHERE user_id = ? AND usage_date = ?',
      [userId, today]
    );
    const pdfCountRow = queryOne<{ cnt: number }>(
      db,
      'SELECT COUNT(*) as cnt FROM uploaded_pdfs WHERE user_id = ?',
      [userId]
    );

    res.json({
      user: req.authUser,
      profile,
      subscription: activePlan,
      usage: {
        aiMessagesToday: usage?.ai_messages ?? 0,
        quizzesToday: usage?.quizzes_generated ?? 0,
        uploadedPdfs: pdfCountRow?.cnt ?? 0,
      },
    });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const userId = req.authUser!.id;
    const { fullName, preferredLanguage, gradeLevel, schoolName, board, learningGoal, parentEmail } =
      req.body as Record<string, string>;

    if (fullName?.trim()) {
      execSql(db, 'UPDATE profiles SET full_name = ? WHERE id = ?', [fullName.trim(), userId]);
    }
    if (preferredLanguage === 'en' || preferredLanguage === 'ml') {
      execSql(db, 'UPDATE profiles SET preferred_language = ? WHERE id = ?', [preferredLanguage, userId]);
    }
    if (typeof parentEmail === 'string') {
      execSql(db, 'UPDATE profiles SET parent_email = ? WHERE id = ?', [parentEmail.trim(), userId]);
    }
    execSql(
      db,
      `UPDATE student_profiles SET
        grade_level = COALESCE(?, grade_level),
        school_name = COALESCE(?, school_name),
        board = COALESCE(?, board),
        learning_goal = COALESCE(?, learning_goal)
       WHERE user_id = ?`,
      [
        gradeLevel?.trim() || null,
        typeof schoolName === 'string' ? schoolName.trim() : null,
        board?.trim() || null,
        typeof learningGoal === 'string' ? learningGoal.trim() : null,
        userId,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

app.delete('/api/auth/account', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const userId = req.authUser!.id;
    const pdfs = queryAll<{ storage_filename: string }>(
      db,
      'SELECT storage_filename FROM uploaded_pdfs WHERE user_id = ?',
      [userId]
    );
    for (const p of pdfs) {
      deletePdfSafely(p.storage_filename);
    }
    execSql(db, 'DELETE FROM profiles WHERE id = ?', [userId]);
    await logSecurityEvent('ACCOUNT_DELETED', `User deleted account ${req.authUser!.email}`, null, req.ip ?? '');
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ error: 'Could not delete account.' });
  }
});

// ==========================================
// 3. STUDENT DASHBOARD, PLANNER, NOTES, REVIEWS
// ==========================================
app.get('/api/student/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const userId = req.authUser!.id;
    const pdfs = queryAll(
      db,
      'SELECT id, original_filename, file_size_bytes, page_count, subject, is_scanned, extraction_status, created_at FROM uploaded_pdfs WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );
    const recentProgress = queryAll(
      db,
      'SELECT * FROM learning_progress WHERE user_id = ? ORDER BY last_accessed_at DESC LIMIT 8',
      [userId]
    );
    const quizAttempts = queryAll(
      db,
      `SELECT qa.*, q.title as quiz_title, q.subject FROM quiz_attempts qa
       JOIN quizzes q ON qa.quiz_id = q.id
       WHERE qa.user_id = ? ORDER BY qa.created_at DESC LIMIT 15`,
      [userId]
    );
    const plannerTasks = queryAll(
      db,
      'SELECT * FROM study_planner_tasks WHERE user_id = ? ORDER BY scheduled_date ASC',
      [userId]
    );
    const savedNotes = queryAll(
      db,
      'SELECT * FROM saved_notes WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );
    const videoProgress = queryAll(
      db,
      `SELECT vp.*, l.title as lesson_title, l.course_id FROM video_progress vp
       JOIN lessons l ON vp.lesson_id = l.id
       WHERE vp.user_id = ? ORDER BY vp.updated_at DESC`,
      [userId]
    );
    const payments = queryAll(
      db,
      'SELECT id, plan_code, amount_inr, currency, payment_method, gateway_order_id, gateway_payment_id, status, mode, created_at, verified_at FROM payments WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );

    res.json({
      pdfs,
      recentProgress,
      quizAttempts,
      plannerTasks,
      savedNotes,
      videoProgress,
      payments,
    });
  } catch (err) {
    console.error('Dashboard load error:', err);
    res.status(500).json({ error: 'Failed to load student dashboard.' });
  }
});

app.post('/api/student/planner', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { title, subject, scheduledDate } = req.body as Record<string, string>;
    if (!title?.trim() || !scheduledDate?.trim()) {
      res.status(400).json({ error: 'Task title and date are required.' });
      return;
    }
    const db = await getDb();
    const id = crypto.randomUUID();
    execSql(
      db,
      `INSERT INTO study_planner_tasks (id, user_id, title, subject, scheduled_date, completed, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
      [id, req.authUser!.id, title.trim(), subject?.trim() || 'General', scheduledDate, new Date().toISOString()]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('Planner add error:', err);
    res.status(500).json({ error: 'Could not add planner task.' });
  }
});

app.patch('/api/student/planner/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const { completed } = req.body as { completed?: boolean };
    execSql(
      db,
      'UPDATE study_planner_tasks SET completed = ? WHERE id = ? AND user_id = ?',
      [completed ? 1 : 0, req.params.id, req.authUser!.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Planner toggle error:', err);
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

app.delete('/api/student/planner/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    execSql(db, 'DELETE FROM study_planner_tasks WHERE id = ? AND user_id = ?', [
      req.params.id,
      req.authUser!.id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Planner delete error:', err);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

app.post('/api/student/notes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { title, content, subject } = req.body as Record<string, string>;
    if (!title?.trim() || !content?.trim()) {
      res.status(400).json({ error: 'Note title and content are required.' });
      return;
    }
    const db = await getDb();
    const id = crypto.randomUUID();
    execSql(
      db,
      `INSERT INTO saved_notes (id, user_id, title, content, subject, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, req.authUser!.id, title.trim(), content.trim(), subject?.trim() || 'General', new Date().toISOString()]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('Note save error:', err);
    res.status(500).json({ error: 'Failed to save note.' });
  }
});

app.delete('/api/student/notes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    execSql(db, 'DELETE FROM saved_notes WHERE id = ? AND user_id = ?', [req.params.id, req.authUser!.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Note delete error:', err);
    res.status(500).json({ error: 'Failed to delete note.' });
  }
});

app.post('/api/student/reviews', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { rating, comment } = req.body as { rating?: number; comment?: string };
    const cleanRating = Math.max(1, Math.min(5, Number(rating) || 5));
    if (!comment?.trim() || comment.trim().length < 10) {
      res.status(400).json({ error: 'Please write at least 10 characters sharing your real learning experience.' });
      return;
    }
    const db = await getDb();
    const sp = queryOne<{ grade_level: string }>(
      db,
      'SELECT grade_level FROM student_profiles WHERE user_id = ?',
      [req.authUser!.id]
    );
    const id = crypto.randomUUID();
    execSql(
      db,
      `INSERT INTO student_reviews (id, user_id, student_name, grade_level, rating, comment, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        req.authUser!.id,
        req.authUser!.fullName,
        sp?.grade_level || 'Student',
        cleanRating,
        comment.trim(),
        new Date().toISOString(),
      ]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('Review submit error:', err);
    res.status(500).json({ error: 'Failed to submit review.' });
  }
});

app.post('/api/videos/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { lessonId, watchedSeconds, completed } = req.body as {
      lessonId?: string;
      watchedSeconds?: number;
      completed?: boolean;
    };
    if (!lessonId) {
      res.status(400).json({ error: 'lessonId required.' });
      return;
    }
    const db = await getDb();
    const existing = queryOne<{ id: string }>(
      db,
      'SELECT id FROM video_progress WHERE user_id = ? AND lesson_id = ?',
      [req.authUser!.id, lessonId]
    );
    const now = new Date().toISOString();
    if (existing) {
      execSql(
        db,
        'UPDATE video_progress SET watched_seconds = ?, completed = ?, updated_at = ? WHERE id = ?',
        [Math.floor(Number(watchedSeconds) || 0), completed ? 1 : 0, now, existing.id]
      );
    } else {
      execSql(
        db,
        'INSERT INTO video_progress (id, user_id, lesson_id, watched_seconds, completed, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [crypto.randomUUID(), req.authUser!.id, lessonId, Math.floor(Number(watchedSeconds) || 0), completed ? 1 : 0, now]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Video progress error:', err);
    res.status(500).json({ error: 'Could not save watch progress.' });
  }
});

// ==========================================
// 4. PDF TEXTBOOK UPLOAD & ANALYSIS
// ==========================================
app.get('/api/pdfs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const pdfs = queryAll(
      db,
      'SELECT id, original_filename, file_size_bytes, page_count, subject, is_scanned, extraction_status, created_at FROM uploaded_pdfs WHERE user_id = ? ORDER BY created_at DESC',
      [req.authUser!.id]
    );
    res.json({ pdfs });
  } catch (err) {
    console.error('List PDFs error:', err);
    res.status(500).json({ error: 'Failed to load uploaded textbooks.' });
  }
});

app.get('/api/pdfs/:id/chapters', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const pdf = queryOne<{ id: string; original_filename: string; subject: string; page_count: number; is_scanned: number }>(
      db,
      'SELECT id, original_filename, subject, page_count, is_scanned FROM uploaded_pdfs WHERE id = ? AND user_id = ?',
      [req.params.id, req.authUser!.id]
    );
    if (!pdf) {
      res.status(404).json({ error: 'Textbook PDF not found.' });
      return;
    }
    const chapters = queryAll(
      db,
      'SELECT id, chapter_index, title, page_start, page_end, summary, extracted_text FROM pdf_chapters WHERE pdf_id = ? ORDER BY chapter_index ASC',
      [pdf.id]
    );
    res.json({ pdf, chapters });
  } catch (err) {
    console.error('PDF chapters error:', err);
    res.status(500).json({ error: 'Failed to load chapters.' });
  }
});

app.post('/api/pdfs/upload', requireAuth, pdfUpload.single('file'), async (req: AuthRequest, res) => {
  let uploadedFilename: string | null = null;
  try {
    const userId = req.authUser!.id;
    const db = await getDb();

    if (!req.file) {
      res.status(400).json({ error: 'Please select a PDF file to upload.' });
      return;
    }

    uploadedFilename = req.file.filename;
    const fileSizeBytes = validatePdfFile(uploadedFilename, req.file.originalname, req.file.mimetype);
    const subject =
      typeof req.body.subject === 'string' && req.body.subject.trim()
        ? req.body.subject.trim()
        : 'General';

    const extracted = await extractPdfPagesAndChaptersFromFile(
      uploadedFilename,
      req.file.originalname,
      fileSizeBytes
    );

    const pdfId = crypto.randomUUID();
    const now = new Date().toISOString();
    execSql(
      db,
      `INSERT INTO uploaded_pdfs (id, user_id, original_filename, storage_filename, file_size_bytes, page_count, subject, is_scanned, extraction_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?)`,
      [
        pdfId,
        userId,
        req.file.originalname,
        uploadedFilename,
        fileSizeBytes,
        extracted.pageCount,
        subject,
        extracted.isScanned ? 1 : 0,
        now,
      ]
    );

    const savedChapters = [];
    for (const ch of extracted.chapters) {
      const chId = crypto.randomUUID();
      execSql(
        db,
        `INSERT INTO pdf_chapters (id, pdf_id, chapter_index, title, page_start, page_end, summary, extracted_text)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [chId, pdfId, ch.chapterIndex, ch.title, ch.pageStart, ch.pageEnd, ch.summary, ch.extractedText]
      );
      savedChapters.push({ id: chId, ...ch });
    }

    await logSecurityEvent(
      'PDF_UPLOADED',
      `Uploaded ${req.file.originalname} (${fileSizeBytes} bytes, ${extracted.pageCount} pages, OCR=${extracted.isScanned})`,
      userId,
      req.ip ?? ''
    );

    res.status(201).json({
      pdf: {
        id: pdfId,
        original_filename: req.file.originalname,
        file_size_bytes: fileSizeBytes,
        page_count: extracted.pageCount,
        subject,
        is_scanned: extracted.isScanned ? 1 : 0,
      },
      chapters: savedChapters,
    });
  } catch (err) {
    if (uploadedFilename) {
      try {
        deletePdfSafely(uploadedFilename);
      } catch {
        // ignore cleanup error
      }
    }
    console.error('PDF upload/analyze error:', err);
    const msg = err instanceof Error ? err.message : 'PDF upload failed.';
    res.status(400).json({ error: msg });
  }
});

app.delete('/api/pdfs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const pdf = queryOne<{ id: string; storage_filename: string }>(
      db,
      'SELECT id, storage_filename FROM uploaded_pdfs WHERE id = ? AND user_id = ?',
      [req.params.id, req.authUser!.id]
    );
    if (!pdf) {
      res.status(404).json({ error: 'PDF not found.' });
      return;
    }
    deletePdfSafely(pdf.storage_filename);
    execSql(db, 'DELETE FROM uploaded_pdfs WHERE id = ?', [pdf.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete PDF error:', err);
    res.status(500).json({ error: 'Failed to delete textbook PDF.' });
  }
});

app.get('/api/pdfs/chapters/all', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const chapters = queryAll(
      db,
      `SELECT c.id, c.pdf_id, c.chapter_index, c.title, c.page_start, c.page_end, c.summary, c.extracted_text,
              p.original_filename, p.subject
       FROM pdf_chapters c
       JOIN uploaded_pdfs p ON c.pdf_id = p.id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC, c.chapter_index ASC`,
      [req.authUser!.id]
    );
    res.json({ chapters });
  } catch (err) {
    console.error('List all PDF chapters error:', err);
    res.status(500).json({ error: 'Failed to load PDF chapters.' });
  }
});

app.post('/api/pdfs/chapters/:chapterId/video-script', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const userId = req.authUser!.id;
    const language = req.body?.language === 'ml' ? 'ml' : 'en';
    const chapter = queryOne<{
      id: string;
      pdf_id: string;
      title: string;
      extracted_text: string;
      subject: string;
    }>(
      db,
      `SELECT c.id, c.pdf_id, c.title, c.extracted_text, p.subject
       FROM pdf_chapters c
       JOIN uploaded_pdfs p ON c.pdf_id = p.id
       WHERE c.id = ? AND p.user_id = ?`,
      [req.params.chapterId, userId]
    );

    if (!chapter) {
      res.status(404).json({ error: 'PDF chapter not found for your account.' });
      return;
    }

    const cacheLangKey = `${language}_deep_v4`;
    const cached = queryOne<{ script_json: string }>(
      db,
      'SELECT script_json FROM pdf_video_scripts WHERE chapter_id = ? AND language = ?',
      [chapter.id, cacheLangKey]
    );
    if (cached?.script_json) {
      try {
        const scenes = JSON.parse(cached.script_json);
        if (Array.isArray(scenes) && scenes.length > 0) {
          res.json({
            script: {
              chapterId: chapter.id,
              title: chapter.title,
              language,
              scenes,
            },
          });
          return;
        }
      } catch {
        // regenerate if cached json invalid
      }
    }

    const scenes = await generatePdfVideoScript({
      chapterTitle: chapter.title,
      chapterText: chapter.extracted_text,
      subject: chapter.subject,
      language,
    });

    if (scenes.length > 0) {
      execSql(
        db,
        `INSERT OR REPLACE INTO pdf_video_scripts (chapter_id, language, script_json, created_at)
         VALUES (?, ?, ?, ?)`,
        [chapter.id, cacheLangKey, JSON.stringify(scenes), new Date().toISOString()]
      );
    }

    res.json({
      script: {
        chapterId: chapter.id,
        title: chapter.title,
        language,
        scenes,
      },
    });
  } catch (err) {
    console.error('PDF video script error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to build PDF video lesson.';
    res.status(500).json({ error: msg });
  }
});

// ==========================================
// 5. INTERACTIVE AI CLASSROOM (TIKO)
// ==========================================
app.post('/api/classroom/teach', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const plan = await getUserActivePlan(userId);
    const db = await getDb();
    const today = new Date().toISOString().slice(0, 10);

    const usage = queryOne<{ ai_messages: number; quizzes_generated: number }>(
      db,
      'SELECT ai_messages, quizzes_generated FROM ai_usage_daily WHERE user_id = ? AND usage_date = ?',
      [userId, today]
    );
    const usedToday = usage?.ai_messages ?? 0;
    if (usedToday >= plan.limits.maxAiMessagesDaily) {
      res.status(429).json({
        error: `Daily AI Classroom limit reached (${plan.limits.maxAiMessagesDaily} interactions on ${plan.limits.name}). Upgrade for higher daily limits.`,
      });
      return;
    }

    const {
      message,
      language,
      chapterId,
      actionMode,
      history,
    } = req.body as {
      message?: string;
      language?: 'en' | 'ml';
      chapterId?: string;
      actionMode?: 'explain' | 'ask' | 'repeat' | 'joke' | 'answer_check';
      history?: Array<{ role: 'student' | 'tiko'; text: string }>;
    };

    if (!message?.trim()) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    let chapterData: {
      id: string;
      pdf_id: string;
      title: string;
      page_start: number;
      page_end: number;
      extracted_text: string;
    } | null = null;

    if (chapterId) {
      chapterData = queryOne(
        db,
        `SELECT c.id, c.pdf_id, c.title, c.page_start, c.page_end, c.extracted_text
         FROM pdf_chapters c
         JOIN uploaded_pdfs p ON c.pdf_id = p.id
         WHERE c.id = ? AND p.user_id = ?`,
        [chapterId, userId]
      );
      if (!chapterData) {
        res.status(404).json({ error: 'Selected textbook chapter not found for your account.' });
        return;
      }
    }

    const toneSetting = queryOne<{ value: string }>(
      db,
      "SELECT value FROM platform_settings WHERE key = 'tiko_system_tone'"
    );
    const comedySetting = queryOne<{ value: string }>(
      db,
      "SELECT value FROM platform_settings WHERE key = 'tiko_comedy_enabled'"
    );

    const tikoReply = await generateTikoLessonTurn({
      language: language === 'ml' ? 'ml' : 'en',
      studentName: req.authUser!.fullName,
      userMessage: message.trim(),
      actionMode: actionMode || 'explain',
      chapterTitle: chapterData?.title,
      chapterPageRange: chapterData ? `${chapterData.page_start}-${chapterData.page_end}` : undefined,
      chapterText: chapterData?.extracted_text,
      history: Array.isArray(history) ? history : [],
      systemTone: toneSetting?.value,
      comedyEnabled: comedySetting?.value !== 'false',
    });

    // Update daily usage counter
    if (usage) {
      execSql(
        db,
        'UPDATE ai_usage_daily SET ai_messages = ai_messages + 1 WHERE user_id = ? AND usage_date = ?',
        [userId, today]
      );
    } else {
      execSql(
        db,
        'INSERT INTO ai_usage_daily (user_id, usage_date, ai_messages, quizzes_generated) VALUES (?, ?, 1, 0)',
        [userId, today]
      );
    }

    // Track learning progress if chapter selected
    let completedChapterNow = false;
    if (chapterData) {
      const existingProg = queryOne<{ id: string; progress_percent: number }>(
        db,
        'SELECT id, progress_percent FROM learning_progress WHERE user_id = ? AND chapter_id = ?',
        [userId, chapterData.id]
      );
      const now = new Date().toISOString();
      if (existingProg) {
        const nextPct = Math.min(100, existingProg.progress_percent + 20);
        if (existingProg.progress_percent < 100 && nextPct >= 100) {
          completedChapterNow = true;
        }
        execSql(
          db,
          'UPDATE learning_progress SET progress_percent = ?, last_accessed_at = ? WHERE id = ?',
          [nextPct, now, existingProg.id]
        );
      } else {
        execSql(
          db,
          `INSERT INTO learning_progress (id, user_id, chapter_id, course_id, title, progress_percent, last_accessed_at)
           VALUES (?, ?, ?, NULL, ?, 25, ?)`,
          [crypto.randomUUID(), userId, chapterData.id, chapterData.title, now]
        );
      }
    }

    const baseXp = completedChapterNow
      ? getNumericSetting(db, 'xp_per_chapter_complete', 60)
      : getNumericSetting(db, 'xp_per_lesson', 25);
    const reward = recordLearningEvent(db, {
      userId,
      sourceType: completedChapterNow ? 'chapter_complete' : 'classroom_turn',
      sourceId: chapterData?.id || '',
      baseXp,
      missionTrigger: 'classroom_turn',
    });

    res.json({
      reply: tikoReply,
      reward,
      usage: {
        aiMessagesToday: usedToday + 1,
        maxAiMessagesDaily: plan.limits.maxAiMessagesDaily,
      },
    });
  } catch (err) {
    console.error('TIKO classroom error:', err);
    const msg = err instanceof Error ? err.message : 'TIKO AI classroom encountered an error.';
    res.status(500).json({ error: msg });
  }
});

// ==========================================
// 6. QUIZZES & EXAMS
// ==========================================
app.get('/api/quizzes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const quizzes = queryAll(
      db,
      `SELECT q.*, COUNT(qq.id) as question_count
       FROM quizzes q
       LEFT JOIN quiz_questions qq ON q.id = qq.quiz_id
       WHERE (q.user_id IS NULL AND q.is_published = 1) OR q.user_id = ?
       GROUP BY q.id
       ORDER BY q.created_at DESC`,
      [req.authUser!.id]
    );
    res.json({ quizzes });
  } catch (err) {
    console.error('List quizzes error:', err);
    res.status(500).json({ error: 'Failed to load quizzes.' });
  }
});

app.get('/api/quizzes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const quiz = queryOne<{ id: string; user_id: string | null; title: string; subject: string; quiz_type: string }>(
      db,
      'SELECT * FROM quizzes WHERE id = ? AND ((user_id IS NULL AND is_published = 1) OR user_id = ?)',
      [req.params.id, req.authUser!.id]
    );
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }
    const questionsRaw = queryAll<{
      id: string;
      question_type: string;
      prompt: string;
      options_json: string;
      topic_tag: string;
      page_ref: string;
    }>(
      db,
      'SELECT id, question_type, prompt, options_json, topic_tag, page_ref FROM quiz_questions WHERE quiz_id = ?',
      [quiz.id]
    );
    const questions = questionsRaw.map((q) => ({
      id: q.id,
      questionType: q.question_type,
      prompt: q.prompt,
      options: JSON.parse(q.options_json || '[]') as string[],
      topicTag: q.topic_tag,
      pageRef: q.page_ref,
    }));
    res.json({ quiz, questions });
  } catch (err) {
    console.error('Get quiz error:', err);
    res.status(500).json({ error: 'Failed to load quiz.' });
  }
});

app.post('/api/quizzes/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.authUser!.id;
    const plan = await getUserActivePlan(userId);
    const db = await getDb();
    const today = new Date().toISOString().slice(0, 10);

    const usage = queryOne<{ ai_messages: number; quizzes_generated: number }>(
      db,
      'SELECT ai_messages, quizzes_generated FROM ai_usage_daily WHERE user_id = ? AND usage_date = ?',
      [userId, today]
    );
    if ((usage?.quizzes_generated ?? 0) >= plan.limits.maxQuizzesDaily) {
      res.status(429).json({
        error: `Daily quiz generation limit reached (${plan.limits.maxQuizzesDaily}/day on ${plan.limits.name}).`,
      });
      return;
    }

    const { chapterId, quizType, language } = req.body as {
      chapterId?: string;
      quizType?: 'chapter_test' | 'practice_exam';
      language?: 'en' | 'ml';
    };
    if (!chapterId) {
      res.status(400).json({ error: 'Select a textbook chapter to generate a grounded quiz.' });
      return;
    }

    const chapter = queryOne<{
      id: string;
      pdf_id: string;
      title: string;
      extracted_text: string;
      subject: string;
    }>(
      db,
      `SELECT c.id, c.pdf_id, c.title, c.extracted_text, p.subject
       FROM pdf_chapters c
       JOIN uploaded_pdfs p ON c.pdf_id = p.id
       WHERE c.id = ? AND p.user_id = ?`,
      [chapterId, userId]
    );

    if (!chapter) {
      res.status(404).json({ error: 'Chapter not found.' });
      return;
    }

    const generated = await generateQuizFromChapter({
      subject: chapter.subject,
      chapterTitle: chapter.title,
      chapterText: chapter.extracted_text,
      quizType: quizType === 'practice_exam' ? 'practice_exam' : 'chapter_test',
      language: language === 'ml' ? 'ml' : 'en',
    });

    const quizId = crypto.randomUUID();
    const now = new Date().toISOString();
    execSql(
      db,
      `INSERT INTO quizzes (id, user_id, pdf_id, chapter_id, title, subject, quiz_type, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        quizId,
        userId,
        chapter.pdf_id,
        chapter.id,
        `${chapter.title} (${quizType === 'practice_exam' ? 'Practice Exam' : 'Chapter Test'})`,
        chapter.subject,
        quizType === 'practice_exam' ? 'practice_exam' : 'chapter_test',
        now,
      ]
    );

    for (const q of generated) {
      execSql(
        db,
        `INSERT INTO quiz_questions (id, quiz_id, question_type, prompt, options_json, correct_answer, explanation, topic_tag, page_ref)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          quizId,
          q.questionType,
          q.prompt,
          JSON.stringify(q.options),
          q.correctAnswer,
          q.explanation,
          q.topicTag,
          q.pageRef,
        ]
      );
    }

    if (usage) {
      execSql(
        db,
        'UPDATE ai_usage_daily SET quizzes_generated = quizzes_generated + 1 WHERE user_id = ? AND usage_date = ?',
        [userId, today]
      );
    } else {
      execSql(
        db,
        'INSERT INTO ai_usage_daily (user_id, usage_date, ai_messages, quizzes_generated) VALUES (?, ?, 0, 1)',
        [userId, today]
      );
    }

    res.status(201).json({ quizId });
  } catch (err) {
    console.error('Quiz generate error:', err);
    const msg = err instanceof Error ? err.message : 'Quiz generation failed.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/quizzes/:id/submit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const quiz = queryOne<{ id: string }>(
      db,
      'SELECT id FROM quizzes WHERE id = ? AND ((user_id IS NULL AND is_published = 1) OR user_id = ?)',
      [req.params.id, req.authUser!.id]
    );
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }

    const { answers, language } = req.body as {
      answers?: Record<string, string>;
      language?: 'en' | 'ml';
    };
    const answerMap = answers || {};

    const questions = queryAll<{
      id: string;
      question_type: string;
      prompt: string;
      correct_answer: string;
      explanation: string;
      topic_tag: string;
      page_ref: string;
    }>(db, 'SELECT * FROM quiz_questions WHERE quiz_id = ?', [quiz.id]);

    const weakTopicSet = new Set<string>();
    const shortInput: Array<{
      id: string;
      questionType: string;
      prompt: string;
      correctAnswer: string;
      topicTag: string;
      studentAnswer: string;
    }> = [];

    for (const q of questions) {
      const studentAns = (answerMap[q.id] || '').trim();
      if (q.question_type === 'short_answer') {
        shortInput.push({
          id: q.id,
          questionType: q.question_type,
          prompt: q.prompt,
          correctAnswer: q.correct_answer,
          topicTag: q.topic_tag,
          studentAnswer: studentAns,
        });
      } else {
        const isCorrect = studentAns.toLowerCase() === q.correct_answer.trim().toLowerCase();
        if (!isCorrect) weakTopicSet.add(q.topic_tag);
      }
    }

    let shortScores: Record<string, boolean> = {};
    let revisionPlan =
      'Great work! Review any missed explanations below and ask TIKO for extra practice.';

    if (shortInput.length > 0 || weakTopicSet.size > 0) {
      try {
        const aiEval = await evaluateShortAnswersAndRevision({
          questions: shortInput,
          weakTopics: Array.from(weakTopicSet),
          language: language === 'ml' ? 'ml' : 'en',
        });
        shortScores = aiEval.shortAnswerScores;
        revisionPlan = aiEval.revisionPlan;
      } catch {
        // Deterministic fallback if short-answer AI call is unavailable
        for (const s of shortInput) {
          shortScores[s.id] = s.studentAnswer.length >= 6;
        }
      }
    }

    let score = 0;
    const results = questions.map((q) => {
      const studentAnswer = (answerMap[q.id] || '').trim();
      const isCorrect =
        q.question_type === 'short_answer'
          ? Boolean(shortScores[q.id])
          : studentAnswer.toLowerCase() === q.correct_answer.trim().toLowerCase();
      if (isCorrect) {
        score++;
      } else {
        weakTopicSet.add(q.topic_tag);
      }
      return {
        questionId: q.id,
        prompt: q.prompt,
        studentAnswer,
        correctAnswer: q.correct_answer,
        isCorrect,
        explanation: q.explanation,
        topicTag: q.topic_tag,
        pageRef: q.page_ref,
      };
    });

    const weakTopics = Array.from(weakTopicSet);
    const attemptId = crypto.randomUUID();
    execSql(
      db,
      `INSERT INTO quiz_attempts (id, quiz_id, user_id, score, total, weak_topics_json, revision_plan, answers_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        attemptId,
        quiz.id,
        req.authUser!.id,
        score,
        questions.length,
        JSON.stringify(weakTopics),
        revisionPlan,
        JSON.stringify(results),
        new Date().toISOString(),
      ]
    );

    const quizPassXp = getNumericSetting(db, 'xp_per_quiz_pass', 40);
    const passed = questions.length > 0 && score >= Math.ceil(questions.length * 0.6);
    const reward = recordLearningEvent(db, {
      userId: req.authUser!.id,
      sourceType: 'quiz',
      sourceId: quiz.id,
      baseXp: passed ? quizPassXp : Math.max(10, Math.round(quizPassXp / 2)),
      missionTrigger: 'quiz_or_exam',
    });

    res.json({
      attemptId,
      score,
      total: questions.length,
      weakTopics,
      revisionPlan,
      results,
      reward,
    });
  } catch (err) {
    console.error('Quiz submit error:', err);
    res.status(500).json({ error: 'Failed to submit quiz.' });
  }
});

// ==========================================
// 7. INDIAN PAYMENT SYSTEM (RAZORPAY + SERVER VERIFICATION)
// ==========================================
app.post('/api/payments/create-order', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { planCode, paymentMethod } = req.body as {
      planCode?: string;
      paymentMethod?: string;
    };
    if (planCode !== 'PRO' && planCode !== 'PRO_PLUS') {
      res.status(400).json({ error: 'Select a valid paid plan (PRO or PRO_PLUS).' });
      return;
    }

    const db = await getDb();
    const plan = queryOne<{ code: string; price_inr: number; name: string }>(
      db,
      'SELECT code, price_inr, name FROM membership_plans WHERE code = ?',
      [planCode]
    );
    if (!plan || plan.price_inr <= 0) {
      res.status(400).json({ error: 'Invalid plan pricing.' });
      return;
    }

    const paymentRowId = crypto.randomUUID();
    const order = await createRazorpayOrTestOrder({
      amountInr: plan.price_inr,
      receiptId: paymentRowId.slice(0, 20),
      planCode,
      userId: req.authUser!.id,
    });

    execSql(
      db,
      `INSERT INTO payments (id, user_id, plan_code, amount_inr, currency, gateway, payment_method, gateway_order_id, status, mode, created_at)
       VALUES (?, ?, ?, ?, 'INR', 'razorpay', ?, ?, 'created', ?, ?)`,
      [
        paymentRowId,
        req.authUser!.id,
        planCode,
        plan.price_inr,
        paymentMethod || 'upi',
        order.orderId,
        order.mode,
        new Date().toISOString(),
      ]
    );

    res.json({
      paymentRecordId: paymentRowId,
      planName: plan.name,
      amountInr: plan.price_inr,
      ...order,
    });
  } catch (err) {
    console.error('Create order error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to initiate payment order.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/payments/test-sandbox-sign', requireAuth, async (req: AuthRequest, res) => {
  try {
    const gw = getPaymentGatewayStatus();
    if (gw.configured) {
      res.status(403).json({ error: 'Test sandbox signer disabled when live Razorpay keys are configured.' });
      return;
    }
    const { orderId } = req.body as { orderId?: string };
    if (!orderId) {
      res.status(400).json({ error: 'orderId required.' });
      return;
    }
    const db = await getDb();
    const payment = queryOne<{ id: string; status: string; mode: string }>(
      db,
      'SELECT id, status, mode FROM payments WHERE gateway_order_id = ? AND user_id = ?',
      [orderId, req.authUser!.id]
    );
    if (!payment || payment.mode !== 'test' || payment.status !== 'created') {
      res.status(404).json({ error: 'Pending test order not found.' });
      return;
    }
    const paymentId = `pay_test_${crypto.randomBytes(8).toString('hex')}`;
    const signature = generateTestSandboxSignature(orderId, paymentId);
    res.json({ orderId, paymentId, signature });
  } catch (err) {
    console.error('Sandbox sign error:', err);
    res.status(500).json({ error: 'Failed to generate test signature.' });
  }
});

app.post('/api/payments/verify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { orderId, paymentId, signature } = req.body as {
      orderId?: string;
      paymentId?: string;
      signature?: string;
    };
    if (!orderId || !paymentId || !signature) {
      res.status(400).json({ error: 'orderId, paymentId, and cryptographic signature are required.' });
      return;
    }

    const db = await getDb();
    const payment = queryOne<{
      id: string;
      user_id: string;
      plan_code: string;
      status: string;
      mode: 'live' | 'test';
    }>(db, 'SELECT * FROM payments WHERE gateway_order_id = ? AND user_id = ?', [
      orderId,
      req.authUser!.id,
    ]);

    if (!payment) {
      res.status(404).json({ error: 'Payment order not found.' });
      return;
    }
    if (payment.status === 'verified') {
      res.json({ ok: true, message: 'Payment already verified.' });
      return;
    }

    const valid = verifyGatewaySignature({
      orderId,
      paymentId,
      signature,
      mode: payment.mode,
    });

    if (!valid) {
      execSql(db, "UPDATE payments SET status = 'failed' WHERE id = ?", [payment.id]);
      await logSecurityEvent(
        'PAYMENT_SIGNATURE_FAILED',
        `Invalid signature for order ${orderId}`,
        req.authUser!.id,
        req.ip ?? ''
      );
      res.status(400).json({ error: 'Payment signature verification failed. Membership was NOT activated.' });
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

    execSql(
      db,
      `UPDATE payments SET status = 'verified', gateway_payment_id = ?, gateway_signature = ?, verified_at = ? WHERE id = ?`,
      [paymentId, signature, now.toISOString(), payment.id]
    );
    execSql(db, "UPDATE subscriptions SET status = 'cancelled' WHERE user_id = ? AND status = 'active'", [
      req.authUser!.id,
    ]);
    execSql(
      db,
      `INSERT INTO subscriptions (id, user_id, plan_code, status, started_at, expires_at, auto_renew)
       VALUES (?, ?, ?, 'active', ?, ?, 1)`,
      [crypto.randomUUID(), req.authUser!.id, payment.plan_code, now.toISOString(), expiresAt]
    );

    await logSecurityEvent(
      'PAYMENT_VERIFIED',
      `Verified ${payment.mode} payment ${paymentId} for plan ${payment.plan_code}`,
      req.authUser!.id,
      req.ip ?? ''
    );

    res.json({
      ok: true,
      planCode: payment.plan_code,
      expiresAt,
      mode: payment.mode,
    });
  } catch (err) {
    console.error('Payment verify error:', err);
    res.status(500).json({ error: 'Server payment verification failed.' });
  }
});

app.post('/api/payments/fail', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { orderId } = req.body as { orderId?: string };
    if (orderId) {
      const db = await getDb();
      execSql(
        db,
        "UPDATE payments SET status = 'failed' WHERE gateway_order_id = ? AND user_id = ? AND status = 'created'",
        [orderId, req.authUser!.id]
      );
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Could not update payment status.' });
  }
});

// ==========================================
// 8. SECURE HIDDEN ADMIN DASHBOARD (/secure-admin)
// ==========================================
app.get('/api/admin/status', async (_req, res) => {
  try {
    const db = await getDb();
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const claimed = queryOne<{ claimed_by_email: string; mfa_enabled: number }>(
      db,
      'SELECT claimed_by_email, mfa_enabled FROM admin_credentials LIMIT 1'
    );
    res.json({
      requiresInitialSetup: !envConfigured && !claimed,
      envPasscodeConfigured: envConfigured,
      mfaEnabled: Boolean(claimed?.mfa_enabled),
    });
  } catch (err) {
    console.error('Admin status error:', err);
    res.status(500).json({ error: 'Failed to verify admin status.' });
  }
});

app.post('/api/admin/bootstrap', async (req, res) => {
  try {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    if (envConfigured) {
      res.status(403).json({ error: 'Admin passcode is managed via server environment secret.' });
      return;
    }
    const db = await getDb();
    const existingClaim = queryOne(db, 'SELECT id FROM admin_credentials LIMIT 1');
    if (existingClaim) {
      res.status(403).json({ error: 'Admin access has already been claimed. Please sign in.' });
      return;
    }

    const { email, fullName, password, mfaPin } = req.body as {
      email?: string;
      fullName?: string;
      password?: string;
      mfaPin?: string;
    };
    if (!email?.trim() || !password || password.length < 6) {
      res.status(400).json({ error: 'Valid admin email and password (6+ characters) are required.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const now = new Date().toISOString();
    let profile = queryOne<{ id: string }>(db, 'SELECT id FROM profiles WHERE email = ?', [cleanEmail]);
    let adminUserId = profile?.id;

    if (!adminUserId) {
      adminUserId = crypto.randomUUID();
      execSql(
        db,
        `INSERT INTO profiles (id, full_name, email, password_hash, preferred_language, status, created_at)
         VALUES (?, ?, ?, ?, 'en', 'active', ?)`,
        [adminUserId, fullName?.trim() || 'ZUVORA Administrator', cleanEmail, hashPassword(password), now]
      );
    }

    const existingRole = queryOne(
      db,
      "SELECT id FROM user_roles WHERE user_id = ? AND role = 'admin'",
      [adminUserId]
    );
    if (!existingRole) {
      execSql(db, 'INSERT INTO user_roles (id, user_id, role, assigned_at) VALUES (?, ?, ?, ?)', [
        crypto.randomUUID(),
        adminUserId,
        'admin',
        now,
      ]);
    }

    const hasPin = Boolean(mfaPin && /^\d{6}$/.test(mfaPin));
    execSql(
      db,
      `INSERT INTO admin_credentials (id, passcode_hash, mfa_enabled, mfa_code_hash, claimed_by_email, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        hashPassword(password),
        hasPin ? 1 : 0,
        hasPin ? hashPassword(mfaPin!) : '',
        cleanEmail,
        now,
      ]
    );

    await logSecurityEvent('ADMIN_CLAIMED', `First-run admin access claimed by ${cleanEmail}`, adminUserId, req.ip ?? '');

    const token = signToken({ sub: adminUserId, email: cleanEmail, role: 'admin' });
    res.status(201).json({
      token,
      admin: { id: adminUserId, email: cleanEmail, fullName: fullName?.trim() || 'ZUVORA Administrator', role: 'admin' },
    });
  } catch (err) {
    console.error('Admin bootstrap error:', err);
    res.status(500).json({ error: 'Admin setup failed.' });
  }
});

app.post('/api/admin/login', async (req, res) => {
  try {
    const { email, password, mfaPin } = req.body as {
      email?: string;
      password?: string;
      mfaPin?: string;
    };
    if (!password) {
      res.status(400).json({ error: 'Admin password is required.' });
      return;
    }

    const db = await getDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const claimed = queryOne<{
      passcode_hash: string;
      mfa_enabled: number;
      mfa_code_hash: string;
      claimed_by_email: string;
    }>(db, 'SELECT * FROM admin_credentials LIMIT 1');

    const cleanEmail = (email?.trim() || claimed?.claimed_by_email || '').toLowerCase();
    if (!cleanEmail) {
      res.status(400).json({ error: 'Admin email and password are required.' });
      return;
    }

    let authorized = false;
    if (envPasscode) {
      const a = Buffer.from(password);
      const b = Buffer.from(envPasscode);
      authorized = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (claimed) {
      authorized =
        claimed.claimed_by_email.toLowerCase() === cleanEmail &&
        verifyPassword(password, claimed.passcode_hash);
    }

    if (!authorized) {
      await logSecurityEvent('ADMIN_LOGIN_FAILED', `Failed /secure-admin login for ${cleanEmail}`, null, req.ip ?? '');
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }

    if (claimed?.mfa_enabled && claimed.mfa_code_hash) {
      if (!mfaPin || !verifyPassword(mfaPin, claimed.mfa_code_hash)) {
        await logSecurityEvent('ADMIN_MFA_FAILED', `Failed MFA verification for ${cleanEmail}`, null, req.ip ?? '');
        res.status(401).json({ error: 'Invalid 6-digit MFA security PIN.' });
        return;
      }
    }

    const now = new Date().toISOString();
    let profile = queryOne<{ id: string; full_name: string }>(
      db,
      'SELECT id, full_name FROM profiles WHERE email = ?',
      [cleanEmail]
    );

    if (!profile && envPasscode) {
      const newId = crypto.randomUUID();
      execSql(
        db,
        `INSERT INTO profiles (id, full_name, email, password_hash, preferred_language, status, created_at)
         VALUES (?, 'ZUVORA Administrator', ?, ?, 'en', 'active', ?)`,
        [newId, cleanEmail, hashPassword(envPasscode), now]
      );
      profile = { id: newId, full_name: 'ZUVORA Administrator' };
    }

    if (!profile) {
      res.status(401).json({ error: 'Administrator profile not found.' });
      return;
    }

    const roleRow = queryOne(db, "SELECT id FROM user_roles WHERE user_id = ? AND role = 'admin'", [
      profile.id,
    ]);
    if (!roleRow) {
      execSql(db, 'INSERT INTO user_roles (id, user_id, role, assigned_at) VALUES (?, ?, ?, ?)', [
        crypto.randomUUID(),
        profile.id,
        'admin',
        now,
      ]);
    }

    await logSecurityEvent('ADMIN_LOGIN', `Verified admin login for ${cleanEmail}`, profile.id, req.ip ?? '');
    const token = signToken({ sub: profile.id, email: cleanEmail, role: 'admin' }, 60 * 60 * 8);
    res.json({
      token,
      admin: { id: profile.id, email: cleanEmail, fullName: profile.full_name, role: 'admin' },
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Administrator authentication failed.' });
  }
});

// Admin Protected Data Endpoints
app.get('/api/admin/me', requireAdmin, async (req: AuthRequest, res) => {
  res.json({ admin: req.authUser });
});

app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    const totalStudents = queryOne<{ c: number }>(
      db,
      "SELECT COUNT(DISTINCT user_id) as c FROM user_roles WHERE role = 'student'"
    )?.c ?? 0;
    const paidStudents = queryOne<{ c: number }>(
      db,
      "SELECT COUNT(DISTINCT user_id) as c FROM subscriptions WHERE status = 'active' AND plan_code IN ('PRO', 'PRO_PLUS')"
    )?.c ?? 0;
    const totalLogins = queryOne<{ c: number }>(
      db,
      "SELECT COUNT(*) as c FROM security_logs WHERE event_type IN ('STUDENT_LOGIN', 'STUDENT_REGISTERED')"
    )?.c ?? 0;
    const totalPdfs = queryOne<{ c: number }>(db, 'SELECT COUNT(*) as c FROM uploaded_pdfs')?.c ?? 0;
    const totalQuizzes = queryOne<{ c: number }>(db, 'SELECT COUNT(*) as c FROM quizzes')?.c ?? 0;
    const totalAttempts = queryOne<{ c: number }>(db, 'SELECT COUNT(*) as c FROM quiz_attempts')?.c ?? 0;
    const totalRevenue = queryOne<{ s: number }>(
      db,
      "SELECT COALESCE(SUM(amount_inr), 0) as s FROM payments WHERE status = 'verified'"
    )?.s ?? 0;
    const revenueByPlan = queryAll(
      db,
      "SELECT plan_code, COUNT(*) as count, COALESCE(SUM(amount_inr), 0) as total_inr FROM payments WHERE status = 'verified' GROUP BY plan_code"
    );
    const recentEntries = queryAll(
      db,
      `SELECT l.id, l.event_type, l.detail as details, l.created_at, p.full_name, p.email,
              (SELECT plan_code FROM subscriptions s WHERE s.user_id = p.id AND s.status = 'active' ORDER BY started_at DESC LIMIT 1) as active_plan
       FROM security_logs l
       LEFT JOIN profiles p ON l.user_id = p.id
       WHERE l.event_type IN ('STUDENT_LOGIN', 'STUDENT_REGISTERED', 'ADMIN_LOGIN')
       ORDER BY l.created_at DESC
       LIMIT 30`
    );

    res.json({
      metrics: {
        totalStudents,
        paidStudents,
        freeStudents: Math.max(0, totalStudents - paidStudents),
        totalLogins,
        totalPdfs,
        totalQuizzes,
        totalAttempts,
        totalRevenue,
      },
      revenueByPlan,
      recentEntries,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

app.get('/api/admin/students', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    const students = queryAll(
      db,
      `SELECT p.id, p.full_name, p.email, p.preferred_language, p.status, p.created_at,
              sp.grade_level,
              (SELECT plan_code FROM subscriptions s WHERE s.user_id = p.id AND s.status = 'active' ORDER BY started_at DESC LIMIT 1) as active_plan
       FROM profiles p
       LEFT JOIN student_profiles sp ON p.id = sp.user_id
       ORDER BY p.created_at DESC`
    );
    res.json({ students });
  } catch (err) {
    console.error('Admin students error:', err);
    res.status(500).json({ error: 'Failed to load students.' });
  }
});

app.patch('/api/admin/students/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const { status, planCode, recordPayment } = req.body as {
      status?: string;
      planCode?: string;
      recordPayment?: boolean;
    };
    if (status === 'active' || status === 'suspended') {
      execSql(db, 'UPDATE profiles SET status = ? WHERE id = ?', [status, req.params.id]);
    }
    if (planCode === 'FREE' || planCode === 'PRO' || planCode === 'PRO_PLUS') {
      execSql(db, "UPDATE subscriptions SET status = 'cancelled' WHERE user_id = ? AND status = 'active'", [
        req.params.id,
      ]);
      const now = new Date().toISOString();
      execSql(
        db,
        `INSERT INTO subscriptions (id, user_id, plan_code, status, started_at, expires_at, auto_renew)
         VALUES (?, ?, ?, 'active', ?, ?, 0)`,
        [
          crypto.randomUUID(),
          req.params.id,
          planCode,
          now,
          planCode === 'FREE' ? null : new Date(Date.now() + 30 * 86400000).toISOString(),
        ]
      );
      if (recordPayment && (planCode === 'PRO' || planCode === 'PRO_PLUS')) {
        const planRow = queryOne<{ price_inr: number }>(
          db,
          'SELECT price_inr FROM membership_plans WHERE code = ?',
          [planCode]
        );
        const amount = Number(planRow?.price_inr ?? 0);
        if (amount > 0) {
          execSql(
            db,
            `INSERT INTO payments (id, user_id, plan_code, amount_inr, currency, payment_method, gateway_order_id, gateway_payment_id, gateway_signature, status, mode, created_at)
             VALUES (?, ?, ?, ?, 'INR', 'direct_9656773532', ?, ?, 'admin_verified', 'verified', 'live', ?)`,
            [
              crypto.randomUUID(),
              req.params.id,
              planCode,
              amount,
              `ADMIN_ORD_${Date.now()}`,
              `DIRECT_${Date.now()}`,
              now,
            ]
          );
        }
      }
    }
    await logSecurityEvent(
      'ADMIN_STUDENT_UPDATED',
      `Updated student ${req.params.id} (status=${status ?? '-'}, plan=${planCode ?? '-'})`,
      req.authUser!.id,
      req.ip ?? ''
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin update student error:', err);
    res.status(500).json({ error: 'Failed to update student.' });
  }
});

app.delete('/api/admin/students/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    if (req.params.id === req.authUser!.id) {
      res.status(400).json({ error: 'Cannot delete currently active administrator session.' });
      return;
    }
    execSql(db, 'DELETE FROM profiles WHERE id = ?', [req.params.id]);
    await logSecurityEvent('ADMIN_STUDENT_DELETED', `Removed profile ${req.params.id}`, req.authUser!.id, req.ip ?? '');
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete student error:', err);
    res.status(500).json({ error: 'Failed to delete student.' });
  }
});

app.get('/api/admin/courses', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    const courses = queryAll(db, 'SELECT * FROM courses ORDER BY created_at DESC');
    const lessons = queryAll(db, 'SELECT * FROM lessons ORDER BY chapter_number ASC');
    const demos = queryAll(db, 'SELECT * FROM demo_videos ORDER BY demo_code ASC');
    res.json({ courses, lessons, demos });
  } catch (err) {
    console.error('Admin courses error:', err);
    res.status(500).json({ error: 'Failed to load courses.' });
  }
});

app.post('/api/admin/courses', requireAdmin, async (req, res) => {
  try {
    const { title, subject, gradeLevel, description, thumbnailUrl } = req.body as Record<string, string>;
    if (!title?.trim() || !subject?.trim()) {
      res.status(400).json({ error: 'Course title and subject are required.' });
      return;
    }
    const db = await getDb();
    const id = crypto.randomUUID();
    execSql(
      db,
      `INSERT INTO courses (id, title, subject, grade_level, description, thumbnail_url, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        title.trim(),
        subject.trim(),
        gradeLevel?.trim() || 'Grades 6–10',
        description?.trim() || '',
        thumbnailUrl?.trim() || '/src/assets/images/tiko_hero_classroom_1796904031106.jpg',
        new Date().toISOString(),
      ]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create course error:', err);
    res.status(500).json({ error: 'Failed to create course.' });
  }
});

app.patch('/api/admin/courses/:id', requireAdmin, async (req, res) => {
  try {
    const { title, subject, gradeLevel, description, isPublished } = req.body as {
      title?: string;
      subject?: string;
      gradeLevel?: string;
      description?: string;
      isPublished?: boolean;
    };
    const db = await getDb();
    execSql(
      db,
      `UPDATE courses SET
        title = COALESCE(?, title),
        subject = COALESCE(?, subject),
        grade_level = COALESCE(?, grade_level),
        description = COALESCE(?, description),
        is_published = COALESCE(?, is_published)
       WHERE id = ?`,
      [
        title?.trim() || null,
        subject?.trim() || null,
        gradeLevel?.trim() || null,
        typeof description === 'string' ? description.trim() : null,
        typeof isPublished === 'boolean' ? (isPublished ? 1 : 0) : null,
        req.params.id,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Update course error:', err);
    res.status(500).json({ error: 'Failed to update course.' });
  }
});

app.delete('/api/admin/courses/:id', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    execSql(db, 'DELETE FROM courses WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete course error:', err);
    res.status(500).json({ error: 'Failed to delete course.' });
  }
});

app.post('/api/admin/videos/upload', requireAdmin, videoUpload.single('video'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Select an MP4 or WebM video file.' });
      return;
    }
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!['.mp4', '.webm'].includes(ext)) {
      res.status(400).json({ error: 'Only .mp4 and .webm video files are permitted.' });
      return;
    }
    const safeFile = `${crypto.randomUUID()}${ext}`;
    const baseDir = path.resolve(VIDEO_UPLOAD_DIR);
    const dest = path.resolve(baseDir, safeFile);
    if (!dest.startsWith(baseDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }
    fs.writeFileSync(dest, req.file.buffer);
    res.status(201).json({ videoUrl: `/api/media/video/${safeFile}` });
  } catch (err) {
    console.error('Video upload error:', err);
    res.status(500).json({ error: 'Video upload failed.' });
  }
});

app.post('/api/admin/lessons', requireAdmin, async (req, res) => {
  try {
    const { courseId, title, description, chapterNumber, videoUrl, thumbnailUrl, requiredPlan } =
      req.body as Record<string, string>;
    if (!courseId || !title?.trim() || !videoUrl?.trim()) {
      res.status(400).json({ error: 'courseId, title, and videoUrl are required.' });
      return;
    }
    const db = await getDb();
    const id = crypto.randomUUID();
    execSql(
      db,
      `INSERT INTO lessons (id, course_id, title, description, chapter_number, video_url, thumbnail_url, required_plan, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        courseId,
        title.trim(),
        description?.trim() || '',
        Number(chapterNumber) || 1,
        videoUrl.trim(),
        thumbnailUrl?.trim() || '/src/assets/images/demo_math_fractions_1796904033279.jpg',
        requiredPlan === 'PRO' || requiredPlan === 'PRO_PLUS' ? requiredPlan : 'FREE',
        new Date().toISOString(),
      ]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create lesson error:', err);
    res.status(500).json({ error: 'Failed to create video lesson.' });
  }
});

app.patch('/api/admin/lessons/:id', requireAdmin, async (req, res) => {
  try {
    const { title, description, videoUrl, requiredPlan, isPublished } = req.body as {
      title?: string;
      description?: string;
      videoUrl?: string;
      requiredPlan?: string;
      isPublished?: boolean;
    };
    const db = await getDb();
    execSql(
      db,
      `UPDATE lessons SET
        title = COALESCE(?, title),
        description = COALESCE(?, description),
        video_url = COALESCE(?, video_url),
        required_plan = COALESCE(?, required_plan),
        is_published = COALESCE(?, is_published)
       WHERE id = ?`,
      [
        title?.trim() || null,
        typeof description === 'string' ? description.trim() : null,
        videoUrl?.trim() || null,
        requiredPlan === 'FREE' || requiredPlan === 'PRO' || requiredPlan === 'PRO_PLUS' ? requiredPlan : null,
        typeof isPublished === 'boolean' ? (isPublished ? 1 : 0) : null,
        req.params.id,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Update lesson error:', err);
    res.status(500).json({ error: 'Failed to update lesson.' });
  }
});

app.delete('/api/admin/lessons/:id', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    execSql(db, 'DELETE FROM lessons WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete lesson error:', err);
    res.status(500).json({ error: 'Failed to delete lesson.' });
  }
});

app.patch('/api/admin/demos/:id', requireAdmin, async (req, res) => {
  try {
    const { title, description, qualityNote, videoUrl, isPublished } = req.body as {
      title?: string;
      description?: string;
      qualityNote?: string;
      videoUrl?: string;
      isPublished?: boolean;
    };
    const db = await getDb();
    execSql(
      db,
      `UPDATE demo_videos SET
        title = COALESCE(?, title),
        description = COALESCE(?, description),
        quality_note = COALESCE(?, quality_note),
        video_url = COALESCE(?, video_url),
        is_published = COALESCE(?, is_published)
       WHERE id = ?`,
      [
        title?.trim() || null,
        description?.trim() || null,
        qualityNote?.trim() || null,
        videoUrl?.trim() || null,
        typeof isPublished === 'boolean' ? (isPublished ? 1 : 0) : null,
        req.params.id,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Update demo error:', err);
    res.status(500).json({ error: 'Failed to update demo class.' });
  }
});

app.get('/api/admin/pdfs', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    const pdfs = queryAll(
      db,
      `SELECT u.*, p.email as student_email, p.full_name as student_name
       FROM uploaded_pdfs u JOIN profiles p ON u.user_id = p.id
       ORDER BY u.created_at DESC`
    );
    res.json({ pdfs });
  } catch (err) {
    console.error('Admin PDFs error:', err);
    res.status(500).json({ error: 'Failed to load PDF library.' });
  }
});

app.delete('/api/admin/pdfs/:id', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const pdf = queryOne<{ storage_filename: string }>(
      db,
      'SELECT storage_filename FROM uploaded_pdfs WHERE id = ?',
      [req.params.id]
    );
    if (pdf) deletePdfSafely(pdf.storage_filename);
    execSql(db, 'DELETE FROM uploaded_pdfs WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete PDF error:', err);
    res.status(500).json({ error: 'Failed to delete PDF.' });
  }
});

app.get('/api/admin/quizzes', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    const quizzes = queryAll(
      db,
      `SELECT q.*, COUNT(qq.id) as question_count
       FROM quizzes q LEFT JOIN quiz_questions qq ON q.id = qq.quiz_id
       GROUP BY q.id ORDER BY q.created_at DESC`
    );
    res.json({ quizzes });
  } catch (err) {
    console.error('Admin quizzes error:', err);
    res.status(500).json({ error: 'Failed to load quizzes.' });
  }
});

app.patch('/api/admin/quizzes/:id', requireAdmin, async (req, res) => {
  try {
    const { isPublished, title } = req.body as { isPublished?: boolean; title?: string };
    const db = await getDb();
    execSql(
      db,
      `UPDATE quizzes SET title = COALESCE(?, title), is_published = COALESCE(?, is_published) WHERE id = ?`,
      [title?.trim() || null, typeof isPublished === 'boolean' ? (isPublished ? 1 : 0) : null, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin quiz update error:', err);
    res.status(500).json({ error: 'Failed to update quiz.' });
  }
});

app.delete('/api/admin/quizzes/:id', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    execSql(db, 'DELETE FROM quizzes WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin quiz delete error:', err);
    res.status(500).json({ error: 'Failed to delete quiz.' });
  }
});

app.patch('/api/admin/plans/:code', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { priceInr, maxPdfs, maxAiMessagesDaily, maxQuizzesDaily, maxVideos, comedyLevel } = req.body as {
      priceInr?: number;
      maxPdfs?: number;
      maxAiMessagesDaily?: number;
      maxQuizzesDaily?: number;
      maxVideos?: number;
      comedyLevel?: string;
    };
    const db = await getDb();
    const code = req.params.code;
    const price = Number(priceInr);
    const billingLabel = !Number.isNaN(price)
      ? price === 0
        ? '₹0 / forever'
        : `₹${price} / month`
      : null;

    execSql(
      db,
      `UPDATE membership_plans SET
        price_inr = COALESCE(?, price_inr),
        billing_label = COALESCE(?, billing_label),
        max_pdfs = COALESCE(?, max_pdfs),
        max_ai_messages_daily = COALESCE(?, max_ai_messages_daily),
        max_quizzes_daily = COALESCE(?, max_quizzes_daily),
        max_videos = COALESCE(?, max_videos),
        comedy_level = COALESCE(?, comedy_level)
       WHERE code = ?`,
      [
        !Number.isNaN(price) ? price : null,
        billingLabel,
        typeof maxPdfs === 'number' && !Number.isNaN(maxPdfs) ? maxPdfs : null,
        maxAiMessagesDaily ? Number(maxAiMessagesDaily) : null,
        maxQuizzesDaily ? Number(maxQuizzesDaily) : null,
        maxVideos ? Number(maxVideos) : null,
        comedyLevel?.trim() || null,
        code,
      ]
    );
    await logSecurityEvent('ADMIN_PLAN_UPDATED', `Updated membership limits for ${code}`, req.authUser!.id, req.ip ?? '');
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin plan update error:', err);
    res.status(500).json({ error: 'Failed to update membership plan.' });
  }
});

app.get('/api/admin/payments', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    const payments = queryAll(
      db,
      `SELECT pay.*, p.full_name as student_name, p.email as student_email
       FROM payments pay JOIN profiles p ON pay.user_id = p.id
       ORDER BY pay.created_at DESC`
    );
    res.json({ payments });
  } catch (err) {
    console.error('Admin payments error:', err);
    res.status(500).json({ error: 'Failed to load payment records.' });
  }
});

app.patch('/api/admin/settings', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const updates = req.body as Record<string, string>;
    const db = await getDb();
    const now = new Date().toISOString();
    const allowedKeys = [
      'platform_name',
      'tagline',
      'support_email',
      'upgrade_contact_number',
      'tiko_system_tone',
      'tiko_comedy_enabled',
      'tiko_default_language',
      'external_avatar_driver',
      'parental_guidance_notice',
      'announcement_banner',
      'gamification_enabled',
      'xp_per_lesson',
      'xp_per_activity',
      'xp_per_chapter_complete',
      'xp_per_quiz_pass',
      'demo_video_ai_voice',
      'pdf_teaching_ai_voice_default',
      'supported_voice_languages',
    ];
    for (const key of allowedKeys) {
      if (typeof updates[key] === 'string') {
        execSql(
          db,
          'INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          [key, updates[key], now]
        );
      }
    }
    await logSecurityEvent('ADMIN_SETTINGS_UPDATED', 'Updated platform/TIKO/voice/gamification settings', req.authUser!.id, req.ip ?? '');
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin settings update error:', err);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

app.get('/api/admin/support', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    const tickets = queryAll(db, 'SELECT * FROM support_tickets ORDER BY created_at DESC');
    res.json({ tickets });
  } catch (err) {
    console.error('Admin support error:', err);
    res.status(500).json({ error: 'Failed to load support tickets.' });
  }
});

app.patch('/api/admin/support/:id', requireAdmin, async (req, res) => {
  try {
    const { status, adminReply } = req.body as { status?: string; adminReply?: string };
    const db = await getDb();
    execSql(
      db,
      'UPDATE support_tickets SET status = COALESCE(?, status), admin_reply = COALESCE(?, admin_reply) WHERE id = ?',
      [status || null, typeof adminReply === 'string' ? adminReply : null, req.params.id]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin support update error:', err);
    res.status(500).json({ error: 'Failed to update support ticket.' });
  }
});

app.get('/api/admin/security-logs', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    const logs = queryAll(db, 'SELECT * FROM security_logs ORDER BY created_at DESC LIMIT 100');
    res.json({ logs });
  } catch (err) {
    console.error('Admin security logs error:', err);
    res.status(500).json({ error: 'Failed to load security logs.' });
  }
});

// ==========================================
// 8B. AI VOICE (TTS / STT) & ZUVORA PLAY & LEARN
// ==========================================
app.post('/api/voice/tts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const { text, language, voiceName } = req.body as {
      text?: string;
      language?: 'en' | 'ml';
      voiceName?: string;
    };
    const lang: 'en' | 'ml' = language === 'ml' ? 'ml' : 'en';
    const allowedLangs = getSetting(db, 'supported_voice_languages', 'en,ml')
      .split(',')
      .map((s) => s.trim().toLowerCase());
    if (!allowedLangs.includes(lang)) {
      res.status(403).json({
        error: `AI voice synthesis for ${lang === 'ml' ? 'Malayalam' : 'English'} is currently disabled by the Academy administrator.`,
      });
      return;
    }
    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    const normalizedText = text.trim().replace(/[*_`#]/g, '').replace(/\s+/g, ' ').slice(0, 2400);
    const cacheKey = `male_v2:${lang}:${voiceName || 'Charon'}:${normalizedText}`;
    const cachedTts = queryOne<{ audio_base64: string; mime_type: string; voice_used: string }>(
      db,
      'SELECT audio_base64, mime_type, voice_used FROM tts_audio_cache WHERE cache_key = ?',
      [cacheKey]
    );
    if (cachedTts?.audio_base64) {
      res.json({
        audioBase64: cachedTts.audio_base64,
        mimeType: cachedTts.mime_type,
        voiceUsed: cachedTts.voice_used,
      });
      return;
    }

    const result = await synthesizeTikoSpeech({
      text: normalizedText,
      language: lang,
      voiceName,
    });
    execSql(
      db,
      `INSERT OR REPLACE INTO tts_audio_cache (cache_key, audio_base64, mime_type, voice_used, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [cacheKey, result.audioBase64, result.mimeType, result.voiceUsed, new Date().toISOString()]
    );
    // Keep cache bounded to newest 120 clips
    execSql(
      db,
      `DELETE FROM tts_audio_cache WHERE cache_key NOT IN (
         SELECT cache_key FROM tts_audio_cache ORDER BY created_at DESC LIMIT 120
       )`
    );
    res.json(result);
  } catch (err) {
    console.error('Voice TTS error:', err);
    const msg = err instanceof Error ? err.message : 'AI voice synthesis failed.';
    res.status(503).json({ error: msg });
  }
});

app.post('/api/voice/stt', requireAuth, audioUpload.single('audio'), async (req: AuthRequest, res) => {
  try {
    if (!req.file || !req.file.buffer.length) {
      res.status(400).json({ error: 'Audio recording is empty or missing.' });
      return;
    }
    const language = req.body?.language === 'ml' ? 'ml' : 'en';
    const transcript = await transcribeStudentAudio({
      audioBase64: req.file.buffer.toString('base64'),
      mimeType: req.file.mimetype || 'audio/webm',
      language,
    });
    res.json({ transcript });
  } catch (err) {
    console.error('Voice STT error:', err);
    const msg = err instanceof Error ? err.message : 'Could not transcribe voice audio.';
    res.status(503).json({ error: msg });
  }
});

app.get('/api/play-learn/state', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const state = buildPlayLearnState(db, req.authUser!.id);
    const chapters = queryAll(
      db,
      `SELECT c.id, c.pdf_id, c.chapter_index, c.title, c.page_start, c.page_end, c.summary, p.original_filename, p.subject
       FROM pdf_chapters c
       JOIN uploaded_pdfs p ON c.pdf_id = p.id
       WHERE p.user_id = ?
       ORDER BY p.created_at DESC, c.chapter_index ASC`,
      [req.authUser!.id]
    );
    res.json({ state, chapters });
  } catch (err) {
    console.error('Play & Learn state error:', err);
    res.status(500).json({ error: 'Failed to load Play & Learn progress.' });
  }
});

app.post('/api/play-learn/activity/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { mode, language, subject, chapterId } = req.body as {
      mode?: string;
      language?: 'en' | 'ml';
      subject?: string;
      chapterId?: string;
    };
    const db = await getDb();
    let chapter: { id: string; title: string; extracted_text: string; subject: string } | null = null;
    if (chapterId) {
      chapter = queryOne(
        db,
        `SELECT c.id, c.title, c.extracted_text, p.subject
         FROM pdf_chapters c JOIN uploaded_pdfs p ON c.pdf_id = p.id
         WHERE c.id = ? AND p.user_id = ?`,
        [chapterId, req.authUser!.id]
      );
      if (!chapter) {
        res.status(404).json({ error: 'Selected textbook chapter not found.' });
        return;
      }
    }

    const deck = await generatePlayLearnActivity({
      mode: mode || 'learn_topic',
      language: language === 'ml' ? 'ml' : 'en',
      subject: chapter?.subject || subject || 'Mathematics & Science',
      chapterTitle: chapter?.title,
      chapterText: chapter?.extracted_text,
    });
    res.json({ deck });
  } catch (err) {
    console.error('Generate Play & Learn deck error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to prepare learning activity.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/play-learn/activity/complete', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const userId = req.authUser!.id;
    const { mode, score, total, chapterId, pathNodeId } = req.body as {
      mode?: string;
      score?: number;
      total?: number;
      chapterId?: string;
      pathNodeId?: string;
    };

    const safeTotal = Math.max(1, Math.min(50, Math.round(Number(total) || 1)));
    const safeScore = Math.max(0, Math.min(safeTotal, Math.round(Number(score) || 0)));
    const cleanMode = (mode || 'practice_questions').slice(0, 40);

    // Server-side XP formula from admin settings (never trusting client XP)
    const baseActivityXp = getNumericSetting(db, 'xp_per_activity', 20);
    const accuracyRatio = safeScore / safeTotal;
    const earnedBase = Math.round(baseActivityXp * (0.6 + accuracyRatio * 0.7));

    execSql(
      db,
      `INSERT INTO learning_activity_sessions (id, user_id, activity_mode, chapter_id, score, total, xp_awarded, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), userId, cleanMode, chapterId || '', safeScore, safeTotal, earnedBase, new Date().toISOString()]
    );

    // Update chapter completion progress if linked to a chapter
    let chapterCompletionBonus = 0;
    if (chapterId && cleanMode === 'chapter_revision') {
      const existingProg = queryOne<{ id: string; progress_percent: number }>(
        db,
        'SELECT id, progress_percent FROM learning_progress WHERE user_id = ? AND chapter_id = ?',
        [userId, chapterId]
      );
      if (existingProg && existingProg.progress_percent < 100) {
        execSql(db, 'UPDATE learning_progress SET progress_percent = 100, last_accessed_at = ? WHERE id = ?', [
          new Date().toISOString(),
          existingProg.id,
        ]);
        chapterCompletionBonus = getNumericSetting(db, 'xp_per_chapter_complete', 60);
      }
    }

    const isQuizOrExam = cleanMode === 'quick_quiz' || cleanMode === 'exam_prep' || cleanMode === 'practice_questions';
    const reward = recordLearningEvent(db, {
      userId,
      sourceType: 'activity',
      sourceId: cleanMode,
      baseXp: earnedBase + chapterCompletionBonus,
      missionTrigger: isQuizOrExam ? 'quiz_or_exam' : 'activity',
      pathNodeId: pathNodeId || undefined,
    });

    res.json({ reward, state: buildPlayLearnState(db, userId) });
  } catch (err) {
    console.error('Complete Play & Learn activity error:', err);
    res.status(500).json({ error: 'Could not record activity reward.' });
  }
});

app.post('/api/play-learn/daily-challenge/submit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const userId = req.authUser!.id;
    const { challengeId, selectedOption } = req.body as {
      challengeId?: string;
      selectedOption?: string;
    };
    if (!challengeId || !selectedOption) {
      res.status(400).json({ error: 'Challenge and answer selection are required.' });
      return;
    }

    const challenge = queryOne<{
      id: string;
      correct_answer: string;
      explanation: string;
      xp_reward: number;
    }>(db, 'SELECT * FROM daily_challenges WHERE id = ? AND is_active = 1', [challengeId]);

    if (!challenge) {
      res.status(404).json({ error: 'Daily challenge not found.' });
      return;
    }

    const existingAttempt = queryOne<{ id: string }>(
      db,
      'SELECT id FROM daily_challenge_attempts WHERE user_id = ? AND challenge_id = ?',
      [userId, challenge.id]
    );
    if (existingAttempt) {
      res.status(409).json({ error: 'You already completed today’s Daily Brain Challenge.' });
      return;
    }

    const isCorrect =
      selectedOption.trim().toLowerCase() === challenge.correct_answer.trim().toLowerCase();
    const xpBase = isCorrect ? challenge.xp_reward : 10;

    execSql(
      db,
      `INSERT INTO daily_challenge_attempts (id, user_id, challenge_id, is_correct, xp_awarded, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), userId, challenge.id, isCorrect ? 1 : 0, xpBase, new Date().toISOString()]
    );

    const reward = recordLearningEvent(db, {
      userId,
      sourceType: 'daily_challenge',
      sourceId: challenge.id,
      baseXp: xpBase,
      missionTrigger: 'daily_challenge',
    });

    res.json({
      isCorrect,
      correctAnswer: challenge.correct_answer,
      explanation: challenge.explanation,
      reward,
      state: buildPlayLearnState(db, userId),
    });
  } catch (err) {
    console.error('Daily challenge submit error:', err);
    res.status(500).json({ error: 'Failed to submit daily challenge.' });
  }
});

app.patch('/api/play-learn/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const userId = req.authUser!.id;
    const { weeklyGoalXp, leaderboardOptIn, anonymousLeaderboard } = req.body as {
      weeklyGoalXp?: number;
      leaderboardOptIn?: boolean;
      anonymousLeaderboard?: boolean;
    };
    buildPlayLearnState(db, userId); // ensures row exists

    const cleanGoal =
      typeof weeklyGoalXp === 'number' && Number.isFinite(weeklyGoalXp)
        ? Math.max(50, Math.min(2500, Math.round(weeklyGoalXp)))
        : null;

    execSql(
      db,
      `UPDATE student_gamification SET
        weekly_goal_xp = COALESCE(?, weekly_goal_xp),
        leaderboard_opt_in = COALESCE(?, leaderboard_opt_in),
        anonymous_leaderboard = COALESCE(?, anonymous_leaderboard),
        updated_at = ?
       WHERE user_id = ?`,
      [
        cleanGoal,
        typeof leaderboardOptIn === 'boolean' ? (leaderboardOptIn ? 1 : 0) : null,
        typeof anonymousLeaderboard === 'boolean' ? (anonymousLeaderboard ? 1 : 0) : null,
        new Date().toISOString(),
        userId,
      ]
    );

    res.json({ ok: true, state: buildPlayLearnState(db, userId) });
  } catch (err) {
    console.error('Preferences error:', err);
    res.status(500).json({ error: 'Failed to update learning preferences.' });
  }
});

app.get('/api/play-learn/leaderboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const db = await getDb();
    const rows = queryAll<{
      user_id: string;
      full_name: string;
      grade_level: string;
      xp_total: number;
      level_number: number;
      current_streak: number;
      anonymous_leaderboard: number;
    }>(
      db,
      `SELECT g.user_id, p.full_name, COALESCE(sp.grade_level, 'Student') as grade_level,
              g.xp_total, g.level_number, g.current_streak, g.anonymous_leaderboard
       FROM student_gamification g
       JOIN profiles p ON g.user_id = p.id
       LEFT JOIN student_profiles sp ON p.id = sp.user_id
       WHERE g.leaderboard_opt_in = 1 AND p.status = 'active'
       ORDER BY g.xp_total DESC
       LIMIT 15`
    );

    const entries = rows.map((r, idx) => {
      const anonTag = `Scholar #${r.user_id.slice(0, 4).toUpperCase()}`;
      return {
        rank: idx + 1,
        displayName: r.anonymous_leaderboard ? anonTag : r.full_name,
        gradeLevel: r.grade_level,
        xpTotal: r.xp_total,
        levelNumber: r.level_number,
        currentStreak: r.current_streak,
        isCurrentUser: r.user_id === req.authUser!.id,
      };
    });

    res.json({ entries });
  } catch (err) {
    console.error('Leaderboard error:', err);
    res.status(500).json({ error: 'Failed to load leaderboard.' });
  }
});

// Admin Play & Learn Management Routes
app.get('/api/admin/play-learn', requireAdmin, async (_req, res) => {
  try {
    const db = await getDb();
    res.json({
      levels: queryAll(db, 'SELECT * FROM gamification_levels ORDER BY level_number ASC'),
      badges: queryAll(db, 'SELECT * FROM badges ORDER BY xp_bonus ASC'),
      missions: queryAll(db, 'SELECT * FROM daily_missions ORDER BY created_at ASC'),
      challenges: queryAll(db, 'SELECT * FROM daily_challenges ORDER BY challenge_date DESC LIMIT 20'),
      learningPaths: queryAll(db, 'SELECT * FROM learning_paths ORDER BY step_order ASC'),
      miniGames: queryAll(db, 'SELECT * FROM mini_games_config ORDER BY code ASC'),
    });
  } catch (err) {
    console.error('Admin play-learn load error:', err);
    res.status(500).json({ error: 'Failed to load Play & Learn configuration.' });
  }
});

app.patch('/api/admin/gamification/levels/:levelNumber', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const { title, minXp, rewardNote } = req.body as {
      title?: string;
      minXp?: number;
      rewardNote?: string;
    };
    execSql(
      db,
      `UPDATE gamification_levels SET
        title = COALESCE(?, title),
        min_xp = COALESCE(?, min_xp),
        reward_note = COALESCE(?, reward_note)
       WHERE level_number = ?`,
      [
        title?.trim() || null,
        typeof minXp === 'number' && !Number.isNaN(minXp) ? minXp : null,
        rewardNote?.trim() || null,
        Number(req.params.levelNumber),
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Update level error:', err);
    res.status(500).json({ error: 'Failed to update level.' });
  }
});

app.post('/api/admin/gamification/badges', requireAdmin, async (req, res) => {
  try {
    const { title, description, category, xpBonus, ruleType, ruleThreshold } = req.body as Record<string, string>;
    if (!title?.trim()) {
      res.status(400).json({ error: 'Badge title is required.' });
      return;
    }
    const db = await getDb();
    const id = crypto.randomUUID();
    const code = `${title.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 18)}_${id.slice(0, 4)}`;
    execSql(
      db,
      `INSERT INTO badges (id, code, title, description, category, xp_bonus, rule_type, rule_threshold, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id,
        code,
        title.trim(),
        description?.trim() || 'Achievement milestone',
        category?.trim() || 'milestone',
        Number(xpBonus) || 25,
        ruleType || 'activities_completed',
        Math.max(1, Number(ruleThreshold) || 1),
      ]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create badge error:', err);
    res.status(500).json({ error: 'Failed to create badge.' });
  }
});

app.patch('/api/admin/gamification/badges/:id', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const { isEnabled, xpBonus } = req.body as { isEnabled?: boolean; xpBonus?: number };
    execSql(
      db,
      `UPDATE badges SET
        is_enabled = COALESCE(?, is_enabled),
        xp_bonus = COALESCE(?, xp_bonus)
       WHERE id = ?`,
      [
        typeof isEnabled === 'boolean' ? (isEnabled ? 1 : 0) : null,
        typeof xpBonus === 'number' && !Number.isNaN(xpBonus) ? xpBonus : null,
        req.params.id,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Update badge error:', err);
    res.status(500).json({ error: 'Failed to update badge.' });
  }
});

app.post('/api/admin/gamification/challenges', requireAdmin, async (req, res) => {
  try {
    const { challengeDate, title, subject, prompt, options, correctAnswer, explanation, xpReward } =
      req.body as {
        challengeDate?: string;
        title?: string;
        subject?: string;
        prompt?: string;
        options?: string[];
        correctAnswer?: string;
        explanation?: string;
        xpReward?: number;
      };
    if (!title?.trim() || !prompt?.trim() || !Array.isArray(options) || options.length < 2 || !correctAnswer?.trim()) {
      res.status(400).json({ error: 'Challenge title, prompt, at least 2 options, and correct answer are required.' });
      return;
    }
    const db = await getDb();
    const id = crypto.randomUUID();
    execSql(
      db,
      `INSERT INTO daily_challenges (id, challenge_date, title, subject, prompt, options_json, correct_answer, explanation, xp_reward, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        id,
        challengeDate || new Date().toISOString().slice(0, 10),
        title.trim(),
        subject?.trim() || 'General',
        prompt.trim(),
        JSON.stringify(options),
        correctAnswer.trim(),
        explanation?.trim() || '',
        Math.max(10, Number(xpReward) || 45),
        new Date().toISOString(),
      ]
    );
    res.status(201).json({ id });
  } catch (err) {
    console.error('Create challenge error:', err);
    res.status(500).json({ error: 'Failed to create daily challenge.' });
  }
});

app.delete('/api/admin/gamification/challenges/:id', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    execSql(db, 'DELETE FROM daily_challenges WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete daily challenge.' });
  }
});

app.patch('/api/admin/gamification/mini-games/:code', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const { isEnabled, xpReward } = req.body as { isEnabled?: boolean; xpReward?: number };
    execSql(
      db,
      `UPDATE mini_games_config SET
        is_enabled = COALESCE(?, is_enabled),
        xp_reward = COALESCE(?, xp_reward)
       WHERE code = ?`,
      [
        typeof isEnabled === 'boolean' ? (isEnabled ? 1 : 0) : null,
        typeof xpReward === 'number' && !Number.isNaN(xpReward) ? xpReward : null,
        req.params.code,
      ]
    );
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to update mini game.' });
  }
});

app.patch('/api/admin/gamification/missions/:id', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const { isActive, xpReward, targetCount } = req.body as {
      isActive?: boolean;
      xpReward?: number;
      targetCount?: number;
    };
    execSql(
      db,
      `UPDATE daily_missions SET
        is_active = COALESCE(?, is_active),
        xp_reward = COALESCE(?, xp_reward),
        target_count = COALESCE(?, target_count)
       WHERE id = ?`,
      [
        typeof isActive === 'boolean' ? (isActive ? 1 : 0) : null,
        typeof xpReward === 'number' && !Number.isNaN(xpReward) ? xpReward : null,
        typeof targetCount === 'number' && !Number.isNaN(targetCount) ? targetCount : null,
        req.params.id,
      ]
    );
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to update daily mission.' });
  }
});

app.post('/api/admin/gamification/paths', requireAdmin, async (req, res) => {
  try {
    const { stepOrder, subject, title, description, activityMode, xpReward } = req.body as Record<string, string>;
    if (!title?.trim()) {
      res.status(400).json({ error: 'Path node title is required.' });
      return;
    }
    const db = await getDb();
    const id = crypto.randomUUID();
    execSql(
      db,
      `INSERT INTO learning_paths (id, step_order, subject, title, description, activity_mode, xp_reward, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id,
        Number(stepOrder) || 9,
        subject?.trim() || 'General',
        title.trim(),
        description?.trim() || 'Interactive step on the ZUVORA Learning Path.',
        activityMode || 'practice_questions',
        Number(xpReward) || 30,
      ]
    );
    res.status(201).json({ id });
  } catch {
    res.status(500).json({ error: 'Failed to create learning path node.' });
  }
});

app.patch('/api/admin/gamification/paths/:id', requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const { isActive, xpReward } = req.body as { isActive?: boolean; xpReward?: number };
    execSql(
      db,
      `UPDATE learning_paths SET
        is_active = COALESCE(?, is_active),
        xp_reward = COALESCE(?, xp_reward)
       WHERE id = ?`,
      [
        typeof isActive === 'boolean' ? (isActive ? 1 : 0) : null,
        typeof xpReward === 'number' && !Number.isNaN(xpReward) ? xpReward : null,
        req.params.id,
      ]
    );
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to update learning path step.' });
  }
});

// ==========================================
// 8b. TIKO PUBLIC BEGINNER APP GUIDE AI
// ==========================================
const guideRateLimitMap = new Map<string, { count: number; resetAt: number }>();

app.post('/api/ai/guide', async (req, res) => {
  try {
    const clientIp = req.ip || 'unknown';
    const now = Date.now();
    const bucket = guideRateLimitMap.get(clientIp);
    if (!bucket || now > bucket.resetAt) {
      guideRateLimitMap.set(clientIp, { count: 1, resetAt: now + 60_000 });
    } else {
      if (bucket.count >= 20) {
        res.status(429).json({ error: 'Too many questions in one minute. Please wait a moment and ask Tiko again.' });
        return;
      }
      bucket.count += 1;
    }

    const { question, language, currentView, isLoggedIn, history } = req.body as {
      question?: unknown;
      language?: unknown;
      currentView?: unknown;
      isLoggedIn?: unknown;
      history?: unknown;
    };

    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Please type a question for Tiko.' });
      return;
    }
    if (question.trim().length > 600) {
      res.status(400).json({ error: 'Please keep your question under 600 characters.' });
      return;
    }

    const safeHistory: Array<{ role: 'user' | 'tiko'; text: string }> = Array.isArray(history)
      ? history
          .slice(-8)
          .filter(
            (item): item is { role: 'user' | 'tiko'; text: string } =>
              Boolean(item) &&
              (item.role === 'user' || item.role === 'tiko') &&
              typeof item.text === 'string' &&
              item.text.trim().length > 0
          )
          .map((item) => ({
            role: item.role,
            text: item.text.trim().slice(0, 600),
          }))
      : [];

    const db = await getDb();
    const upgradePhone = getSetting(db, 'upgrade_contact_number', '9656773532');

    const result = await generateAppGuideReply({
      question: question.trim(),
      language: language === 'ml' ? 'ml' : 'en',
      currentView: typeof currentView === 'string' ? currentView.slice(0, 40) : 'home',
      isLoggedIn: Boolean(isLoggedIn),
      upgradePhone,
      history: safeHistory,
    });

    res.json(result);
  } catch (err) {
    console.error('Tiko AI guide error:', err);
    const message =
      err instanceof Error && err.message.includes('GEMINI_API_KEY')
        ? 'Tiko AI service is not configured yet in server secrets.'
        : err instanceof Error
          ? err.message
          : 'Tiko could not answer right now. Please try again.';
    res.status(503).json({ error: message });
  }
});

// ==========================================
// 9. VITE DEV MIDDLEWARE / PRODUCTION STATIC
// ==========================================
async function startServer() {
  await getDb();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ZUVORA AI ACADEMY server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ZUVORA server:', err);
  process.exit(1);
});
