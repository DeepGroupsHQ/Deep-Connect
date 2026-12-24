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

export type AuthFailureReason =
  | 'TOKEN_MISSING'
  | 'TOKEN_MALFORMED'
  | 'WRONG_ALG'
  | 'MISSING_KID'
  | 'PROJECT_MISMATCH'
  | 'ISSUER_MISMATCH'
  | 'INVALID_SUB'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_NOT_YET_VALID'
  | 'UNKNOWN_KEY_ID'
  | 'INVALID_SIGNATURE'
  | 'MISSING_EMAIL'
  | 'CERT_FETCH_FAILED'
  | 'STALE_SESSION_COOKIE'
  | 'UNKNOWN_ERROR';

export interface FirebaseVerifyResult {
  identity: VerifiedFirebaseIdentity | null;
  reason?: AuthFailureReason;
  detail?: string;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const EXPECTED_PROJECT_ID = firebaseConfig.projectId;
const EXPECTED_ISSUER = `https://securetoken.google.com/${EXPECTED_PROJECT_ID}`;
export const FIREBASE_TOKEN_HEADER = 'x-firebase-id-token';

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

function extractEmailFromClaims(claims: {
  email?: unknown;
  phone_number?: unknown;
  firebase?: { identities?: Record<string, unknown> };
}): { email: string; phoneNumber?: string } {
  const phoneNumber =
    typeof claims.phone_number === 'string' && claims.phone_number.trim()
      ? claims.phone_number.trim()
      : undefined;
  const phoneDigits = phoneNumber ? phoneNumber.replace(/[^0-9]/g, '') : '';

  const topEmail =
    typeof claims.email === 'string' && claims.email.trim().includes('@')
      ? claims.email.trim()
      : '';
  if (topEmail) return { email: topEmail, phoneNumber };

  const identities = claims.firebase?.identities;
  if (identities && typeof identities === 'object') {
    const emailList = identities.email;
    if (Array.isArray(emailList)) {
      const found = emailList.find(
        (v): v is string => typeof v === 'string' && v.trim().includes('@'),
      );
      if (found) return { email: found.trim(), phoneNumber };
    }
    for (const values of Object.values(identities)) {
      if (!Array.isArray(values)) continue;
      const found = values.find(
        (v): v is string => typeof v === 'string' && v.trim().includes('@'),
      );
      if (found) return { email: found.trim(), phoneNumber };
    }
  }

  if (phoneDigits) {
    return { email: `phone_${phoneDigits}@phone.deepconnect.local`, phoneNumber };
  }
  return { email: '', phoneNumber };
}

async function resolveMissingIdentityFromVerifiedToken(
  token: string,
  uid: string,
  existingName?: string,
  existingPicture?: string,
  phoneNumber?: string,
): Promise<{
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
}> {
  // 1. Authoritative lookup via Google Identity Toolkit using the already-verified ID token itself
  const apiKey = firebaseConfig.apiKey;
  if (apiKey) {
    try {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
        },
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          users?: Array<{
            localId?: string;
            email?: string;
            emailVerified?: boolean;
            displayName?: string;
            photoUrl?: string;
            providerUserInfo?: Array<{
              providerId?: string;
              email?: string;
              displayName?: string;
              photoUrl?: string;
            }>;
          }>;
        };
        const account = data.users?.[0];
        if (account && account.localId === uid) {
          const topEmail =
            typeof account.email === 'string' && account.email.trim().includes('@')
              ? account.email.trim()
              : '';
          const providerInfos = Array.isArray(account.providerUserInfo)
            ? account.providerUserInfo
            : [];
          const googleProvider = providerInfos.find(
            (p) =>
              p?.providerId === 'google.com' &&
              typeof p.email === 'string' &&
              p.email.trim().includes('@'),
          );
          const anyProviderEmail = providerInfos.find(
            (p) => typeof p?.email === 'string' && p.email.trim().includes('@'),
          );
          const resolvedEmail =
            topEmail || googleProvider?.email?.trim() || anyProviderEmail?.email?.trim() || '';
          if (resolvedEmail) {
            return {
              email: resolvedEmail,
              emailVerified: Boolean(account.emailVerified || googleProvider?.email),
              name:
                existingName ||
                account.displayName ||
                googleProvider?.displayName ||
                anyProviderEmail?.displayName,
              picture:
                existingPicture ||
                account.photoUrl ||
                googleProvider?.photoUrl ||
                anyProviderEmail?.photoUrl,
            };
          }
        }
      }
    } catch (err) {
      console.warn(
        'Identity Toolkit accounts:lookup fallback skipped:',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  // 2. Existing PostgreSQL user matching this exact cryptographically verified UID
  try {
    const existing = await getUserByUid(uid);
    if (existing?.email) {
      return {
        email: existing.email,
        emailVerified: Boolean(existing.emailVerified),
        name: existingName || existing.displayName,
        picture: existingPicture || existing.avatarUrl || undefined,
      };
    }
  } catch (err) {
    console.warn(
      'Database UID fallback during email resolution skipped:',
      err instanceof Error ? err.message : String(err),
    );
  }

  // 3. Safe UID-scoped fallback (never verified, never matches admin emails or hijacks accounts)
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'user';
  return {
    email: `firebase_${safeUid}@no-email.deepconnect.local`,
    emailVerified: Boolean(phoneNumber),
    name: existingName,
    picture: existingPicture,
  };
}

async function verifyFirebaseTokenWithDirectCerts(
  token: string,
): Promise<FirebaseVerifyResult> {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { identity: null, reason: 'TOKEN_MALFORMED', detail: 'JWT does not have 3 parts' };
  }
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
    firebase?: { identities?: Record<string, unknown> };
  }>(payloadB64);

  if (!header || !payload) {
    return { identity: null, reason: 'TOKEN_MALFORMED', detail: 'JWT JSON decode failed' };
  }
  if (header.alg !== 'RS256') {
    return {
      identity: null,
      reason: 'WRONG_ALG',
      detail: `expected RS256, got ${String(header.alg || 'none')}`,
    };
  }
  if (!header.kid) {
    return { identity: null, reason: 'MISSING_KID', detail: 'JWT header missing kid' };
  }
  if (payload.aud !== EXPECTED_PROJECT_ID) {
    return {
      identity: null,
      reason: 'PROJECT_MISMATCH',
      detail: `expected aud=${EXPECTED_PROJECT_ID}, got ${String(payload.aud || 'none')}`,
    };
  }
  if (payload.iss !== EXPECTED_ISSUER) {
    return {
      identity: null,
      reason: 'ISSUER_MISMATCH',
      detail: `expected iss=${EXPECTED_ISSUER}, got ${String(payload.iss || 'none')}`,
    };
  }
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    return { identity: null, reason: 'INVALID_SUB', detail: 'JWT missing valid sub claim' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const EXP_SKEW_SEC = 120;
  const IAT_SKEW_SEC = 300;
  if (typeof payload.exp !== 'number' || payload.exp + EXP_SKEW_SEC <= nowSec) {
    const diff = typeof payload.exp === 'number' ? nowSec - payload.exp : 'missing';
    return {
      identity: null,
      reason: 'TOKEN_EXPIRED',
      detail: `expired ${diff}s ago`,
    };
  }
  if (typeof payload.iat === 'number' && payload.iat - IAT_SKEW_SEC > nowSec) {
    return {
      identity: null,
      reason: 'TOKEN_NOT_YET_VALID',
      detail: `iat is ${payload.iat - nowSec}s in the future`,
    };
  }
  if (typeof payload.nbf === 'number' && payload.nbf - IAT_SKEW_SEC > nowSec) {
    return {
      identity: null,
      reason: 'TOKEN_NOT_YET_VALID',
      detail: `nbf is ${payload.nbf - nowSec}s in the future`,
    };
  }

  let certs: Record<string, string>;
  try {
    certs = await fetchGooglePublicCerts(false);
  } catch (err) {
    return {
      identity: null,
      reason: 'CERT_FETCH_FAILED',
      detail: err instanceof Error ? err.message : String(err),
    };
  }

  let pem = certs[header.kid];
  if (!pem) {
    // Force refresh once in case Google rotated signing keys
    try {
      certs = await fetchGooglePublicCerts(true);
      pem = certs[header.kid];
    } catch (err) {
      return {
        identity: null,
        reason: 'CERT_FETCH_FAILED',
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }
  if (!pem) {
    return {
      identity: null,
      reason: 'UNKNOWN_KEY_ID',
      detail: `kid ${header.kid} not in Google certs (${Object.keys(certs).length} keys)`,
    };
  }

  const publicKey = new crypto.X509Certificate(pem).publicKey;
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const valid = verifier.verify(publicKey, Buffer.from(sigB64, 'base64url'));
  if (!valid) {
    return { identity: null, reason: 'INVALID_SIGNATURE', detail: 'RS256 signature mismatch' };
  }

  const { email: claimEmail, phoneNumber } = extractEmailFromClaims(payload);
  const claimName = typeof payload.name === 'string' ? payload.name : undefined;
  const claimPicture = typeof payload.picture === 'string' ? payload.picture : undefined;
  let resolvedEmail = claimEmail;
  let resolvedEmailVerified = Boolean(payload.email_verified || phoneNumber);
  let resolvedName = claimName;
  let resolvedPicture = claimPicture;

  if (!resolvedEmail) {
    const recovered = await resolveMissingIdentityFromVerifiedToken(
      token,
      payload.sub,
      claimName,
      claimPicture,
      phoneNumber,
    );
    resolvedEmail = recovered.email;
    resolvedEmailVerified = recovered.emailVerified;
    resolvedName = recovered.name;
    resolvedPicture = recovered.picture;
  }

  return {
    identity: {
      uid: payload.sub,
      email: resolvedEmail,
      name: resolvedName,
      picture: resolvedPicture,
      emailVerified: resolvedEmailVerified,
      phoneNumber,
    },
  };
}

export async function verifyFirebaseIdTokenWithDiagnostics(
  token: string,
): Promise<FirebaseVerifyResult> {
  if (!token) return { identity: null, reason: 'TOKEN_MISSING' };
  if (token.startsWith('dc.')) return { identity: null, reason: 'STALE_SESSION_COOKIE' };

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const { email: claimEmail, phoneNumber } = extractEmailFromClaims(decoded);
    const claimName = typeof decoded.name === 'string' ? decoded.name : undefined;
    const claimPicture = typeof decoded.picture === 'string' ? decoded.picture : undefined;
    let resolvedEmail = claimEmail;
    let resolvedEmailVerified = Boolean(decoded.email_verified || phoneNumber);
    let resolvedName = claimName;
    let resolvedPicture = claimPicture;

    if (!resolvedEmail) {
      console.info(
        `Verified Firebase token missing top-level email claim for uid=${decoded.uid}; resolving via provider lookup.`,
      );
      const recovered = await resolveMissingIdentityFromVerifiedToken(
        token,
        decoded.uid,
        claimName,
        claimPicture,
        phoneNumber,
      );
      resolvedEmail = recovered.email;
      resolvedEmailVerified = recovered.emailVerified;
      resolvedName = recovered.name;
      resolvedPicture = recovered.picture;
    }

    return {
      identity: {
        uid: decoded.uid,
        email: resolvedEmail,
        name: resolvedName,
        picture: resolvedPicture,
        emailVerified: resolvedEmailVerified,
        phoneNumber,
      },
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
      if (fallback.identity) {
        console.info('Firebase ID token verified via fresh Google certificate fallback.');
        return fallback;
      }
      console.warn(
        `Direct Google certificate verification fallback rejected [${fallback.reason}]: ${fallback.detail || ''}`,
      );
      return fallback;
    } catch (fallbackErr) {
      const detail = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      console.warn('Direct Google certificate verification fallback threw:', detail);
      return { identity: null, reason: 'UNKNOWN_ERROR', detail };
    }
  }
}

export async function verifyFirebaseIdTokenStrict(
  token: string,
): Promise<VerifiedFirebaseIdentity | null> {
  const result = await verifyFirebaseIdTokenWithDiagnostics(token);
  return result.identity;
}

export async function verifyAnyBearerTokenWithMeta(
  token: string,
): Promise<{
  user: DbUser | null;
  sessionId: number | null;
  reason?: AuthFailureReason;
  detail?: string;
}> {
  if (!token) return { user: null, sessionId: null, reason: 'TOKEN_MISSING' };

  // 1. Check Deep Connect legacy server-signed session token (if sent)
  if (token.startsWith('dc.')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      return {
        user: null,
        sessionId: null,
        reason: 'STALE_SESSION_COOKIE',
        detail: 'dc_session signature invalid or expired',
      };
    }
    const user = await getUserByUid(payload.uid);
    if (!user) {
      return {
        user: null,
        sessionId: null,
        reason: 'STALE_SESSION_COOKIE',
        detail: 'dc_session user not found',
      };
    }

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
        return {
          user: null,
          sessionId: null,
          reason: 'STALE_SESSION_COOKIE',
          detail: 'dc_session revoked',
        };
      }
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

  // 2. Verify Firebase ID Token
  const result = await verifyFirebaseIdTokenWithDiagnostics(token);
  if (!result.identity) {
    return {
      user: null,
      sessionId: null,
      reason: result.reason,
      detail: result.detail,
    };
  }

  // Database sync failures propagate to requireAuth as 503 rather than false 401s
  const user = await getOrSyncFirebaseUser(result.identity);
  return { user, sessionId: null };
}

export async function verifyAnyBearerToken(token: string): Promise<DbUser | null> {
  const verified = await verifyAnyBearerTokenWithMeta(token);
  return verified.user;
}

export function extractRequestToken(req: Request): {
  token: string;
  source: 'header' | 'bearer' | 'cookie';
  hasLegacyCookie: boolean;
} | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME]?.trim() || '';
  const hasLegacyCookie = Boolean(cookieToken);

  // Prefer dedicated header first — immune to upstream Cloud Run / proxy Authorization overrides
  const rawFirebaseHeader = req.headers[FIREBASE_TOKEN_HEADER];
  const firebaseHeader =
    typeof rawFirebaseHeader === 'string'
      ? rawFirebaseHeader.trim()
      : Array.isArray(rawFirebaseHeader) && typeof rawFirebaseHeader[0] === 'string'
        ? rawFirebaseHeader[0].trim()
        : '';
  if (firebaseHeader) {
    return { token: firebaseHeader, source: 'header', hasLegacyCookie };
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return { token: bearer, source: 'bearer', hasLegacyCookie };
    return null;
  }

  if (cookieToken) {
    return { token: cookieToken, source: 'cookie', hasLegacyCookie: true };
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
    if (!verified.user) {
      if (extracted.hasLegacyCookie) {
        clearSessionCookie(res, req);
      }
      console.warn(
        `[requireAuth 401] path=${req.path} source=${extracted.source} reason=${verified.reason || 'UNKNOWN'} detail=${verified.detail || ''}`,
      );
      res.status(401).json({
        error: 'Invalid or expired session. Please sign in again.',
        code: 'INVALID_SESSION',
        reason: verified.reason || 'UNKNOWN_ERROR',
      });
      return;
    }

    // Automatically clear any leftover legacy dc_session cookie once Firebase auth succeeds
    if (extracted.source !== 'cookie' && extracted.hasLegacyCookie) {
      clearSessionCookie(res, req);
    }

    const { user, sessionId } = verified;
    if (user.status === 'suspended') {
      if (extracted.hasLegacyCookie) {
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
