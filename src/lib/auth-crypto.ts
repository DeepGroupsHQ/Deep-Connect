import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

function loadSessionSecret(): string {
  if (process.env['SESSION_SECRET']) {
    return process.env['SESSION_SECRET'];
  }
  const secretFile = path.join(os.tmpdir(), 'deepconnect-session-secret.key');
  try {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  } catch {
    // create fresh CSPRNG key below
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(secretFile, generated, { mode: 0o600, encoding: 'utf8' });
  } catch {
    // fallback to in-memory key if temp directory is read-only
  }
  return generated;
}

const SESSION_SECRET = loadSessionSecret();

export const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface SessionPayload {
  uid: string;
  email: string;
  exp: number;
  sid?: number;
}

export function signSessionToken(uid: string, email: string, sessionId?: number): string {
  const payload: SessionPayload = {
    uid,
    email,
    exp: Date.now() + TOKEN_TTL_MS,
    ...(typeof sessionId === 'number' ? { sid: sessionId } : {}),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `dc.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token.startsWith('dc.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SessionPayload;
    if (!parsed.uid || !parsed.email || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function generateNumericCode(): string {
  const num = crypto.randomInt(100000, 999999);
  return String(num);
}

export function hashOneTimeToken(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

export const SESSION_COOKIE_NAME = 'dc_session';

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function isHttpsRequest(req: {
  secure?: boolean;
  headers?: Record<string, unknown>;
}): boolean {
  if (req.secure) return true;
  const proto = req.headers?.['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

export function setSessionCookie(
  res: { append?: (name: string, val: string) => unknown; setHeader: (name: string, val: string | string[]) => unknown },
  req: { secure?: boolean; headers?: Record<string, unknown> },
  token: string,
): void {
  const maxAgeSec = Math.floor(TOKEN_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
  ]
    .filter(Boolean)
    .join('; ');
  if (typeof res.append === 'function') {
    res.append('Set-Cookie', attrs);
  } else {
    res.setHeader('Set-Cookie', attrs);
  }
}

export function clearSessionCookie(
  res: { append?: (name: string, val: string) => unknown; setHeader: (name: string, val: string | string[]) => unknown },
  req: { secure?: boolean; headers?: Record<string, unknown> },
): void {
  const https = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
  ]
    .filter(Boolean)
    .join('; ');
  if (typeof res.append === 'function') {
    res.append('Set-Cookie', attrs);
  } else {
    res.setHeader('Set-Cookie', attrs);
  }
}

export function isInitialAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const configured = (process.env['ADMIN_EMAILS'] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const defaults = ['navadeepnaik2@gmail.com'];
  return defaults.includes(normalized) || configured.includes(normalized);
}
