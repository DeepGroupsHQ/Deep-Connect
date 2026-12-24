import crypto from 'crypto';
import type { Express, Request } from 'express';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { qrLinkSessions, userSessions } from '../db/schema.ts';
import { getUserById, sanitizeUser } from '../db/queries.ts';
import { hashOneTimeToken, signSessionToken } from '../lib/auth-crypto.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

const QR_PREFIX = 'dclink:v1:';
const QR_TTL_MS = 90 * 1000; // 90 seconds short expiry

// Lightweight in-memory sliding-window rate limiter per IP / user
const rateWindows = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = rateWindows.get(key) ?? [];
  const valid = existing.filter((t) => now - t < windowMs);
  if (valid.length >= maxRequests) {
    rateWindows.set(key, valid);
    return false;
  }
  valid.push(now);
  rateWindows.set(key, valid);
  return true;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 48);
  }
  return String(req.ip || req.socket.remoteAddress || 'local').slice(0, 48);
}

function parseUserAgentInfo(uaRaw: string): {
  browserName: string;
  osName: string;
  deviceLabel: string;
} {
  const ua = uaRaw || '';
  let browserName = 'Web Browser';
  if (/Edg\//i.test(ua)) browserName = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(ua)) browserName = 'Opera';
  else if (/Firefox\//i.test(ua)) browserName = 'Firefox';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browserName = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browserName = 'Safari';
  else if (/curl/i.test(ua)) browserName = 'Deep Connect Client';

  let osName = 'Desktop';
  if (/iPhone|iPad|iPod/i.test(ua)) osName = 'iOS';
  else if (/Android/i.test(ua)) osName = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) osName = 'macOS';
  else if (/Windows/i.test(ua)) osName = 'Windows';
  else if (/CrOS/i.test(ua)) osName = 'ChromeOS';
  else if (/Linux/i.test(ua)) osName = 'Linux';

  return {
    browserName,
    osName,
    deviceLabel: `${browserName} on ${osName}`,
  };
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const statusSchema = z.object({
  sessionId: z.number().int().positive(),
  pollSecret: z.string().min(20).max(200),
});

const scanSchema = z.object({
  qrPayload: z.string().trim().min(24).max(260),
});

const confirmSchema = z.object({
  sessionId: z.number().int().positive(),
  approve: z.boolean(),
  customDeviceLabel: z.string().trim().min(2).max(80).optional(),
});

export function registerWebLinkRoutes(app: Express) {
  /**
   * 1. Browser creates a new short-lived QR linking challenge.
   *    QR contains ONLY an opaque random nonce (`dclink:v1:<nonce>`), NEVER credentials or tokens.
   */
  app.post('/api/web-link/create', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`weblink:create:${ip}`, 25, 60_000)) {
        res.status(429).json({ error: 'Too many QR requests. Please wait a moment and try again.' });
        return;
      }

      const qrToken = crypto.randomBytes(32).toString('base64url');
      const pollSecret = crypto.randomBytes(32).toString('base64url');
      const qrTokenHash = hashOneTimeToken(qrToken);
      const pollSecretHash = hashOneTimeToken(pollSecret);

      const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 220);
      const { browserName, osName, deviceLabel } = parseUserAgentInfo(ua);
      const expiresAt = new Date(Date.now() + QR_TTL_MS);

      const [created] = await db
        .insert(qrLinkSessions)
        .values({
          qrTokenHash,
          pollSecretHash,
          status: 'pending',
          deviceLabel,
          browserName,
          osName,
          userAgent: ua,
          ipHint: ip,
          expiresAt,
        })
        .returning();

      res.status(201).json({
        sessionId: created.id,
        qrPayload: `${QR_PREFIX}${qrToken}`,
        pollSecret,
        status: created.status,
        deviceLabel: created.deviceLabel,
        browserName: created.browserName,
        osName: created.osName,
        expiresAt: created.expiresAt.toISOString(),
        ttlSeconds: Math.round(QR_TTL_MS / 1000),
      });
    } catch (error) {
      console.error('Create QR web link error:', error);
      res.status(500).json({ error: 'Unable to generate QR login session.' });
    }
  });

  /**
   * 2. Browser polls linking status using its private pollSecret.
   *    Once mobile confirms, this endpoint atomically consumes the challenge ONCE
   *    and mints a server-signed session token bound to the new user_sessions row.
   */
  app.post('/api/web-link/status', async (req, res) => {
    try {
      const ip = getClientIp(req);
      if (!checkRateLimit(`weblink:status:${ip}`, 150, 60_000)) {
        res.status(429).json({ error: 'Polling too fast. Slowing down.' });
        return;
      }

      const parsed = statusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid QR session check payload.' });
        return;
      }

      const [row] = await db
        .select()
        .from(qrLinkSessions)
        .where(eq(qrLinkSessions.id, parsed.data.sessionId))
        .limit(1);

      if (!row) {
        res.status(404).json({ error: 'QR session not found.' });
        return;
      }

      const providedHash = hashOneTimeToken(parsed.data.pollSecret);
      if (!constantTimeHexEqual(row.pollSecretHash, providedHash)) {
        res.status(403).json({ error: 'Invalid session poll credentials.' });
        return;
      }

      const now = new Date();
      if (
        (row.status === 'pending' || row.status === 'scanned') &&
        row.expiresAt.getTime() <= now.getTime()
      ) {
        await db
          .update(qrLinkSessions)
          .set({ status: 'expired' })
          .where(eq(qrLinkSessions.id, row.id));
        res.json({ status: 'expired', expiresAt: row.expiresAt.toISOString() });
        return;
      }

      if (row.status === 'approved' && row.approvedUserId && row.linkedSessionId) {
        // Strict atomic one-time claim — prevents replay attacks
        const [claimed] = await db
          .update(qrLinkSessions)
          .set({ status: 'consumed', consumedAt: now })
          .where(
            and(
              eq(qrLinkSessions.id, row.id),
              eq(qrLinkSessions.status, 'approved'),
            ),
          )
          .returning();

        if (!claimed) {
          res.status(409).json({
            status: 'consumed',
            error: 'This QR login session has already been claimed.',
          });
          return;
        }

        const user = await getUserById(row.approvedUserId);
        if (!user || user.status !== 'active') {
          res.status(403).json({ status: 'rejected', error: 'Account is unavailable.' });
          return;
        }

        const sessionToken = signSessionToken(
          user.uid,
          user.email,
          row.linkedSessionId ?? undefined,
        );
        res.json({
          status: 'linked',
          sessionToken,
          linkedSessionId: row.linkedSessionId,
          user: sanitizeUser(user, true),
        });
        return;
      }

      res.json({
        status: row.status,
        expiresAt: row.expiresAt.toISOString(),
      });
    } catch (error) {
      console.error('Poll QR web link status error:', error);
      res.status(500).json({ error: 'Unable to check QR session status.' });
    }
  });

  /**
   * 3. Authenticated mobile/primary device scans the QR code and inspects requesting device info.
   */
  app.post('/api/web-link/scan', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      if (!checkRateLimit(`weblink:scan:${userId}`, 30, 60_000)) {
        res.status(429).json({ error: 'Too many scan attempts. Please wait a minute.' });
        return;
      }

      const parsed = scanSchema.safeParse(req.body);
      if (!parsed.success || !parsed.data.qrPayload.startsWith(QR_PREFIX)) {
        res.status(400).json({ error: 'Unrecognized Deep Connect QR code.' });
        return;
      }

      const rawToken = parsed.data.qrPayload.slice(QR_PREFIX.length).trim();
      if (rawToken.length < 20) {
        res.status(400).json({ error: 'Invalid Deep Connect QR token.' });
        return;
      }

      const tokenHash = hashOneTimeToken(rawToken);
      const [row] = await db
        .select()
        .from(qrLinkSessions)
        .where(eq(qrLinkSessions.qrTokenHash, tokenHash))
        .limit(1);

      if (!row) {
        res.status(404).json({ error: 'QR code not found or already invalidated.' });
        return;
      }

      if (row.expiresAt.getTime() <= Date.now()) {
        await db
          .update(qrLinkSessions)
          .set({ status: 'expired' })
          .where(eq(qrLinkSessions.id, row.id));
        res.status(410).json({ error: 'This QR code has expired. Refresh the QR code on web.' });
        return;
      }

      if (row.status === 'consumed' || row.status === 'approved' || row.status === 'rejected') {
        res.status(410).json({ error: 'This QR code has already been used. Refresh to generate a new one.' });
        return;
      }

      if (row.status === 'scanned' && row.scannedByUserId && row.scannedByUserId !== userId) {
        res.status(409).json({ error: 'This QR code is currently being scanned by another device.' });
        return;
      }

      const [updated] = await db
        .update(qrLinkSessions)
        .set({ status: 'scanned', scannedByUserId: userId })
        .where(eq(qrLinkSessions.id, row.id))
        .returning();

      res.json({
        sessionId: updated.id,
        deviceLabel: updated.deviceLabel,
        browserName: updated.browserName,
        osName: updated.osName,
        ipHint: updated.ipHint,
        expiresAt: updated.expiresAt.toISOString(),
      });
    } catch (error) {
      console.error('Scan QR web link error:', error);
      res.status(500).json({ error: 'Unable to validate QR code.' });
    }
  });

  /**
   * 4. Authenticated primary device explicitly approves or rejects the scanned web browser.
   */
  app.post('/api/web-link/confirm', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const parsed = confirmSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid device confirmation payload.' });
        return;
      }

      const [row] = await db
        .select()
        .from(qrLinkSessions)
        .where(eq(qrLinkSessions.id, parsed.data.sessionId))
        .limit(1);

      if (!row || row.scannedByUserId !== userId) {
        res.status(404).json({ error: 'Scanned QR request not found for your account.' });
        return;
      }

      if (row.status !== 'scanned') {
        res.status(409).json({ error: 'This QR request is no longer awaiting confirmation.' });
        return;
      }

      if (row.expiresAt.getTime() <= Date.now()) {
        await db
          .update(qrLinkSessions)
          .set({ status: 'expired' })
          .where(eq(qrLinkSessions.id, row.id));
        res.status(410).json({ error: 'This QR code expired before confirmation. Please scan a new one.' });
        return;
      }

      if (!parsed.data.approve) {
        await db
          .update(qrLinkSessions)
          .set({ status: 'rejected' })
          .where(eq(qrLinkSessions.id, row.id));
        res.json({ ok: true, status: 'rejected' });
        return;
      }

      const finalLabel = parsed.data.customDeviceLabel?.trim() || row.deviceLabel;
      const [createdSession] = await db
        .insert(userSessions)
        .values({
          userId,
          deviceLabel: finalLabel,
          browserName: row.browserName,
          osName: row.osName,
          isQrLinked: true,
          userAgent: row.userAgent,
          ipHint: row.ipHint,
          lastActiveAt: new Date(),
        })
        .returning();

      await db
        .update(qrLinkSessions)
        .set({
          status: 'approved',
          approvedUserId: userId,
          linkedSessionId: createdSession.id,
          deviceLabel: finalLabel,
        })
        .where(eq(qrLinkSessions.id, row.id));

      res.json({
        ok: true,
        status: 'approved',
        session: createdSession,
      });
    } catch (error) {
      console.error('Confirm QR web link error:', error);
      res.status(500).json({ error: 'Unable to confirm device link.' });
    }
  });
}
