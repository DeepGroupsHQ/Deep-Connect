import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq, isNull } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  clearSessionCookie,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '../lib/auth-crypto.ts';
import { db } from '../db/index.ts';
import { userSessions } from '../db/schema.ts';
import {
  getOrSyncFirebaseUser,
  getUserByUid,
  type DbUser,
} from '../db/queries.ts';
import firebaseConfig from '../../firebase-applet-config.json';

export interface AuthRequest extends Request {
  authUser?: DbUser;
  authSessionId?: number | null;
}

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  name?: string;
  picture?: string;
  emailVerified: boolean;
  phoneNumber?: string;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const EXPECTED_PROJECT_ID = firebaseConfig.projectId;
const EXPECTED_ISSUER = `https://securetoken.google.com/${EXPECTED_PROJECT_ID}`;

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && cachedGoogleCerts && cachedGoogleCerts.expiresAt > Date.now()) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Google public certificates (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(21600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleCerts = { certs, expiresAt: Date.now() + maxAgeSec * 1000 };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

async function verifyFirebaseTokenWithDirectCerts(
  token: string,
): Promise<VerifiedFirebaseIdentity | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    nbf?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
    phone_number?: string;
    firebase?: { identities?: { email?: unknown } };
  }>(payloadB64);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || !header.kid) return null;
  if (payload.aud !== EXPECTED_PROJECT_ID) return null;
  if (payload.iss !== EXPECTED_ISSUER) return null;
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const CLOCK_SKEW_SEC = 120;
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SEC <= nowSec) return null;
  if (typeof payload.iat === 'number' && payload.iat - CLOCK_SKEW_SEC > nowSec) return null;
  if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_SEC > nowSec) return null;

  let certs = await fetchGooglePublicCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    // Force refresh once in case Google rotated signing keys
    certs = await fetchGooglePublicCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const valid = verifier.verify(pem, Buffer.from(sigB64, 'base64url'));
  if (!valid) return null;

  const phoneDigits =
    typeof payload.phone_number === 'string'
      ? payload.phone_number.replace(/[^0-9]/g, '')
      : '';
  const identityEmail =
    payload.firebase?.identities &&
    Array.isArray(payload.firebase.identities.email) &&
    typeof payload.firebase.identities.email[0] === 'string'
      ? payload.firebase.identities.email[0]
      : '';
  const resolvedEmail =
    payload.email ||
    identityEmail ||
    (phoneDigits ? `phone_${phoneDigits}@phone.deepconnect.local` : '');
  if (!resolvedEmail) return null;

  return {
    uid: payload.sub,
    email: resolvedEmail,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    emailVerified: Boolean(payload.email_verified || payload.phone_number),
    phoneNumber:
      typeof payload.phone_number === 'string' ? payload.phone_number : undefined,
  };
}

export async function verifyFirebaseIdTokenStrict(
  token: string,
): Promise<VerifiedFirebaseIdentity | null> {
  if (!token || token.startsWith('dc.')) return null;

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const phoneDigits =
      typeof decoded.phone_number === 'string'
        ? decoded.phone_number.replace(/[^0-9]/g, '')
        : '';
    const identityEmail = (() => {
      const identities = (decoded.firebase as { identities?: { email?: unknown } } | undefined)
        ?.identities;
      if (identities && Array.isArray(identities.email) && typeof identities.email[0] === 'string') {
        return identities.email[0];
      }
      return '';
    })();
    const resolvedEmail =
      decoded.email ||
      identityEmail ||
      (phoneDigits ? `phone_${phoneDigits}@phone.deepconnect.local` : '');
    if (!resolvedEmail) {
      console.warn('Verified Firebase token missing email/phone claim for uid:', decoded.uid);
      return null;
    }
    return {
      uid: decoded.uid,
      email: resolvedEmail,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
      picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
      emailVerified: Boolean(decoded.email_verified || decoded.phone_number),
      phoneNumber:
        typeof decoded.phone_number === 'string' ? decoded.phone_number : undefined,
    };
  } catch (error) {
    const errCode =
      typeof error === 'object' && error && 'code' in error
        ? String((error as { code?: unknown }).code)
        : 'unknown';
    const errMsg = error instanceof Error ? error.message : String(error);
    console.warn(`Firebase Admin verifyIdToken failed [${errCode}]: ${errMsg}`);

    // Fallback: verify directly against fresh Google X.509 certificates
    // (recovers from stale firebase-admin cert cache or minor clock skew without weakening crypto)
    try {
      const fallback = await verifyFirebaseTokenWithDirectCerts(token);
      if (fallback) {
        console.info('Firebase ID token verified via fresh Google certificate fallback.');
        return fallback;
      }
    } catch (fallbackErr) {
      console.warn('Direct Google certificate verification fallback failed:', fallbackErr);
    }
    return null;
  }
}

export async function verifyAnyBearerTokenWithMeta(
  token: string,
): Promise<{ user: DbUser; sessionId: number | null } | null> {
  if (!token) return null;

  // 1. Check Deep Connect durable server-signed session token (30-day DB-backed session)
  if (token.startsWith('dc.')) {
    const payload = verifySessionToken(token);
    if (!payload) return null;
    const user = await getUserByUid(payload.uid);
    if (!user) return null;

    if (typeof payload.sid === 'number') {
      const [session] = await db
        .select()
        .from(userSessions)
        .where(
          and(
            eq(userSessions.id, payload.sid),
            eq(userSessions.userId, user.id),
            isNull(userSessions.revokedAt),
          ),
        )
        .limit(1);
      if (!session) {
        return null;
      }
      // Refresh lastActiveAt asynchronously when stale (> 60s)
      if (Date.now() - new Date(session.lastActiveAt).getTime() > 60_000) {
        void db
          .update(userSessions)
          .set({ lastActiveAt: new Date() })
          .where(eq(userSessions.id, session.id))
          .catch(() => {});
      }
      return { user, sessionId: session.id };
    }

    return { user, sessionId: null };
  }

  // 2. Verify Firebase ID Token (Google Sign-In Auth)
  const verifiedIdentity = await verifyFirebaseIdTokenStrict(token);
  if (!verifiedIdentity) return null;

  // Database sync failures propagate to requireAuth as 503 rather than false 401s
  const user = await getOrSyncFirebaseUser(verifiedIdentity);
  return { user, sessionId: null };
}

export async function verifyAnyBearerToken(token: string): Promise<DbUser | null> {
  const verified = await verifyAnyBearerTokenWithMeta(token);
  return verified ? verified.user : null;
}

export function extractRequestToken(req: Request): {
  token: string;
  source: 'bearer' | 'cookie';
} | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return { token: bearer, source: 'bearer' };
    return null;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.trim()) {
    return { token: cookieToken.trim(), source: 'cookie' };
  }
  return null;
}

function isCookieMutationCsrfSafe(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (String(req.headers['x-requested-with'] || '').trim() === 'DeepConnect') {
    return true;
  }
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim().toLowerCase()
      : '';
  const host = (forwardedHost || String(req.headers.host || '')).toLowerCase();
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const extracted = extractRequestToken(req);
  if (!extracted) {
    res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }

  if (extracted.source === 'cookie' && !isCookieMutationCsrfSafe(req)) {
    res.status(403).json({
      error: 'Cross-site request blocked for your protection. Please reload and try again.',
      code: 'CSRF_BLOCKED',
    });
    return;
  }

  try {
    const verified = await verifyAnyBearerTokenWithMeta(extracted.token);
    if (!verified) {
      if (extracted.source === 'cookie') {
        clearSessionCookie(res, req);
      }
      res.status(401).json({
        error: 'Invalid or expired session. Please sign in again.',
        code: 'INVALID_SESSION',
      });
      return;
    }
    const { user, sessionId } = verified;
    if (user.status === 'suspended') {
      if (extracted.source === 'cookie') {
        clearSessionCookie(res, req);
      }
      res.status(403).json({
        error: 'This account has been suspended by an administrator. Contact support for assistance.',
      });
      return;
    }
    req.authUser = user;
    req.authSessionId = sessionId;
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(503).json({
      error: 'Temporarily unable to verify your account. Please try again.',
      code: 'AUTH_SERVICE_UNAVAILABLE',
    });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
};
