import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express } from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  channelMembers,
  channelPollOptions,
  channelPolls,
  channelPollVotes,
  channelPostComments,
  channelPostReactions,
  channelPosts,
  channels,
  communities,
  communityAnnouncements,
  communityGroups,
  communityJoinRequests,
  communityMembers,
  conversationMembers,
  conversations,
  messageReactions,
  messages,
  pollOptions,
  polls,
  pollVotes,
  starredMessages,
  users,
  userSessions,
} from '../db/schema.ts';
import {
  createNotificationRow,
  getConversationMemberIds,
  getConversationMessages,
  getUserById,
  isConversationMember,
  sanitizeUser,
} from '../db/queries.ts';
import { hashPassword, verifyPassword } from '../lib/auth-crypto.ts';
import { AiQuotaError, enforceAiQuota, recordAiUsage } from '../lib/aiQuota.ts';
import { requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { realtimeHub } from '../realtime/hub.ts';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const CHANNEL_MEDIA_DIR = path.resolve(UPLOADS_DIR, 'channels');
const AVATARS_DIR = path.resolve(UPLOADS_DIR, 'avatars');
fs.mkdirSync(CHANNEL_MEDIA_DIR, { recursive: true });
fs.mkdirSync(AVATARS_DIR, { recursive: true });

const ALLOWED_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/x-m4a',
]);

const ALLOWED_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const MIME_EXT: Record<string, string> = {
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
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/x-m4a': '.m4a',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
};

const channelMediaUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, CHANNEL_MEDIA_DIR),
    filename: (_req, file, cb) => {
      const clean = file.mimetype.split(';')[0].trim();
      const ext = MIME_EXT[clean] || '.bin';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const clean = file.mimetype.split(';')[0].trim();
    if (
      !ALLOWED_MEDIA_MIMES.has(clean) &&
      !ALLOWED_AUDIO_MIMES.has(clean) &&
      !ALLOWED_DOCUMENT_MIMES.has(clean)
    ) {
      cb(
        new Error(
          'Allowed formats: JPG, PNG, WebP, GIF, MP4, WebM, MOV, MP3/WAV/OGG/M4A voice audio, and PDF/Office/TXT/CSV documents.',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

const groupAvatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, AVATARS_DIR),
    filename: (_req, file, cb) => {
      const ext = MIME_EXT[file.mimetype] || '.png';
      cb(null, `grp_${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype)) {
      cb(new Error('Only JPG, PNG, WebP, or GIF images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const audioTranscribeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const clean = file.mimetype.split(';')[0].trim();
    if (!ALLOWED_AUDIO_MIMES.has(clean)) {
      cb(new Error('Unsupported audio format for transcription.'));
      return;
    }
    cb(null, true);
  },
});

let _audioAiClient: GoogleGenAI | null = null;
function getAudioAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'] || '';
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in environment secrets to enable Deep Connect AI.',
    );
  }
  if (!_audioAiClient) {
    _audioAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _audioAiClient;
}

const subtitleMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const clean = file.mimetype.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIMES.has(clean) && !ALLOWED_MEDIA_MIMES.has(clean)) {
      cb(new Error('Unsupported audio or video format for subtitle generation.'));
      return;
    }
    cb(null, true);
  },
});

let _defaultAiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'] || '';
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in environment secrets to enable Deep Connect AI.',
    );
  }
  if (!_defaultAiClient) {
    _defaultAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _defaultAiClient;
}

function isSafeFilename(name: string): boolean {
  return /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(name);
}

export function registerWhatsAppRoutes(app: Express) {
  // =========================================================================
  // 1. MESSAGE REACTIONS (REALTIME)
  // =========================================================================

  app.post('/api/messages/:id/reactions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const messageId = Number(req.params['id']);
      const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
      if (!Number.isInteger(messageId) || !emoji || emoji.length > 16) {
        res.status(400).json({ error: 'Invalid message ID or reaction emoji.' });
        return;
      }

      const [msg] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
      if (!msg || msg.deletedAt) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      const member = await isConversationMember(msg.conversationId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const existing = await db
        .select()
        .from(messageReactions)
        .where(
          and(
            eq(messageReactions.messageId, messageId),
            eq(messageReactions.userId, req.authUser!.id),
          ),
        )
        .limit(1);

      if (existing.length > 0 && existing[0].emoji === emoji) {
        await db.delete(messageReactions).where(eq(messageReactions.id, existing[0].id));
      } else if (existing.length > 0) {
        await db
          .update(messageReactions)
          .set({ emoji })
          .where(eq(messageReactions.id, existing[0].id));
      } else {
        await db.insert(messageReactions).values({
          messageId,
          userId: req.authUser!.id,
          emoji,
        });
      }

      const allReactions = await db
        .select()
        .from(messageReactions)
        .where(eq(messageReactions.messageId, messageId));

      const grouped = new Map<string, number[]>();
      for (const r of allReactions) {
        const list = grouped.get(r.emoji) || [];
        list.push(r.userId);
        grouped.set(r.emoji, list);
      }

      const summaryForSender = Array.from(grouped.entries()).map(([em, uids]) => ({
        emoji: em,
        count: uids.length,
        reactedByMe: uids.includes(req.authUser!.id),
      }));

      const memberIds = await getConversationMemberIds(msg.conversationId);
      for (const uid of memberIds) {
        realtimeHub.sendToUser(uid, {
          type: 'message:reaction',
          conversationId: msg.conversationId,
          messageId,
          reactions: Array.from(grouped.entries()).map(([em, uids]) => ({
            emoji: em,
            count: uids.length,
            reactedByMe: uids.includes(uid),
          })),
        });
      }

      res.json({ reactions: summaryForSender });
    } catch (error) {
      console.error('React to message error:', error);
      res.status(500).json({ error: 'Unable to update reaction.' });
    }
  });

  // =========================================================================
  // 2. STARRED MESSAGES
  // =========================================================================

  app.get('/api/messages/starred', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          starredAt: starredMessages.createdAt,
          message: messages,
          senderDisplayName: users.displayName,
          senderUsername: users.username,
          senderAvatarUrl: users.avatarUrl,
          convName: conversations.name,
          convType: conversations.type,
        })
        .from(starredMessages)
        .innerJoin(messages, eq(starredMessages.messageId, messages.id))
        .innerJoin(conversations, eq(messages.conversationId, conversations.id))
        .leftJoin(users, eq(messages.senderId, users.id))
        .where(eq(starredMessages.userId, req.authUser!.id))
        .orderBy(desc(starredMessages.createdAt))
        .limit(100);

      res.json({
        starred: rows
          .filter((r) => !r.message.deletedAt)
          .map((r) => ({
            ...r.message,
            isStarred: true,
            starredAt: r.starredAt,
            conversationName: r.convName || (r.convType === 'direct' ? 'Direct Chat' : 'Group'),
            senderDisplayName: r.senderDisplayName,
            senderUsername: r.senderUsername,
            senderAvatarUrl: r.senderAvatarUrl,
          })),
      });
    } catch (error) {
      console.error('List starred messages error:', error);
      res.status(500).json({ error: 'Unable to load starred messages.' });
    }
  });

  app.post('/api/messages/:id/star', requireAuth, async (req: AuthRequest, res) => {
    try {
      const messageId = Number(req.params['id']);
      if (!Number.isInteger(messageId)) {
        res.status(400).json({ error: 'Invalid message ID.' });
        return;
      }
      const [msg] = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
      if (!msg || msg.deletedAt) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      const member = await isConversationMember(msg.conversationId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const existing = await db
        .select()
        .from(starredMessages)
        .where(
          and(
            eq(starredMessages.userId, req.authUser!.id),
            eq(starredMessages.messageId, messageId),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        await db.delete(starredMessages).where(eq(starredMessages.id, existing[0].id));
        res.json({ isStarred: false });
      } else {
        await db.insert(starredMessages).values({
          userId: req.authUser!.id,
          messageId,
        });
        res.json({ isStarred: true });
      }
    } catch (error) {
      console.error('Toggle star error:', error);
      res.status(500).json({ error: 'Unable to star message.' });
    }
  });

  // =========================================================================
  // 3. CONVERSATION SETTINGS (DISAPPEARING, PINNED MSG, WALLPAPER, GROUP AVATAR, ADMIN ROLES, LOCK, DRAFT, EXPORT, MEDIA GALLERY)
  // =========================================================================

  const convSettingsSchema = z.object({
    disappearingTtlSec: z.number().int().min(0).max(7776000).nullable().optional(),
    pinnedMessageId: z.number().int().positive().nullable().optional(),
    wallpaper: z.string().trim().max(40).optional(),
  });

  app.patch('/api/conversations/:id/settings', requireAuth, async (req: AuthRequest, res) => {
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
      const parsed = convSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid conversation settings.' });
        return;
      }

      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (parsed.data.disappearingTtlSec !== undefined) {
        updates['disappearingTtlSec'] =
          parsed.data.disappearingTtlSec && parsed.data.disappearingTtlSec > 0
            ? parsed.data.disappearingTtlSec
            : null;
      }
      if (parsed.data.pinnedMessageId !== undefined) {
        if (parsed.data.pinnedMessageId !== null) {
          const [msg] = await db
            .select({ id: messages.id })
            .from(messages)
            .where(
              and(
                eq(messages.id, parsed.data.pinnedMessageId),
                eq(messages.conversationId, convId),
              ),
            )
            .limit(1);
          if (!msg) {
            res.status(404).json({ error: 'Pinned message not found in this chat.' });
            return;
          }
        }
        updates['pinnedMessageId'] = parsed.data.pinnedMessageId;
      }
      if (parsed.data.wallpaper !== undefined) {
        updates['wallpaper'] = parsed.data.wallpaper;
      }

      const [updated] = await db
        .update(conversations)
        .set(updates)
        .where(eq(conversations.id, convId))
        .returning();

      const memberIds = await getConversationMemberIds(convId);
      realtimeHub.sendToUsers(memberIds, {
        type: 'conversation:updated',
        conversationId: convId,
      });

      res.json({ conversation: updated });
    } catch (error) {
      console.error('Update conversation settings error:', error);
      res.status(500).json({ error: 'Unable to update conversation settings.' });
    }
  });

  app.post(
    '/api/conversations/:id/avatar',
    requireAuth,
    (req, res, next) => {
      groupAvatarUpload.single('avatar')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
          return;
        }
        next();
      });
    },
    async (req: AuthRequest, res) => {
      try {
        const convId = Number(req.params['id']);
        if (!Number.isInteger(convId) || !req.file) {
          res.status(400).json({ error: 'Valid group ID and image are required.' });
          return;
        }
        const member = await isConversationMember(convId, req.authUser!.id);
        if (!member || (member.role !== 'owner' && member.role !== 'admin')) {
          res.status(403).json({ error: 'Only group admins can update the group picture.' });
          return;
        }
        const avatarUrl = `/api/avatars/${req.file.filename}`;
        await db
          .update(conversations)
          .set({ avatarUrl, updatedAt: new Date() })
          .where(eq(conversations.id, convId));

        const memberIds = await getConversationMemberIds(convId);
        realtimeHub.sendToUsers(memberIds, {
          type: 'conversation:updated',
          conversationId: convId,
        });

        res.json({ avatarUrl });
      } catch (error) {
        console.error('Group avatar error:', error);
        res.status(500).json({ error: 'Unable to update group picture.' });
      }
    },
  );

  app.patch(
    '/api/conversations/:id/members/:targetUserId/role',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const convId = Number(req.params['id']);
        const targetUserId = Number(req.params['targetUserId']);
        const role = req.body?.role;
        if (
          !Number.isInteger(convId) ||
          !Number.isInteger(targetUserId) ||
          !['admin', 'member'].includes(role)
        ) {
          res.status(400).json({ error: 'Invalid role update parameters.' });
          return;
        }
        const myMem = await isConversationMember(convId, req.authUser!.id);
        if (!myMem || (myMem.role !== 'owner' && myMem.role !== 'admin')) {
          res.status(403).json({ error: 'Only group owners or admins can manage admin roles.' });
          return;
        }

        await db
          .update(conversationMembers)
          .set({ role })
          .where(
            and(
              eq(conversationMembers.conversationId, convId),
              eq(conversationMembers.userId, targetUserId),
            ),
          );

        const memberIds = await getConversationMemberIds(convId);
        realtimeHub.sendToUsers(memberIds, {
          type: 'conversation:updated',
          conversationId: convId,
        });
        res.json({ ok: true, role });
      } catch (error) {
        console.error('Update member role error:', error);
        res.status(500).json({ error: 'Unable to update member role.' });
      }
    },
  );

  // Chat Lock (per-user hashed PIN per conversation)
  app.post('/api/conversations/:id/lock', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      const action = req.body?.action; // 'lock' | 'unlock' | 'remove'
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      if (!Number.isInteger(convId) || !['lock', 'unlock', 'remove'].includes(action)) {
        res.status(400).json({ error: 'Invalid chat lock request.' });
        return;
      }
      const member = await isConversationMember(convId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      if (action === 'lock') {
        if (!/^\d{4,6}$/.test(pin)) {
          res.status(400).json({ error: 'Chat lock PIN must be 4 to 6 digits.' });
          return;
        }
        await db
          .update(conversationMembers)
          .set({ isLocked: true, lockPinHash: hashPassword(pin) })
          .where(eq(conversationMembers.id, member.id));
        res.json({ isLocked: true, message: 'Chat locked with your secret PIN.' });
        return;
      }

      if (!member.lockPinHash || !verifyPassword(pin, member.lockPinHash)) {
        res.status(403).json({ error: 'Incorrect chat lock PIN.' });
        return;
      }

      if (action === 'remove') {
        await db
          .update(conversationMembers)
          .set({ isLocked: false, lockPinHash: null })
          .where(eq(conversationMembers.id, member.id));
        res.json({ isLocked: false, unlocked: true, message: 'Chat lock removed.' });
        return;
      }

      res.json({ isLocked: true, unlocked: true });
    } catch (error) {
      console.error('Chat lock error:', error);
      res.status(500).json({ error: 'Unable to process chat lock.' });
    }
  });

  // Message Draft persistence
  app.put('/api/conversations/:id/draft', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      const draftText = typeof req.body?.draftText === 'string' ? req.body.draftText.slice(0, 2000) : '';
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid conversation ID.' });
        return;
      }
      const member = await isConversationMember(convId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      await db
        .update(conversationMembers)
        .set({ draftText })
        .where(eq(conversationMembers.id, member.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Save draft error:', error);
      res.status(500).json({ error: 'Unable to save draft.' });
    }
  });

  // 5-Tab Shared Media Dashboard (Media, Documents, Audio, Links, Locations)
  app.get('/api/conversations/:id/media', requireAuth, async (req: AuthRequest, res) => {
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
      const rows = await getConversationMessages(convId, 300, req.authUser!.id);
      const activeRows = rows.filter((m) => !m.deletedAt);

      const media = activeRows.filter((m) => {
        if (m.attachmentUrl) {
          const mime = (m.attachmentMime || '').toLowerCase();
          return (
            mime.startsWith('image/') ||
            mime.startsWith('video/') ||
            m.messageType === 'image' ||
            m.messageType === 'video'
          );
        }
        return m.messageType === 'gif' || m.messageType === 'sticker';
      });

      const audio = activeRows.filter((m) => {
        if (!m.attachmentUrl) return false;
        const mime = (m.attachmentMime || '').toLowerCase();
        return mime.startsWith('audio/') || m.messageType === 'audio';
      });

      const documents = activeRows.filter((m) => {
        if (!m.attachmentUrl) return false;
        const mime = (m.attachmentMime || '').toLowerCase();
        const isVisualOrAudio =
          mime.startsWith('image/') ||
          mime.startsWith('video/') ||
          mime.startsWith('audio/') ||
          m.messageType === 'image' ||
          m.messageType === 'video' ||
          m.messageType === 'audio';
        return !isVisualOrAudio;
      });

      const locations = activeRows
        .filter((m) => m.locationLabel || (m.locationLat && m.locationLng))
        .map((m) => ({
          messageId: m.id,
          label: m.locationLabel || 'Shared Location',
          lat: m.locationLat,
          lng: m.locationLng,
          isLive: Boolean(m.isLiveLocation),
          stopped: Boolean(m.liveLocationStopped),
          expiresAt: m.liveLocationExpiresAt,
          createdAt: m.createdAt,
          senderName: m.senderDisplayName || 'Member',
        }));

      const links: Array<{
        messageId: number;
        url: string;
        title?: string;
        description?: string;
        domain?: string;
        createdAt: Date;
        senderName: string;
      }> = [];
      const seenLinks = new Set<string>();
      const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
      for (const m of activeRows) {
        if (m.richCardJson) {
          try {
            const card = JSON.parse(m.richCardJson) as {
              kind?: string;
              url?: string;
              title?: string;
              description?: string;
              domain?: string;
              meetingUrl?: string;
            };
            if (card.kind === 'link' && card.url) {
              const key = `${m.id}:${card.url}`;
              if (!seenLinks.has(key)) {
                seenLinks.add(key);
                links.push({
                  messageId: m.id,
                  url: card.url,
                  title: card.title,
                  description: card.description,
                  domain: card.domain,
                  createdAt: m.createdAt,
                  senderName: m.senderDisplayName || 'Member',
                });
              }
            } else if (card.kind === 'event' && card.meetingUrl) {
              const key = `${m.id}:${card.meetingUrl}`;
              if (!seenLinks.has(key)) {
                seenLinks.add(key);
                links.push({
                  messageId: m.id,
                  url: card.meetingUrl,
                  title: card.title,
                  createdAt: m.createdAt,
                  senderName: m.senderDisplayName || 'Member',
                });
              }
            }
          } catch {
            // ignore malformed rich card JSON
          }
        }
        if (m.isEncrypted || !m.body) continue;
        const found = m.body.match(urlRegex);
        if (found) {
          for (const u of found) {
            const key = `${m.id}:${u}`;
            if (!seenLinks.has(key)) {
              seenLinks.add(key);
              let domain: string | undefined;
              try {
                domain = new URL(u).hostname.replace(/^www\./, '');
              } catch {
                // ignore
              }
              links.push({
                messageId: m.id,
                url: u,
                domain,
                createdAt: m.createdAt,
                senderName: m.senderDisplayName || 'Member',
              });
            }
          }
        }
      }

      res.json({ media, documents, audio, links, locations });
    } catch (error) {
      console.error('Conversation media gallery error:', error);
      res.status(500).json({ error: 'Unable to load media gallery.' });
    }
  });

  // Chat Export
  app.get('/api/conversations/:id/export', requireAuth, async (req: AuthRequest, res) => {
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
      const [conv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, convId))
        .limit(1);
      const history = await getConversationMessages(convId, 500, req.authUser!.id);
      res.json({
        conversation: { id: conv?.id, name: conv?.name || 'Direct Chat', type: conv?.type },
        exportedAt: new Date().toISOString(),
        messages: history,
      });
    } catch (error) {
      console.error('Export chat error:', error);
      res.status(500).json({ error: 'Unable to export chat.' });
    }
  });

  // =========================================================================
  // 4. IN-CHAT POLLS (CREATE + VOTE + REALTIME)
  // =========================================================================

  const createPollSchema = z.object({
    question: z.string().trim().min(2, 'Poll question is required.').max(200),
    options: z.array(z.string().trim().min(1).max(100)).min(2, 'Add at least 2 options.').max(8),
    allowMultiple: z.boolean().optional().default(false),
  });

  app.post('/api/conversations/:id/polls', requireAuth, async (req: AuthRequest, res) => {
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
      const parsed = createPollSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid poll.' });
        return;
      }

      const [poll] = await db
        .insert(polls)
        .values({
          conversationId: convId,
          creatorId: req.authUser!.id,
          question: parsed.data.question,
          allowMultiple: parsed.data.allowMultiple,
        })
        .returning();

      const insertedOptions = await db
        .insert(pollOptions)
        .values(
          parsed.data.options.map((label, idx) => ({
            pollId: poll.id,
            label,
            sortOrder: idx,
          })),
        )
        .returning();

      const [conv] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, convId))
        .limit(1);
      const expiresAt =
        conv?.disappearingTtlSec && conv.disappearingTtlSec > 0
          ? new Date(Date.now() + conv.disappearingTtlSec * 1000)
          : null;

      const [msg] = await db
        .insert(messages)
        .values({
          conversationId: convId,
          senderId: req.authUser!.id,
          body: `Poll: ${poll.question}`,
          messageType: 'poll',
          isEncrypted: false,
          pollId: poll.id,
          expiresAt,
        })
        .returning();

      await db
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, convId));

      const pollData = {
        id: poll.id,
        creatorId: poll.creatorId,
        question: poll.question,
        allowMultiple: poll.allowMultiple,
        isClosed: false,
        closedAt: null,
        totalVotes: 0,
        options: insertedOptions.map((o) => ({
          id: o.id,
          label: o.label,
          votesCount: 0,
          votedByMe: false,
        })),
      };

      const enriched = {
        ...msg,
        reactions: [],
        isStarred: false,
        poll: pollData,
        senderDisplayName: req.authUser!.displayName,
        senderUsername: req.authUser!.username,
        senderAvatarUrl: req.authUser!.avatarUrl,
      };

      const memberIds = await getConversationMemberIds(convId);
      realtimeHub.sendToUsers(memberIds, {
        type: 'message:created',
        conversationId: convId,
        message: enriched,
      });

      res.status(201).json({ message: enriched });
    } catch (error) {
      console.error('Create poll error:', error);
      res.status(500).json({ error: 'Unable to create poll.' });
    }
  });

  app.post('/api/polls/:id/vote', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pollId = Number(req.params['id']);
      const optionId = Number(req.body?.optionId);
      if (!Number.isInteger(pollId) || !Number.isInteger(optionId)) {
        res.status(400).json({ error: 'Invalid poll or option ID.' });
        return;
      }

      const [poll] = await db.select().from(polls).where(eq(polls.id, pollId)).limit(1);
      if (!poll) {
        res.status(404).json({ error: 'Poll not found.' });
        return;
      }
      const member = await isConversationMember(poll.conversationId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      if (poll.isClosed) {
        res.status(400).json({ error: 'Voting on this poll has been closed.' });
        return;
      }

      const existing = await db
        .select()
        .from(pollVotes)
        .where(and(eq(pollVotes.pollId, pollId), eq(pollVotes.userId, req.authUser!.id)));

      const alreadyVotedThisOption = existing.find((v) => v.optionId === optionId);
      if (alreadyVotedThisOption) {
        await db.delete(pollVotes).where(eq(pollVotes.id, alreadyVotedThisOption.id));
      } else {
        if (!poll.allowMultiple && existing.length > 0) {
          await db
            .delete(pollVotes)
            .where(and(eq(pollVotes.pollId, pollId), eq(pollVotes.userId, req.authUser!.id)));
        }
        await db.insert(pollVotes).values({
          pollId,
          optionId,
          userId: req.authUser!.id,
        });
      }

      const [opts, allVotes] = await Promise.all([
        db.select().from(pollOptions).where(eq(pollOptions.pollId, pollId)),
        db.select().from(pollVotes).where(eq(pollVotes.pollId, pollId)),
      ]);
      const sortedOpts = opts.sort((a, b) => a.sortOrder - b.sortOrder);

      const buildPollForUser = (uid: number) => ({
        id: poll.id,
        creatorId: poll.creatorId,
        question: poll.question,
        allowMultiple: poll.allowMultiple,
        isClosed: poll.isClosed,
        closedAt: poll.closedAt ? poll.closedAt.toISOString() : null,
        totalVotes: allVotes.length,
        options: sortedOpts.map((o) => {
          const v = allVotes.filter((x) => x.optionId === o.id);
          return {
            id: o.id,
            label: o.label,
            votesCount: v.length,
            votedByMe: v.some((x) => x.userId === uid),
          };
        }),
      });

      const memberIds = await getConversationMemberIds(poll.conversationId);
      for (const uid of memberIds) {
        realtimeHub.sendToUser(uid, {
          type: 'poll:updated',
          conversationId: poll.conversationId,
          pollId,
          poll: buildPollForUser(uid),
        });
      }

      res.json({ poll: buildPollForUser(req.authUser!.id) });
    } catch (error) {
      console.error('Vote poll error:', error);
      res.status(500).json({ error: 'Unable to record vote.' });
    }
  });

  app.post('/api/polls/:id/close', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pollId = Number(req.params['id']);
      if (!Number.isInteger(pollId)) {
        res.status(400).json({ error: 'Invalid poll ID.' });
        return;
      }

      const [poll] = await db.select().from(polls).where(eq(polls.id, pollId)).limit(1);
      if (!poll) {
        res.status(404).json({ error: 'Poll not found.' });
        return;
      }

      const member = await isConversationMember(poll.conversationId, req.authUser!.id);
      if (!member) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const isCreator = poll.creatorId === req.authUser!.id;
      const isConvAdmin = member.role === 'owner' || member.role === 'admin';
      if (!isCreator && !isConvAdmin) {
        res.status(403).json({ error: 'Only the poll creator can close voting.' });
        return;
      }

      const now = new Date();
      const [updatedPoll] = await db
        .update(polls)
        .set({ isClosed: true, closedAt: now })
        .where(eq(polls.id, pollId))
        .returning();

      const [opts, allVotes] = await Promise.all([
        db.select().from(pollOptions).where(eq(pollOptions.pollId, pollId)),
        db.select().from(pollVotes).where(eq(pollVotes.pollId, pollId)),
      ]);
      const sortedOpts = opts.sort((a, b) => a.sortOrder - b.sortOrder);

      const buildPollForUser = (uid: number) => ({
        id: updatedPoll.id,
        creatorId: updatedPoll.creatorId,
        question: updatedPoll.question,
        allowMultiple: updatedPoll.allowMultiple,
        isClosed: updatedPoll.isClosed,
        closedAt: updatedPoll.closedAt ? updatedPoll.closedAt.toISOString() : null,
        totalVotes: allVotes.length,
        options: sortedOpts.map((o) => {
          const v = allVotes.filter((x) => x.optionId === o.id);
          return {
            id: o.id,
            label: o.label,
            votesCount: v.length,
            votedByMe: v.some((x) => x.userId === uid),
          };
        }),
      });

      const memberIds = await getConversationMemberIds(updatedPoll.conversationId);
      for (const uid of memberIds) {
        realtimeHub.sendToUser(uid, {
          type: 'poll:updated',
          conversationId: updatedPoll.conversationId,
          pollId,
          poll: buildPollForUser(uid),
        });
      }

      res.json({ poll: buildPollForUser(req.authUser!.id) });
    } catch (error) {
      console.error('Close poll error:', error);
      res.status(500).json({ error: 'Unable to close poll.' });
    }
  });

  // =========================================================================
  // 5. PUBLIC CHANNELS (WHATSAPP CHANNELS)
  // =========================================================================

  app.get('/api/channels/media/:filename', (req, res) => {
    const filename = req.params['filename'] || '';
    if (!isSafeFilename(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(CHANNEL_MEDIA_DIR, filename);
    if (!resolved.startsWith(CHANNEL_MEDIA_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Channel media not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  app.get('/api/channels', requireAuth, async (req: AuthRequest, res) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
      const rows = q
        ? await db
            .select()
            .from(channels)
            .where(
              and(
                eq(channels.isSuspended, false),
                or(
                  ilike(channels.name, `%${q}%`),
                  ilike(channels.handle, `%${q}%`),
                  ilike(channels.description, `%${q}%`),
                  ilike(channels.category, `%${q}%`),
                ),
              ),
            )
            .orderBy(desc(channels.updatedAt))
            .limit(60)
        : await db
            .select()
            .from(channels)
            .where(eq(channels.isSuspended, false))
            .orderBy(desc(channels.updatedAt))
            .limit(60);

      if (rows.length === 0) {
        res.json({ channels: [] });
        return;
      }

      const chanIds = rows.map((c) => c.id);
      const ownerIds = Array.from(new Set(rows.map((c) => c.ownerId)));

      const [members, postsRows, owners] = await Promise.all([
        db.select().from(channelMembers).where(inArray(channelMembers.channelId, chanIds)),
        db
          .select()
          .from(channelPosts)
          .where(inArray(channelPosts.channelId, chanIds))
          .orderBy(desc(channelPosts.createdAt)),
        db.select().from(users).where(inArray(users.id, ownerIds)),
      ]);

      const ownerMap = new Map(owners.map((o) => [o.id, sanitizeUser(o, false)]));

      res.json({
        channels: rows
          .filter((c) => {
            if (!c.isPrivate) return true;
            const cMembers = members.filter((m) => m.channelId === c.id);
            const isMember = cMembers.some((m) => m.userId === req.authUser!.id);
            if (isMember) return true;
            return Boolean(q && c.inviteCode && c.inviteCode.toLowerCase() === q.toLowerCase());
          })
          .map((c) => {
            const cMembers = members.filter((m) => m.channelId === c.id);
            const myMem = cMembers.find((m) => m.userId === req.authUser!.id);
            const cPosts = postsRows.filter((p) => p.channelId === c.id);
            const latest = cPosts[0] ?? null;
            const owner = ownerMap.get(c.ownerId);
            return {
              ...c,
              followersCount: cMembers.length,
              postsCount: cPosts.length,
              isFollowing: Boolean(myMem),
              myRole: myMem?.role ?? null,
              isMuted: myMem?.isMuted ?? false,
              owner: owner
                ? {
                    id: owner.id,
                    displayName: owner.displayName,
                    username: owner.username,
                    avatarUrl: owner.avatarUrl,
                  }
                : null,
              latestPost: latest
                ? { body: latest.body, mediaType: latest.mediaType, createdAt: latest.createdAt }
                : null,
            };
          }),
      });
    } catch (error) {
      console.error('List channels error:', error);
      res.status(500).json({ error: 'Unable to load channels.' });
    }
  });

  const createChannelSchema = z.object({
    name: z.string().trim().min(2, 'Channel name must be at least 2 characters.').max(70),
    description: z.string().trim().max(300).optional(),
    category: z.string().trim().max(40).optional(),
    isPrivate: z.boolean().optional(),
    allowComments: z.boolean().optional(),
  });

  app.post('/api/channels', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createChannelSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid channel data.' });
        return;
      }
      const slug = parsed.data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 24);
      const handle = `${slug || 'channel'}_${crypto.randomBytes(2).toString('hex')}`;
      const inviteCode = `CH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const [created] = await db
        .insert(channels)
        .values({
          ownerId: req.authUser!.id,
          name: parsed.data.name,
          handle,
          description: parsed.data.description || '',
          category: parsed.data.category || 'Technology',
          isPrivate: parsed.data.isPrivate ?? false,
          allowComments: parsed.data.allowComments ?? true,
          inviteCode,
        })
        .returning();

      await db.insert(channelMembers).values({
        channelId: created.id,
        userId: req.authUser!.id,
        role: 'owner',
      });

      res.status(201).json({ channel: created });
    } catch (error) {
      console.error('Create channel error:', error);
      res.status(500).json({ error: 'Unable to create channel.' });
    }
  });

  app.post('/api/channels/join-code', requireAuth, async (req: AuthRequest, res) => {
    try {
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      if (!code) {
        res.status(400).json({ error: 'Enter a valid channel invite code or handle.' });
        return;
      }
      const cleanHandle = code.replace(/^@/, '').toLowerCase();
      const [chan] = await db
        .select()
        .from(channels)
        .where(
          and(
            eq(channels.isSuspended, false),
            or(
              eq(channels.inviteCode, code.toUpperCase()),
              eq(channels.handle, cleanHandle),
            ),
          ),
        )
        .limit(1);
      if (!chan) {
        res.status(404).json({ error: 'No active channel matches that invite code or handle.' });
        return;
      }
      await db
        .insert(channelMembers)
        .values({ channelId: chan.id, userId: req.authUser!.id, role: 'follower' })
        .onConflictDoNothing();
      res.json({ channelId: chan.id, name: chan.name });
    } catch (error) {
      console.error('Join channel by code error:', error);
      res.status(500).json({ error: 'Unable to join channel.' });
    }
  });

  app.patch('/api/channels/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      if (!Number.isInteger(channelId)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const [mem] = await db
        .select()
        .from(channelMembers)
        .where(
          and(
            eq(channelMembers.channelId, channelId),
            eq(channelMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);
      if (!mem || (mem.role !== 'owner' && mem.role !== 'admin')) {
        res.status(403).json({ error: 'Only channel admins can update channel settings.' });
        return;
      }
      const updates: Partial<typeof channels.$inferInsert> = { updatedAt: new Date() };
      if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
        updates.name = req.body.name.trim().slice(0, 70);
      }
      if (typeof req.body?.description === 'string') {
        updates.description = req.body.description.trim().slice(0, 300);
      }
      if (typeof req.body?.category === 'string' && req.body.category.trim()) {
        updates.category = req.body.category.trim().slice(0, 40);
      }
      if (typeof req.body?.isPrivate === 'boolean') {
        updates.isPrivate = req.body.isPrivate;
      }
      if (typeof req.body?.allowComments === 'boolean') {
        updates.allowComments = req.body.allowComments;
      }
      const [updated] = await db
        .update(channels)
        .set(updates)
        .where(eq(channels.id, channelId))
        .returning();
      res.json({ channel: updated });
    } catch (error) {
      console.error('Update channel error:', error);
      res.status(500).json({ error: 'Unable to update channel.' });
    }
  });

  app.post('/api/channels/:id/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      if (!Number.isInteger(channelId)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const [chan] = await db.select().from(channels).where(eq(channels.id, channelId)).limit(1);
      if (!chan || chan.isSuspended) {
        res.status(404).json({ error: 'Channel not found.' });
        return;
      }
      await db
        .insert(channelMembers)
        .values({ channelId, userId: req.authUser!.id, role: 'follower' })
        .onConflictDoNothing();
      res.json({ isFollowing: true });
    } catch (error) {
      console.error('Follow channel error:', error);
      res.status(500).json({ error: 'Unable to follow channel.' });
    }
  });

  app.delete('/api/channels/:id/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      if (!Number.isInteger(channelId)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const [chan] = await db.select().from(channels).where(eq(channels.id, channelId)).limit(1);
      if (chan && chan.ownerId === req.authUser!.id) {
        res.status(400).json({ error: 'Channel owners cannot unfollow their own channel.' });
        return;
      }
      await db
        .delete(channelMembers)
        .where(
          and(
            eq(channelMembers.channelId, channelId),
            eq(channelMembers.userId, req.authUser!.id),
          ),
        );
      res.json({ isFollowing: false });
    } catch (error) {
      console.error('Unfollow channel error:', error);
      res.status(500).json({ error: 'Unable to unfollow channel.' });
    }
  });

  app.patch('/api/channels/:id/mute', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      const isMuted = Boolean(req.body?.isMuted);
      if (!Number.isInteger(channelId)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const [updated] = await db
        .update(channelMembers)
        .set({ isMuted })
        .where(
          and(
            eq(channelMembers.channelId, channelId),
            eq(channelMembers.userId, req.authUser!.id),
          ),
        )
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Follow this channel first to manage notification preferences.' });
        return;
      }
      res.json({ isMuted: updated.isMuted });
    } catch (error) {
      console.error('Mute channel error:', error);
      res.status(500).json({ error: 'Unable to update channel notification preference.' });
    }
  });

  app.get('/api/channels/:id/posts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      if (!Number.isInteger(channelId)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const postsRows = await db
        .select({
          post: channelPosts,
          authorDisplayName: users.displayName,
          authorUsername: users.username,
          authorAvatarUrl: users.avatarUrl,
        })
        .from(channelPosts)
        .leftJoin(users, eq(channelPosts.authorId, users.id))
        .where(eq(channelPosts.channelId, channelId))
        .orderBy(desc(channelPosts.createdAt))
        .limit(80);

      const postIds = postsRows.map((p) => p.post.id);
      if (postIds.length > 0) {
        await db
          .update(channelPosts)
          .set({ viewsCount: sql`${channelPosts.viewsCount} + 1` })
          .where(inArray(channelPosts.id, postIds));
      }

      const [reactionRows, commentRows] =
        postIds.length > 0
          ? await Promise.all([
              db
                .select()
                .from(channelPostReactions)
                .where(inArray(channelPostReactions.postId, postIds)),
              db
                .select({ postId: channelPostComments.postId })
                .from(channelPostComments)
                .where(inArray(channelPostComments.postId, postIds)),
            ])
          : [[], []];

      const commentCounts = new Map<number, number>();
      for (const c of commentRows) {
        commentCounts.set(c.postId, (commentCounts.get(c.postId) || 0) + 1);
      }

      res.json({
        posts: postsRows.map((row) => {
          const byEmoji = new Map<string, { count: number; reactedByMe: boolean }>();
          for (const r of reactionRows.filter((x) => x.postId === row.post.id)) {
            const cur = byEmoji.get(r.emoji) || { count: 0, reactedByMe: false };
            cur.count += 1;
            if (r.userId === req.authUser!.id) cur.reactedByMe = true;
            byEmoji.set(r.emoji, cur);
          }
          return {
            ...row.post,
            viewsCount: row.post.viewsCount + 1,
            commentsCount: commentCounts.get(row.post.id) || 0,
            author: row.post.authorId
              ? {
                  id: row.post.authorId,
                  displayName: row.authorDisplayName || 'Channel Admin',
                  username: row.authorUsername || 'admin',
                  avatarUrl: row.authorAvatarUrl || '',
                }
              : null,
            reactions: Array.from(byEmoji.entries()).map(([emoji, info]) => ({
              emoji,
              count: info.count,
              reactedByMe: info.reactedByMe,
            })),
          };
        }),
      });
    } catch (error) {
      console.error('List channel posts error:', error);
      res.status(500).json({ error: 'Unable to load channel updates.' });
    }
  });

  app.post(
    '/api/channels/:id/posts',
    requireAuth,
    (req, res, next) => {
      if (req.is('multipart/form-data')) {
        channelMediaUpload.single('media')(req, res, (err) => {
          if (err) {
            res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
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
        const channelId = Number(req.params['id']);
        if (!Number.isInteger(channelId)) {
          res.status(400).json({ error: 'Invalid channel ID.' });
          return;
        }
        const [mem] = await db
          .select()
          .from(channelMembers)
          .where(
            and(
              eq(channelMembers.channelId, channelId),
              eq(channelMembers.userId, req.authUser!.id),
            ),
          )
          .limit(1);
        if (!mem || (mem.role !== 'owner' && mem.role !== 'admin')) {
          res.status(403).json({ error: 'Only channel administrators can publish updates.' });
          return;
        }

        const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
        if (!body && !req.file) {
          res.status(400).json({ error: 'Write an announcement or attach media/document/voice.' });
          return;
        }

        let mediaUrl: string | null = null;
        let mediaType = 'text';
        let attachmentName: string | null = null;
        let attachmentMime: string | null = null;
        if (req.file) {
          const cleanMime = req.file.mimetype.split(';')[0].trim();
          mediaUrl = `/api/channels/media/${req.file.filename}`;
          attachmentName = req.file.originalname.slice(0, 140);
          attachmentMime = cleanMime;
          if (cleanMime.startsWith('video/')) mediaType = 'video';
          else if (cleanMime.startsWith('image/')) mediaType = 'image';
          else if (cleanMime.startsWith('audio/')) mediaType = 'audio';
          else mediaType = 'document';
        }

        const [post] = await db
          .insert(channelPosts)
          .values({
            channelId,
            authorId: req.authUser!.id,
            body,
            mediaUrl,
            mediaType,
            attachmentName,
            attachmentMime,
          })
          .returning();

        const [chan] = await db
          .update(channels)
          .set({ updatedAt: new Date() })
          .where(eq(channels.id, channelId))
          .returning();

        // Notify unmuted followers about new channel broadcast
        const followers = await db
          .select({ userId: channelMembers.userId, isMuted: channelMembers.isMuted })
          .from(channelMembers)
          .where(eq(channelMembers.channelId, channelId));
        for (const f of followers) {
          if (f.userId === req.authUser!.id || f.isMuted) continue;
          const notif = await createNotificationRow({
            userId: f.userId,
            type: 'channel_update',
            title: `${chan?.name || 'Channel'} broadcast`,
            body: body
              ? body.slice(0, 140)
              : `New ${mediaType} update posted by ${req.authUser!.displayName}`,
          });
          if (notif) {
            realtimeHub.sendToUser(f.userId, { type: 'notification:created', notification: notif });
          }
        }

        res.status(201).json({
          post: {
            ...post,
            commentsCount: 0,
            author: {
              id: req.authUser!.id,
              displayName: req.authUser!.displayName,
              username: req.authUser!.username,
              avatarUrl: req.authUser!.avatarUrl,
            },
            reactions: [],
          },
        });
      } catch (error) {
        console.error('Publish channel post error:', error);
        res.status(500).json({ error: 'Unable to publish channel update.' });
      }
    },
  );

  app.post('/api/channels/posts/:postId/react', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['postId']);
      const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
      if (!Number.isInteger(postId) || !emoji || emoji.length > 16) {
        res.status(400).json({ error: 'Invalid post or emoji.' });
        return;
      }

      const existing = await db
        .select()
        .from(channelPostReactions)
        .where(
          and(
            eq(channelPostReactions.postId, postId),
            eq(channelPostReactions.userId, req.authUser!.id),
          ),
        )
        .limit(1);

      if (existing.length > 0 && existing[0].emoji === emoji) {
        await db.delete(channelPostReactions).where(eq(channelPostReactions.id, existing[0].id));
      } else if (existing.length > 0) {
        await db
          .update(channelPostReactions)
          .set({ emoji })
          .where(eq(channelPostReactions.id, existing[0].id));
      } else {
        await db.insert(channelPostReactions).values({
          postId,
          userId: req.authUser!.id,
          emoji,
        });
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('Channel post react error:', error);
      res.status(500).json({ error: 'Unable to react to channel update.' });
    }
  });

  const CHANNEL_VIDEO_COMMENT_PREFIX = '[[DC_VIDEO_REPLY]]';

  interface ChannelVideoCommentMeta {
    mediaUrl: string;
    mediaType: 'video';
    attachmentName: string;
    attachmentMime: string;
    reactionEmoji: string | null;
    replyKind: 'video_reply' | 'video_reaction';
    caption: string;
  }

  const encodeChannelVideoComment = (meta: ChannelVideoCommentMeta): string =>
    `${CHANNEL_VIDEO_COMMENT_PREFIX}${JSON.stringify(meta)}`;

  const decodeChannelComment = (rawBody: string) => {
    if (typeof rawBody === 'string' && rawBody.startsWith(CHANNEL_VIDEO_COMMENT_PREFIX)) {
      try {
        const parsed = JSON.parse(
          rawBody.slice(CHANNEL_VIDEO_COMMENT_PREFIX.length),
        ) as Partial<ChannelVideoCommentMeta>;
        if (
          parsed &&
          typeof parsed.mediaUrl === 'string' &&
          parsed.mediaUrl.startsWith('/api/channels/media/')
        ) {
          return {
            body: typeof parsed.caption === 'string' ? parsed.caption : '',
            mediaUrl: parsed.mediaUrl,
            mediaType: 'video' as const,
            attachmentName:
              typeof parsed.attachmentName === 'string' ? parsed.attachmentName : 'video-reply.webm',
            attachmentMime:
              typeof parsed.attachmentMime === 'string' ? parsed.attachmentMime : 'video/webm',
            reactionEmoji:
              typeof parsed.reactionEmoji === 'string' && parsed.reactionEmoji.trim()
                ? parsed.reactionEmoji.trim().slice(0, 16)
                : null,
            replyKind:
              parsed.replyKind === 'video_reaction'
                ? ('video_reaction' as const)
                : ('video_reply' as const),
          };
        }
      } catch {
        // Fallback to plain text if metadata JSON is malformed
      }
    }
    return {
      body: rawBody,
      mediaUrl: null,
      mediaType: null,
      attachmentName: null,
      attachmentMime: null,
      reactionEmoji: null,
      replyKind: null,
    };
  };

  app.get('/api/channels/posts/:postId/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['postId']);
      if (!Number.isInteger(postId)) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const rows = await db
        .select({
          comment: channelPostComments,
          displayName: users.displayName,
          username: users.username,
          avatarUrl: users.avatarUrl,
        })
        .from(channelPostComments)
        .leftJoin(users, eq(channelPostComments.userId, users.id))
        .where(eq(channelPostComments.postId, postId))
        .orderBy(channelPostComments.createdAt)
        .limit(100);
      res.json({
        comments: rows.map((r) => {
          const decoded = decodeChannelComment(r.comment.body);
          return {
            id: r.comment.id,
            postId: r.comment.postId,
            body: decoded.body,
            mediaUrl: decoded.mediaUrl,
            mediaType: decoded.mediaType,
            attachmentName: decoded.attachmentName,
            attachmentMime: decoded.attachmentMime,
            reactionEmoji: decoded.reactionEmoji,
            replyKind: decoded.replyKind,
            createdAt: r.comment.createdAt,
            author: {
              id: r.comment.userId,
              displayName: r.displayName || 'Member',
              username: r.username || 'member',
              avatarUrl: r.avatarUrl || '',
            },
          };
        }),
      });
    } catch (error) {
      console.error('Channel comments error:', error);
      res.status(500).json({ error: 'Unable to load comments.' });
    }
  });

  app.post(
    '/api/channels/posts/:postId/comments',
    requireAuth,
    (req, res, next) => {
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      if (ct.includes('multipart/form-data')) {
        channelMediaUpload.single('video')(req, res, (err) => {
          if (err) {
            res.status(400).json({ error: err.message || 'Invalid video upload.' });
            return;
          }
          next();
        });
        return;
      }
      next();
    },
    async (req: AuthRequest, res) => {
      try {
        const postId = Number(req.params['postId']);
        if (!Number.isInteger(postId)) {
          if (req.file?.path) fs.unlink(req.file.path, () => {});
          res.status(400).json({ error: 'Invalid post ID.' });
          return;
        }

        const [post] = await db
          .select()
          .from(channelPosts)
          .where(eq(channelPosts.id, postId))
          .limit(1);
        if (!post) {
          if (req.file?.path) fs.unlink(req.file.path, () => {});
          res.status(404).json({ error: 'Channel post not found.' });
          return;
        }
        const [chan] = await db
          .select()
          .from(channels)
          .where(eq(channels.id, post.channelId))
          .limit(1);
        if (!chan || !chan.allowComments) {
          if (req.file?.path) fs.unlink(req.file.path, () => {});
          res.status(403).json({ error: 'Comments are disabled on this channel.' });
          return;
        }

        let storedBody = '';
        if (req.file) {
          const cleanMime = req.file.mimetype.split(';')[0].trim().toLowerCase();
          if (!cleanMime.startsWith('video/')) {
            fs.unlink(req.file.path, () => {});
            res.status(400).json({ error: 'Only video files are allowed for video replies.' });
            return;
          }
          const rawCaption = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
          if (rawCaption.length > 160) {
            fs.unlink(req.file.path, () => {});
            res.status(400).json({ error: 'Video reply caption must be 160 characters or fewer.' });
            return;
          }
          const rawEmoji =
            typeof req.body?.reactionEmoji === 'string' ? req.body.reactionEmoji.trim() : '';
          const reactionEmoji = rawEmoji ? rawEmoji.slice(0, 16) : null;
          const replyKind =
            req.body?.replyKind === 'video_reaction' ? 'video_reaction' : 'video_reply';

          storedBody = encodeChannelVideoComment({
            mediaUrl: `/api/channels/media/${req.file.filename}`,
            mediaType: 'video',
            attachmentName: path.basename(req.file.originalname || `${replyKind}.webm`).slice(0, 120),
            attachmentMime: cleanMime,
            reactionEmoji,
            replyKind,
            caption: rawCaption,
          });
        } else {
          const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
          if (body.length < 1 || body.length > 500) {
            res.status(400).json({ error: 'Comment must be between 1 and 500 characters.' });
            return;
          }
          storedBody = body;
        }

        const [created] = await db
          .insert(channelPostComments)
          .values({ postId, userId: req.authUser!.id, body: storedBody })
          .returning();
        const decoded = decodeChannelComment(created.body);

        res.status(201).json({
          comment: {
            id: created.id,
            postId: created.postId,
            body: decoded.body,
            mediaUrl: decoded.mediaUrl,
            mediaType: decoded.mediaType,
            attachmentName: decoded.attachmentName,
            attachmentMime: decoded.attachmentMime,
            reactionEmoji: decoded.reactionEmoji,
            replyKind: decoded.replyKind,
            createdAt: created.createdAt,
            author: {
              id: req.authUser!.id,
              displayName: req.authUser!.displayName,
              username: req.authUser!.username,
              avatarUrl: req.authUser!.avatarUrl,
            },
          },
        });
      } catch (error) {
        if (req.file?.path) fs.unlink(req.file.path, () => {});
        console.error('Create channel comment error:', error);
        res.status(500).json({ error: 'Unable to post comment.' });
      }
    },
  );

  app.get('/api/channels/:id/polls', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      if (!Number.isInteger(channelId)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const pollsRows = await db
        .select()
        .from(channelPolls)
        .where(eq(channelPolls.channelId, channelId))
        .orderBy(desc(channelPolls.createdAt))
        .limit(30);
      if (pollsRows.length === 0) {
        res.json({ polls: [] });
        return;
      }
      const pollIds = pollsRows.map((p) => p.id);
      const [opts, votes] = await Promise.all([
        db.select().from(channelPollOptions).where(inArray(channelPollOptions.pollId, pollIds)),
        db.select().from(channelPollVotes).where(inArray(channelPollVotes.pollId, pollIds)),
      ]);
      res.json({
        polls: pollsRows.map((p) => {
          const pOpts = opts.filter((o) => o.pollId === p.id).sort((a, b) => a.position - b.position);
          const pVotes = votes.filter((v) => v.pollId === p.id);
          return {
            id: p.id,
            channelId: p.channelId,
            question: p.question,
            allowMultiple: p.allowMultiple,
            isClosed: p.isClosed,
            totalVotes: pVotes.length,
            createdAt: p.createdAt,
            options: pOpts.map((o) => {
              const oVotes = pVotes.filter((v) => v.optionId === o.id);
              return {
                id: o.id,
                label: o.label,
                votesCount: oVotes.length,
                votedByMe: oVotes.some((v) => v.userId === req.authUser!.id),
              };
            }),
          };
        }),
      });
    } catch (error) {
      console.error('List channel polls error:', error);
      res.status(500).json({ error: 'Unable to load channel polls.' });
    }
  });

  app.post('/api/channels/:id/polls', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const rawOptions: unknown[] = Array.isArray(req.body?.options) ? req.body.options : [];
      const cleanOptions: string[] = rawOptions
        .filter((x: unknown): x is string => typeof x === 'string')
        .map((x: string) => x.trim())
        .filter(Boolean)
        .slice(0, 6);
      if (!Number.isInteger(channelId) || question.length < 3 || cleanOptions.length < 2) {
        res.status(400).json({ error: 'Provide a poll question and at least 2 options.' });
        return;
      }
      const [mem] = await db
        .select()
        .from(channelMembers)
        .where(
          and(
            eq(channelMembers.channelId, channelId),
            eq(channelMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);
      if (!mem || (mem.role !== 'owner' && mem.role !== 'admin')) {
        res.status(403).json({ error: 'Only channel admins can create polls.' });
        return;
      }
      const [poll] = await db
        .insert(channelPolls)
        .values({
          channelId,
          authorId: req.authUser!.id,
          question: question.slice(0, 200),
          allowMultiple: Boolean(req.body?.allowMultiple),
        })
        .returning();
      const insertedOptions = await db
        .insert(channelPollOptions)
        .values(
          cleanOptions.map((label: string, idx: number) => ({
            pollId: poll.id,
            label: label.slice(0, 100),
            position: idx,
          })),
        )
        .returning();
      res.status(201).json({
        poll: {
          ...poll,
          totalVotes: 0,
          options: insertedOptions.map((o) => ({
            id: o.id,
            label: o.label,
            votesCount: 0,
            votedByMe: false,
          })),
        },
      });
    } catch (error) {
      console.error('Create channel poll error:', error);
      res.status(500).json({ error: 'Unable to create channel poll.' });
    }
  });

  app.post('/api/channels/polls/:pollId/vote', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pollId = Number(req.params['pollId']);
      const optionId = Number(req.body?.optionId);
      if (!Number.isInteger(pollId) || !Number.isInteger(optionId)) {
        res.status(400).json({ error: 'Invalid poll or option ID.' });
        return;
      }
      const [poll] = await db.select().from(channelPolls).where(eq(channelPolls.id, pollId)).limit(1);
      if (!poll || poll.isClosed) {
        res.status(400).json({ error: 'Poll not found or closed.' });
        return;
      }
      const existing = await db
        .select()
        .from(channelPollVotes)
        .where(and(eq(channelPollVotes.pollId, pollId), eq(channelPollVotes.userId, req.authUser!.id)));
      const alreadyThis = existing.find((v) => v.optionId === optionId);
      if (alreadyThis) {
        await db.delete(channelPollVotes).where(eq(channelPollVotes.id, alreadyThis.id));
      } else {
        if (!poll.allowMultiple && existing.length > 0) {
          await db
            .delete(channelPollVotes)
            .where(and(eq(channelPollVotes.pollId, pollId), eq(channelPollVotes.userId, req.authUser!.id)));
        }
        await db
          .insert(channelPollVotes)
          .values({ pollId, optionId, userId: req.authUser!.id })
          .onConflictDoNothing();
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Vote channel poll error:', error);
      res.status(500).json({ error: 'Unable to record poll vote.' });
    }
  });

  app.get('/api/channels/:id/analytics', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      if (!Number.isInteger(channelId)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const [mem] = await db
        .select()
        .from(channelMembers)
        .where(
          and(
            eq(channelMembers.channelId, channelId),
            eq(channelMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);
      if (!mem || (mem.role !== 'owner' && mem.role !== 'admin')) {
        res.status(403).json({ error: 'Channel analytics are restricted to owners and admins.' });
        return;
      }
      const [members, postsRows, pollsRows] = await Promise.all([
        db.select().from(channelMembers).where(eq(channelMembers.channelId, channelId)),
        db.select().from(channelPosts).where(eq(channelPosts.channelId, channelId)),
        db.select().from(channelPolls).where(eq(channelPolls.channelId, channelId)),
      ]);
      const postIds = postsRows.map((p) => p.id);
      const [reactCountRow, commentCountRow] =
        postIds.length > 0
          ? await Promise.all([
              db
                .select({ count: sql<number>`count(*)::int` })
                .from(channelPostReactions)
                .where(inArray(channelPostReactions.postId, postIds)),
              db
                .select({ count: sql<number>`count(*)::int` })
                .from(channelPostComments)
                .where(inArray(channelPostComments.postId, postIds)),
            ])
          : [[{ count: 0 }], [{ count: 0 }]];
      const totalViews = postsRows.reduce((acc, p) => acc + (p.viewsCount || 0), 0);
      const totalReactions = reactCountRow[0]?.count ?? 0;
      const totalComments = commentCountRow[0]?.count ?? 0;
      const adminsCount = members.filter((m) => m.role === 'owner' || m.role === 'admin').length;
      const engagementRatePct =
        totalViews > 0 ? Math.min(100, Math.round(((totalReactions + totalComments) / totalViews) * 1000) / 10) : 0;

      res.json({
        analytics: {
          channelId,
          followersCount: members.length,
          postsCount: postsRows.length,
          pollsCount: pollsRows.length,
          totalViews,
          totalReactions,
          totalComments,
          engagementRatePct,
          adminsCount,
        },
      });
    } catch (error) {
      console.error('Channel analytics error:', error);
      res.status(500).json({ error: 'Unable to load channel analytics.' });
    }
  });

  app.get('/api/channels/:id/members', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      if (!Number.isInteger(channelId)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const [mem] = await db
        .select()
        .from(channelMembers)
        .where(
          and(
            eq(channelMembers.channelId, channelId),
            eq(channelMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);
      if (!mem || (mem.role !== 'owner' && mem.role !== 'admin')) {
        res.status(403).json({ error: 'Only channel admins can inspect followers.' });
        return;
      }
      const rows = await db
        .select({
          role: channelMembers.role,
          joinedAt: channelMembers.joinedAt,
          id: users.id,
          displayName: users.displayName,
          username: users.username,
          avatarUrl: users.avatarUrl,
        })
        .from(channelMembers)
        .innerJoin(users, eq(channelMembers.userId, users.id))
        .where(eq(channelMembers.channelId, channelId))
        .orderBy(desc(channelMembers.joinedAt))
        .limit(100);
      res.json({ members: rows });
    } catch (error) {
      console.error('List channel members error:', error);
      res.status(500).json({ error: 'Unable to load channel members.' });
    }
  });

  app.patch('/api/channels/:id/members/:targetUserId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number(req.params['id']);
      const targetUserId = Number(req.params['targetUserId']);
      const role = req.body?.role === 'admin' ? 'admin' : 'follower';
      if (!Number.isInteger(channelId) || !Number.isInteger(targetUserId)) {
        res.status(400).json({ error: 'Invalid IDs.' });
        return;
      }
      const [chan] = await db.select().from(channels).where(eq(channels.id, channelId)).limit(1);
      if (!chan || chan.ownerId !== req.authUser!.id) {
        res.status(403).json({ error: 'Only the channel owner can assign or revoke admins.' });
        return;
      }
      if (targetUserId === chan.ownerId) {
        res.status(400).json({ error: 'Owner role cannot be changed.' });
        return;
      }
      await db
        .update(channelMembers)
        .set({ role })
        .where(
          and(
            eq(channelMembers.channelId, channelId),
            eq(channelMembers.userId, targetUserId),
          ),
        );
      res.json({ ok: true, role });
    } catch (error) {
      console.error('Update channel member role error:', error);
      res.status(500).json({ error: 'Unable to update channel role.' });
    }
  });

  // =========================================================================
  // 6. COMMUNITIES (MULTI-GROUP HUBS, ANNOUNCEMENTS, INVITES, ADMINS)
  // =========================================================================

  app.get('/api/communities-hub', requireAuth, async (req: AuthRequest, res) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
      const rows = q
        ? await db
            .select()
            .from(communities)
            .where(
              and(
                eq(communities.isSuspended, false),
                or(
                  ilike(communities.name, `%${q}%`),
                  ilike(communities.description, `%${q}%`),
                  ilike(communities.category, `%${q}%`),
                ),
              ),
            )
            .orderBy(desc(communities.updatedAt))
            .limit(60)
        : await db
            .select()
            .from(communities)
            .where(eq(communities.isSuspended, false))
            .orderBy(desc(communities.updatedAt))
            .limit(60);

      if (rows.length === 0) {
        res.json({ communities: [] });
        return;
      }

      const commIds = rows.map((c) => c.id);
      const [members, groups, anns] = await Promise.all([
        db.select().from(communityMembers).where(inArray(communityMembers.communityId, commIds)),
        db.select().from(communityGroups).where(inArray(communityGroups.communityId, commIds)),
        db
          .select()
          .from(communityAnnouncements)
          .where(inArray(communityAnnouncements.communityId, commIds)),
      ]);

      const pendingReqs = await db
        .select({ communityId: communityJoinRequests.communityId })
        .from(communityJoinRequests)
        .where(
          and(
            eq(communityJoinRequests.userId, req.authUser!.id),
            eq(communityJoinRequests.status, 'pending'),
            inArray(communityJoinRequests.communityId, commIds),
          ),
        );
      const pendingSet = new Set(pendingReqs.map((p) => p.communityId));

      res.json({
        communities: rows.map((c) => {
          const cMem = members.filter((m) => m.communityId === c.id);
          const myMem = cMem.find((m) => m.userId === req.authUser!.id);
          return {
            ...c,
            membersCount: cMem.length,
            groupsCount: groups.filter((g) => g.communityId === c.id).length,
            announcementsCount: anns.filter((a) => a.communityId === c.id).length,
            isJoined: Boolean(myMem),
            hasPendingRequest: pendingSet.has(c.id),
            myRole: myMem?.role ?? null,
          };
        }),
      });
    } catch (error) {
      console.error('List communities hub error:', error);
      res.status(500).json({ error: 'Unable to load communities.' });
    }
  });

  const createCommunitySchema = z.object({
    name: z.string().trim().min(2, 'Community name must be at least 2 characters.').max(80),
    description: z.string().trim().max(320).optional(),
    category: z.string().trim().max(40).optional(),
    circleType: z.enum(['private', 'family', 'friends', 'professional']).optional(),
    isPrivate: z.boolean().optional(),
    requireApproval: z.boolean().optional(),
    coverImageUrl: z.string().trim().max(400).optional(),
    avatarUrl: z.string().trim().max(400).optional(),
    rulesText: z.string().trim().max(1500).optional(),
  });

  app.post('/api/communities-hub', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createCommunitySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid community details.' });
        return;
      }
      const inviteCode = `DC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const [created] = await db
        .insert(communities)
        .values({
          ownerId: req.authUser!.id,
          name: parsed.data.name,
          description: parsed.data.description || '',
          category: parsed.data.category || 'Technology',
          circleType: parsed.data.circleType || 'private',
          isPrivate: parsed.data.isPrivate ?? false,
          requireApproval: parsed.data.requireApproval ?? false,
          coverImageUrl: parsed.data.coverImageUrl || '',
          avatarUrl: parsed.data.avatarUrl || '',
          rulesText: parsed.data.rulesText || '',
          inviteCode,
        })
        .returning();

      await db.insert(communityMembers).values({
        communityId: created.id,
        userId: req.authUser!.id,
        role: 'owner',
      });

      // Automatically create a default "General Lobby" group inside this community
      const [lobby] = await db
        .insert(conversations)
        .values({
          type: 'group',
          name: `${created.name} · General`,
          description: `General discussion group for ${created.name}.`,
          category: created.category,
          createdById: req.authUser!.id,
        })
        .returning();

      await db.insert(conversationMembers).values({
        conversationId: lobby.id,
        userId: req.authUser!.id,
        role: 'owner',
      });

      await db.insert(communityGroups).values({
        communityId: created.id,
        conversationId: lobby.id,
        addedById: req.authUser!.id,
      });

      res.status(201).json({ community: created });
    } catch (error) {
      console.error('Create community error:', error);
      res.status(500).json({ error: 'Unable to create community.' });
    }
  });

  app.post('/api/communities-hub/join-code', requireAuth, async (req: AuthRequest, res) => {
    try {
      const code = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim().toUpperCase() : '';
      if (!code) {
        res.status(400).json({ error: 'Enter a valid community invite code.' });
        return;
      }
      const [comm] = await db
        .select()
        .from(communities)
        .where(and(eq(communities.inviteCode, code), eq(communities.isSuspended, false)))
        .limit(1);
      if (!comm) {
        res.status(404).json({ error: 'No active community matches that invite code.' });
        return;
      }
      await db
        .insert(communityMembers)
        .values({ communityId: comm.id, userId: req.authUser!.id, role: 'member' })
        .onConflictDoNothing();
      res.json({ communityId: comm.id, name: comm.name });
    } catch (error) {
      console.error('Join by invite code error:', error);
      res.status(500).json({ error: 'Unable to join community.' });
    }
  });

  app.post('/api/communities-hub/:id/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = Number(req.params['id']);
      if (!Number.isInteger(communityId)) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      await db
        .insert(communityMembers)
        .values({ communityId, userId: req.authUser!.id, role: 'member' })
        .onConflictDoNothing();
      res.json({ isJoined: true });
    } catch (error) {
      console.error('Join community error:', error);
      res.status(500).json({ error: 'Unable to join community.' });
    }
  });

  app.delete('/api/communities-hub/:id/leave', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = Number(req.params['id']);
      if (!Number.isInteger(communityId)) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const [comm] = await db
        .select()
        .from(communities)
        .where(eq(communities.id, communityId))
        .limit(1);
      if (comm && comm.ownerId === req.authUser!.id) {
        res.status(400).json({ error: 'Community owner cannot leave their own community.' });
        return;
      }
      await db
        .delete(communityMembers)
        .where(
          and(
            eq(communityMembers.communityId, communityId),
            eq(communityMembers.userId, req.authUser!.id),
          ),
        );
      res.json({ isJoined: false });
    } catch (error) {
      console.error('Leave community error:', error);
      res.status(500).json({ error: 'Unable to leave community.' });
    }
  });

  app.get('/api/communities-hub/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = Number(req.params['id']);
      if (!Number.isInteger(communityId)) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const [comm] = await db
        .select()
        .from(communities)
        .where(eq(communities.id, communityId))
        .limit(1);
      if (!comm || comm.isSuspended) {
        res.status(404).json({ error: 'Community not found.' });
        return;
      }

      const [memberRows, groupLinks, annRows] = await Promise.all([
        db
          .select({ role: communityMembers.role, user: users })
          .from(communityMembers)
          .innerJoin(users, eq(communityMembers.userId, users.id))
          .where(eq(communityMembers.communityId, communityId)),
        db
          .select({ conv: conversations })
          .from(communityGroups)
          .innerJoin(conversations, eq(communityGroups.conversationId, conversations.id))
          .where(eq(communityGroups.communityId, communityId)),
        db
          .select({
            ann: communityAnnouncements,
            authorDisplayName: users.displayName,
            authorUsername: users.username,
            authorAvatarUrl: users.avatarUrl,
          })
          .from(communityAnnouncements)
          .leftJoin(users, eq(communityAnnouncements.authorId, users.id))
          .where(eq(communityAnnouncements.communityId, communityId))
          .orderBy(desc(communityAnnouncements.isPinned), desc(communityAnnouncements.createdAt))
          .limit(50),
      ]);

      const groupIds = groupLinks.map((g) => g.conv.id);
      const grpMembers =
        groupIds.length > 0
          ? await db
              .select({
                conversationId: conversationMembers.conversationId,
                userId: conversationMembers.userId,
              })
              .from(conversationMembers)
              .where(inArray(conversationMembers.conversationId, groupIds))
          : [];

      const myMem = memberRows.find((m) => m.user.id === req.authUser!.id);

      res.json({
        community: {
          ...comm,
          membersCount: memberRows.length,
          groupsCount: groupLinks.length,
          announcementsCount: annRows.length,
          isJoined: Boolean(myMem),
          myRole: myMem?.role ?? null,
        },
        groups: groupLinks.map((g) => {
          const membersOfGroup = grpMembers.filter((m) => m.conversationId === g.conv.id);
          return {
            id: g.conv.id,
            name: g.conv.name || 'Community Group',
            description: g.conv.description,
            avatarUrl: g.conv.avatarUrl,
            membersCount: membersOfGroup.length,
            isMember: membersOfGroup.some((m) => m.userId === req.authUser!.id),
          };
        }),
        announcements: annRows.map((a) => ({
          id: a.ann.id,
          title: a.ann.title,
          body: a.ann.body,
          isPinned: a.ann.isPinned,
          createdAt: a.ann.createdAt,
          author: a.ann.authorId
            ? {
                id: a.ann.authorId,
                displayName: a.authorDisplayName || 'Admin',
                username: a.authorUsername || 'admin',
                avatarUrl: a.authorAvatarUrl || '',
              }
            : null,
        })),
        members: memberRows.map((m) => ({
          id: m.user.id,
          displayName: m.user.displayName,
          username: m.user.username,
          avatarUrl: m.user.avatarUrl,
          role: m.role,
          presenceStatus: m.user.showOnlineStatus ? m.user.presenceStatus : 'offline',
        })),
      });
    } catch (error) {
      console.error('Get community detail error:', error);
      res.status(500).json({ error: 'Unable to load community details.' });
    }
  });

  app.patch('/api/communities-hub/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = Number(req.params['id']);
      if (!Number.isInteger(communityId)) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const [myMem] = await db
        .select()
        .from(communityMembers)
        .where(
          and(
            eq(communityMembers.communityId, communityId),
            eq(communityMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);
      if (!myMem || (myMem.role !== 'owner' && myMem.role !== 'admin')) {
        res.status(403).json({ error: 'Only community owners and admins can edit settings.' });
        return;
      }
      const updates: Partial<typeof communities.$inferInsert> = { updatedAt: new Date() };
      if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
        updates.name = req.body.name.trim().slice(0, 80);
      }
      if (typeof req.body?.description === 'string') {
        updates.description = req.body.description.trim().slice(0, 320);
      }
      if (typeof req.body?.category === 'string' && req.body.category.trim()) {
        updates.category = req.body.category.trim().slice(0, 40);
      }
      if (typeof req.body?.coverImageUrl === 'string') {
        const url = req.body.coverImageUrl.trim();
        if (!url || /^https?:\/\//i.test(url) || url.startsWith('/api/')) {
          updates.coverImageUrl = url.slice(0, 400);
        }
      }
      if (typeof req.body?.avatarUrl === 'string') {
        const url = req.body.avatarUrl.trim();
        if (!url || /^https?:\/\//i.test(url) || url.startsWith('/api/')) {
          updates.avatarUrl = url.slice(0, 400);
        }
      }
      if (typeof req.body?.rulesText === 'string') {
        updates.rulesText = req.body.rulesText.trim().slice(0, 1500);
      }
      if (typeof req.body?.isPrivate === 'boolean') {
        updates.isPrivate = req.body.isPrivate;
      }
      if (typeof req.body?.requireApproval === 'boolean') {
        updates.requireApproval = req.body.requireApproval;
      }
      const [updated] = await db
        .update(communities)
        .set(updates)
        .where(eq(communities.id, communityId))
        .returning();
      res.json({ community: updated });
    } catch (error) {
      console.error('Update community error:', error);
      res.status(500).json({ error: 'Unable to update community.' });
    }
  });

  // Create a new group inside a community OR join an existing community group
  app.post('/api/communities-hub/:id/groups', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = Number(req.params['id']);
      if (!Number.isInteger(communityId)) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const [myMem] = await db
        .select()
        .from(communityMembers)
        .where(
          and(
            eq(communityMembers.communityId, communityId),
            eq(communityMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);
      if (!myMem || (myMem.role !== 'owner' && myMem.role !== 'admin')) {
        res.status(403).json({ error: 'Only community admins can add groups.' });
        return;
      }

      const existingConversationId = Number(req.body?.conversationId);
      if (Number.isInteger(existingConversationId) && existingConversationId > 0) {
        const mem = await isConversationMember(existingConversationId, req.authUser!.id);
        if (!mem) {
          res.status(403).json({ error: 'You must be a member of that group to link it.' });
          return;
        }
        await db
          .insert(communityGroups)
          .values({
            communityId,
            conversationId: existingConversationId,
            addedById: req.authUser!.id,
          })
          .onConflictDoNothing();
        res.status(201).json({ conversationId: existingConversationId });
        return;
      }

      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ error: 'Group name must be 2–80 characters.' });
        return;
      }

      const [conv] = await db
        .insert(conversations)
        .values({
          type: 'group',
          name,
          description,
          createdById: req.authUser!.id,
        })
        .returning();

      await db.insert(conversationMembers).values({
        conversationId: conv.id,
        userId: req.authUser!.id,
        role: 'owner',
      });

      await db.insert(communityGroups).values({
        communityId,
        conversationId: conv.id,
        addedById: req.authUser!.id,
      });

      res.status(201).json({ conversationId: conv.id });
    } catch (error) {
      console.error('Add community group error:', error);
      res.status(500).json({ error: 'Unable to add group to community.' });
    }
  });

  app.post(
    '/api/communities-hub/:id/groups/:convId/join',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const communityId = Number(req.params['id']);
        const convId = Number(req.params['convId']);
        if (!Number.isInteger(communityId) || !Number.isInteger(convId)) {
          res.status(400).json({ error: 'Invalid IDs.' });
          return;
        }
        const [myMem] = await db
          .select()
          .from(communityMembers)
          .where(
            and(
              eq(communityMembers.communityId, communityId),
              eq(communityMembers.userId, req.authUser!.id),
            ),
          )
          .limit(1);
        if (!myMem) {
          res.status(403).json({ error: 'Join the community first to enter its groups.' });
          return;
        }
        await db
          .insert(conversationMembers)
          .values({ conversationId: convId, userId: req.authUser!.id, role: 'member' })
          .onConflictDoNothing();
        res.json({ ok: true, conversationId: convId });
      } catch (error) {
        console.error('Join community group error:', error);
        res.status(500).json({ error: 'Unable to join community group.' });
      }
    },
  );

  app.post(
    '/api/communities-hub/:id/announcements',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const communityId = Number(req.params['id']);
        const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
        const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
        if (!Number.isInteger(communityId) || title.length < 2 || body.length < 2) {
          res.status(400).json({ error: 'Announcement title and message are required.' });
          return;
        }
        const [myMem] = await db
          .select()
          .from(communityMembers)
          .where(
            and(
              eq(communityMembers.communityId, communityId),
              eq(communityMembers.userId, req.authUser!.id),
            ),
          )
          .limit(1);
        if (!myMem || !['owner', 'admin', 'moderator'].includes(myMem.role)) {
          res.status(403).json({ error: 'Only community admins or moderators can publish announcements.' });
          return;
        }

        const [ann] = await db
          .insert(communityAnnouncements)
          .values({
            communityId,
            authorId: req.authUser!.id,
            title,
            body,
            isPinned: Boolean(req.body?.isPinned),
          })
          .returning();

        // Notify community members
        const members = await db
          .select({ userId: communityMembers.userId })
          .from(communityMembers)
          .where(eq(communityMembers.communityId, communityId));
        for (const m of members) {
          if (m.userId === req.authUser!.id) continue;
          const notif = await createNotificationRow({
            userId: m.userId,
            type: 'group_update',
            title: `Community Announcement: ${title}`,
            body: body.slice(0, 140),
          });
          if (notif) {
            realtimeHub.sendToUser(m.userId, { type: 'notification:created', notification: notif });
          }
        }

        res.status(201).json({ announcement: ann });
      } catch (error) {
        console.error('Community announcement error:', error);
        res.status(500).json({ error: 'Unable to publish announcement.' });
      }
    },
  );

  app.patch(
    '/api/communities-hub/:id/announcements/:annId/pin',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const communityId = Number(req.params['id']);
        const annId = Number(req.params['annId']);
        const isPinned = Boolean(req.body?.isPinned);
        if (!Number.isInteger(communityId) || !Number.isInteger(annId)) {
          res.status(400).json({ error: 'Invalid IDs.' });
          return;
        }
        const [myMem] = await db
          .select()
          .from(communityMembers)
          .where(
            and(
              eq(communityMembers.communityId, communityId),
              eq(communityMembers.userId, req.authUser!.id),
            ),
          )
          .limit(1);
        if (!myMem || !['owner', 'admin', 'moderator'].includes(myMem.role)) {
          res.status(403).json({ error: 'Only admins or moderators can pin announcements.' });
          return;
        }
        const [updated] = await db
          .update(communityAnnouncements)
          .set({ isPinned })
          .where(
            and(
              eq(communityAnnouncements.id, annId),
              eq(communityAnnouncements.communityId, communityId),
            ),
          )
          .returning();
        if (!updated) {
          res.status(404).json({ error: 'Announcement not found.' });
          return;
        }
        res.json({ announcement: updated });
      } catch (error) {
        console.error('Pin announcement error:', error);
        res.status(500).json({ error: 'Unable to update pin state.' });
      }
    },
  );

  app.patch(
    '/api/communities-hub/:id/members/:targetUserId',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const communityId = Number(req.params['id']);
        const targetUserId = Number(req.params['targetUserId']);
        const action = req.body?.action; // 'promote' | 'promote_mod' | 'demote' | 'remove'
        if (
          !Number.isInteger(communityId) ||
          !Number.isInteger(targetUserId) ||
          !['promote', 'promote_mod', 'demote', 'remove'].includes(action)
        ) {
          res.status(400).json({ error: 'Invalid member management action.' });
          return;
        }
        const [myMem] = await db
          .select()
          .from(communityMembers)
          .where(
            and(
              eq(communityMembers.communityId, communityId),
              eq(communityMembers.userId, req.authUser!.id),
            ),
          )
          .limit(1);
        if (!myMem || (myMem.role !== 'owner' && myMem.role !== 'admin')) {
          res.status(403).json({ error: 'Only community admins can manage members.' });
          return;
        }
        const [comm] = await db
          .select()
          .from(communities)
          .where(eq(communities.id, communityId))
          .limit(1);
        if (comm && comm.ownerId === targetUserId) {
          res.status(400).json({ error: 'Community owner role cannot be modified.' });
          return;
        }
        if (action === 'remove') {
          await db
            .delete(communityMembers)
            .where(
              and(
                eq(communityMembers.communityId, communityId),
                eq(communityMembers.userId, targetUserId),
              ),
            );
        } else {
          const nextRole =
            action === 'promote' ? 'admin' : action === 'promote_mod' ? 'moderator' : 'member';
          await db
            .update(communityMembers)
            .set({ role: nextRole })
            .where(
              and(
                eq(communityMembers.communityId, communityId),
                eq(communityMembers.userId, targetUserId),
              ),
            );
        }
        res.json({ ok: true });
      } catch (error) {
        console.error('Community member action error:', error);
        res.status(500).json({ error: 'Unable to update community member.' });
      }
    },
  );

  // =========================================================================
  // 7. TWO-STEP VERIFICATION (2FA), SESSIONS & STORAGE USAGE
  // =========================================================================

  app.post('/api/me/2fa/enable', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      if (!/^\d{6}$/.test(pin)) {
        res.status(400).json({ error: 'Two-step verification PIN must be exactly 6 digits.' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({
          twoFactorEnabled: true,
          twoFactorPinHash: hashPassword(pin),
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.authUser!.id))
        .returning();
      res.json({
        user: sanitizeUser(updated, true),
        message: 'Two-step verification enabled for your account.',
      });
    } catch (error) {
      console.error('Enable 2FA error:', error);
      res.status(500).json({ error: 'Unable to enable two-step verification.' });
    }
  });

  app.post('/api/me/2fa/disable', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      const user = req.authUser!;
      if (user.twoFactorPinHash && !verifyPassword(pin, user.twoFactorPinHash)) {
        res.status(403).json({ error: 'Current 6-digit PIN is incorrect.' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({
          twoFactorEnabled: false,
          twoFactorPinHash: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();
      res.json({
        user: sanitizeUser(updated, true),
        message: 'Two-step verification disabled.',
      });
    } catch (error) {
      console.error('Disable 2FA error:', error);
      res.status(500).json({ error: 'Unable to disable two-step verification.' });
    }
  });

  app.get('/api/me/sessions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const existing = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.userId, req.authUser!.id))
        .orderBy(desc(userSessions.lastActiveAt))
        .limit(30);

      if (existing.length === 0) {
        const ua = String(req.headers['user-agent'] || 'Web Browser').slice(0, 180);
        const browserName = /Edg\//i.test(ua)
          ? 'Microsoft Edge'
          : /Firefox\//i.test(ua)
            ? 'Firefox'
            : /Chrome\//i.test(ua)
              ? 'Chrome'
              : /Safari\//i.test(ua)
                ? 'Safari'
                : 'Browser';
        const osName = /Android/i.test(ua)
          ? 'Android'
          : /iPhone|iPad/i.test(ua)
            ? 'iOS'
            : /Mac/i.test(ua)
              ? 'macOS'
              : /Windows/i.test(ua)
                ? 'Windows'
                : 'Desktop';
        const deviceLabel = `${browserName} on ${osName}`;
        const [created] = await db
          .insert(userSessions)
          .values({
            userId: req.authUser!.id,
            deviceLabel,
            browserName,
            osName,
            isQrLinked: false,
            userAgent: ua,
            ipHint: String(req.ip || 'local').slice(0, 40),
          })
          .returning();
        res.json({ sessions: [created], currentSessionId: req.authSessionId ?? null });
        return;
      }

      res.json({ sessions: existing, currentSessionId: req.authSessionId ?? null });
    } catch (error) {
      console.error('List sessions error:', error);
      res.status(500).json({ error: 'Unable to load login sessions.' });
    }
  });

  app.patch('/api/me/sessions/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params['id']);
      const deviceLabel =
        typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.trim() : '';
      if (!Number.isInteger(sessionId) || deviceLabel.length < 2 || deviceLabel.length > 80) {
        res.status(400).json({ error: 'Device name must be between 2 and 80 characters.' });
        return;
      }
      const [updated] = await db
        .update(userSessions)
        .set({ deviceLabel })
        .where(
          and(eq(userSessions.id, sessionId), eq(userSessions.userId, req.authUser!.id)),
        )
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Linked device not found.' });
        return;
      }
      res.json({ session: updated });
    } catch (error) {
      console.error('Rename session error:', error);
      res.status(500).json({ error: 'Unable to rename linked device.' });
    }
  });

  app.delete('/api/me/sessions/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const sessionId = Number(req.params['id']);
      if (!Number.isInteger(sessionId)) {
        res.status(400).json({ error: 'Invalid session ID.' });
        return;
      }
      const [revoked] = await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(
          and(eq(userSessions.id, sessionId), eq(userSessions.userId, req.authUser!.id)),
        )
        .returning();
      if (!revoked) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      realtimeHub.disconnectSession(sessionId);
      res.json({ ok: true, session: revoked });
    } catch (error) {
      console.error('Revoke session error:', error);
      res.status(500).json({ error: 'Unable to revoke session.' });
    }
  });

  app.post('/api/me/sessions/logout-others', requireAuth, async (req: AuthRequest, res) => {
    try {
      const activeSessions = await db
        .select()
        .from(userSessions)
        .where(
          and(
            eq(userSessions.userId, req.authUser!.id),
            sql`${userSessions.revokedAt} IS NULL`,
          ),
        );
      const currentSid = req.authSessionId ?? null;
      const toRevoke = activeSessions.filter((s) => s.id !== currentSid);
      const now = new Date();
      for (const s of toRevoke) {
        await db
          .update(userSessions)
          .set({ revokedAt: now })
          .where(eq(userSessions.id, s.id));
        realtimeHub.disconnectSession(s.id);
      }
      res.json({ ok: true, revokedCount: toRevoke.length });
    } catch (error) {
      console.error('Logout all other sessions error:', error);
      res.status(500).json({ error: 'Unable to log out other devices.' });
    }
  });

  app.get('/api/me/storage', requireAuth, async (req: AuthRequest, res) => {
    try {
      const myMessages = await db
        .select({
          attachmentSize: messages.attachmentSize,
          attachmentMime: messages.attachmentMime,
          messageType: messages.messageType,
        })
        .from(messages)
        .where(
          and(
            eq(messages.senderId, req.authUser!.id),
            sql`${messages.attachmentUrl} IS NOT NULL`,
          ),
        );

      let imagesBytes = 0;
      let videosBytes = 0;
      let audioBytes = 0;
      let documentsBytes = 0;
      for (const m of myMessages) {
        const sz = m.attachmentSize || 0;
        const mime = m.attachmentMime || '';
        if (mime.startsWith('image/') || m.messageType === 'image') imagesBytes += sz;
        else if (mime.startsWith('video/') || m.messageType === 'video') videosBytes += sz;
        else if (mime.startsWith('audio/') || m.messageType === 'audio') audioBytes += sz;
        else documentsBytes += sz;
      }

      res.json({
        storage: {
          totalBytes: imagesBytes + videosBytes + audioBytes + documentsBytes,
          totalFiles: myMessages.length,
          imagesBytes,
          videosBytes,
          audioBytes,
          documentsBytes,
        },
      });
    } catch (error) {
      console.error('Storage usage error:', error);
      res.status(500).json({ error: 'Unable to compute storage usage.' });
    }
  });

  // =========================================================================
  // 8. DEEP AI MESSAGING ASSISTANT (REAL GEMINI API — SUMMARIZE, TRANSLATE TE/EN, GRAMMAR, REWRITE, REPLY SUGGESTIONS, VOICE-TO-TEXT)
  // =========================================================================

  const aiMessagingSchema = z.object({
    action: z.enum([
      'summarize',
      'translate',
      'grammar',
      'rewrite',
      'reply_suggestions',
      'semantic_search',
    ]),
    text: z.string().trim().min(1, 'Provide message text for AI assistance.').max(14000),
    query: z.string().trim().max(400).optional(),
    targetLanguage: z.string().trim().max(40).optional(),
    tone: z.string().trim().max(40).optional(),
  });

  app.post('/api/ai/messaging/assist', requireAuth, async (req: AuthRequest, res) => {
    const model = 'gemini-4-hydrogen';
    const featureKey = req.body?.action === 'translate' ? 'translate' : 'messaging_assist';
    try {
      const parsed = aiMessagingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid AI assist request.' });
        return;
      }

      await enforceAiQuota(req.authUser!, featureKey, model);

      const ai = getAiClient();
      const { action, text, query, targetLanguage, tone } = parsed.data;
      let prompt = '';
      if (action === 'summarize') {
        prompt = `Summarize this Deep Connect chat conversation into 3-5 crisp, clear bullet points highlighting decisions, key facts, and next steps. Do not invent information.\n\nConversation:\n${text}`;
      } else if (action === 'translate') {
        const lang = targetLanguage || 'Telugu';
        prompt = `Translate the following message accurately and naturally into ${lang}. Return ONLY the translated text without quotes or commentary.\n\nMessage:\n${text}`;
      } else if (action === 'grammar') {
        prompt = `Correct grammar, spelling, and punctuation in the following message while preserving its original meaning and language. Return ONLY the corrected message.\n\nMessage:\n${text}`;
      } else if (action === 'rewrite') {
        const style = tone || 'clear and professional';
        prompt = `Rewrite the following message so it sounds ${style} and concise. Return ONLY the rewritten message.\n\nMessage:\n${text}`;
      } else if (action === 'semantic_search') {
        const searchPrompt = query || 'relevant messages';
        prompt = `You are searching a Deep Connect chat history using natural language.\nUser search query: "${searchPrompt}"\n\nMessages (each formatted as [ID:<number>] Sender: text):\n${text}\n\nReturn ONLY a JSON object with exact keys: {"matchedIds": [number, ...], "summary": "one short helpful sentence answering the search query based only on matched messages"}. If nothing matches, return {"matchedIds": [], "summary": "No matching messages found."}.`;
      } else {
        prompt = `Based on the recent chat messages below, suggest exactly 3 short, natural, helpful replies the user can tap to send. Match the language (English, Telugu, or Hindi) of the latest message. Return ONLY a JSON array of 3 strings, e.g. ["Reply 1", "Reply 2", "Reply 3"].\n\nRecent messages:\n${text}`;
      }

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
      });

      const output = (response.text || '').trim();
      if (!output) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please retry.' });
        return;
      }

      await recordAiUsage({
        userId: req.authUser!.id,
        feature: featureKey,
        model,
        inputChars: text.length,
        outputChars: output.length,
      });

      if (action === 'semantic_search') {
        let matchedIds: number[] = [];
        let summary = 'Search complete.';
        try {
          const cleaned = output.replace(/^```json\s*|\s*```$/g, '').trim();
          const obj = JSON.parse(cleaned) as { matchedIds?: unknown; summary?: unknown };
          if (Array.isArray(obj.matchedIds)) {
            matchedIds = obj.matchedIds
              .map((v) => Number(v))
              .filter((n) => Number.isInteger(n) && n > 0)
              .slice(0, 25);
          }
          if (typeof obj.summary === 'string' && obj.summary.trim()) {
            summary = obj.summary.trim();
          }
        } catch {
          summary = output.slice(0, 240);
        }
        res.json({ result: summary, matchedIds });
        return;
      }

      if (action === 'reply_suggestions') {
        let suggestions: string[] = [];
        try {
          const cleaned = output.replace(/^```json\s*|\s*```$/g, '').trim();
          const arr = JSON.parse(cleaned);
          if (Array.isArray(arr)) {
            suggestions = arr.filter((s): s is string => typeof s === 'string').slice(0, 3);
          }
        } catch {
          suggestions = output
            .split('\n')
            .map((l) => l.replace(/^[-*\d.)\s"]+/, '').replace(/"+$/, '').trim())
            .filter(Boolean)
            .slice(0, 3);
        }
        res.json({ result: output, suggestions });
        return;
      }

      res.json({ result: output });
    } catch (error) {
      if (error instanceof AiQuotaError) {
        res.status(error.status).json({ error: error.message, code: error.code, resetsAt: error.resetsAt });
        return;
      }
      await recordAiUsage({
        userId: req.authUser!.id,
        feature: featureKey,
        model,
        status: 'error',
      });
      console.error('AI messaging assist error:', error);
      const msg = error instanceof Error ? error.message : 'Deep AI messaging request failed.';
      res.status(502).json({ error: msg });
    }
  });

  app.post(
    '/api/ai/messaging/transcribe',
    requireAuth,
    (req, res, next) => {
      audioTranscribeUpload.single('audio')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Audio upload failed.' });
          return;
        }
        next();
      });
    },
    async (req: AuthRequest, res) => {
      const model = 'gemini-3.5-transcribe';
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Audio recording file is required for transcription.' });
          return;
        }
        await enforceAiQuota(req.authUser!, 'transcribe', model);
        const ai = getAiClient();
        const base64Audio = req.file.buffer.toString('base64');
        const cleanMime = req.file.mimetype.split(';')[0].trim() || 'audio/webm';

        const response = await ai.models.generateContent({
          model,
          contents: {
            parts: [
              { inlineData: { data: base64Audio, mimeType: cleanMime } },
              {
                text: 'Transcribe this voice message accurately in the original spoken language (English, Telugu, Hindi, or mixed). Return ONLY the transcript.',
              },
            ],
          },
        });

        const transcript = (response.text || '').trim();
        if (!transcript) {
          res.status(502).json({ error: 'Could not transcribe audio. Please speak clearly and retry.' });
          return;
        }

        await recordAiUsage({
          userId: req.authUser!.id,
          feature: 'transcribe',
          model,
          inputChars: Math.round(req.file.size / 10),
          outputChars: transcript.length,
        });

        res.json({ transcript, model });
      } catch (error) {
        if (error instanceof AiQuotaError) {
          res.status(error.status).json({ error: error.message, code: error.code, resetsAt: error.resetsAt });
          return;
        }
        await recordAiUsage({
          userId: req.authUser!.id,
          feature: 'transcribe',
          model,
          status: 'error',
        });
        console.error('Voice-to-text transcribe error:', error);
        const msg = error instanceof Error ? error.message : 'Voice transcription failed.';
        res.status(502).json({ error: msg });
      }
    },
  );

  // =========================================================================
  // AUTO-SUBTITLES FOR RECORDED VIDEO REPLIES (GEMINI 3.5 TRANSCRIBE v1beta)
  // =========================================================================
  app.post(
    '/api/ai/messaging/video-subtitles',
    requireAuth,
    (req, res, next) => {
      subtitleMediaUpload.single('media')(req, res, (err) => {
        if (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Media upload failed for subtitles.',
          });
          return;
        }
        next();
      });
    },
    async (req: AuthRequest, res) => {
      const model = 'gemini-3.5-transcribe';
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Recorded audio or video file is required.' });
          return;
        }

        const rawDuration = Number(req.body?.durationSec);
        const durationSec =
          Number.isFinite(rawDuration) && rawDuration > 0
            ? Math.min(120, Math.max(1, rawDuration))
            : 10;

        await enforceAiQuota(req.authUser!, 'transcribe', model);
        const base64Data = req.file.buffer.toString('base64');
        const cleanMime = req.file.mimetype.split(';')[0].trim().toLowerCase() || 'audio/webm';
        const isVideo = cleanMime.startsWith('video/');

        let transcript = '';
        if (isVideo) {
          // Multimodal video fallback via Interactions API if client did not provide a separate audio track
          const ai = getAiClient();
          const interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: [
              { type: 'video', mime_type: cleanMime, data: base64Data },
              {
                type: 'text',
                text: 'Transcribe the spoken words in this short video reply verbatim in the original spoken language (English, Telugu, Hindi, or mixed). Return ONLY the spoken text with no timestamps or commentary. If there is no speech, return EMPTY.',
              },
            ],
            store: false,
          });
          transcript = (interaction.output_text || '').trim();
        } else {
          const audioAi = getAudioAiClient();
          const interaction = await audioAi.interactions.create({
            model,
            input: [
              { type: 'audio', mime_type: cleanMime, data: base64Data },
              {
                type: 'text',
                text: 'Transcribe this spoken audio verbatim in the original spoken language (English, Telugu, Hindi, or mixed). Return ONLY the spoken text with no timestamps or extra labels. If there is no clear speech, return EMPTY.',
              },
            ],
            store: false,
          });
          transcript = (interaction.output_text || '').trim();
        }

        if (!transcript || transcript.toUpperCase() === 'EMPTY') {
          res.json({ transcript: '', cues: [], model });
          return;
        }

        const words = transcript.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
        const chunks: string[] = [];
        let cur: string[] = [];
        for (const w of words) {
          const cand = [...cur, w].join(' ');
          const ends = /[.!?]$/.test(cur[cur.length - 1] || '');
          if (cur.length > 0 && (cur.length >= 6 || cand.length > 34 || ends)) {
            chunks.push(cur.join(' '));
            cur = [w];
          } else {
            cur.push(w);
          }
        }
        if (cur.length > 0) chunks.push(cur.join(' '));

        const totalChars = chunks.reduce((sum, c) => sum + Math.max(1, c.length), 0);
        let cursor = 0;
        const cues = chunks.map((text, idx) => {
          const share = (Math.max(1, text.length) / totalChars) * durationSec;
          const startSec = Number(cursor.toFixed(2));
          const endSec =
            idx === chunks.length - 1
              ? Number(durationSec.toFixed(2))
              : Number((cursor + share).toFixed(2));
          cursor += share;
          return {
            startSec,
            endSec: Math.max(startSec + 0.35, endSec),
            text,
          };
        });

        await recordAiUsage({
          userId: req.authUser!.id,
          feature: 'transcribe',
          model,
          inputChars: Math.round(req.file.size / 10),
          outputChars: transcript.length,
        });

        res.json({ transcript, cues, model });
      } catch (error) {
        if (error instanceof AiQuotaError) {
          res.status(error.status).json({
            error: error.message,
            code: error.code,
            resetsAt: error.resetsAt,
          });
          return;
        }
        await recordAiUsage({
          userId: req.authUser!.id,
          feature: 'transcribe',
          model,
          status: 'error',
        });
        console.error('AI video subtitles error:', error);
        const msg =
          error instanceof Error ? error.message : 'Unable to generate video subtitles.';
        res.status(502).json({ error: msg });
      }
    },
  );

  // =========================================================================
  // 9. ADMIN MODERATION FOR CHANNELS & COMMUNITIES (ZERO PRIVATE MESSAGE ACCESS)
  // =========================================================================

  app.get('/api/admin/channels-communities', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const [allChannels, allCommunities] = await Promise.all([
        db.select().from(channels).orderBy(desc(channels.createdAt)).limit(100),
        db.select().from(communities).orderBy(desc(communities.createdAt)).limit(100),
      ]);
      res.json({ channels: allChannels, communities: allCommunities });
    } catch (error) {
      console.error('Admin channels-communities error:', error);
      res.status(500).json({ error: 'Unable to load channels and communities.' });
    }
  });

  app.patch('/api/admin/channels/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.isSuspended === 'boolean') updates['isSuspended'] = req.body.isSuspended;
      if (typeof req.body?.isVerified === 'boolean') updates['isVerified'] = req.body.isVerified;
      const [updated] = await db
        .update(channels)
        .set(updates)
        .where(eq(channels.id, id))
        .returning();
      res.json({ channel: updated });
    } catch (error) {
      console.error('Admin moderate channel error:', error);
      res.status(500).json({ error: 'Unable to update channel.' });
    }
  });

  app.patch('/api/admin/communities/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const isSuspended = Boolean(req.body?.isSuspended);
      const [updated] = await db
        .update(communities)
        .set({ isSuspended, updatedAt: new Date() })
        .where(eq(communities.id, id))
        .returning();
      res.json({ community: updated });
    } catch (error) {
      console.error('Admin moderate community error:', error);
      res.status(500).json({ error: 'Unable to update community.' });
    }
  });
}
