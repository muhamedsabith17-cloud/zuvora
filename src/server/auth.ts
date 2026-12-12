import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { execSql, getDb, queryAll, queryOne } from './db.ts';

// Ephemeral fallback if AUTH_SESSION_SECRET is not provided in environment
const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET && process.env.AUTH_SESSION_SECRET.length >= 16
    ? process.env.AUTH_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'student' | 'admin';
  preferredLanguage: 'en' | 'ml';
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface TokenPayload {
  sub: string;
  email: string;
  role: 'student' | 'admin';
  exp: number;
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds = 60 * 60 * 24 * 7): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function logSecurityEvent(
  eventType: string,
  detail: string,
  userId: string | null = null,
  ipAddress = ''
) {
  try {
    const db = await getDb();
    execSql(
      db,
      'INSERT INTO security_logs (id, user_id, event_type, detail, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [crypto.randomUUID(), userId, eventType, detail, ipAddress, new Date().toISOString()]
    );
  } catch (err) {
    console.error('Failed to write security log:', err);
  }
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }

  try {
    const db = await getDb();
    const profile = queryOne<{
      id: string;
      email: string;
      full_name: string;
      preferred_language: string;
      status: string;
    }>(db, 'SELECT id, email, full_name, preferred_language, status FROM profiles WHERE id = ?', [
      payload.sub,
    ]);

    if (!profile || profile.status !== 'active') {
      res.status(401).json({ error: 'Account unavailable or suspended.' });
      return;
    }

    const roles = queryAll<{ role: string }>(db, 'SELECT role FROM user_roles WHERE user_id = ?', [
      profile.id,
    ]);
    const isAdmin = roles.some((r) => r.role === 'admin') && payload.role === 'admin';

    req.authUser = {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      role: isAdmin ? 'admin' : 'student',
      preferredLanguage: profile.preferred_language === 'ml' ? 'ml' : 'en',
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Authentication check failed.' });
  }
}

export async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  await requireAuth(req, res, async () => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      await logSecurityEvent(
        'ADMIN_ACCESS_DENIED',
        `Unauthorized admin API attempt by ${req.authUser?.email ?? 'unknown'}`,
        req.authUser?.id ?? null,
        req.ip ?? ''
      );
      res.status(403).json({ error: 'Forbidden: Verified administrator role required.' });
      return;
    }
    next();
  });
}

export async function getUserActivePlan(userId: string): Promise<{
  planCode: 'FREE' | 'PRO' | 'PRO_PLUS';
  expiresAt: string | null;
  limits: {
    code: string;
    name: string;
    priceInr: number;
    maxPdfs: number;
    maxAiMessagesDaily: number;
    maxQuizzesDaily: number;
    maxVideos: number;
    comedyLevel: string;
  };
}> {
  const db = await getDb();
  const sub = queryOne<{ plan_code: string; status: string; expires_at: string | null }>(
    db,
    `SELECT plan_code, status, expires_at FROM subscriptions
     WHERE user_id = ? AND status = 'active'
     ORDER BY started_at DESC LIMIT 1`,
    [userId]
  );

  let effectiveCode: 'FREE' | 'PRO' | 'PRO_PLUS' = 'FREE';
  let expiresAt: string | null = null;
  if (sub && (sub.plan_code === 'PRO' || sub.plan_code === 'PRO_PLUS')) {
    if (!sub.expires_at || new Date(sub.expires_at).getTime() > Date.now()) {
      effectiveCode = sub.plan_code;
      expiresAt = sub.expires_at;
    } else {
      // Mark expired subscription cleanly
      execSql(db, `UPDATE subscriptions SET status = 'expired' WHERE user_id = ? AND plan_code = ? AND status = 'active'`, [
        userId,
        sub.plan_code,
      ]);
    }
  }

  const plan = queryOne<{
    code: string;
    name: string;
    price_inr: number;
    max_pdfs: number;
    max_ai_messages_daily: number;
    max_quizzes_daily: number;
    max_videos: number;
    comedy_level: string;
  }>(db, 'SELECT * FROM membership_plans WHERE code = ?', [effectiveCode]);

  return {
    planCode: effectiveCode,
    expiresAt,
    limits: {
      code: plan?.code ?? 'FREE',
      name: plan?.name ?? 'Free Starter',
      priceInr: plan?.price_inr ?? 0,
      maxPdfs: plan?.max_pdfs ?? -1,
      maxAiMessagesDaily: plan?.max_ai_messages_daily ?? 15,
      maxQuizzesDaily: plan?.max_quizzes_daily ?? 2,
      maxVideos: plan?.max_videos ?? 2,
      comedyLevel: plan?.comedy_level ?? 'Standard',
    },
  };
}
