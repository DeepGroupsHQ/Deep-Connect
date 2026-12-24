import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request } from 'express';
import nodemailer from 'nodemailer';
import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  notifications,
  platformSettings,
  posts,
  users,
  userSessions,
} from '../db/schema.ts';
import {
  consumeAuthToken,
  createEmailUser,
  getOrSyncFirebaseUser,
  getUserByEmail,
  listUserConversations,
  sanitizeUser,
  storeAuthToken,
} from '../db/queries.ts';
import {
  clearSessionCookie,
  hashOneTimeToken,
  hashPassword,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signSessionToken,
  TOKEN_TTL_MS,
  verifyPassword,
  verifySessionToken,
} from '../lib/auth-crypto.ts';
import {
  extractRequestToken,
  requireAuth,
  verifyAnyBearerTokenWithMeta,
  verifyFirebaseIdTokenStrict,
  type AuthRequest,
} from '../middleware/auth.ts';
import { realtimeHub } from '../realtime/hub.ts';
import {
  DEFAULT_USER_EXTENDED_SETTINGS,
  type UserExtendedSettings,
} from '../types/settings.ts';

const otpRequestRateLimit = new Map<string, { count: number; resetAt: number }>();
const otpLastSentAt = new Map<string, number>();
const otpVerifyFailures = new Map<string, { count: number; lockedUntil: number }>();

const RESEND_COOLDOWN_SEC = 60;
const OTP_TTL_MINUTES = 10;
const MAX_VERIFY_ATTEMPTS = 5;

function readFirebasePublicMeta(): { projectId: string; authDomain: string; googleConfigured: boolean } {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
        projectId?: string;
        authDomain?: string;
        oAuthClientId?: string;
        apiKey?: string;
      };
      return {
        projectId: String(parsed.projectId || ''),
        authDomain: String(parsed.authDomain || ''),
        googleConfigured: Boolean(parsed.oAuthClientId || parsed.apiKey),
      };
    }
  } catch {
    // ignore
  }
  return { projectId: '', authDomain: '', googleConfigured: false };
}

function checkOtpRequestLimit(key: string, maxRequests = 5, windowMs = 15 * 60 * 1000): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const entry = otpRequestRateLimit.get(key);
  if (!entry || entry.resetAt <= now) {
    otpRequestRateLimit.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function parseBrowserAndOs(ua: string): { browserName: string; osName: string; deviceLabel: string } {
  const browserName = /Edg\//i.test(ua)
    ? 'Microsoft Edge'
    : /Firefox\//i.test(ua)
      ? 'Mozilla Firefox'
      : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
        ? 'Google Chrome'
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? 'Apple Safari'
          : 'Web Browser';

  const osName = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iOS/i.test(ua)
      ? 'iOS'
      : /Mac OS X|Macintosh/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Desktop';

  return {
    browserName,
    osName,
    deviceLabel: `${browserName} on ${osName}`,
  };
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 40);
  }
  return String(req.ip || 'local').slice(0, 40);
}

interface SmtpConfigValidation {
  configured: boolean;
  valid: boolean;
  missingFields: string[];
  invalidReason?: string;
}

function validateSmtpConfig(): SmtpConfigValidation {
  const host = process.env.SMTP_HOST?.trim() || '';
  const portRaw = process.env.SMTP_PORT?.trim() || '587';
  const user = process.env.SMTP_USER?.trim() || '';
  const pass = process.env.SMTP_PASS?.trim() || '';
  const from = process.env.SMTP_FROM?.trim() || (user ? `Deep Connect <${user}>` : '');

  const missingFields: string[] = [];
  if (!host) missingFields.push('SMTP_HOST');
  if (!user) missingFields.push('SMTP_USER');
  if (!pass) missingFields.push('SMTP_PASS');

  if (missingFields.length > 0) {
    return {
      configured: false,
      valid: false,
      missingFields,
      invalidReason: `Missing server environment variable(s): ${missingFields.join(', ')}.`,
    };
  }

  const port = Number(portRaw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return {
      configured: true,
      valid: false,
      missingFields: [],
      invalidReason: 'SMTP_PORT must be a valid TCP port number (e.g. 587 for STARTTLS or 465 for SSL).',
    };
  }

  if (!/@/.test(from)) {
    return {
      configured: true,
      valid: false,
      missingFields: [],
      invalidReason: 'SMTP_FROM must contain a valid sender email address (e.g. Deep Connect <no-reply@yourdomain.com>).',
    };
  }

  return { configured: true, valid: true, missingFields: [] };
}

function classifySmtpError(err: unknown): string {
  const code =
    typeof err === 'object' && err && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const responseCode =
    typeof err === 'object' && err && 'responseCode' in err
      ? Number((err as { responseCode?: unknown }).responseCode || 0)
      : 0;

  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) {
    return 'SMTP authentication was rejected by the mail server. Check SMTP_USER and SMTP_PASS (use an App Password if using Gmail/Workspace), or continue with Firebase Email Link / Password / Google.';
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return 'SMTP_HOST could not be resolved. Verify your SMTP server hostname or continue with Firebase Email Link / Password / Google.';
  }
  if (code === 'ECONNECTION' || code === 'ECONNREFUSED' || code === 'ETIMEDOUT') {
    return 'Could not connect to the SMTP server. Verify SMTP_HOST and SMTP_PORT (587 for STARTTLS or 465 for SSL) and firewall rules.';
  }
  if (code === 'ESOCKET' || code === 'EPROTO') {
    return 'TLS handshake with the SMTP server failed. Ensure SMTP_PORT matches TLS mode (465 for implicit TLS, 587 for STARTTLS).';
  }
  if (code === 'EENVELOPE' || responseCode === 550 || responseCode === 553) {
    return 'The mail server rejected the sender or recipient address. Verify SMTP_FROM matches your authenticated sender domain.';
  }
  return 'Failed to deliver the 6-digit email OTP via SMTP. Check your SMTP server configuration or use Firebase Email Link, Email & Password, or Google Sign-In.';
}

async function sendEmailOtpViaSmtp(toEmail: string, code: string): Promise<void> {
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || '587') || 587;
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!.trim();
  const from = process.env.SMTP_FROM?.trim() || `Deep Connect <${user}>`;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  await transporter.verify();

  await transporter.sendMail({
    from,
    to: toEmail,
    subject: 'Your Deep Connect Verification Code',
    text: `Your Deep Connect 6-digit verification code is: ${code}\n\nThis code expires in ${OTP_TTL_MINUTES} minutes. Never share this code with anyone.\n\n— Deep Connect by Deep Technologies`,
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#07152F; color:#FFFFFF; padding:32px; border-radius:16px; max-width:480px;">
      <h2 style="margin:0 0 8px; color:#FFFFFF;">Deep Connect</h2>
      <p style="margin:0 0 20px; color:#A5B4FC; font-size:13px;">One App. Every Connection.</p>
      <p style="margin:0 0 16px; font-size:14px; color:#E2E8F0;">Use the verification code below to sign in securely:</p>
      <div style="font-size:32px; font-weight:700; letter-spacing:8px; background:#0D1F42; border:1px solid #0866FF; border-radius:12px; padding:16px; text-align:center; color:#FFFFFF;">${code}</div>
      <p style="margin:20px 0 0; font-size:12px; color:#94A3B8;">This code expires in ${OTP_TTL_MINUTES} minutes. If you did not request it, you can safely ignore this email.</p>
    </div>`,
  });
}

const extendedSettingsPatchSchema = z.object({
  lastSeenVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
  restrictedUserIds: z.array(z.number().int().positive()).max(200).optional(),
  locationSharingMode: z.enum(['off', 'while-using', 'contacts']).optional(),

  loginAlertsEnabled: z.boolean().optional(),
  securityNotificationsEnabled: z.boolean().optional(),

  chatTheme: z.enum(['default', 'electric-blue', 'royal-purple', 'deep-navy', 'emerald']).optional(),
  mediaAutoDownload: z.enum(['wifi', 'always', 'never']).optional(),
  enterToSend: z.boolean().optional(),
  defaultDisappearingTtlSec: z.number().int().min(0).max(2592000).optional(),

  pushNotificationsEnabled: z.boolean().optional(),
  notifyCalls: z.boolean().optional(),
  notifyLikesComments: z.boolean().optional(),
  notifyFollowers: z.boolean().optional(),
  notifyCommunities: z.boolean().optional(),
  notifyChannels: z.boolean().optional(),
  notifyEmail: z.boolean().optional(),

  themeMode: z.enum(['light', 'dark', 'system']).optional(),
  accentColor: z
    .enum(['electric-blue', 'royal-purple', 'indigo-aurora', 'emerald-signal', 'crimson-pulse'])
    .optional(),
  chatDensity: z.enum(['comfortable', 'compact']).optional(),
  animationPreference: z.enum(['full', 'subtle', 'reduced']).optional(),

  highQualityUploads: z.boolean().optional(),
  autoCloudBackup: z.boolean().optional(),

  screenReaderOptimized: z.boolean().optional(),
});

function parseStoredExtendedSettings(raw: string | undefined): UserExtendedSettings {
  if (!raw) return { ...DEFAULT_USER_EXTENDED_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<UserExtendedSettings>;
    return {
      ...DEFAULT_USER_EXTENDED_SETTINGS,
      ...parsed,
      restrictedUserIds: Array.isArray(parsed.restrictedUserIds)
        ? parsed.restrictedUserIds.filter((id) => Number.isInteger(id) && id > 0).slice(0, 200)
        : [],
    };
  } catch {
    return { ...DEFAULT_USER_EXTENDED_SETTINGS };
  }
}

async function getUserExtendedSettings(userId: number): Promise<UserExtendedSettings> {
  const key = `user_settings:${userId}`;
  const [row] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, key))
    .limit(1);
  return parseStoredExtendedSettings(row?.value);
}

export function registerAccountAuthRoutes(app: Express): void {
  // Exchange a verified Google/Firebase ID token for a durable 30-day DB-backed session token + HttpOnly cookie
  app.post('/api/auth/session', async (req, res) => {
    try {
      const rawFirebaseHeader = req.headers['x-firebase-id-token'];
      const firebaseHeader =
        typeof rawFirebaseHeader === 'string'
          ? rawFirebaseHeader.trim()
          : Array.isArray(rawFirebaseHeader) && typeof rawFirebaseHeader[0] === 'string'
            ? rawFirebaseHeader[0].trim()
            : '';
      const authHeader = req.headers.authorization;
      const bodyToken =
        typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
      const rawToken =
        firebaseHeader ||
        (authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice('Bearer '.length).trim()
          : bodyToken);

      if (!rawToken) {
        clearSessionCookie(res, req);
        res.status(401).json({ error: 'Authentication token is missing.', code: 'TOKEN_MISSING' });
        return;
      }

      const verified = await verifyFirebaseIdTokenStrict(rawToken);
      if (!verified) {
        clearSessionCookie(res, req);
        res.status(401).json({
          error: 'Your Google sign-in token expired or is invalid. Please sign in again.',
          code: 'INVALID_FIREBASE_TOKEN',
        });
        return;
      }

      const user = await getOrSyncFirebaseUser(verified);
      if (user.status === 'suspended') {
        clearSessionCookie(res, req);
        res.status(403).json({
          error: 'This account has been suspended by an administrator. Contact support for assistance.',
        });
        return;
      }

      const activeUser =
        user.status === 'deactivated'
          ? (
              await db
                .update(users)
                .set({
                  status: 'active',
                  presenceStatus: 'online',
                  lastSeenAt: new Date(),
                  updatedAt: new Date(),
                })
                .where(eq(users.id, user.id))
                .returning()
            )[0] || user
          : user;

      // Reuse an existing valid DB session belonging to this same user to prevent duplicate session rows
      const cookies = parseCookieHeader(req.headers.cookie);
      const existingCookie = cookies[SESSION_COOKIE_NAME];
      if (existingCookie && existingCookie.startsWith('dc.')) {
        const existingPayload = verifySessionToken(existingCookie);
        if (existingPayload && existingPayload.uid === activeUser.uid && typeof existingPayload.sid === 'number') {
          const [existingSession] = await db
            .select()
            .from(userSessions)
            .where(
              and(
                eq(userSessions.id, existingPayload.sid),
                eq(userSessions.userId, activeUser.id),
                isNull(userSessions.revokedAt),
              ),
            )
            .limit(1);
          if (existingSession) {
            void db
              .update(userSessions)
              .set({ lastActiveAt: new Date() })
              .where(eq(userSessions.id, existingSession.id))
              .catch(() => {});
            const refreshedToken = signSessionToken(activeUser.uid, activeUser.email, existingSession.id);
            setSessionCookie(res, req, refreshedToken);
            res.json({
              token: refreshedToken,
              sessionId: existingSession.id,
              expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
              user: sanitizeUser(activeUser, true),
            });
            return;
          }
        }
      }

      const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 180);
      const { browserName, osName, deviceLabel } = parseBrowserAndOs(ua);
      const [session] = await db
        .insert(userSessions)
        .values({
          userId: activeUser.id,
          deviceLabel,
          browserName,
          osName,
          isQrLinked: false,
          userAgent: ua,
          ipHint: getClientIp(req),
        })
        .returning();

      const token = signSessionToken(activeUser.uid, activeUser.email, session.id);
      setSessionCookie(res, req, token);
      res.json({
        token,
        sessionId: session.id,
        expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
        user: sanitizeUser(activeUser, true),
      });
    } catch (error) {
      console.error('Session exchange error:', error);
      res.status(503).json({
        error: 'Temporarily unable to establish your session. Please try again.',
        code: 'SESSION_EXCHANGE_UNAVAILABLE',
      });
    }
  });

  // Restore an existing valid session on page refresh without noisy 401 console errors
  app.get('/api/auth/restore', async (req, res) => {
    try {
      const extracted = extractRequestToken(req);
      if (!extracted) {
        res.json({ authenticated: false, user: null, token: null, sessionExpired: false });
        return;
      }

      const verified = await verifyAnyBearerTokenWithMeta(extracted.token);
      if (!verified.user) {
        if (extracted.hasLegacyCookie) {
          clearSessionCookie(res, req);
        }
        res.json({
          authenticated: false,
          user: null,
          token: null,
          sessionExpired: true,
          reason: verified.reason,
        });
        return;
      }

      const { user, sessionId } = verified;
      if (user.status === 'suspended') {
        if (extracted.source === 'cookie') {
          clearSessionCookie(res, req);
        }
        res.status(403).json({
          authenticated: false,
          error: 'This account has been suspended by an administrator. Contact support for assistance.',
        });
        return;
      }

      const freshToken =
        extracted.token.startsWith('dc.')
          ? signSessionToken(user.uid, user.email, sessionId ?? undefined)
          : extracted.token;
      if (freshToken.startsWith('dc.')) {
        setSessionCookie(res, req, freshToken);
      }

      res.json({
        authenticated: true,
        user: sanitizeUser(user, true),
        token: freshToken,
        sessionId,
        sessionExpired: false,
      });
    } catch (error) {
      console.error('Session restore error:', error);
      res.status(503).json({
        error: 'Temporarily unable to verify your session. Please try again.',
        code: 'AUTH_SERVICE_UNAVAILABLE',
      });
    }
  });

  // Securely revoke active DB session, disconnect WebSocket, and clear HttpOnly session cookie
  app.post('/api/auth/logout', async (req, res) => {
    try {
      const extracted = extractRequestToken(req);
      if (extracted && extracted.token.startsWith('dc.')) {
        const payload = verifySessionToken(extracted.token);
        if (payload && typeof payload.sid === 'number') {
          await db
            .update(userSessions)
            .set({ revokedAt: new Date() })
            .where(and(eq(userSessions.id, payload.sid), isNull(userSessions.revokedAt)))
            .catch(() => {});
          realtimeHub.disconnectSession(payload.sid);
        }
      }
    } catch {
      // always proceed to clear cookie
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  // 0. Public Auth Provider Readiness Status (Zero secrets exposed)
  app.get('/api/auth/providers-status', (_req, res) => {
    const smtp = validateSmtpConfig();
    const firebaseMeta = readFirebasePublicMeta();
    res.json({
      smtpConfigured: smtp.configured && smtp.valid,
      smtpMissingFields: smtp.missingFields,
      smtpDiagnostic: smtp.valid ? null : smtp.invalidReason || null,
      firebaseProjectId: firebaseMeta.projectId,
      firebaseAuthDomain: firebaseMeta.authDomain,
      googleConfigured: firebaseMeta.googleConfigured,
      supportEmail: 'deepgroupshq@gmail.com',
    });
  });

  // 1. Real-time username availability check for Profile Setup & Settings
  app.get('/api/auth/check-username', async (req, res) => {
    try {
      const raw = typeof req.query.username === 'string' ? req.query.username.trim().toLowerCase() : '';
      if (!raw || raw.length < 3 || raw.length > 30) {
        res.json({
          available: false,
          valid: false,
          reason: 'Username must be between 3 and 30 characters.',
        });
        return;
      }
      if (!/^[a-z0-9_]+$/.test(raw)) {
        res.json({
          available: false,
          valid: false,
          reason: 'Use only lowercase letters, numbers, and underscores.',
        });
        return;
      }
      const reserved = new Set(['admin', 'support', 'deepconnect', 'deeptechnologies', 'system', 'help', 'root']);
      if (reserved.has(raw)) {
        res.json({
          available: false,
          valid: true,
          reason: 'This username is reserved.',
        });
        return;
      }

      const excludeId = Number(req.query.excludeUserId);
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, raw))
        .limit(1);

      const takenByOther =
        existing.length > 0 && (!Number.isFinite(excludeId) || existing[0].id !== excludeId);

      res.json({
        available: !takenByOther,
        valid: true,
        username: raw,
        reason: takenByOther ? 'This username is already taken.' : 'Username is available!',
      });
    } catch (error) {
      console.error('Check username error:', error);
      res.status(500).json({ error: 'Unable to check username availability.' });
    }
  });

  // 2. Real Email OTP Request (Strictly Server-Generated, Hashed, Rate-Limited, Cooldown-Enforced, Real SMTP Only)
  const emailOtpRequestSchema = z.object({
    email: z.string().trim().email('Please enter a valid email address.').max(160),
    displayName: z.string().trim().min(2).max(60).optional(),
  });

  app.post('/api/auth/email-otp/request', async (req, res) => {
    try {
      const parsed = emailOtpRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid email is required.' });
        return;
      }

      const emailLower = parsed.data.email.toLowerCase();
      const now = Date.now();
      const lastSent = otpLastSentAt.get(emailLower) || 0;
      const elapsedSec = Math.floor((now - lastSent) / 1000);
      if (elapsedSec < RESEND_COOLDOWN_SEC) {
        const waitSec = RESEND_COOLDOWN_SEC - elapsedSec;
        res.status(429).json({
          error: `Please wait ${waitSec} seconds before requesting another email code.`,
          retryAfterSec: waitSec,
        });
        return;
      }

      const ip = getClientIp(req);
      const rateKey = `email_otp:${emailLower}:${ip}`;
      const rateCheck = checkOtpRequestLimit(rateKey, 5, 15 * 60 * 1000);
      if (!rateCheck.allowed) {
        res.status(429).json({
          error: `Too many OTP requests. Please wait ${rateCheck.retryAfterSec} seconds before retrying.`,
          retryAfterSec: rateCheck.retryAfterSec,
        });
        return;
      }

      const smtp = validateSmtpConfig();
      if (!smtp.configured || !smtp.valid) {
        res.status(503).json({
          error:
            smtp.invalidReason ||
            'Custom SMTP is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in server environment variables, or sign in with Firebase Email Link, Email & Password, or Google.',
          smtpConfigured: false,
          missingFields: smtp.missingFields,
        });
        return;
      }

      let user = await getUserByEmail(emailLower);
      if (!user) {
        const fallbackName = parsed.data.displayName?.trim() || emailLower.split('@')[0] || 'Deep Connect Member';
        user = await createEmailUser({
          email: emailLower,
          passwordHash: '',
          displayName: fallbackName,
        });
      }

      if (user.status === 'suspended') {
        res.status(403).json({
          error: 'This account has been suspended. Please contact Deep Connect support at deepgroupshq@gmail.com.',
        });
        return;
      }

      const otpCode = String(crypto.randomInt(100000, 1000000));
      await storeAuthToken({
        userId: user.id,
        tokenHash: hashOneTimeToken(otpCode),
        purpose: 'email_otp',
        ttlMinutes: OTP_TTL_MINUTES,
      });

      await sendEmailOtpViaSmtp(emailLower, otpCode);
      otpLastSentAt.set(emailLower, now);
      otpVerifyFailures.delete(emailLower);

      res.json({
        message: `A 6-digit verification code has been sent to ${emailLower}. It expires in ${OTP_TTL_MINUTES} minutes.`,
        expiresInSec: OTP_TTL_MINUTES * 60,
        resendAfterSec: RESEND_COOLDOWN_SEC,
      });
    } catch (error) {
      console.error('Email OTP request error:', error instanceof Error ? error.message : 'SMTP failure');
      res.status(502).json({
        error: classifySmtpError(error),
      });
    }
  });

  // 3. Real Email OTP Verification (Server-Side Hash Check + Attempt Lockout + Revocable Session)
  const emailOtpVerifySchema = z.object({
    email: z.string().trim().email().max(160),
    code: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits.'),
  });

  app.post('/api/auth/email-otp/verify', async (req, res) => {
    try {
      const parsed = emailOtpVerifySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid 6-digit code.' });
        return;
      }

      const emailLower = parsed.data.email.toLowerCase();
      const now = Date.now();
      const failureEntry = otpVerifyFailures.get(emailLower);
      if (failureEntry && failureEntry.lockedUntil > now) {
        const waitSec = Math.ceil((failureEntry.lockedUntil - now) / 1000);
        res.status(429).json({
          error: `Too many invalid attempts. Please wait ${waitSec} seconds and request a new OTP.`,
        });
        return;
      }

      const user = await getUserByEmail(emailLower);
      if (!user) {
        res.status(401).json({ error: 'Invalid or expired verification code.' });
        return;
      }

      if (user.status === 'suspended') {
        res.status(403).json({ error: 'This account has been suspended.' });
        return;
      }

      const valid = await consumeAuthToken({
        userId: user.id,
        tokenHash: hashOneTimeToken(parsed.data.code),
        purpose: 'email_otp',
      });

      if (!valid) {
        const prevCount = failureEntry && failureEntry.lockedUntil <= now ? 0 : (failureEntry?.count || 0);
        const nextCount = prevCount + 1;
        otpVerifyFailures.set(emailLower, {
          count: nextCount,
          lockedUntil: nextCount >= MAX_VERIFY_ATTEMPTS ? now + 10 * 60 * 1000 : 0,
        });
        res.status(401).json({
          error:
            nextCount >= MAX_VERIFY_ATTEMPTS
              ? 'Too many incorrect codes. Verification locked for 10 minutes.'
              : `Invalid or expired OTP code. (${MAX_VERIFY_ATTEMPTS - nextCount} attempts remaining)`,
        });
        return;
      }

      otpVerifyFailures.delete(emailLower);

      const [updated] = await db
        .update(users)
        .set({
          emailVerified: true,
          status: user.status === 'deactivated' ? 'active' : user.status,
          presenceStatus: 'online',
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();

      const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 180);
      const { browserName, osName, deviceLabel } = parseBrowserAndOs(ua);
      const [session] = await db
        .insert(userSessions)
        .values({
          userId: updated.id,
          deviceLabel,
          browserName,
          osName,
          isQrLinked: false,
          userAgent: ua,
          ipHint: getClientIp(req),
        })
        .returning();

      const token = signSessionToken(updated.uid, updated.email, session.id);
      res.json({
        token,
        user: sanitizeUser(updated, true),
        message: 'Verified successfully.',
      });
    } catch (error) {
      console.error('Email OTP verify error:', error);
      res.status(500).json({ error: 'Unable to verify OTP code.' });
    }
  });

  // 4. Centralized User Extended Settings (Authenticated Owner-Scoped PostgreSQL Persistence)
  app.get('/api/me/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const settings = await getUserExtendedSettings(req.authUser!.id);
      res.json({ settings });
    } catch (error) {
      console.error('Load user settings error:', error);
      res.status(500).json({ error: 'Unable to load settings.' });
    }
  });

  app.patch('/api/me/settings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = extendedSettingsPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setting value.' });
        return;
      }

      const userId = req.authUser!.id;
      const current = await getUserExtendedSettings(userId);
      const merged: UserExtendedSettings = {
        ...current,
        ...parsed.data,
      };
      const key = `user_settings:${userId}`;

      await db
        .insert(platformSettings)
        .values({
          key,
          value: JSON.stringify(merged),
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: {
            value: JSON.stringify(merged),
            updatedAt: new Date(),
          },
        });

      res.json({ settings: merged });
    } catch (error) {
      console.error('Save user settings error:', error);
      res.status(500).json({ error: 'Unable to save settings.' });
    }
  });

  // 5. Change / Set Account Password
  const changePasswordSchema = z.object({
    currentPassword: z.string().max(128).optional(),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
    revokeOtherSessions: z.boolean().optional(),
  });

  app.post('/api/me/change-password', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input.' });
        return;
      }

      const user = req.authUser!;
      if (user.passwordHash) {
        if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
          res.status(403).json({ error: 'Current password is incorrect.' });
          return;
        }
      }

      const nextHash = hashPassword(parsed.data.newPassword);
      const [updated] = await db
        .update(users)
        .set({ passwordHash: nextHash, updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();

      if (parsed.data.revokeOtherSessions) {
        const others = req.authSessionId
          ? await db
              .select({ id: userSessions.id })
              .from(userSessions)
              .where(
                and(
                  eq(userSessions.userId, user.id),
                  ne(userSessions.id, req.authSessionId),
                  isNull(userSessions.revokedAt),
                ),
              )
          : [];
        if (others.length > 0 && req.authSessionId) {
          await db
            .update(userSessions)
            .set({ revokedAt: new Date() })
            .where(
              and(
                eq(userSessions.userId, user.id),
                ne(userSessions.id, req.authSessionId),
                isNull(userSessions.revokedAt),
              ),
            );
          for (const s of others) {
            realtimeHub.disconnectSession(s.id);
          }
        }
      }

      res.json({
        user: sanitizeUser(updated, true),
        message: user.passwordHash
          ? 'Your password has been updated securely.'
          : 'A password has been added to your Deep Connect account.',
      });
    } catch (error) {
      console.error('Change password error:', error);
      res.status(500).json({ error: 'Unable to update password right now.' });
    }
  });

  // 6. Account Deactivation (Reversible on Next Valid Sign-In)
  app.post('/api/me/deactivate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const confirmation =
        typeof req.body?.confirmation === 'string' ? req.body.confirmation.trim() : '';
      if (confirmation !== 'DEACTIVATE') {
        res.status(400).json({ error: 'Please type DEACTIVATE to confirm account deactivation.' });
        return;
      }

      const user = req.authUser!;
      await db
        .update(users)
        .set({
          status: 'deactivated',
          presenceStatus: 'offline',
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      const activeSessions = await db
        .select({ id: userSessions.id })
        .from(userSessions)
        .where(and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt)));

      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt)));

      for (const s of activeSessions) {
        realtimeHub.disconnectSession(s.id);
      }

      res.json({
        message: 'Your account has been deactivated. Sign in again anytime to reactivate it.',
      });
    } catch (error) {
      console.error('Deactivate account error:', error);
      res.status(500).json({ error: 'Unable to deactivate account right now.' });
    }
  });

  // 7. Download Personal Data (GDPR/Privacy Data Portability Export)
  app.get('/api/me/export-data', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const [myPosts, myNotifications, mySessions, myConversations, myExtendedSettings] = await Promise.all([
        db
          .select({
            id: posts.id,
            caption: posts.caption,
            mediaUrl: posts.mediaUrl,
            mediaType: posts.mediaType,
            category: posts.category,
            hashtags: posts.hashtags,
            locationLabel: posts.locationLabel,
            createdAt: posts.createdAt,
          })
          .from(posts)
          .where(eq(posts.authorId, user.id))
          .orderBy(desc(posts.createdAt))
          .limit(250),
        db
          .select({
            id: notifications.id,
            type: notifications.type,
            title: notifications.title,
            body: notifications.body,
            isRead: notifications.isRead,
            createdAt: notifications.createdAt,
          })
          .from(notifications)
          .where(eq(notifications.userId, user.id))
          .orderBy(desc(notifications.createdAt))
          .limit(200),
        db
          .select({
            id: userSessions.id,
            deviceLabel: userSessions.deviceLabel,
            browserName: userSessions.browserName,
            osName: userSessions.osName,
            isQrLinked: userSessions.isQrLinked,
            ipHint: userSessions.ipHint,
            lastActiveAt: userSessions.lastActiveAt,
            revokedAt: userSessions.revokedAt,
            createdAt: userSessions.createdAt,
          })
          .from(userSessions)
          .where(eq(userSessions.userId, user.id))
          .orderBy(desc(userSessions.createdAt))
          .limit(50),
        listUserConversations(user.id),
        getUserExtendedSettings(user.id),
      ]);

      const exportBundle = {
        exportedAt: new Date().toISOString(),
        platform: 'Deep Connect by Deep Technologies (A Division of Deep Groups)',
        account: sanitizeUser(user, true),
        settings: myExtendedSettings,
        summary: {
          postsCount: myPosts.length,
          conversationsCount: myConversations.length,
          notificationsCount: myNotifications.length,
          sessionsCount: mySessions.length,
        },
        posts: myPosts,
        conversations: myConversations.map((c) => ({
          id: c.id,
          type: c.type,
          name: c.name,
          updatedAt: c.updatedAt,
          membersCount: c.members.length,
          myRole: c.myRole,
        })),
        notifications: myNotifications,
        linkedDevicesAndSessions: mySessions,
      };

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="deep-connect-data-${user.username}-${Date.now()}.json"`,
      );
      res.json(exportBundle);
    } catch (error) {
      console.error('Export personal data error:', error);
      res.status(500).json({ error: 'Unable to export personal data.' });
    }
  });
}
