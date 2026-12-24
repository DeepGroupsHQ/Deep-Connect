import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { and, asc, desc, eq, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  adminAuditLogs,
  blockedUsers,
  calls,
  channels,
  comments,
  communities,
  contactInquiries,
  conversationMemberKeys,
  conversationMembers,
  conversations,
  likes,
  messages,
  notifications,
  posts,
  reports,
  scheduledMessages,
  users,
  userSessions,
} from './src/db/schema.ts';
import {
  consumeAuthToken,
  createEmailUser,
  createNotificationRow,
  getAdminPlatformStats,
  getBlockedSet,
  getConversationKeysForUser,
  getConversationMemberIds,
  getConversationMessages,
  getUserByEmail,
  getUserById,
  isConversationMember,
  listUserConversations,
  recordAdminAuditLog,
  sanitizeUser,
  searchDirectoryUsers,
  storeAuthToken,
} from './src/db/queries.ts';
import {
  generateNumericCode,
  hashOneTimeToken,
  hashPassword,
  setSessionCookie,
  signSessionToken,
  TOKEN_TTL_MS,
  verifyPassword,
} from './src/lib/auth-crypto.ts';
import {
  requireAdmin,
  requireAuth,
  verifyAnyBearerToken,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { realtimeHub } from './src/realtime/hub.ts';
import { geminiLiveBridge } from './src/realtime/geminiLiveBridge.ts';
import { registerSocialAndCallRoutes } from './src/routes/social.ts';
import { registerAiStudioRoutes } from './src/routes/aiStudio.ts';
import { registerMapsRoutes } from './src/routes/maps.ts';
import { registerWhatsAppRoutes } from './src/routes/whatsapp.ts';
import { registerEcosystemRoutes } from './src/routes/ecosystem.ts';
import { registerMusicRoutes } from './src/routes/music.ts';
import { registerWebLinkRoutes } from './src/routes/webLink.ts';
import { registerAccountAuthRoutes } from './src/routes/accountAuth.ts';

const PORT = Number(process.env['PORT'] || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const AVATARS_DIR = path.resolve(UPLOADS_DIR, 'avatars');
const ATTACHMENTS_DIR = path.resolve(UPLOADS_DIR, 'attachments');

fs.mkdirSync(AVATARS_DIR, { recursive: true });
fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_ATTACHMENT_MIMES = new Set([
  ...ALLOWED_IMAGE_MIMES,
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
  'audio/flac',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/aac': '.aac',
  'audio/flac': '.flac',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'application/msword': '.doc',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/octet-stream': '.enc',
};

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, AVATARS_DIR),
    filename: (_req, file, cb) => {
      const ext = MIME_TO_EXT[file.mimetype] || '.png';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      cb(new Error('Only JPG, PNG, WebP, or GIF images are allowed for avatars.'));
      return;
    }
    cb(null, true);
  },
});

const attachmentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, ATTACHMENTS_DIR),
    filename: (_req, file, cb) => {
      const ext = MIME_TO_EXT[file.mimetype] || '.bin';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const cleanMime = file.mimetype.split(';')[0].trim();
    if (
      !ALLOWED_ATTACHMENT_MIMES.has(cleanMime) &&
      cleanMime !== 'application/octet-stream'
    ) {
      cb(
        new Error(
          'Unsupported file type. Upload images, videos, voice notes, PDFs, Office documents, TXT, or CSV files.',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

function isSafeFilename(filename: string): boolean {
  return /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(filename);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Safe security headers (preserve iframe embedding compatibility for preview environments)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
    next();
  });

  // Sliding-window in-memory rate limiter for auth, reports & public submission endpoints
  const rateBuckets = new Map<string, number[]>();
  const makeRateLimiter = (bucketPrefix: string, maxRequests: number, windowMs: number) => {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
      const key = `${bucketPrefix}:${ip}`;
      const now = Date.now();
      const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
      if (recent.length >= maxRequests) {
        res.status(429).json({
          error: 'Too many requests from this network. Please wait a moment and try again.',
        });
        return;
      }
      recent.push(now);
      rateBuckets.set(key, recent);
      next();
    };
  };
  app.use(
    ['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/auth/email-otp'],
    makeRateLimiter('auth', 30, 15 * 60 * 1000),
  );
  app.use(['/api/reports', '/api/contact'], makeRateLimiter('abuse', 25, 15 * 60 * 1000));

  // WebRTC ICE server configuration (STUN + env-configured TURN relay)
  app.get('/api/webrtc/ice-servers', requireAuth, (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    const turnUrl = (process.env['TURN_SERVER_URL'] || '').trim();
    const turnUser = (process.env['TURN_USERNAME'] || '').trim();
    const turnPass = (process.env['TURN_CREDENTIAL'] || '').trim();
    const hasTurn = Boolean(turnUrl);
    if (turnUrl) {
      iceServers.push({
        urls: turnUrl.includes(',') ? turnUrl.split(',').map((u) => u.trim()).filter(Boolean) : turnUrl,
        ...(turnUser ? { username: turnUser } : {}),
        ...(turnPass ? { credential: turnPass } : {}),
      });
    }
    res.json({ iceServers, hasTurn });
  });

  // =========================================================================
  // AUTHENTICATION ROUTES
  // =========================================================================

  const registerSchema = z.object({
    email: z.string().trim().email('Please enter a valid email address.').max(160),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128),
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters.')
      .max(60),
    username: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores.')
      .optional(),
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
        return;
      }

      const emailLower = parsed.data.email.trim().toLowerCase();
      const existing = await getUserByEmail(emailLower);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
        return;
      }

      const passwordHash = hashPassword(parsed.data.password);
      const user = await createEmailUser({
        email: emailLower,
        passwordHash,
        displayName: parsed.data.displayName,
        username: parsed.data.username,
      });

      const code = generateNumericCode();
      await storeAuthToken({
        userId: user.id,
        tokenHash: hashOneTimeToken(code),
        purpose: 'verify_email',
        ttlMinutes: 30,
      });

      await createNotificationRow({
        userId: user.id,
        type: 'security',
        title: 'Welcome to Deep Connect',
        body: 'Verify your email address to secure your Deep Connect account.',
      });

      const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 180);
      const browserName = /Edg\//i.test(ua)
        ? 'Microsoft Edge'
        : /Firefox\//i.test(ua)
          ? 'Mozilla Firefox'
          : /Chrome\//i.test(ua)
            ? 'Google Chrome'
            : /Safari\//i.test(ua)
              ? 'Apple Safari'
              : 'Web Browser';
      const osName = /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad/i.test(ua)
          ? 'iOS'
          : /Mac/i.test(ua)
            ? 'macOS'
            : /Windows/i.test(ua)
              ? 'Windows'
              : 'Desktop';
      let sessionId: number | undefined;
      try {
        const [session] = await db
          .insert(userSessions)
          .values({
            userId: user.id,
            deviceLabel: `${browserName} on ${osName}`,
            browserName,
            osName,
            isQrLinked: false,
            userAgent: ua,
            ipHint: String(req.ip || 'local').slice(0, 40),
          })
          .returning();
        sessionId = session?.id;
      } catch {
        // non-blocking
      }

      const token = signSessionToken(user.uid, user.email, sessionId);
      setSessionCookie(res, req, token);
      res.status(201).json({
        token,
        sessionId: sessionId ?? null,
        expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
        user: sanitizeUser(user, true),
        verificationCodePreview: code,
        message: 'Account created successfully.',
      });
    } catch (error) {
      console.error('Register error:', error);
      const status =
        typeof error === 'object' && error && 'status' in error && (error as { status?: unknown }).status === 409
          ? 409
          : 500;
      const msg = error instanceof Error ? error.message : 'Unable to register account.';
      res.status(status).json({ error: msg });
    }
  });

  const loginSchema = z.object({
    email: z.string().trim().email('Please enter a valid email address.').max(160),
    password: z.string().min(1, 'Please enter your password.').max(128),
    twoFactorPin: z.string().trim().max(10).optional(),
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide a valid email and password.' });
        return;
      }

      const user = await getUserByEmail(parsed.data.email);
      if (!user || !user.passwordHash) {
        res.status(401).json({
          error: 'Invalid email or password. If you signed up with Google, use Continue with Google.',
        });
        return;
      }

      if (!verifyPassword(parsed.data.password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (user.status === 'suspended') {
        res.status(403).json({
          error: 'This account has been suspended. Please contact Deep Connect support.',
        });
        return;
      }

      if (user.twoFactorEnabled && user.twoFactorPinHash) {
        const providedPin = parsed.data.twoFactorPin || '';
        if (!providedPin) {
          res.status(403).json({
            requiresTwoFactor: true,
            error: 'Two-step verification is enabled. Please enter your 6-digit PIN.',
          });
          return;
        }
        if (!verifyPassword(providedPin, user.twoFactorPinHash)) {
          res.status(401).json({
            requiresTwoFactor: true,
            error: 'Incorrect 6-digit two-step verification PIN.',
          });
          return;
        }
      }

      const [updated] = await db
        .update(users)
        .set({
          status: user.status === 'deactivated' ? 'active' : user.status,
          presenceStatus: 'online',
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();

      let loginSessionId: number | undefined;
      try {
        const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 180);
        const browserName = /Edg\//i.test(ua)
          ? 'Microsoft Edge'
          : /Firefox\//i.test(ua)
            ? 'Mozilla Firefox'
            : /Chrome\//i.test(ua)
              ? 'Google Chrome'
              : /Safari\//i.test(ua)
                ? 'Apple Safari'
                : 'Web Browser';
        const osName = /Android/i.test(ua)
          ? 'Android'
          : /iPhone|iPad/i.test(ua)
            ? 'iOS'
            : /Mac/i.test(ua)
              ? 'macOS'
              : /Windows/i.test(ua)
                ? 'Windows'
                : 'Desktop';
        const [session] = await db
          .insert(userSessions)
          .values({
            userId: updated.id,
            deviceLabel: `${browserName} on ${osName}`,
            browserName,
            osName,
            isQrLinked: false,
            userAgent: ua,
            ipHint: String(req.ip || 'local').slice(0, 40),
          })
          .returning();
        loginSessionId = session?.id;
        const alertNotif = await createNotificationRow({
          userId: updated.id,
          type: 'security',
          title: 'New Sign-In Detected',
          body: `Signed in from ${browserName} on ${osName}. Review Active Devices if this was not you.`,
        });
        if (alertNotif) {
          realtimeHub.sendToUser(updated.id, {
            type: 'notification:created',
            notification: alertNotif,
          });
        }
      } catch {
        // non-blocking session audit log
      }

      const token = signSessionToken(updated.uid, updated.email, loginSessionId);
      setSessionCookie(res, req, token);
      res.json({
        token,
        sessionId: loginSessionId ?? null,
        expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
        user: sanitizeUser(updated, true),
      });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'Sign in failed. Please try again.' });
    }
  });

  app.post('/api/auth/request-verification', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      if (user.emailVerified) {
        res.json({ message: 'Your email address is already verified.', verified: true });
        return;
      }
      const code = generateNumericCode();
      await storeAuthToken({
        userId: user.id,
        tokenHash: hashOneTimeToken(code),
        purpose: 'verify_email',
        ttlMinutes: 30,
      });
      res.json({
        message: 'A new 6-digit verification code has been generated.',
        verificationCodePreview: code,
      });
    } catch (error) {
      console.error('Request verification error:', error);
      res.status(500).json({ error: 'Unable to issue verification code.' });
    }
  });

  app.post('/api/auth/verify-email', requireAuth, async (req: AuthRequest, res) => {
    try {
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      if (!/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
        return;
      }

      const valid = await consumeAuthToken({
        userId: req.authUser!.id,
        tokenHash: hashOneTimeToken(code),
        purpose: 'verify_email',
      });

      if (!valid) {
        res.status(400).json({ error: 'Verification code is invalid or has expired.' });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({ emailVerified: true, updatedAt: new Date() })
        .where(eq(users.id, req.authUser!.id))
        .returning();

      res.json({ user: sanitizeUser(updated, true), message: 'Email address verified.' });
    } catch (error) {
      console.error('Verify email error:', error);
      res.status(500).json({ error: 'Unable to verify email address.' });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const user = await getUserByEmail(email);
      if (!user) {
        res.json({
          message: 'If an account matches that email address, a 6-digit reset code has been issued.',
        });
        return;
      }

      const code = generateNumericCode();
      await storeAuthToken({
        userId: user.id,
        tokenHash: hashOneTimeToken(code),
        purpose: 'reset_password',
        ttlMinutes: 20,
      });

      res.json({
        message: 'A 6-digit password reset code has been generated for your account.',
        resetCodePreview: code,
      });
    } catch (error) {
      console.error('Forgot password error:', error);
      res.status(500).json({ error: 'Unable to process password reset request.' });
    }
  });

  const resetSchema = z.object({
    email: z.string().email(),
    code: z.string().regex(/^\d{6}$/, 'Reset code must be 6 digits.'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const parsed = resetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
        return;
      }

      const user = await getUserByEmail(parsed.data.email);
      if (!user) {
        res.status(400).json({ error: 'Invalid email or reset code.' });
        return;
      }

      const valid = await consumeAuthToken({
        userId: user.id,
        tokenHash: hashOneTimeToken(parsed.data.code),
        purpose: 'reset_password',
      });

      if (!valid) {
        res.status(400).json({ error: 'Reset code is invalid or has expired.' });
        return;
      }

      await db
        .update(users)
        .set({
          passwordHash: hashPassword(parsed.data.newPassword),
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      // Revoke existing sessions when password is reset
      try {
        const activeSessions = await db
          .select({ id: userSessions.id })
          .from(userSessions)
          .where(and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt)));
        if (activeSessions.length > 0) {
          await db
            .update(userSessions)
            .set({ revokedAt: new Date() })
            .where(and(eq(userSessions.userId, user.id), isNull(userSessions.revokedAt)));
          for (const s of activeSessions) {
            realtimeHub.disconnectSession(s.id);
          }
        }
      } catch {
        // non-blocking
      }

      res.json({ message: 'Your password has been reset. You can now sign in.' });
    } catch (error) {
      console.error('Reset password error:', error);
      res.status(500).json({ error: 'Unable to reset password.' });
    }
  });

  // =========================================================================
  // PROFILE, PRIVACY & ACCOUNT SETTINGS ROUTES
  // =========================================================================

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    res.json({ user: sanitizeUser(req.authUser!, true) });
  });

  const profileUpdateSchema = z.object({
    displayName: z.string().trim().min(2).max(60).optional(),
    username: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .regex(/^[a-zA-Z0-9_]+$/)
      .optional(),
    bio: z.string().trim().max(280).optional(),
    website: z.string().trim().max(160).optional(),
    locationLabel: z.string().trim().max(80).optional(),
    isPrivate: z.boolean().optional(),
    storyPrivacy: z.enum(['everyone', 'followers']).optional(),
    presenceStatus: z.enum(['online', 'away', 'busy', 'offline']).optional(),
    showOnlineStatus: z.boolean().optional(),
    showReadReceipts: z.boolean().optional(),
    showTypingIndicator: z.boolean().optional(),
    allowDirectMessages: z.enum(['everyone', 'contacts']).optional(),
    notifyMessages: z.boolean().optional(),
    notifyGroups: z.boolean().optional(),
    notifyMentions: z.boolean().optional(),
    language: z.string().trim().min(2).max(16).optional(),
    themePreference: z.enum(['light', 'dark', 'system']).optional(),
    phoneNumber: z.string().trim().max(24).optional(),
    phoneVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
    profilePhotoVisibility: z.enum(['everyone', 'contacts', 'nobody']).optional(),
    groupAddPrivacy: z.enum(['everyone', 'contacts', 'nobody']).optional(),
    notificationSound: z.enum(['chime', 'pulse', 'crystal', 'pop', 'silent']).optional(),
    chatWallpaper: z.string().trim().max(40).optional(),
    interests: z.string().trim().max(300).optional(),
    preferredTranslateLanguage: z.string().trim().min(2).max(16).optional(),
    autoTranslateChats: z.boolean().optional(),
    textScale: z.enum(['small', 'normal', 'large', 'xlarge']).optional(),
    highContrast: z.boolean().optional(),
    reducedMotion: z.boolean().optional(),
    liveCaptionsEnabled: z.boolean().optional(),
    voiceNavEnabled: z.boolean().optional(),
    ttsEngine: z.enum(['browser', 'gemini']).optional(),
    spamShieldEnabled: z.boolean().optional(),
    dateOfBirth: z.string().trim().max(24).optional(),
    profileSetupCompleted: z.boolean().optional(),
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = profileUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields.' });
        return;
      }

      const data = parsed.data;
      if (data.username) {
        const normalizedUsername = data.username.toLowerCase();
        const taken = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.username, normalizedUsername), ne(users.id, req.authUser!.id)))
          .limit(1);
        if (taken.length > 0) {
          res.status(409).json({ error: 'That username is already taken.' });
          return;
        }
        data.username = normalizedUsername;
      }

      const [updated] = await db
        .update(users)
        .set({
          ...data,
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.authUser!.id))
        .returning();

      if (data.presenceStatus !== undefined || data.showOnlineStatus !== undefined) {
        realtimeHub.broadcastAll({
          type: 'presence:update',
          userId: updated.id,
          presenceStatus: updated.showOnlineStatus ? updated.presenceStatus : 'offline',
          lastSeenAt: updated.showOnlineStatus ? updated.lastSeenAt.toISOString() : null,
        });
      }

      res.json({ user: sanitizeUser(updated, true) });
    } catch (error) {
      console.error('Update profile error:', error);
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  app.post(
    '/api/me/avatar',
    requireAuth,
    (req, res, next) => {
      avatarUpload.single('avatar')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
          return;
        }
        next();
      });
    },
    async (req: AuthRequest, res) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Please select an image file.' });
          return;
        }
        const avatarUrl = `/api/avatars/${req.file.filename}`;
        const [updated] = await db
          .update(users)
          .set({ avatarUrl, updatedAt: new Date() })
          .where(eq(users.id, req.authUser!.id))
          .returning();

        res.json({ user: sanitizeUser(updated, true), avatarUrl });
      } catch (error) {
        console.error('Avatar upload error:', error);
        res.status(500).json({ error: 'Unable to save avatar.' });
      }
    },
  );

  app.delete('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const confirmation =
        typeof req.body?.confirmation === 'string' ? req.body.confirmation.trim() : '';
      if (confirmation !== 'DELETE') {
        res.status(400).json({ error: 'Please type DELETE to confirm permanent account deletion.' });
        return;
      }

      const user = req.authUser!;
      if (user.passwordHash) {
        const providedPassword =
          typeof req.body?.password === 'string' ? req.body.password : '';
        if (!providedPassword || !verifyPassword(providedPassword, user.passwordHash)) {
          res.status(403).json({ error: 'Please confirm your current password.' });
          return;
        }
      }

      // Revoke and disconnect all active WebSocket sessions for this user
      const userActiveSessions = await db
        .select({ id: userSessions.id })
        .from(userSessions)
        .where(eq(userSessions.userId, user.id));
      for (const s of userActiveSessions) {
        realtimeHub.disconnectSession(s.id);
      }

      await db.delete(users).where(eq(users.id, user.id));
      res.json({ message: 'Your Deep Connect account and associated data have been permanently deleted.' });
    } catch (error) {
      console.error('Delete account error:', error);
      res.status(500).json({ error: 'Unable to delete account.' });
    }
  });

  registerAccountAuthRoutes(app);

  // =========================================================================
  // END-TO-END ENCRYPTION (E2EE) IDENTITY KEY & BACKUP ROUTES
  // =========================================================================

  const publicKeySchema = z.object({
    publicKeyJwk: z.string().min(40).max(8000),
    fingerprint: z.string().regex(/^[A-F0-9-]{16,128}$/, 'Invalid key fingerprint format.'),
  });

  app.put('/api/e2ee/public-key', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = publicKeySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid public key payload.' });
        return;
      }

      // Verify JWK is strictly a public RSA-OAEP key (reject private key fields!)
      let jwkObj: Record<string, unknown>;
      try {
        jwkObj = JSON.parse(parsed.data.publicKeyJwk) as Record<string, unknown>;
      } catch {
        res.status(400).json({ error: 'Public key must be valid JWK JSON.' });
        return;
      }
      if (
        jwkObj['kty'] !== 'RSA' ||
        typeof jwkObj['n'] !== 'string' ||
        typeof jwkObj['e'] !== 'string' ||
        'd' in jwkObj ||
        'p' in jwkObj ||
        'q' in jwkObj
      ) {
        res.status(400).json({
          error: 'Only public RSA keys without private key material may be uploaded.',
        });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({
          e2eePublicKey: parsed.data.publicKeyJwk,
          e2eeKeyFingerprint: parsed.data.fingerprint,
          e2eeKeyUpdatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.authUser!.id))
        .returning();

      realtimeHub.broadcastAll({
        type: 'e2ee:public-key',
        userId: updated.id,
        e2eePublicKey: updated.e2eePublicKey,
        e2eeKeyFingerprint: updated.e2eeKeyFingerprint,
      });

      res.json({ user: sanitizeUser(updated, true) });
    } catch (error) {
      console.error('Publish E2EE public key error:', error);
      res.status(500).json({ error: 'Unable to publish encryption public key.' });
    }
  });

  const backupSchema = z.object({
    encryptedBackup: z.string().min(40).max(24000),
  });

  app.put('/api/e2ee/backup', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = backupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid encrypted key backup payload.' });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({
          e2eeEncryptedBackup: parsed.data.encryptedBackup,
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.authUser!.id))
        .returning();

      res.json({
        user: sanitizeUser(updated, true),
        message: 'Encrypted recovery key backup saved securely.',
      });
    } catch (error) {
      console.error('Save E2EE backup error:', error);
      res.status(500).json({ error: 'Unable to save encrypted key backup.' });
    }
  });

  app.get('/api/e2ee/backup', requireAuth, async (req: AuthRequest, res) => {
    res.json({
      encryptedBackup: req.authUser!.e2eeEncryptedBackup || null,
      fingerprint: req.authUser!.e2eeKeyFingerprint || null,
    });
  });

  // =========================================================================
  // DIRECTORY, CONTACTS, BLOCKING & REPORTING
  // =========================================================================

  app.get('/api/users', requireAuth, async (req: AuthRequest, res) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
      const directory = await searchDirectoryUsers(req.authUser!.id, q);
      const { blockedByMe } = await getBlockedSet(req.authUser!.id);

      res.json({
        users: directory.map((u) => ({
          ...u,
          isBlocked: blockedByMe.has(u.id),
        })),
      });
    } catch (error) {
      console.error('List users error:', error);
      res.status(500).json({ error: 'Unable to load contacts directory.' });
    }
  });

  app.get('/api/blocks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          blockId: blockedUsers.id,
          createdAt: blockedUsers.createdAt,
          user: users,
        })
        .from(blockedUsers)
        .innerJoin(users, eq(blockedUsers.blockedId, users.id))
        .where(eq(blockedUsers.blockerId, req.authUser!.id))
        .orderBy(desc(blockedUsers.createdAt));

      res.json({
        blocked: rows.map((r) => ({
          id: r.blockId,
          createdAt: r.createdAt,
          user: sanitizeUser(r.user, false),
        })),
      });
    } catch (error) {
      console.error('List blocks error:', error);
      res.status(500).json({ error: 'Unable to load blocked users.' });
    }
  });

  app.post('/api/blocks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetUserId = Number(req.body?.userId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === req.authUser!.id) {
        res.status(400).json({ error: 'Invalid user selected to block.' });
        return;
      }

      const target = await getUserById(targetUserId);
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      await db
        .insert(blockedUsers)
        .values({ blockerId: req.authUser!.id, blockedId: targetUserId })
        .onConflictDoNothing();

      res.json({ message: `${target.displayName} has been blocked.` });
    } catch (error) {
      console.error('Block user error:', error);
      res.status(500).json({ error: 'Unable to block user.' });
    }
  });

  app.delete('/api/blocks/:targetUserId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetUserId = Number(req.params['targetUserId']);
      if (!Number.isInteger(targetUserId)) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      await db
        .delete(blockedUsers)
        .where(
          and(
            eq(blockedUsers.blockerId, req.authUser!.id),
            eq(blockedUsers.blockedId, targetUserId),
          ),
        );
      res.json({ message: 'User unblocked.' });
    } catch (error) {
      console.error('Unblock error:', error);
      res.status(500).json({ error: 'Unable to unblock user.' });
    }
  });

  const reportSchema = z.object({
    reportedUserId: z.number().int().positive().optional(),
    conversationId: z.number().int().positive().optional(),
    postId: z.number().int().positive().optional(),
    reelId: z.number().int().positive().optional(),
    commentId: z.number().int().positive().optional(),
    communityId: z.number().int().positive().optional(),
    channelId: z.number().int().positive().optional(),
    reason: z.string().trim().min(3).max(120),
    details: z.string().trim().max(1500).optional(),
  });

  app.post('/api/reports', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = reportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report details.' });
        return;
      }

      const [created] = await db
        .insert(reports)
        .values({
          reporterId: req.authUser!.id,
          reportedUserId: parsed.data.reportedUserId ?? null,
          conversationId: parsed.data.conversationId ?? null,
          postId: parsed.data.postId ?? null,
          reelId: parsed.data.reelId ?? null,
          commentId: parsed.data.commentId ?? null,
          communityId: parsed.data.communityId ?? null,
          channelId: parsed.data.channelId ?? null,
          reason: parsed.data.reason,
          details: parsed.data.details ?? '',
        })
        .returning();

      res.status(201).json({
        report: created,
        message: 'Thank you. Your report has been submitted to the Deep Connect Trust & Safety team.',
      });
    } catch (error) {
      console.error('Create report error:', error);
      res.status(500).json({ error: 'Unable to submit report.' });
    }
  });

  // =========================================================================
  // CONVERSATIONS (DIRECT & GROUP CHATS) + REAL-TIME MESSAGING
  // =========================================================================

  app.get('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const list = await listUserConversations(req.authUser!.id);
      res.json({ conversations: list });
    } catch (error) {
      console.error('List conversations error:', error);
      res.status(500).json({ error: 'Unable to load conversations.' });
    }
  });

  app.post('/api/conversations/direct', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetUserId = Number(req.body?.userId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === req.authUser!.id) {
        res.status(400).json({ error: 'Please select a valid user to message.' });
        return;
      }

      const target = await getUserById(targetUserId);
      if (!target || target.status !== 'active') {
        res.status(404).json({ error: 'User is unavailable.' });
        return;
      }

      const { blockedByMe, blockedMe } = await getBlockedSet(req.authUser!.id);
      if (blockedByMe.has(targetUserId) || blockedMe.has(targetUserId)) {
        res.status(403).json({ error: 'Direct messaging is blocked between these accounts.' });
        return;
      }

      const minId = Math.min(req.authUser!.id, targetUserId);
      const maxId = Math.max(req.authUser!.id, targetUserId);
      const directKey = `dm:${minId}:${maxId}`;

      const existing = await db
        .select()
        .from(conversations)
        .where(eq(conversations.directKey, directKey))
        .limit(1);

      let convId: number;
      if (existing.length > 0) {
        convId = existing[0].id;
      } else {
        if (target.allowDirectMessages === 'contacts') {
          const shared = await db
            .select({ conversationId: conversationMembers.conversationId })
            .from(conversationMembers)
            .where(eq(conversationMembers.userId, req.authUser!.id));
          const myConvIds = shared.map((s) => s.conversationId);
          const hasSharedChannel =
            myConvIds.length > 0
              ? (
                  await db
                    .select({ id: conversationMembers.id })
                    .from(conversationMembers)
                    .where(
                      and(
                        inArray(conversationMembers.conversationId, myConvIds),
                        eq(conversationMembers.userId, targetUserId),
                      ),
                    )
                    .limit(1)
                ).length > 0
              : false;
          if (!hasSharedChannel) {
            res.status(403).json({
              error: `${target.displayName} only accepts direct messages from existing contacts.`,
            });
            return;
          }
        }
        const [created] = await db
          .insert(conversations)
          .values({
            type: 'direct',
            directKey,
            createdById: req.authUser!.id,
          })
          .returning();
        convId = created.id;

        await db
          .insert(conversationMembers)
          .values([
            { conversationId: convId, userId: req.authUser!.id, role: 'member' },
            { conversationId: convId, userId: targetUserId, role: 'member' },
          ])
          .onConflictDoNothing();

        realtimeHub.sendToUsers([req.authUser!.id, targetUserId], {
          type: 'conversation:updated',
          conversationId: convId,
        });
      }

      const all = await listUserConversations(req.authUser!.id);
      const found = all.find((c) => c.id === convId);
      res.status(201).json({ conversation: found });
    } catch (error) {
      console.error('Create direct chat error:', error);
      res.status(500).json({ error: 'Unable to start direct conversation.' });
    }
  });

  const createGroupSchema = z.object({
    name: z.string().trim().min(2, 'Group name must be at least 2 characters.').max(80),
    description: z.string().trim().max(300).optional(),
    memberIds: z.array(z.number().int().positive()).max(50).optional(),
  });

  app.post('/api/conversations/group', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createGroupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid group details.' });
        return;
      }

      const { blockedByMe, blockedMe } = await getBlockedSet(req.authUser!.id);
      const invitedIds = Array.from(new Set(parsed.data.memberIds ?? [])).filter(
        (id) => id !== req.authUser!.id && !blockedByMe.has(id) && !blockedMe.has(id),
      );

      const validUsers =
        invitedIds.length > 0
          ? await db
              .select({ id: users.id, notifyGroups: users.notifyGroups })
              .from(users)
              .where(and(inArray(users.id, invitedIds), eq(users.status, 'active')))
          : [];

      const [conv] = await db
        .insert(conversations)
        .values({
          type: 'group',
          name: parsed.data.name,
          description: parsed.data.description ?? '',
          createdById: req.authUser!.id,
        })
        .returning();

      await db.insert(conversationMembers).values([
        { conversationId: conv.id, userId: req.authUser!.id, role: 'owner' },
        ...validUsers.map((u) => ({
          conversationId: conv.id,
          userId: u.id,
          role: 'member',
        })),
      ]);

      for (const u of validUsers) {
        if (u.notifyGroups) {
          const notif = await createNotificationRow({
            userId: u.id,
            type: 'group_invite',
            title: `Added to ${conv.name}`,
            body: `${req.authUser!.displayName} added you to the group "${conv.name}".`,
            conversationId: conv.id,
          });
          if (notif) {
            realtimeHub.sendToUser(u.id, {
              type: 'notification:created',
              notification: notif,
            });
          }
        }
      }

      const allMemberIds = [req.authUser!.id, ...validUsers.map((u) => u.id)];
      realtimeHub.sendToUsers(allMemberIds, {
        type: 'conversation:updated',
        conversationId: conv.id,
      });

      const list = await listUserConversations(req.authUser!.id);
      res.status(201).json({ conversation: list.find((c) => c.id === conv.id) });
    } catch (error) {
      console.error('Create group error:', error);
      res.status(500).json({ error: 'Unable to create group.' });
    }
  });

  const updateGroupSchema = z.object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(300).optional(),
  });

  app.patch('/api/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }

      const membership = await isConversationMember(convId, req.authUser!.id);
      if (!membership) {
        res.status(403).json({ error: 'You are not a member of this conversation.' });
        return;
      }

      const [conv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, convId))
        .limit(1);

      if (!conv || conv.type !== 'group') {
        res.status(400).json({ error: 'Only group conversations can be edited.' });
        return;
      }

      if (membership.role !== 'owner' && membership.role !== 'admin') {
        res.status(403).json({ error: 'Only group owners or admins can update group details.' });
        return;
      }

      const parsed = updateGroupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid group update.' });
        return;
      }

      const [updated] = await db
        .update(conversations)
        .set({
          ...parsed.data,
          updatedAt: new Date(),
        })
        .where(eq(conversations.id, convId))
        .returning();

      const memberIds = await getConversationMemberIds(convId);
      realtimeHub.sendToUsers(memberIds, {
        type: 'conversation:updated',
        conversationId: convId,
      });

      res.json({ conversation: updated });
    } catch (error) {
      console.error('Update group error:', error);
      res.status(500).json({ error: 'Unable to update group.' });
    }
  });

  app.post('/api/conversations/:id/members', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      const targetUserId = Number(req.body?.userId);
      if (!Number.isInteger(convId) || !Number.isInteger(targetUserId)) {
        res.status(400).json({ error: 'Invalid group or user ID.' });
        return;
      }

      const membership = await isConversationMember(convId, req.authUser!.id);
      if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
        res.status(403).json({ error: 'Only group owners or admins can add members.' });
        return;
      }

      const [conv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, convId))
        .limit(1);
      if (!conv || conv.type !== 'group') {
        res.status(400).json({ error: 'Cannot add members to a direct conversation.' });
        return;
      }

      const targetUser = await getUserById(targetUserId);
      if (!targetUser || targetUser.status !== 'active') {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (targetUser.groupAddPrivacy === 'nobody') {
        res.status(403).json({
          error: `${targetUser.displayName}'s privacy settings do not allow being added to groups automatically.`,
        });
        return;
      }

      await db
        .insert(conversationMembers)
        .values({ conversationId: convId, userId: targetUserId, role: 'member' })
        .onConflictDoNothing();

      await db
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, convId));

      if (targetUser.notifyGroups) {
        const notif = await createNotificationRow({
          userId: targetUserId,
          type: 'group_invite',
          title: `Added to ${conv.name}`,
          body: `${req.authUser!.displayName} added you to "${conv.name}".`,
          conversationId: convId,
        });
        if (notif) {
          realtimeHub.sendToUser(targetUserId, {
            type: 'notification:created',
            notification: notif,
          });
        }
      }

      const memberIds = await getConversationMemberIds(convId);
      realtimeHub.sendToUsers(memberIds, {
        type: 'conversation:updated',
        conversationId: convId,
      });

      res.json({ message: `${targetUser.displayName} added to group.` });
    } catch (error) {
      console.error('Add group member error:', error);
      res.status(500).json({ error: 'Unable to add member.' });
    }
  });

  app.delete(
    '/api/conversations/:id/members/:targetUserId',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const convId = Number(req.params['id']);
        const targetUserId = Number(req.params['targetUserId']);
        if (!Number.isInteger(convId) || !Number.isInteger(targetUserId)) {
          res.status(400).json({ error: 'Invalid IDs.' });
          return;
        }

        const membership = await isConversationMember(convId, req.authUser!.id);
        if (!membership) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }

        const isSelfLeave = targetUserId === req.authUser!.id;
        if (!isSelfLeave && membership.role !== 'owner' && membership.role !== 'admin') {
          res.status(403).json({ error: 'Only group owners or admins can remove members.' });
          return;
        }

        const beforeIds = await getConversationMemberIds(convId);
        await db
          .delete(conversationMembers)
          .where(
            and(
              eq(conversationMembers.conversationId, convId),
              eq(conversationMembers.userId, targetUserId),
            ),
          );

        realtimeHub.sendToUsers(beforeIds, {
          type: 'conversation:updated',
          conversationId: convId,
        });

        res.json({ message: isSelfLeave ? 'Left group.' : 'Member removed from group.' });
      } catch (error) {
        console.error('Remove member error:', error);
        res.status(500).json({ error: 'Unable to remove member.' });
      }
    },
  );

  // =========================================================================
  // CHANNEL E2EE WRAPPED KEYS (ZERO-KNOWLEDGE KEY DISTRIBUTION)
  // =========================================================================

  app.get('/api/conversations/:id/keys', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const membership = await isConversationMember(convId, req.authUser!.id);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const payload = await getConversationKeysForUser(convId, req.authUser!.id);
      if (!payload) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json(payload);
    } catch (error) {
      console.error('Get channel keys error:', error);
      res.status(500).json({ error: 'Unable to load channel encryption keys.' });
    }
  });

  const storeChannelKeysSchema = z.object({
    keyVersion: z.number().int().min(1).max(10000).optional(),
    rotate: z.boolean().optional(),
    keys: z
      .array(
        z.object({
          userId: z.number().int().positive(),
          wrappedKey: z.string().min(32).max(2048),
        }),
      )
      .min(1)
      .max(100),
  });

  app.post('/api/conversations/:id/keys', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const membership = await isConversationMember(convId, req.authUser!.id);
      if (!membership) {
        res.status(403).json({ error: 'You are not a member of this channel.' });
        return;
      }

      const parsed = storeChannelKeysSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid channel key payload.' });
        return;
      }

      const [conv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, convId))
        .limit(1);
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }

      const memberIds = new Set(await getConversationMemberIds(convId));
      const validEntries = parsed.data.keys.filter((k) => memberIds.has(k.userId));
      if (validEntries.length === 0) {
        res.status(400).json({ error: 'No valid channel members specified.' });
        return;
      }

      let targetVersion = conv.e2eeKeyVersion;
      if (parsed.data.rotate) {
        if (conv.type === 'group' && membership.role !== 'owner' && membership.role !== 'admin') {
          res.status(403).json({ error: 'Only group owners or admins can rotate channel keys.' });
          return;
        }
        targetVersion = conv.e2eeKeyVersion + 1;
        await db
          .update(conversations)
          .set({ e2eeKeyVersion: targetVersion, updatedAt: new Date() })
          .where(eq(conversations.id, convId));
      } else if (
        parsed.data.keyVersion !== undefined &&
        parsed.data.keyVersion !== conv.e2eeKeyVersion
      ) {
        res.status(409).json({
          error: 'Channel key version has changed. Please refresh channel keys.',
        });
        return;
      }

      for (const entry of validEntries) {
        await db
          .insert(conversationMemberKeys)
          .values({
            conversationId: convId,
            userId: entry.userId,
            keyVersion: targetVersion,
            wrappedKey: entry.wrappedKey,
            wrappedByUserId: req.authUser!.id,
          })
          .onConflictDoNothing({
            target: [
              conversationMemberKeys.conversationId,
              conversationMemberKeys.userId,
              conversationMemberKeys.keyVersion,
            ],
          });
      }

      realtimeHub.sendToUsers(Array.from(memberIds), {
        type: 'e2ee:keys-updated',
        conversationId: convId,
        keyVersion: targetVersion,
      });

      const updatedPayload = await getConversationKeysForUser(convId, req.authUser!.id);
      res.status(201).json(updatedPayload);
    } catch (error) {
      console.error('Store channel keys error:', error);
      res.status(500).json({ error: 'Unable to store wrapped channel keys.' });
    }
  });

  app.get('/api/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }

      const membership = await isConversationMember(convId, req.authUser!.id);
      if (!membership) {
        res.status(403).json({ error: 'You do not have access to this conversation.' });
        return;
      }

      const history = await getConversationMessages(convId, 100, req.authUser!.id);
      res.json({ messages: history });
    } catch (error) {
      console.error('Get messages error:', error);
      res.status(500).json({ error: 'Unable to load messages.' });
    }
  });

  app.post(
    '/api/conversations/:id/messages',
    requireAuth,
    (req, res, next) => {
      if (req.is('multipart/form-data')) {
        attachmentUpload.single('file')(req, res, (err) => {
          if (err) {
            res.status(400).json({ error: err instanceof Error ? err.message : 'File upload failed.' });
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      try {
        const convId = Number(req.params['id']);
        if (!Number.isInteger(convId)) {
          res.status(400).json({ error: 'Invalid conversation ID.' });
          return;
        }

        const membership = await isConversationMember(convId, req.authUser!.id);
        if (!membership) {
          res.status(403).json({ error: 'You do not have permission to message this conversation.' });
          return;
        }

        const [conv] = await db
          .select()
          .from(conversations)
          .where(eq(conversations.id, convId))
          .limit(1);

        if (!conv) {
          res.status(404).json({ error: 'Conversation not found.' });
          return;
        }

        const memberIds = await getConversationMemberIds(convId);
        if (conv.type === 'direct') {
          const otherId = memberIds.find((id) => id !== req.authUser!.id);
          if (otherId) {
            const { blockedByMe, blockedMe } = await getBlockedSet(req.authUser!.id);
            if (blockedByMe.has(otherId) || blockedMe.has(otherId)) {
              res.status(403).json({
                error: 'Cannot send messages while a block is active between participants.',
              });
              return;
            }
          }
        }

        const isEncrypted =
          req.body?.isEncrypted === true || req.body?.isEncrypted === 'true';
        const ciphertext =
          typeof req.body?.ciphertext === 'string' ? req.body.ciphertext.trim() : '';
        const iv = typeof req.body?.iv === 'string' ? req.body.iv.trim() : '';
        const keyVersionRaw = Number(req.body?.keyVersion ?? conv.e2eeKeyVersion);
        const keyVersion = Number.isInteger(keyVersionRaw) && keyVersionRaw > 0
          ? keyVersionRaw
          : conv.e2eeKeyVersion;
        const bodyText = isEncrypted
          ? ''
          : typeof req.body?.body === 'string'
            ? req.body.body.trim()
            : '';

        const file = req.file;
        const attachmentEncrypted =
          req.body?.attachmentEncrypted === true ||
          req.body?.attachmentEncrypted === 'true';
        const attachmentIv =
          typeof req.body?.attachmentIv === 'string'
            ? req.body.attachmentIv.trim()
            : null;
        const originalMime =
          typeof req.body?.originalAttachmentMime === 'string'
            ? req.body.originalAttachmentMime.trim()
            : null;
        const originalName =
          typeof req.body?.originalAttachmentName === 'string'
            ? req.body.originalAttachmentName.trim().slice(0, 180)
            : null;

        const cleanFileMime = file ? file.mimetype.split(';')[0].trim() : null;
        const cleanOriginalMime = originalMime ? originalMime.split(';')[0].trim() : null;

        if (file && attachmentEncrypted) {
          if (!attachmentIv || attachmentIv.length < 12 || attachmentIv.length > 64) {
            res.status(400).json({ error: 'Encrypted attachment requires a valid initialization vector.' });
            return;
          }
          if (cleanOriginalMime && !ALLOWED_ATTACHMENT_MIMES.has(cleanOriginalMime)) {
            res.status(400).json({ error: 'Unsupported attachment file type.' });
            return;
          }
        } else if (file && (!cleanFileMime || !ALLOWED_ATTACHMENT_MIMES.has(cleanFileMime))) {
          res.status(400).json({ error: 'Unsupported attachment file type.' });
          return;
        }

        const rawReplyTo = req.body?.replyToMessageId ? Number(req.body.replyToMessageId) : null;
        const replyToMessageId =
          rawReplyTo && Number.isInteger(rawReplyTo) && rawReplyTo > 0 ? rawReplyTo : null;
        const rawForwarded = req.body?.forwardedFromId ? Number(req.body.forwardedFromId) : null;
        const forwardedFromId =
          rawForwarded && Number.isInteger(rawForwarded) && rawForwarded > 0 ? rawForwarded : null;
        const locationLat =
          typeof req.body?.locationLat === 'string' && req.body.locationLat.trim()
            ? req.body.locationLat.trim().slice(0, 32)
            : null;
        const locationLng =
          typeof req.body?.locationLng === 'string' && req.body.locationLng.trim()
            ? req.body.locationLng.trim().slice(0, 32)
            : null;
        const locationLabel =
          typeof req.body?.locationLabel === 'string' && req.body.locationLabel.trim()
            ? req.body.locationLabel.trim().slice(0, 140)
            : null;
        const hasLocation = Boolean(locationLabel || (locationLat && locationLng));
        const isLiveLocation =
          hasLocation &&
          (req.body?.isLiveLocation === true || req.body?.isLiveLocation === 'true');
        const rawLiveDurationMin = Number(req.body?.liveLocationDurationMin ?? 60);
        const liveDurationMin =
          Number.isFinite(rawLiveDurationMin) && rawLiveDurationMin >= 5 && rawLiveDurationMin <= 480
            ? Math.round(rawLiveDurationMin)
            : 60;
        const liveLocationExpiresAt = isLiveLocation
          ? new Date(Date.now() + liveDurationMin * 60 * 1000)
          : null;

        const contactCardJson =
          typeof req.body?.contactCardJson === 'string' && req.body.contactCardJson.trim()
            ? req.body.contactCardJson.trim().slice(0, 1200)
            : null;
        const hasContactCard = Boolean(contactCardJson);

        let validatedRichCardJson: string | null = null;
        let richCardKind:
          | 'event'
          | 'link'
          | 'note'
          | 'gif'
          | 'sticker'
          | 'qr'
          | 'checklist'
          | 'reminder'
          | 'announcement'
          | null = null;
        if (typeof req.body?.richCardJson === 'string' && req.body.richCardJson.trim()) {
          let parsedJson: unknown;
          try {
            parsedJson = JSON.parse(req.body.richCardJson);
          } catch {
            res.status(400).json({ error: 'Invalid structured attachment payload.' });
            return;
          }

          const safeHttpUrl = (val: string): string | null => {
            try {
              const u = new URL(val.trim());
              if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
              return u.toString();
            } catch {
              return null;
            }
          };

          const richCardSchema = z.discriminatedUnion('kind', [
            z.object({
              kind: z.literal('event'),
              title: z.string().trim().min(1).max(120),
              date: z.string().trim().min(1).max(32),
              time: z.string().trim().min(1).max(32),
              location: z.string().trim().max(180).optional(),
              meetingUrl: z.string().trim().max(400).optional(),
              description: z.string().trim().max(600).optional(),
            }),
            z.object({
              kind: z.literal('link'),
              url: z.string().trim().min(4).max(500),
              title: z.string().trim().max(140).optional(),
              description: z.string().trim().max(360).optional(),
              domain: z.string().trim().max(120).optional(),
            }),
            z.object({
              kind: z.literal('note'),
              title: z.string().trim().min(1).max(120),
              content: z.string().trim().min(1).max(3000),
              accent: z.enum(['blue', 'purple', 'navy', 'amber']).optional(),
            }),
            z.object({
              kind: z.literal('gif'),
              url: z.string().trim().min(8).max(600),
              title: z.string().trim().min(1).max(120),
              provider: z.string().trim().max(60).optional(),
            }),
            z.object({
              kind: z.literal('sticker'),
              pack: z.string().trim().min(1).max(60),
              label: z.string().trim().min(1).max(60),
              emoji: z.string().trim().min(1).max(16),
              accent: z.string().trim().max(40).optional(),
            }),
            z.object({
              kind: z.literal('qr'),
              label: z.string().trim().min(1).max(120),
              payload: z.string().trim().min(1).max(500),
            }),
            z.object({
              kind: z.literal('checklist'),
              title: z.string().trim().min(1).max(120),
              items: z
                .array(
                  z.object({
                    id: z.string().trim().min(1).max(40),
                    text: z.string().trim().min(1).max(200),
                    checked: z.boolean(),
                  }),
                )
                .min(1)
                .max(25),
            }),
            z.object({
              kind: z.literal('reminder'),
              title: z.string().trim().min(1).max(140),
              remindAt: z.string().trim().min(4).max(64),
              notes: z.string().trim().max(500).optional(),
            }),
            z.object({
              kind: z.literal('announcement'),
              title: z.string().trim().min(1).max(140),
              body: z.string().trim().min(1).max(2000),
              priority: z.enum(['normal', 'important']).optional(),
            }),
          ]);

          const richParsed = richCardSchema.safeParse(parsedJson);
          if (!richParsed.success) {
            res.status(400).json({
              error: richParsed.error.issues[0]?.message || 'Invalid attachment card fields.',
            });
            return;
          }

          const card = richParsed.data;
          if (card.kind === 'link') {
            const cleanUrl = safeHttpUrl(card.url);
            if (!cleanUrl) {
              res.status(400).json({ error: 'Link URL must start with http:// or https://.' });
              return;
            }
            const hostname = new URL(cleanUrl).hostname.replace(/^www\./, '');
            validatedRichCardJson = JSON.stringify({
              ...card,
              url: cleanUrl,
              domain: hostname,
            });
            richCardKind = 'link';
          } else if (card.kind === 'gif') {
            const cleanUrl = safeHttpUrl(card.url);
            if (!cleanUrl) {
              res.status(400).json({ error: 'GIF URL must start with http:// or https://.' });
              return;
            }
            validatedRichCardJson = JSON.stringify({
              ...card,
              url: cleanUrl,
            });
            richCardKind = 'gif';
          } else if (card.kind === 'event') {
            let cleanMeetingUrl: string | undefined;
            if (card.meetingUrl) {
              const checked = safeHttpUrl(card.meetingUrl);
              if (!checked) {
                res.status(400).json({
                  error: 'Event meeting URL must start with http:// or https://.',
                });
                return;
              }
              cleanMeetingUrl = checked;
            }
            validatedRichCardJson = JSON.stringify({
              ...card,
              meetingUrl: cleanMeetingUrl,
            });
            richCardKind = 'event';
          } else {
            validatedRichCardJson = JSON.stringify(card);
            richCardKind = card.kind;
          }
        }
        const hasRichCard = Boolean(validatedRichCardJson);

        const effectiveMime = file
          ? attachmentEncrypted && cleanOriginalMime
            ? cleanOriginalMime
            : cleanFileMime
          : null;
        const inferredMessageType = hasContactCard
          ? 'contact'
          : richCardKind
            ? richCardKind
            : hasLocation
              ? 'location'
              : effectiveMime?.startsWith('audio/')
                ? 'audio'
                : effectiveMime?.startsWith('video/')
                  ? 'video'
                  : effectiveMime?.startsWith('image/')
                    ? 'image'
                    : file
                      ? 'document'
                      : 'text';

        if (isEncrypted) {
          if (!ciphertext || !iv) {
            res.status(400).json({ error: 'Encrypted messages must include ciphertext and IV.' });
            return;
          }
          if (ciphertext.length > 16000) {
            res.status(400).json({ error: 'Encrypted message payload exceeds maximum size.' });
            return;
          }
        } else if (!bodyText && !file && !hasLocation && !hasContactCard && !hasRichCard) {
          res.status(400).json({ error: 'Message cannot be empty.' });
          return;
        } else if (bodyText.length > 4000) {
          res.status(400).json({ error: 'Message exceeds maximum length of 4,000 characters.' });
          return;
        }

        const expiresAt =
          conv.disappearingTtlSec && conv.disappearingTtlSec > 0
            ? new Date(Date.now() + conv.disappearingTtlSec * 1000)
            : null;

        const [created] = await db
          .insert(messages)
          .values({
            conversationId: convId,
            senderId: req.authUser!.id,
            body: bodyText,
            messageType: inferredMessageType,
            isEncrypted,
            ciphertext: isEncrypted ? ciphertext : null,
            iv: isEncrypted ? iv : null,
            encryptionAlgorithm: isEncrypted ? 'AES-GCM-256' : null,
            keyVersion: isEncrypted ? keyVersion : null,
            replyToMessageId,
            forwardedFromId,
            locationLat,
            locationLng,
            locationLabel,
            isLiveLocation,
            liveLocationExpiresAt,
            liveLocationStopped: false,
            contactCardJson,
            richCardJson: validatedRichCardJson,
            expiresAt,
            attachmentUrl: file ? `/api/files/${file.filename}` : null,
            attachmentName: file
              ? originalName || file.originalname.slice(0, 180)
              : null,
            attachmentMime: effectiveMime,
            attachmentSize: file ? file.size : null,
            attachmentEncrypted: Boolean(file && attachmentEncrypted),
            attachmentIv: file && attachmentEncrypted ? attachmentIv : null,
          })
          .returning();

        await db
          .update(conversations)
          .set({ updatedAt: new Date() })
          .where(eq(conversations.id, convId));

        await db
          .update(conversationMembers)
          .set({ lastReadMessageId: created.id, lastReadAt: new Date(), draftText: '' })
          .where(
            and(
              eq(conversationMembers.conversationId, convId),
              eq(conversationMembers.userId, req.authUser!.id),
            ),
          );

        const enriched = {
          ...created,
          reactions: [],
          isStarred: false,
          poll: null,
          senderDisplayName: req.authUser!.displayName,
          senderUsername: req.authUser!.username,
          senderAvatarUrl: req.authUser!.avatarUrl,
        };

        const recipientIds = memberIds.filter((id) => id !== req.authUser!.id);
        const blockedSenders =
          recipientIds.length > 0
            ? await db
                .select({ blockerId: blockedUsers.blockerId })
                .from(blockedUsers)
                .where(
                  and(
                    inArray(blockedUsers.blockerId, recipientIds),
                    eq(blockedUsers.blockedId, req.authUser!.id),
                  ),
                )
            : [];
        const blockedByRecipients = new Set(blockedSenders.map((b) => b.blockerId));
        const deliverableRecipients = recipientIds.filter(
          (id) => !blockedByRecipients.has(id),
        );

        realtimeHub.sendToUsers([req.authUser!.id, ...deliverableRecipients], {
          type: 'message:created',
          conversationId: convId,
          message: enriched,
        });

        // Create real notifications for recipients honoring preferences (never leaking plaintext of E2EE messages)
        if (deliverableRecipients.length > 0) {
          const recUsers = await db
            .select({
              id: users.id,
              notifyMessages: users.notifyMessages,
              notifyGroups: users.notifyGroups,
            })
            .from(users)
            .where(inArray(users.id, deliverableRecipients));

          for (const ru of recUsers) {
            const shouldNotify =
              conv.type === 'group' ? ru.notifyGroups : ru.notifyMessages;
            if (!shouldNotify) continue;
            const preview = isEncrypted
              ? file
                ? 'Sent an end-to-end encrypted attachment'
                : 'Sent an end-to-end encrypted message'
              : bodyText
                ? bodyText.slice(0, 90)
                : `Shared ${file?.originalname || 'an attachment'}`;
            const notif = await createNotificationRow({
              userId: ru.id,
              type: 'message',
              title:
                conv.type === 'group'
                  ? `${req.authUser!.displayName} in ${conv.name}`
                  : `New message from ${req.authUser!.displayName}`,
              body: preview,
              conversationId: convId,
            });
            if (notif) {
              realtimeHub.sendToUser(ru.id, {
                type: 'notification:created',
                notification: notif,
              });
            }
          }
        }

        res.status(201).json({ message: enriched });
      } catch (error) {
        console.error('Send message error:', error);
        res.status(500).json({ error: 'Unable to send message.' });
      }
    },
  );

  app.post('/api/messages/:id/stop-live-location', requireAuth, async (req: AuthRequest, res) => {
    try {
      const messageId = Number(req.params['id']);
      if (!Number.isInteger(messageId) || messageId <= 0) {
        res.status(400).json({ error: 'Invalid message ID.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(messages)
        .where(eq(messages.id, messageId))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      if (existing.senderId !== req.authUser!.id) {
        res.status(403).json({ error: 'Only the sender can stop live location sharing.' });
        return;
      }

      if (!existing.isLiveLocation) {
        res.status(400).json({ error: 'This location share is static, not live.' });
        return;
      }

      const [updated] = await db
        .update(messages)
        .set({ liveLocationStopped: true })
        .where(eq(messages.id, messageId))
        .returning();

      const enriched = {
        ...updated,
        senderDisplayName: req.authUser!.displayName,
        senderUsername: req.authUser!.username,
        senderAvatarUrl: req.authUser!.avatarUrl,
      };

      const memberIds = await getConversationMemberIds(updated.conversationId);
      realtimeHub.sendToUsers(memberIds, {
        type: 'message:updated',
        conversationId: updated.conversationId,
        message: enriched,
      });

      res.json({ message: enriched });
    } catch (error) {
      console.error('Stop live location error:', error);
      res.status(500).json({ error: 'Unable to stop live location sharing.' });
    }
  });

  // Toggle interactive shared checklist item in real time
  app.patch('/api/messages/:id/checklist', requireAuth, async (req: AuthRequest, res) => {
    try {
      const messageId = Number(req.params['id']);
      const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
      if (!Number.isInteger(messageId) || !itemId) {
        res.status(400).json({ error: 'Invalid checklist item update.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(messages)
        .where(eq(messages.id, messageId))
        .limit(1);

      if (!existing || !existing.richCardJson) {
        res.status(404).json({ error: 'Checklist message not found.' });
        return;
      }

      const member = await isConversationMember(existing.conversationId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'You are not a member of this conversation.' });
        return;
      }

      let parsedCard: {
        kind?: string;
        title?: string;
        items?: Array<{ id: string; text: string; checked: boolean }>;
      };
      try {
        parsedCard = JSON.parse(existing.richCardJson);
      } catch {
        res.status(400).json({ error: 'Malformed checklist payload.' });
        return;
      }

      if (parsedCard.kind !== 'checklist' || !Array.isArray(parsedCard.items)) {
        res.status(400).json({ error: 'Message is not an interactive checklist.' });
        return;
      }

      let found = false;
      const nextItems = parsedCard.items.map((item) => {
        if (item.id === itemId) {
          found = true;
          return {
            ...item,
            checked:
              typeof req.body?.checked === 'boolean' ? req.body.checked : !item.checked,
          };
        }
        return item;
      });

      if (!found) {
        res.status(404).json({ error: 'Checklist task item not found.' });
        return;
      }

      const nextJson = JSON.stringify({ ...parsedCard, items: nextItems });
      const [updated] = await db
        .update(messages)
        .set({ richCardJson: nextJson })
        .where(eq(messages.id, messageId))
        .returning();

      const sender = updated.senderId ? await getUserById(updated.senderId) : null;
      const enriched = {
        ...updated,
        senderDisplayName: sender?.displayName || 'Member',
        senderUsername: sender?.username || '',
        senderAvatarUrl: sender?.avatarUrl || '',
      };

      const memberIds = await getConversationMemberIds(updated.conversationId);
      realtimeHub.sendToUsers(memberIds, {
        type: 'message:updated',
        conversationId: updated.conversationId,
        message: enriched,
      });

      res.json({ message: enriched });
    } catch (error) {
      console.error('Toggle checklist item error:', error);
      res.status(500).json({ error: 'Unable to update checklist item.' });
    }
  });

  // Scheduled Messages & Reminders
  app.get('/api/conversations/:id/scheduled', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const member = await isConversationMember(convId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const rows = await db
        .select()
        .from(scheduledMessages)
        .where(
          and(
            eq(scheduledMessages.conversationId, convId),
            eq(scheduledMessages.senderId, req.authUser!.id),
            eq(scheduledMessages.status, 'pending'),
          ),
        )
        .orderBy(asc(scheduledMessages.scheduledFor))
        .limit(50);
      res.json({ scheduled: rows });
    } catch (error) {
      console.error('List scheduled messages error:', error);
      res.status(500).json({ error: 'Unable to load scheduled messages.' });
    }
  });

  const scheduleMessageSchema = z.object({
    body: z.string().trim().max(4000).optional(),
    richCardJson: z.string().trim().max(6000).optional(),
    isReminder: z.boolean().optional(),
    scheduledFor: z.string().min(8).max(64),
  });

  app.post('/api/conversations/:id/scheduled', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const member = await isConversationMember(convId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const parsed = scheduleMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid scheduled message.' });
        return;
      }
      const body = (parsed.data.body || '').trim();
      const richCardJson = parsed.data.richCardJson?.trim() || null;
      if (!body && !richCardJson) {
        res.status(400).json({ error: 'Provide message text or a reminder card to schedule.' });
        return;
      }
      const scheduledDate = new Date(parsed.data.scheduledFor);
      if (Number.isNaN(scheduledDate.getTime()) || scheduledDate.getTime() < Date.now() - 5000) {
        res.status(400).json({ error: 'Please pick a valid future date and time.' });
        return;
      }

      const [created] = await db
        .insert(scheduledMessages)
        .values({
          conversationId: convId,
          senderId: req.authUser!.id,
          body,
          richCardJson,
          isReminder: Boolean(parsed.data.isReminder),
          scheduledFor: scheduledDate,
          status: 'pending',
        })
        .returning();

      res.status(201).json({ scheduled: created });
    } catch (error) {
      console.error('Create scheduled message error:', error);
      res.status(500).json({ error: 'Unable to schedule message.' });
    }
  });

  app.delete('/api/scheduled/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid scheduled message ID.' });
        return;
      }
      const [cancelled] = await db
        .update(scheduledMessages)
        .set({ status: 'cancelled' })
        .where(
          and(
            eq(scheduledMessages.id, id),
            eq(scheduledMessages.senderId, req.authUser!.id),
            eq(scheduledMessages.status, 'pending'),
          ),
        )
        .returning();
      if (!cancelled) {
        res.status(404).json({ error: 'Pending scheduled message not found.' });
        return;
      }
      res.json({ ok: true, scheduled: cancelled });
    } catch (error) {
      console.error('Cancel scheduled message error:', error);
      res.status(500).json({ error: 'Unable to cancel scheduled message.' });
    }
  });

  app.post('/api/conversations/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      const messageId = Number(req.body?.messageId);
      if (!Number.isInteger(convId) || !Number.isInteger(messageId) || messageId <= 0) {
        res.status(400).json({ error: 'Invalid read receipt parameters.' });
        return;
      }

      const membership = await isConversationMember(convId, req.authUser!.id);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const now = new Date();
      await db
        .update(conversationMembers)
        .set({ lastReadMessageId: messageId, lastReadAt: now })
        .where(
          and(
            eq(conversationMembers.conversationId, convId),
            eq(conversationMembers.userId, req.authUser!.id),
          ),
        );

      if (req.authUser!.showReadReceipts) {
        const memberIds = await getConversationMemberIds(convId);
        realtimeHub.sendToUsers(memberIds, {
          type: 'message:read',
          conversationId: convId,
          userId: req.authUser!.id,
          lastReadMessageId: messageId,
          lastReadAt: now.toISOString(),
        });
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('Mark read error:', error);
      res.status(500).json({ error: 'Unable to update read receipt.' });
    }
  });

  // Conversation preferences (archive / mute / pin)
  const convPrefSchema = z.object({
    isArchived: z.boolean().optional(),
    isMuted: z.boolean().optional(),
    isPinned: z.boolean().optional(),
  });

  app.patch('/api/conversations/:id/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const parsed = convPrefSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid chat preferences.' });
        return;
      }
      const membership = await isConversationMember(convId, req.authUser!.id);
      if (!membership) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      await db
        .update(conversationMembers)
        .set(parsed.data)
        .where(
          and(
            eq(conversationMembers.conversationId, convId),
            eq(conversationMembers.userId, req.authUser!.id),
          ),
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('Update chat preferences error:', error);
      res.status(500).json({ error: 'Unable to update chat preferences.' });
    }
  });

  // Edit own message (supports plaintext and re-encrypted E2EE payloads)
  app.patch('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const msgId = Number(req.params['id']);
      if (!Number.isInteger(msgId)) {
        res.status(400).json({ error: 'Invalid message ID.' });
        return;
      }
      const [existing] = await db.select().from(messages).where(eq(messages.id, msgId)).limit(1);
      if (!existing || existing.deletedAt) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      if (existing.senderId !== req.authUser!.id) {
        res.status(403).json({ error: 'You can only edit your own messages.' });
        return;
      }

      const isEncrypted = req.body?.isEncrypted === true;
      const bodyText = !isEncrypted && typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      const ciphertext = isEncrypted && typeof req.body?.ciphertext === 'string' ? req.body.ciphertext.trim() : null;
      const iv = isEncrypted && typeof req.body?.iv === 'string' ? req.body.iv.trim() : null;
      const keyVersion = isEncrypted && Number.isInteger(Number(req.body?.keyVersion)) ? Number(req.body.keyVersion) : existing.keyVersion;

      if (isEncrypted && (!ciphertext || !iv)) {
        res.status(400).json({ error: 'Encrypted edit requires ciphertext and IV.' });
        return;
      }
      if (!isEncrypted && (!bodyText || bodyText.length > 4000)) {
        res.status(400).json({ error: 'Edited message must be 1–4,000 characters.' });
        return;
      }

      const [updated] = await db
        .update(messages)
        .set({
          body: isEncrypted ? '' : bodyText,
          isEncrypted,
          ciphertext: isEncrypted ? ciphertext : null,
          iv: isEncrypted ? iv : null,
          keyVersion: isEncrypted ? keyVersion : null,
          editedAt: new Date(),
        })
        .where(eq(messages.id, msgId))
        .returning();

      const memberIds = await getConversationMemberIds(existing.conversationId);
      const enriched = {
        ...updated,
        senderDisplayName: req.authUser!.displayName,
        senderUsername: req.authUser!.username,
        senderAvatarUrl: req.authUser!.avatarUrl,
      };
      realtimeHub.sendToUsers(memberIds, {
        type: 'message:updated',
        conversationId: existing.conversationId,
        message: enriched,
      });

      res.json({ message: enriched });
    } catch (error) {
      console.error('Edit message error:', error);
      res.status(500).json({ error: 'Unable to edit message.' });
    }
  });

  // Delete own message (soft-delete tombstone preserving thread integrity)
  app.delete('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const msgId = Number(req.params['id']);
      if (!Number.isInteger(msgId)) {
        res.status(400).json({ error: 'Invalid message ID.' });
        return;
      }
      const [existing] = await db.select().from(messages).where(eq(messages.id, msgId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      if (existing.senderId !== req.authUser!.id && req.authUser!.role !== 'admin') {
        res.status(403).json({ error: 'You can only delete your own messages.' });
        return;
      }

      const [updated] = await db
        .update(messages)
        .set({
          body: '',
          ciphertext: null,
          iv: null,
          attachmentUrl: null,
          attachmentName: null,
          locationLabel: null,
          deletedAt: new Date(),
        })
        .where(eq(messages.id, msgId))
        .returning();

      const memberIds = await getConversationMemberIds(existing.conversationId);
      realtimeHub.sendToUsers(memberIds, {
        type: 'message:deleted',
        conversationId: existing.conversationId,
        messageId: msgId,
        deletedAt: updated.deletedAt,
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('Delete message error:', error);
      res.status(500).json({ error: 'Unable to delete message.' });
    }
  });

  // =========================================================================
  // AUTHENTICATED FILE & AVATAR SERVING (WITH PATH CONFINEMENT)
  // =========================================================================

  app.get('/api/avatars/:filename', (req, res) => {
    const filename = req.params['filename'] || '';
    if (!isSafeFilename(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(AVATARS_DIR, filename);
    if (!resolved.startsWith(AVATARS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Avatar not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  app.get('/api/files/:filename', async (req, res) => {
    const filename = req.params['filename'] || '';
    if (!isSafeFilename(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }

    // Require Bearer auth header
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';
    const user = token ? await verifyAnyBearerToken(token) : null;
    if (!user || user.status === 'suspended') {
      res.status(401).json({ error: 'Authentication required to access files.' });
      return;
    }

    // Verify user belongs to the conversation containing this attachment
    const expectedUrl = `/api/files/${filename}`;
    const msgRows = await db
      .select({ conversationId: messages.conversationId, attachmentMime: messages.attachmentMime, attachmentName: messages.attachmentName })
      .from(messages)
      .where(eq(messages.attachmentUrl, expectedUrl))
      .limit(1);

    if (msgRows.length === 0) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const member = await isConversationMember(msgRows[0].conversationId, user.id);
    if (!member && user.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to access this file.' });
      return;
    }

    const resolved = path.resolve(ATTACHMENTS_DIR, filename);
    if (!resolved.startsWith(ATTACHMENTS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found on storage.' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (msgRows[0].attachmentMime && !ALLOWED_IMAGE_MIMES.has(msgRows[0].attachmentMime)) {
      const safeName = (msgRows[0].attachmentName || filename).replace(/["\r\n]/g, '');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.sendFile(resolved);
  });

  // =========================================================================
  // NOTIFICATIONS ROUTES
  // =========================================================================

  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, req.authUser!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(50);
      res.json({ notifications: rows });
    } catch (error) {
      console.error('List notifications error:', error);
      res.status(500).json({ error: 'Unable to load notifications.' });
    }
  });

  app.patch('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.authUser!.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark all notifications read error:', error);
      res.status(500).json({ error: 'Unable to update notifications.' });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const notifId = Number(req.params['id']);
      if (!Number.isInteger(notifId)) {
        res.status(400).json({ error: 'Invalid notification ID.' });
        return;
      }
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(
          and(eq(notifications.id, notifId), eq(notifications.userId, req.authUser!.id)),
        );
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark notification read error:', error);
      res.status(500).json({ error: 'Unable to update notification.' });
    }
  });

  // =========================================================================
  // PUBLIC CONTACT & SUPPORT INQUIRY ROUTE
  // =========================================================================

  const contactSchema = z.object({
    name: z.string().trim().min(2, 'Please enter your full name.').max(100),
    email: z.string().email('Please enter a valid email address.').max(160),
    subject: z.string().trim().min(3, 'Please enter a subject.').max(160),
    message: z.string().trim().min(10, 'Please enter at least 10 characters.').max(3000),
    category: z
      .enum(['general', 'support', 'enterprise', 'security', 'bug_report', 'feedback'])
      .default('general'),
  });

  app.post('/api/contact', async (req, res) => {
    try {
      const parsed = contactSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid form submission.' });
        return;
      }

      const [saved] = await db
        .insert(contactInquiries)
        .values(parsed.data)
        .returning();

      res.status(201).json({
        inquiry: { id: saved.id, createdAt: saved.createdAt },
        message: 'Your inquiry has been received by Deep Technologies. Our team will respond shortly.',
      });
    } catch (error) {
      console.error('Contact form error:', error);
      res.status(500).json({ error: 'Unable to submit inquiry right now.' });
    }
  });

  // =========================================================================
  // ADMIN-ONLY ROUTES (SERVER-ENFORCED RBAC)
  // =========================================================================

  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const stats = await getAdminPlatformStats();
      res.json({ stats });
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({ error: 'Unable to load platform statistics.' });
    }
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(200);
      res.json({ users: rows.map((u) => sanitizeUser(u, true)) });
    } catch (error) {
      console.error('Admin list users error:', error);
      res.status(500).json({ error: 'Unable to load users.' });
    }
  });

  const adminUserUpdateSchema = z.object({
    role: z.enum(['user', 'admin']).optional(),
    status: z.enum(['active', 'suspended']).optional(),
    emailVerified: z.boolean().optional(),
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params['id']);
      if (!Number.isInteger(targetId)) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      if (targetId === req.authUser!.id && (req.body?.status === 'suspended' || req.body?.role === 'user')) {
        res.status(400).json({ error: 'You cannot suspend or demote your own admin account.' });
        return;
      }

      const parsed = adminUserUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid account moderation parameters.' });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(users.id, targetId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      await recordAdminAuditLog({
        adminUserId: req.authUser!.id,
        action: 'user.update',
        targetType: 'user',
        targetId: targetId,
        details: JSON.stringify(parsed.data),
        ipHint: String(req.ip || ''),
      });

      res.json({ user: sanitizeUser(updated, true) });
    } catch (error) {
      console.error('Admin update user error:', error);
      res.status(500).json({ error: 'Unable to update user account.' });
    }
  });

  app.get('/api/admin/reports', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(reports)
        .orderBy(desc(reports.createdAt))
        .limit(100);

      const userIds = Array.from(
        new Set(
          rows
            .flatMap((r) => [r.reporterId, r.reportedUserId, r.reviewedById])
            .filter((id): id is number => typeof id === 'number'),
        ),
      );

      const userRows =
        userIds.length > 0
          ? await db.select().from(users).where(inArray(users.id, userIds))
          : [];
      const userMap = new Map(userRows.map((u) => [u.id, sanitizeUser(u, false)]));

      res.json({
        reports: rows.map((r) => ({
          ...r,
          reporter: r.reporterId ? userMap.get(r.reporterId) ?? null : null,
          reportedUser: r.reportedUserId ? userMap.get(r.reportedUserId) ?? null : null,
          reviewedBy: r.reviewedById ? userMap.get(r.reviewedById) ?? null : null,
        })),
      });
    } catch (error) {
      console.error('Admin list reports error:', error);
      res.status(500).json({ error: 'Unable to load reports.' });
    }
  });

  const adminReportSchema = z.object({
    status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']),
    resolutionNotes: z.string().trim().max(1000).optional(),
  });

  app.patch('/api/admin/reports/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const reportId = Number(req.params['id']);
      if (!Number.isInteger(reportId)) {
        res.status(400).json({ error: 'Invalid report ID.' });
        return;
      }

      const parsed = adminReportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid report moderation update.' });
        return;
      }

      const [updated] = await db
        .update(reports)
        .set({
          status: parsed.data.status,
          resolutionNotes: parsed.data.resolutionNotes ?? '',
          reviewedById: req.authUser!.id,
          updatedAt: new Date(),
        })
        .where(eq(reports.id, reportId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }

      await recordAdminAuditLog({
        adminUserId: req.authUser!.id,
        action: `report.${parsed.data.status}`,
        targetType: 'report',
        targetId: reportId,
        details: parsed.data.resolutionNotes || `Status changed to ${parsed.data.status}`,
        ipHint: String(req.ip || ''),
      });

      res.json({ report: updated });
    } catch (error) {
      console.error('Admin update report error:', error);
      res.status(500).json({ error: 'Unable to update report.' });
    }
  });

  app.get('/api/admin/inquiries', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(contactInquiries)
        .orderBy(desc(contactInquiries.createdAt))
        .limit(100);
      res.json({ inquiries: rows });
    } catch (error) {
      console.error('Admin list inquiries error:', error);
      res.status(500).json({ error: 'Unable to load inquiries.' });
    }
  });

  app.patch('/api/admin/inquiries/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      const status = req.body?.status;
      if (!Number.isInteger(id) || !['new', 'responded', 'closed'].includes(status)) {
        res.status(400).json({ error: 'Invalid inquiry status.' });
        return;
      }
      const [updated] = await db
        .update(contactInquiries)
        .set({ status })
        .where(eq(contactInquiries.id, id))
        .returning();
      await recordAdminAuditLog({
        adminUserId: req.authUser!.id,
        action: `inquiry.${status}`,
        targetType: 'contact_inquiry',
        targetId: id,
        details: `Inquiry #${id} marked ${status}`,
        ipHint: String(req.ip || ''),
      });
      res.json({ inquiry: updated });
    } catch (error) {
      console.error('Admin update inquiry error:', error);
      res.status(500).json({ error: 'Unable to update inquiry.' });
    }
  });

  app.get('/api/admin/audit-logs', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select({
          log: adminAuditLogs,
          displayName: users.displayName,
          username: users.username,
          email: users.email,
        })
        .from(adminAuditLogs)
        .leftJoin(users, eq(adminAuditLogs.adminUserId, users.id))
        .orderBy(desc(adminAuditLogs.createdAt))
        .limit(100);
      res.json({
        logs: rows.map((r) => ({
          ...r.log,
          admin: r.log.adminUserId
            ? {
                id: r.log.adminUserId,
                displayName: r.displayName || 'Admin',
                username: r.username || 'admin',
                email: r.email || '',
              }
            : null,
        })),
      });
    } catch (error) {
      console.error('Admin audit logs error:', error);
      res.status(500).json({ error: 'Unable to load audit logs.' });
    }
  });

  app.get('/api/admin/analytics', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const [
        userGrowth,
        msg7dRow,
        callsRow,
        posts7dRow,
        likesRow,
        commentsRow,
        channelsRow,
        communitiesRow,
        storageRow,
      ] = await Promise.all([
        db
          .select({
            newUsers24h: sql<number>`count(*) filter (where ${users.createdAt} > now() - interval '24 hours')::int`,
            newUsers7d: sql<number>`count(*) filter (where ${users.createdAt} > now() - interval '7 days')::int`,
            newUsers30d: sql<number>`count(*) filter (where ${users.createdAt} > now() - interval '30 days')::int`,
            activeUsers24h: sql<number>`count(*) filter (where ${users.lastSeenAt} > now() - interval '24 hours')::int`,
          })
          .from(users),
        db
          .select({
            messages7d: sql<number>`count(*) filter (where ${messages.createdAt} > now() - interval '7 days')::int`,
          })
          .from(messages),
        db
          .select({
            callsTotal: sql<number>`count(*)::int`,
            calls7d: sql<number>`count(*) filter (where ${calls.startedAt} > now() - interval '7 days')::int`,
          })
          .from(calls),
        db
          .select({
            posts7d: sql<number>`count(*) filter (where ${posts.createdAt} > now() - interval '7 days')::int`,
          })
          .from(posts),
        db.select({ likesTotal: sql<number>`count(*)::int` }).from(likes),
        db.select({ commentsTotal: sql<number>`count(*)::int` }).from(comments),
        db.select({ channelsTotal: sql<number>`count(*)::int` }).from(channels),
        db.select({ communitiesTotal: sql<number>`count(*)::int` }).from(communities),
        db
          .select({
            storageBytes: sql<number>`coalesce(sum(${messages.attachmentSize}), 0)::bigint`,
            storageFiles: sql<number>`count(*) filter (where ${messages.attachmentUrl} is not null)::int`,
          })
          .from(messages),
      ]);

      res.json({
        analytics: {
          newUsers24h: userGrowth[0]?.newUsers24h ?? 0,
          newUsers7d: userGrowth[0]?.newUsers7d ?? 0,
          newUsers30d: userGrowth[0]?.newUsers30d ?? 0,
          activeUsers24h: userGrowth[0]?.activeUsers24h ?? 0,
          messages7d: msg7dRow[0]?.messages7d ?? 0,
          callsTotal: callsRow[0]?.callsTotal ?? 0,
          calls7d: callsRow[0]?.calls7d ?? 0,
          posts7d: posts7dRow[0]?.posts7d ?? 0,
          likesTotal: likesRow[0]?.likesTotal ?? 0,
          commentsTotal: commentsRow[0]?.commentsTotal ?? 0,
          channelsTotal: channelsRow[0]?.channelsTotal ?? 0,
          communitiesTotal: communitiesRow[0]?.communitiesTotal ?? 0,
          storageBytes: Number(storageRow[0]?.storageBytes ?? 0),
          storageFiles: storageRow[0]?.storageFiles ?? 0,
          uptimeSec: Math.round(process.uptime()),
          memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
          dbStatus: 'healthy',
        },
      });
    } catch (error) {
      console.error('Admin analytics error:', error);
      res.status(500).json({ error: 'Unable to load platform analytics.' });
    }
  });

  app.get('/api/admin/comments', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select({
          comment: comments,
          displayName: users.displayName,
          username: users.username,
          avatarUrl: users.avatarUrl,
        })
        .from(comments)
        .leftJoin(users, eq(comments.userId, users.id))
        .orderBy(desc(comments.createdAt))
        .limit(80);
      res.json({
        comments: rows.map((r) => ({
          id: r.comment.id,
          postId: r.comment.postId,
          reelId: r.comment.reelId,
          body: r.comment.body,
          createdAt: r.comment.createdAt,
          author: {
            id: r.comment.userId,
            displayName: r.displayName || 'Member',
            username: r.username || 'member',
            avatarUrl: r.avatarUrl || '',
          },
        })),
      });
    } catch (error) {
      console.error('Admin comments error:', error);
      res.status(500).json({ error: 'Unable to load comments.' });
    }
  });

  app.delete('/api/admin/comments/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const commentId = Number(req.params['id']);
      if (!Number.isInteger(commentId)) {
        res.status(400).json({ error: 'Invalid comment ID.' });
        return;
      }
      await db.delete(comments).where(eq(comments.id, commentId));
      await recordAdminAuditLog({
        adminUserId: req.authUser!.id,
        action: 'comment.delete',
        targetType: 'comment',
        targetId: commentId,
        details: `Deleted comment #${commentId}`,
        ipHint: String(req.ip || ''),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete comment error:', error);
      res.status(500).json({ error: 'Unable to delete comment.' });
    }
  });

  app.get('/api/admin/sessions', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select({
          session: userSessions,
          displayName: users.displayName,
          username: users.username,
          email: users.email,
        })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .where(isNull(userSessions.revokedAt))
        .orderBy(desc(userSessions.lastActiveAt))
        .limit(80);
      res.json({
        sessions: rows.map((r) => ({
          id: r.session.id,
          userId: r.session.userId,
          deviceLabel: r.session.deviceLabel,
          browserName: r.session.browserName,
          osName: r.session.osName,
          ipHint: r.session.ipHint,
          lastActiveAt: r.session.lastActiveAt,
          createdAt: r.session.createdAt,
          user: {
            id: r.session.userId,
            displayName: r.displayName,
            username: r.username,
            email: r.email,
          },
        })),
      });
    } catch (error) {
      console.error('Admin sessions error:', error);
      res.status(500).json({ error: 'Unable to load active sessions.' });
    }
  });

  app.delete('/api/admin/sessions/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params['id']);
      if (!Number.isInteger(sessionId)) {
        res.status(400).json({ error: 'Invalid session ID.' });
        return;
      }
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(eq(userSessions.id, sessionId));
      await recordAdminAuditLog({
        adminUserId: req.authUser!.id,
        action: 'session.revoke',
        targetType: 'user_session',
        targetId: sessionId,
        details: `Revoked active session #${sessionId}`,
        ipHint: String(req.ip || ''),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin revoke session error:', error);
      res.status(500).json({ error: 'Unable to revoke session.' });
    }
  });

  // Mount Social Feed, Stories, Deep Reels, Discover, Calls & Admin Moderation routes
  registerSocialAndCallRoutes(app);

  // Mount Gemini AI Studio, Grounding, Research, Embeddings, Decisions, Media & Genie 4 routes
  registerAiStudioRoutes(app);

  // Mount Google Maps Platform Places API (New) & Routes API server proxy routes
  registerMapsRoutes(app);

  // Mount WhatsApp Classic & Modern features (Reactions, Starred, Polls, Channels, Communities, 2FA, Sessions, Storage, AI Messaging Assist)
  registerWhatsAppRoutes(app);

  // Mount Deep Ecosystem routes (Deep AI Quotas, Deep Translate, Deep Memory, Deep Universe, Deep Circle, Deep Live, Deep Creator, Deep ID, Deep Security)
  registerEcosystemRoutes(app);

  // Mount Spotify Music Browser, Song Search & Embed Resolver routes
  registerMusicRoutes(app);

  // Mount Deep Connect Web Link (QR Device Linking) routes
  registerWebLinkRoutes(app);

  // Lightweight background worker to deliver due Scheduled Messages & Reminders
  const deliverDueScheduledMessages = async () => {
    try {
      const now = new Date();
      const dueRows = await db
        .select()
        .from(scheduledMessages)
        .where(
          and(
            eq(scheduledMessages.status, 'pending'),
            lte(scheduledMessages.scheduledFor, now),
          ),
        )
        .limit(20);

      for (const item of dueRows) {
        const [claimed] = await db
          .update(scheduledMessages)
          .set({ status: 'sent', sentAt: now })
          .where(
            and(
              eq(scheduledMessages.id, item.id),
              eq(scheduledMessages.status, 'pending'),
            ),
          )
          .returning();
        if (!claimed) continue;

        const sender = await getUserById(item.senderId);
        if (!sender || sender.status !== 'active') continue;

        const memberIds = await getConversationMemberIds(item.conversationId);
        if (!memberIds.includes(item.senderId)) continue;

        const [created] = await db
          .insert(messages)
          .values({
            conversationId: item.conversationId,
            senderId: item.senderId,
            body: item.body,
            messageType: item.isReminder ? 'reminder' : 'text',
            richCardJson: item.richCardJson,
          })
          .returning();

        await db
          .update(conversations)
          .set({ updatedAt: now })
          .where(eq(conversations.id, item.conversationId));

        const enriched = {
          ...created,
          reactions: [],
          isStarred: false,
          poll: null,
          senderDisplayName: sender.displayName,
          senderUsername: sender.username,
          senderAvatarUrl: sender.avatarUrl,
        };

        realtimeHub.sendToUsers(memberIds, {
          type: 'message:created',
          conversationId: item.conversationId,
          message: enriched,
        });

        if (item.isReminder) {
          for (const uid of memberIds) {
            const notif = await createNotificationRow({
              userId: uid,
              type: 'reminder',
              title: 'Scheduled Reminder',
              body: item.body || 'Reminder triggered in Deep Connect chat.',
              conversationId: item.conversationId,
            });
            if (notif) {
              realtimeHub.sendToUser(uid, {
                type: 'notification:created',
                notification: notif,
              });
            }
          }
        }
      }
    } catch (err) {
      console.error('Scheduled message worker error:', err);
    }
  };
  setInterval(() => {
    void deliverDueScheduledMessages();
  }, 15_000);

  // =========================================================================
  // VITE / STATIC SPA HANDLER + HTTP/WS SERVER
  // =========================================================================

  const httpServer = http.createServer(app);
  realtimeHub.attach(httpServer);

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      realtimeHub.handleUpgrade(request, socket, head);
    } else if (pathname === '/ws/live-voice') {
      geminiLiveBridge.handleUpgrade(request, socket, head, 'voice');
    } else if (pathname === '/ws/live-translate') {
      geminiLiveBridge.handleUpgrade(request, socket, head, 'translate');
    } else if (pathname === '/ws/live-transcribe') {
      geminiLiveBridge.handleUpgrade(request, socket, head, 'transcribe');
    } else {
      socket.destroy();
    }
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Deep Connect server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Deep Connect server:', err);
  process.exit(1);
});
