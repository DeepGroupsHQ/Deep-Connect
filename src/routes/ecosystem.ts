import crypto from 'crypto';
import type { Express, Response } from 'express';
import { Type } from '@google/genai';
import { and, desc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  channelMembers,
  channelPosts,
  channels,
  comments,
  communities,
  communityJoinRequests,
  communityMembers,
  conversationMembers,
  conversations,
  follows,
  likes,
  liveRoomParticipants,
  liveRooms,
  memoryItems,
  messages,
  platformSettings,
  posts,
  reels,
  spamEvents,
  starredMessages,
  users,
  verificationRequests,
} from '../db/schema.ts';
import {
  createNotificationRow,
  getBlockedSet,
  sanitizeUser,
} from '../db/queries.ts';
import { requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { ai, assertGeminiApiKey, ttsAi } from '../lib/geminiServer.ts';
import {
  AiQuotaError,
  DEFAULT_PLATFORM_AI_FLAGS,
  enforceAiQuota,
  getAdminAiMonitoringSummary,
  getUserAiQuotaStatus,
  parseUserAiOptIn,
  recordAiUsage,
  type AiFeatureKey,
} from '../lib/aiQuota.ts';
import { realtimeHub } from '../realtime/hub.ts';

const SUPPORTED_TRANSLATE_LANGUAGES: Record<string, string> = {
  en: 'English',
  te: 'Telugu (తెలుగు)',
  hi: 'Hindi (हिन्दी)',
  ta: 'Tamil (தமிழ்)',
  kn: 'Kannada (ಕನ್ನಡ)',
  ml: 'Malayalam (മലയാളം)',
  mr: 'Marathi (मराठी)',
  bn: 'Bengali (বাংলা)',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  ar: 'Arabic',
  ja: 'Japanese',
  ko: 'Korean',
};

function isSafeHttpUrl(urlStr: string): boolean {
  if (!urlStr) return true;
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function handleQuotaOrApiError(res: Response, err: unknown, fallback: string) {
  if (err instanceof AiQuotaError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      resetsAt: err.resetsAt,
    });
    return;
  }
  console.error(fallback, err);
  const message = err instanceof Error ? err.message : fallback;
  res.status(500).json({ error: message || fallback });
}

function runDeterministicSpamAnalysis(text: string): {
  score: number;
  reasons: string[];
} {
  const reasons: string[] = [];
  let score = 0;
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  const urlMatches = trimmed.match(/https?:\/\/\S+/gi) || [];
  if (urlMatches.length >= 3) {
    score += 35;
    reasons.push(`Contains ${urlMatches.length} external links in one message.`);
  }

  if (/(bit\.ly|tinyurl\.com|t\.co|rb\.gy|goo\.gl)/i.test(lower)) {
    score += 20;
    reasons.push('Contains shortened redirect link.');
  }

  const phishingTerms = [
    'verify your bank',
    'send otp',
    'share your otp',
    'wire transfer',
    'claim your prize',
    'won a lottery',
    'free crypto',
    'double your money',
    'urgent account suspended',
    'click here immediately',
    'password expired click',
    'guaranteed 500% return',
  ];
  const hitTerms = phishingTerms.filter((t) => lower.includes(t));
  if (hitTerms.length > 0) {
    score += Math.min(60, hitTerms.length * 30);
    reasons.push(`Matches phishing/scam phrasing (${hitTerms.slice(0, 2).join(', ')}).`);
  }

  if (/(.)\1{10,}/.test(trimmed)) {
    score += 20;
    reasons.push('Excessive repeated character flooding.');
  }

  const words = lower.split(/\s+/).filter(Boolean);
  if (words.length >= 8) {
    const uniqueRatio = new Set(words).size / words.length;
    if (uniqueRatio < 0.35) {
      score += 25;
      reasons.push('High word repetition pattern typical of automated spam.');
    }
  }

  return { score: Math.min(100, score), reasons };
}

export function registerEcosystemRoutes(app: Express) {
  // =========================================================================
  // 1. AI USAGE QUOTAS, OPTIONAL FEATURE TOGGLES & ADMIN COST MONITORING
  // =========================================================================

  app.get('/api/ai/usage/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const summary = await getUserAiQuotaStatus(req.authUser!);
      res.json(summary);
    } catch (error) {
      console.error('AI usage summary error:', error);
      res.status(500).json({ error: 'Unable to load AI usage summary.' });
    }
  });

  const aiPrefSchema = z.object({
    translate: z.boolean().optional(),
    transcribe: z.boolean().optional(),
    tts: z.boolean().optional(),
    captions: z.boolean().optional(),
    memorySearch: z.boolean().optional(),
    spamCheck: z.boolean().optional(),
  });

  app.patch('/api/ai/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = aiPrefSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid AI preference flags.' });
        return;
      }
      const current = parseUserAiOptIn(req.authUser!.aiFeaturesOptIn);
      const merged = { ...current, ...parsed.data };
      const [updated] = await db
        .update(users)
        .set({ aiFeaturesOptIn: JSON.stringify(merged), updatedAt: new Date() })
        .where(eq(users.id, req.authUser!.id))
        .returning();
      res.json({
        user: sanitizeUser(updated, true),
        userFlags: merged,
      });
    } catch (error) {
      console.error('Update AI preferences error:', error);
      res.status(500).json({ error: 'Unable to save AI preferences.' });
    }
  });

  app.get('/api/admin/ai/monitoring', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const monitoring = await getAdminAiMonitoringSummary();
      res.json(monitoring);
    } catch (error) {
      console.error('Admin AI monitoring error:', error);
      res.status(500).json({ error: 'Unable to load AI monitoring metrics.' });
    }
  });

  const adminAiSettingsSchema = z.object({
    dailyLimitUnits: z.number().int().min(5).max(10000).optional(),
    platformFlags: z.record(z.string(), z.boolean()).optional(),
  });

  app.patch('/api/admin/ai/settings', requireAuth, requireAdmin, async (req, res) => {
    try {
      const parsed = adminAiSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid AI budget settings.' });
        return;
      }

      if (parsed.data.dailyLimitUnits !== undefined) {
        await db
          .insert(platformSettings)
          .values({
            key: 'ai_daily_budget_units',
            value: String(parsed.data.dailyLimitUnits),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: platformSettings.key,
            set: { value: String(parsed.data.dailyLimitUnits), updatedAt: new Date() },
          });
      }

      if (parsed.data.platformFlags) {
        const sanitizedFlags: Record<string, boolean> = { ...DEFAULT_PLATFORM_AI_FLAGS };
        for (const k of Object.keys(DEFAULT_PLATFORM_AI_FLAGS) as AiFeatureKey[]) {
          if (typeof parsed.data.platformFlags[k] === 'boolean') {
            sanitizedFlags[k] = parsed.data.platformFlags[k];
          }
        }
        await db
          .insert(platformSettings)
          .values({
            key: 'ai_feature_flags_json',
            value: JSON.stringify(sanitizedFlags),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: platformSettings.key,
            set: { value: JSON.stringify(sanitizedFlags), updatedAt: new Date() },
          });
      }

      const monitoring = await getAdminAiMonitoringSummary();
      res.json(monitoring);
    } catch (error) {
      console.error('Admin update AI settings error:', error);
      res.status(500).json({ error: 'Unable to update AI budget settings.' });
    }
  });

  // =========================================================================
  // 2. DEEP TRANSLATE (14+ LANGUAGES), OPTIONAL GEMINI TTS & CREATOR CAPTIONS
  // =========================================================================

  const translateSchema = z.object({
    text: z.string().trim().min(1).max(4000),
    targetLanguage: z.string().trim().min(2).max(32),
    sourceLanguage: z.string().trim().max(32).optional(),
  });

  app.post('/api/ai/translate', requireAuth, async (req: AuthRequest, res) => {
    const model = 'gemini-4-hydrogen';
    try {
      const parsed = translateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide text and a target language.' });
        return;
      }

      assertGeminiApiKey();
      await enforceAiQuota(req.authUser!, 'translate', model);

      const targetLabel =
        SUPPORTED_TRANSLATE_LANGUAGES[parsed.data.targetLanguage] ||
        parsed.data.targetLanguage;

      const response = await ai.models.generateContent({
        model,
        contents: `Translate the following message naturally into ${targetLabel}. Preserve tone, names, emojis, and formatting. Return JSON only.\n\nMessage:\n${parsed.data.text}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedLanguage: { type: Type.STRING },
              translatedText: { type: Type.STRING },
            },
            required: ['detectedLanguage', 'translatedText'],
          },
        },
      });

      const rawJson = (response.text || '{}').trim();
      const parsedOut = JSON.parse(rawJson) as {
        detectedLanguage?: string;
        translatedText?: string;
      };

      const translatedText = parsedOut.translatedText?.trim() || '';
      if (!translatedText) {
        throw new Error('Translation model returned empty output.');
      }

      await recordAiUsage({
        userId: req.authUser!.id,
        feature: 'translate',
        model,
        inputChars: parsed.data.text.length,
        outputChars: translatedText.length,
      });

      res.json({
        translatedText,
        detectedLanguage: parsedOut.detectedLanguage || parsed.data.sourceLanguage || 'auto',
        targetLanguage: parsed.data.targetLanguage,
        targetLabel,
        model,
      });
    } catch (error) {
      if (!(error instanceof AiQuotaError)) {
        await recordAiUsage({
          userId: req.authUser!.id,
          feature: 'translate',
          model,
          status: 'error',
        });
      }
      handleQuotaOrApiError(res, error, 'Deep Translate request failed.');
    }
  });

  const ttsSchema = z.object({
    text: z.string().trim().min(1).max(1200),
    voiceName: z.enum(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']).optional(),
  });

  app.post('/api/ai/tts', requireAuth, async (req: AuthRequest, res) => {
    const model = 'gemini-3.8-flash-lite-tts';
    try {
      const parsed = ttsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide between 1 and 1200 characters to synthesize.' });
        return;
      }

      assertGeminiApiKey();
      await enforceAiQuota(req.authUser!, 'tts', model);

      const response = await ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: parsed.data.text,
                speechMetadata: {
                  style: 'Clear, natural, calm assistant narration',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: parsed.data.voiceName || 'Kore',
              },
            },
          },
        },
      });

      const inlinePart = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlinePart?.data;
      if (!base64Audio) {
        throw new Error('Gemini TTS did not return audio data.');
      }

      const rawBuf = Buffer.from(base64Audio, 'base64');
      const returnedMime = (inlinePart?.mimeType || '').toLowerCase();
      const hasRiffHeader =
        rawBuf.length >= 4 &&
        rawBuf[0] === 0x52 &&
        rawBuf[1] === 0x49 &&
        rawBuf[2] === 0x46 &&
        rawBuf[3] === 0x46;

      let finalMime = 'audio/wav';
      let finalBase64 = base64Audio;

      if (returnedMime.startsWith('audio/mpeg') || returnedMime.startsWith('audio/mp3')) {
        finalMime = 'audio/mpeg';
      } else if (returnedMime.startsWith('audio/ogg')) {
        finalMime = 'audio/ogg';
      } else if (!hasRiffHeader) {
        // Wrap raw 16-bit mono PCM (L16) in a standard 44-byte WAV header
        const rateMatch = returnedMime.match(/rate=(\d+)/);
        const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
        const numChannels = 1;
        const bitsPerSample = 16;
        const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
        const blockAlign = (numChannels * bitsPerSample) / 8;
        const header = Buffer.alloc(44);
        header.write('RIFF', 0);
        header.writeUInt32LE(36 + rawBuf.length, 4);
        header.write('WAVE', 8);
        header.write('fmt ', 12);
        header.writeUInt32LE(16, 16);
        header.writeUInt16LE(1, 20);
        header.writeUInt16LE(numChannels, 22);
        header.writeUInt32LE(sampleRate, 24);
        header.writeUInt32LE(byteRate, 28);
        header.writeUInt16LE(blockAlign, 32);
        header.writeUInt16LE(bitsPerSample, 34);
        header.write('data', 36);
        header.writeUInt32LE(rawBuf.length, 40);
        finalBase64 = Buffer.concat([header, rawBuf]).toString('base64');
      }

      await recordAiUsage({
        userId: req.authUser!.id,
        feature: 'tts',
        model,
        inputChars: parsed.data.text.length,
        outputChars: finalBase64.length,
      });

      res.json({
        audioDataUrl: `data:${finalMime};base64,${finalBase64}`,
        mimeType: finalMime,
        model,
      });
    } catch (error) {
      if (!(error instanceof AiQuotaError)) {
        await recordAiUsage({
          userId: req.authUser!.id,
          feature: 'tts',
          model,
          status: 'error',
        });
      }
      handleQuotaOrApiError(res, error, 'Unable to generate Gemini speech.');
    }
  });

  const creatorCaptionSchema = z.object({
    topic: z.string().trim().min(2).max(600),
    format: z.enum(['post', 'reel', 'channel']).default('post'),
    tone: z.enum(['engaging', 'professional', 'casual', 'inspirational']).default('engaging'),
    language: z.enum(['en', 'te', 'hi', 'bilingual_te_en', 'bilingual_hi_en']).default('en'),
  });

  app.post('/api/ai/creator/caption', requireAuth, async (req: AuthRequest, res) => {
    const model = 'gemini-4-hydrogen';
    try {
      const parsed = creatorCaptionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Describe your content topic to generate AI captions.' });
        return;
      }

      assertGeminiApiKey();
      await enforceAiQuota(req.authUser!, 'creator_caption', model);

      const langInstruction: Record<string, string> = {
        en: 'Write in natural English.',
        te: 'Write in natural Telugu script (తెలుగు).',
        hi: 'Write in natural Hindi Devanagari script (हिन्दी).',
        bilingual_te_en: 'Write a crisp bilingual Telugu + English caption.',
        bilingual_hi_en: 'Write a crisp bilingual Hindi + English caption.',
      };

      const response = await ai.models.generateContent({
        model,
        contents: `You are Deep Creator AI for Deep Connect. Generate social media creator copy for a ${parsed.data.format} with a ${parsed.data.tone} tone. ${langInstruction[parsed.data.language]}\nTopic: ${parsed.data.topic}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hook: { type: Type.STRING },
              caption: { type: Type.STRING },
              alternateCaption: { type: Type.STRING },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['hook', 'caption', 'alternateCaption', 'hashtags'],
          },
        },
      });

      const out = JSON.parse((response.text || '{}').trim()) as {
        hook?: string;
        caption?: string;
        alternateCaption?: string;
        hashtags?: string[];
      };

      await recordAiUsage({
        userId: req.authUser!.id,
        feature: 'creator_caption',
        model,
        inputChars: parsed.data.topic.length,
        outputChars: (out.caption || '').length + (out.alternateCaption || '').length,
      });

      res.json({
        hook: out.hook || '',
        caption: out.caption || '',
        alternateCaption: out.alternateCaption || '',
        hashtags: (out.hashtags || []).map((h) => h.replace(/^#/, '').trim()).filter(Boolean).slice(0, 8),
        model,
      });
    } catch (error) {
      if (!(error instanceof AiQuotaError)) {
        await recordAiUsage({
          userId: req.authUser!.id,
          feature: 'creator_caption',
          model,
          status: 'error',
        });
      }
      handleQuotaOrApiError(res, error, 'Unable to generate AI captions.');
    }
  });

  // =========================================================================
  // 3. DEEP MEMORY (VAULT, SHARED FILES, NATURAL LANGUAGE SEARCH & DELETION)
  // =========================================================================

  app.get('/api/memory', requireAuth, async (req: AuthRequest, res) => {
    try {
      const folder = typeof req.query['folder'] === 'string' ? req.query['folder'].trim() : '';
      const itemType = typeof req.query['itemType'] === 'string' ? req.query['itemType'].trim() : '';
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';

      const conditions = [eq(memoryItems.userId, req.authUser!.id)];
      if (folder && folder !== 'all') {
        conditions.push(eq(memoryItems.folder, folder));
      }
      if (itemType && itemType !== 'all') {
        conditions.push(eq(memoryItems.itemType, itemType));
      }
      if (q) {
        const pattern = `%${q}%`;
        conditions.push(
          or(
            ilike(memoryItems.title, pattern),
            ilike(memoryItems.content, pattern),
            ilike(memoryItems.tags, pattern),
            ilike(memoryItems.attachmentName, pattern),
          )!,
        );
      }

      const items = await db
        .select()
        .from(memoryItems)
        .where(and(...conditions))
        .orderBy(desc(memoryItems.isPinned), desc(memoryItems.updatedAt))
        .limit(120);

      const foldersRows = await db
        .select({
          folder: memoryItems.folder,
          count: sql<number>`count(*)::int`,
        })
        .from(memoryItems)
        .where(eq(memoryItems.userId, req.authUser!.id))
        .groupBy(memoryItems.folder);

      res.json({
        items,
        folders: foldersRows.map((f) => ({ folder: f.folder, count: Number(f.count ?? 0) })),
      });
    } catch (error) {
      console.error('List Deep Memory error:', error);
      res.status(500).json({ error: 'Unable to load Deep Memory items.' });
    }
  });

  const createMemorySchema = z.object({
    itemType: z.enum(['note', 'message', 'file', 'decision']).default('note'),
    title: z.string().trim().min(1).max(160),
    content: z.string().trim().max(4000).default(''),
    folder: z.string().trim().min(1).max(50).default('General'),
    tags: z.string().trim().max(240).default(''),
    sourceConversationId: z.number().int().positive().nullable().optional(),
    sourceMessageId: z.number().int().positive().nullable().optional(),
    attachmentUrl: z.string().trim().max(500).nullable().optional(),
    attachmentName: z.string().trim().max(200).nullable().optional(),
    attachmentMime: z.string().trim().max(120).nullable().optional(),
    isPinned: z.boolean().optional(),
  });

  app.post('/api/memory', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createMemorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid memory item.' });
        return;
      }

      const [created] = await db
        .insert(memoryItems)
        .values({
          userId: req.authUser!.id,
          itemType: parsed.data.itemType,
          title: parsed.data.title,
          content: parsed.data.content,
          folder: parsed.data.folder,
          tags: parsed.data.tags,
          sourceConversationId: parsed.data.sourceConversationId ?? null,
          sourceMessageId: parsed.data.sourceMessageId ?? null,
          attachmentUrl: parsed.data.attachmentUrl ?? null,
          attachmentName: parsed.data.attachmentName ?? null,
          attachmentMime: parsed.data.attachmentMime ?? null,
          isPinned: parsed.data.isPinned ?? false,
        })
        .returning();

      res.status(201).json({ item: created });
    } catch (error) {
      console.error('Create memory item error:', error);
      res.status(500).json({ error: 'Unable to save item to Deep Memory.' });
    }
  });

  const updateMemorySchema = z.object({
    title: z.string().trim().min(1).max(160).optional(),
    content: z.string().trim().max(4000).optional(),
    folder: z.string().trim().min(1).max(50).optional(),
    tags: z.string().trim().max(240).optional(),
    isPinned: z.boolean().optional(),
  });

  app.patch('/api/memory/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid memory item ID.' });
        return;
      }
      const parsed = updateMemorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid memory update payload.' });
        return;
      }

      const [updated] = await db
        .update(memoryItems)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(and(eq(memoryItems.id, id), eq(memoryItems.userId, req.authUser!.id)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Memory item not found.' });
        return;
      }

      res.json({ item: updated });
    } catch (error) {
      console.error('Update memory item error:', error);
      res.status(500).json({ error: 'Unable to update memory item.' });
    }
  });

  app.delete('/api/memory/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid memory item ID.' });
        return;
      }
      const deleted = await db
        .delete(memoryItems)
        .where(and(eq(memoryItems.id, id), eq(memoryItems.userId, req.authUser!.id)))
        .returning({ id: memoryItems.id });

      if (deleted.length === 0) {
        res.status(404).json({ error: 'Memory item not found.' });
        return;
      }
      res.json({ ok: true, id });
    } catch (error) {
      console.error('Delete memory item error:', error);
      res.status(500).json({ error: 'Unable to delete memory item.' });
    }
  });

  app.delete('/api/memory', requireAuth, async (req: AuthRequest, res) => {
    try {
      const confirmation =
        typeof req.body?.confirmation === 'string' ? req.body.confirmation.trim() : '';
      if (confirmation !== 'CLEAR') {
        res.status(400).json({ error: 'Pass confirmation: "CLEAR" to erase all Deep Memory items.' });
        return;
      }
      await db.delete(memoryItems).where(eq(memoryItems.userId, req.authUser!.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Clear Deep Memory error:', error);
      res.status(500).json({ error: 'Unable to clear Deep Memory.' });
    }
  });

  app.get('/api/memory/shared-files', requireAuth, async (req: AuthRequest, res) => {
    try {
      const typeFilter = typeof req.query['type'] === 'string' ? req.query['type'].trim() : 'all';
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';

      const memberConvs = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(eq(conversationMembers.userId, req.authUser!.id));

      const convIds = memberConvs.map((c) => c.conversationId);
      if (convIds.length === 0) {
        res.json({ files: [] });
        return;
      }

      const conditions = [
        inArray(messages.conversationId, convIds),
        isNull(messages.deletedAt),
        sql`${messages.attachmentUrl} IS NOT NULL`,
      ];

      if (typeFilter === 'image') {
        conditions.push(ilike(messages.attachmentMime, 'image/%'));
      } else if (typeFilter === 'video') {
        conditions.push(ilike(messages.attachmentMime, 'video/%'));
      } else if (typeFilter === 'audio') {
        conditions.push(ilike(messages.attachmentMime, 'audio/%'));
      } else if (typeFilter === 'document') {
        conditions.push(
          sql`coalesce(${messages.attachmentMime}, '') NOT LIKE 'image/%' AND coalesce(${messages.attachmentMime}, '') NOT LIKE 'video/%' AND coalesce(${messages.attachmentMime}, '') NOT LIKE 'audio/%'`,
        );
      }

      if (q) {
        const pattern = `%${q}%`;
        conditions.push(
          or(
            ilike(messages.attachmentName, pattern),
            ilike(messages.body, pattern),
          )!,
        );
      }

      const rows = await db
        .select({
          id: messages.id,
          conversationId: messages.conversationId,
          conversationName: conversations.name,
          attachmentUrl: messages.attachmentUrl,
          attachmentName: messages.attachmentName,
          attachmentMime: messages.attachmentMime,
          attachmentSize: messages.attachmentSize,
          attachmentEncrypted: messages.attachmentEncrypted,
          senderName: users.displayName,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .innerJoin(conversations, eq(messages.conversationId, conversations.id))
        .leftJoin(users, eq(messages.senderId, users.id))
        .where(and(...conditions))
        .orderBy(desc(messages.createdAt))
        .limit(80);

      res.json({ files: rows });
    } catch (error) {
      console.error('Shared files search error:', error);
      res.status(500).json({ error: 'Unable to load shared files.' });
    }
  });

  const nlMemorySearchSchema = z.object({
    query: z.string().trim().min(2).max(400),
    useAi: z.boolean().default(true),
  });

  app.post('/api/memory/search', requireAuth, async (req: AuthRequest, res) => {
    const model = 'gemini-4-hydrogen';
    try {
      const parsed = nlMemorySearchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter at least 2 characters to search Deep Memory.' });
        return;
      }

      const rawQuery = parsed.data.query;
      let keywords = rawQuery
        .split(/\s+/)
        .map((w) => w.replace(/[^a-zA-Z0-9\u0C00-\u0C7F\u0900-\u097F_-]/g, ''))
        .filter((w) => w.length >= 2)
        .slice(0, 6);
      let aiSummary = '';
      let usedAi = false;

      if (parsed.data.useAi) {
        try {
          assertGeminiApiKey();
          await enforceAiQuota(req.authUser!, 'memory_search', model);

          const kwResp = await ai.models.generateContent({
            model,
            contents: `Extract 3 to 6 concise search keywords (including synonyms or English/Telugu equivalents if helpful) from this user memory search query. Return JSON only.\nQuery: "${rawQuery}"`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                  intentSummary: { type: Type.STRING },
                },
                required: ['keywords', 'intentSummary'],
              },
            },
          });

          const parsedKw = JSON.parse((kwResp.text || '{}').trim()) as {
            keywords?: string[];
            intentSummary?: string;
          };
          if (Array.isArray(parsedKw.keywords) && parsedKw.keywords.length > 0) {
            keywords = Array.from(
              new Set([
                ...keywords,
                ...parsedKw.keywords.map((k) => k.trim()).filter((k) => k.length >= 2),
              ]),
            ).slice(0, 8);
          }
          aiSummary = parsedKw.intentSummary || '';
          usedAi = true;

          await recordAiUsage({
            userId: req.authUser!.id,
            feature: 'memory_search',
            model,
            inputChars: rawQuery.length,
            outputChars: aiSummary.length,
          });
        } catch (aiErr) {
          if (aiErr instanceof AiQuotaError) {
            // Fall back to direct SQL search and let UI know AI expansion was skipped
            aiSummary = `${aiErr.message} Showing direct keyword results.`;
          }
        }
      }

      const effectiveKeywords = keywords.length > 0 ? keywords : [rawQuery];

      // 1. Search Memory Vault items
      const vaultOr = effectiveKeywords.flatMap((kw) => {
        const p = `%${kw}%`;
        return [
          ilike(memoryItems.title, p),
          ilike(memoryItems.content, p),
          ilike(memoryItems.tags, p),
          ilike(memoryItems.folder, p),
        ];
      });

      const vaultMatches = await db
        .select()
        .from(memoryItems)
        .where(and(eq(memoryItems.userId, req.authUser!.id), or(...vaultOr)!))
        .orderBy(desc(memoryItems.updatedAt))
        .limit(20);

      // 2. Search non-encrypted conversation history & shared files where user is a member
      const memberConvs = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(eq(conversationMembers.userId, req.authUser!.id));
      const convIds = memberConvs.map((c) => c.conversationId);

      let messageMatches: Array<{
        id: number;
        conversationId: number;
        conversationName: string | null;
        body: string;
        attachmentName: string | null;
        attachmentUrl: string | null;
        attachmentMime: string | null;
        senderName: string | null;
        createdAt: Date;
      }> = [];

      if (convIds.length > 0) {
        const msgOr = effectiveKeywords.flatMap((kw) => {
          const p = `%${kw}%`;
          return [
            ilike(messages.body, p),
            ilike(messages.attachmentName, p),
            ilike(messages.locationLabel, p),
          ];
        });

        messageMatches = await db
          .select({
            id: messages.id,
            conversationId: messages.conversationId,
            conversationName: conversations.name,
            body: messages.body,
            attachmentName: messages.attachmentName,
            attachmentUrl: messages.attachmentUrl,
            attachmentMime: messages.attachmentMime,
            senderName: users.displayName,
            createdAt: messages.createdAt,
          })
          .from(messages)
          .innerJoin(conversations, eq(messages.conversationId, conversations.id))
          .leftJoin(users, eq(messages.senderId, users.id))
          .where(
            and(
              inArray(messages.conversationId, convIds),
              eq(messages.isEncrypted, false),
              isNull(messages.deletedAt),
              or(...msgOr)!,
            ),
          )
          .orderBy(desc(messages.createdAt))
          .limit(25);
      }

      // 3. Search starred messages
      const starredRows = await db
        .select({
          id: messages.id,
          conversationId: messages.conversationId,
          body: messages.body,
          isEncrypted: messages.isEncrypted,
          attachmentName: messages.attachmentName,
          senderName: users.displayName,
          createdAt: messages.createdAt,
        })
        .from(starredMessages)
        .innerJoin(messages, eq(starredMessages.messageId, messages.id))
        .leftJoin(users, eq(messages.senderId, users.id))
        .where(
          and(
            eq(starredMessages.userId, req.authUser!.id),
            eq(messages.isEncrypted, false),
            isNull(messages.deletedAt),
            or(
              ...effectiveKeywords.flatMap((kw) => [
                ilike(messages.body, `%${kw}%`),
                ilike(messages.attachmentName, `%${kw}%`),
              ]),
            )!,
          ),
        )
        .orderBy(desc(starredMessages.createdAt))
        .limit(15);

      res.json({
        query: rawQuery,
        keywords: effectiveKeywords,
        usedAi,
        aiSummary,
        vaultMatches,
        messageMatches,
        starredMatches: starredRows,
      });
    } catch (error) {
      handleQuotaOrApiError(res, error, 'Deep Memory search failed.');
    }
  });

  // =========================================================================
  // 4. DEEP UNIVERSE (INTEREST-BASED RECOMMENDATIONS)
  // =========================================================================

  app.patch('/api/universe/interests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        interests: z.array(z.string().trim().min(1).max(32)).max(12),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide up to 12 valid interest tags.' });
        return;
      }
      const joined = Array.from(new Set(parsed.data.interests)).join(',');
      const [updated] = await db
        .update(users)
        .set({ interests: joined, updatedAt: new Date() })
        .where(eq(users.id, req.authUser!.id))
        .returning();
      res.json({ user: sanitizeUser(updated, true), interests: joined.split(',').filter(Boolean) });
    } catch (error) {
      console.error('Update interests error:', error);
      res.status(500).json({ error: 'Unable to save interests.' });
    }
  });

  app.get('/api/universe/recommendations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = req.authUser!;
      const myInterests = (me.interests || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const { blockedByMe, blockedMe } = await getBlockedSet(me.id);

      const allUsers = await db
        .select()
        .from(users)
        .where(and(ne(users.id, me.id), eq(users.status, 'active')))
        .orderBy(desc(users.isVerifiedBadge), desc(users.createdAt))
        .limit(40);

      const myFollows = await db
        .select({ followingId: follows.followingId, status: follows.status })
        .from(follows)
        .where(eq(follows.followerId, me.id));
      const followMap = new Map(myFollows.map((f) => [f.followingId, f.status]));

      const recommendedPeople = allUsers
        .filter((u) => !blockedByMe.has(u.id) && !blockedMe.has(u.id))
        .map((u) => {
          const theirInterests = (u.interests || '')
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean);
          const shared = myInterests.filter((i) => theirInterests.includes(i));
          const score =
            shared.length * 10 + (u.isVerifiedBadge ? 5 : 0) + (followMap.has(u.id) ? -4 : 3);
          return {
            ...sanitizeUser(u, false),
            followStatus: followMap.get(u.id) || 'none',
            sharedInterests: shared,
            matchScore: score,
          };
        })
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, 12);

      const allCommunities = await db
        .select()
        .from(communities)
        .where(eq(communities.isSuspended, false))
        .orderBy(desc(communities.createdAt))
        .limit(30);

      const recommendedCircles = allCommunities
        .map((c) => {
          const hay = `${c.name} ${c.description} ${c.category} ${c.circleType}`.toLowerCase();
          const matched = myInterests.filter((i) => hay.includes(i));
          return {
            id: c.id,
            name: c.name,
            description: c.description,
            category: c.category,
            circleType: c.circleType,
            isPrivate: c.isPrivate,
            matchedInterests: matched,
            score: matched.length * 10 + (c.isPrivate ? 0 : 2),
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 8);

      const allChannels = await db
        .select()
        .from(channels)
        .where(eq(channels.isSuspended, false))
        .orderBy(desc(channels.isVerified), desc(channels.createdAt))
        .limit(20);

      const recommendedChannels = allChannels
        .map((ch) => {
          const hay = `${ch.name} ${ch.description} ${ch.category}`.toLowerCase();
          const matched = myInterests.filter((i) => hay.includes(i));
          return {
            id: ch.id,
            name: ch.name,
            handle: ch.handle,
            description: ch.description,
            category: ch.category,
            isVerified: ch.isVerified,
            matchedInterests: matched,
            score: matched.length * 10 + (ch.isVerified ? 4 : 0),
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 8);

      const trendingPosts = await db
        .select({
          id: posts.id,
          caption: posts.caption,
          category: posts.category,
          hashtags: posts.hashtags,
          mediaUrl: posts.mediaUrl,
          mediaType: posts.mediaType,
          sharesCount: posts.sharesCount,
          createdAt: posts.createdAt,
          authorDisplayName: users.displayName,
          authorUsername: users.username,
          authorVerified: users.isVerifiedBadge,
        })
        .from(posts)
        .innerJoin(users, eq(posts.authorId, users.id))
        .where(and(eq(posts.isRemoved, false), eq(users.isPrivate, false)))
        .orderBy(desc(posts.sharesCount), desc(posts.createdAt))
        .limit(12);

      res.json({
        interests: (me.interests || '').split(',').map((s) => s.trim()).filter(Boolean),
        recommendedPeople,
        recommendedCircles,
        recommendedChannels,
        trendingPosts,
      });
    } catch (error) {
      console.error('Deep Universe recommendations error:', error);
      res.status(500).json({ error: 'Unable to load Deep Universe recommendations.' });
    }
  });

  // =========================================================================
  // 5. DEEP CIRCLE (TYPED PRIVATE/FAMILY/FRIENDS/PROFESSIONAL COMMUNITIES)
  // =========================================================================

  const createCircleSchema = z.object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(400).default(''),
    category: z.string().trim().max(40).default('General'),
    circleType: z.enum(['private', 'family', 'friends', 'professional']).default('private'),
    isPrivate: z.boolean().default(true),
    requireApproval: z.boolean().default(true),
  });

  app.post('/api/circles', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createCircleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid circle data.' });
        return;
      }
      const inviteCode = `DC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const [created] = await db
        .insert(communities)
        .values({
          ownerId: req.authUser!.id,
          name: parsed.data.name,
          description: parsed.data.description,
          category: parsed.data.category,
          circleType: parsed.data.circleType,
          isPrivate: parsed.data.isPrivate,
          requireApproval: parsed.data.requireApproval,
          inviteCode,
        })
        .returning();

      await db.insert(communityMembers).values({
        communityId: created.id,
        userId: req.authUser!.id,
        role: 'owner',
      });

      res.status(201).json({ community: created });
    } catch (error) {
      console.error('Create Deep Circle error:', error);
      res.status(500).json({ error: 'Unable to create Deep Circle.' });
    }
  });

  app.post('/api/circles/:id/request-join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = Number(req.params['id']);
      if (!Number.isInteger(communityId)) {
        res.status(400).json({ error: 'Invalid circle ID.' });
        return;
      }
      const [circle] = await db
        .select()
        .from(communities)
        .where(eq(communities.id, communityId))
        .limit(1);
      if (!circle || circle.isSuspended) {
        res.status(404).json({ error: 'Circle not found.' });
        return;
      }

      const existingMember = await db
        .select({ id: communityMembers.id })
        .from(communityMembers)
        .where(
          and(
            eq(communityMembers.communityId, communityId),
            eq(communityMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);

      if (existingMember.length > 0) {
        res.json({ status: 'joined', message: 'You are already a member of this circle.' });
        return;
      }

      if (!circle.requireApproval && !circle.isPrivate) {
        await db.insert(communityMembers).values({
          communityId,
          userId: req.authUser!.id,
          role: 'member',
        });
        res.json({ status: 'joined', message: 'Joined circle.' });
        return;
      }

      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 240) : '';
      await db
        .insert(communityJoinRequests)
        .values({
          communityId,
          userId: req.authUser!.id,
          note,
          status: 'pending',
        })
        .onConflictDoUpdate({
          target: [communityJoinRequests.communityId, communityJoinRequests.userId],
          set: { note, status: 'pending' },
        });

      await createNotificationRow({
        userId: circle.ownerId,
        type: 'group_invite',
        title: `Join request for ${circle.name}`,
        body: `${req.authUser!.displayName} requested to join your ${circle.circleType} circle.`,
      });

      res.status(201).json({ status: 'pending', message: 'Join request sent to circle admins.' });
    } catch (error) {
      console.error('Request join circle error:', error);
      res.status(500).json({ error: 'Unable to submit join request.' });
    }
  });

  app.get('/api/circles/:id/requests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = Number(req.params['id']);
      if (!Number.isInteger(communityId)) {
        res.status(400).json({ error: 'Invalid circle ID.' });
        return;
      }
      const [myMembership] = await db
        .select({ role: communityMembers.role })
        .from(communityMembers)
        .where(
          and(
            eq(communityMembers.communityId, communityId),
            eq(communityMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);

      if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
        res.status(403).json({ error: 'Only circle admins can review join requests.' });
        return;
      }

      const rows = await db
        .select({
          id: communityJoinRequests.id,
          note: communityJoinRequests.note,
          status: communityJoinRequests.status,
          createdAt: communityJoinRequests.createdAt,
          userId: users.id,
          displayName: users.displayName,
          username: users.username,
          avatarUrl: users.avatarUrl,
        })
        .from(communityJoinRequests)
        .innerJoin(users, eq(communityJoinRequests.userId, users.id))
        .where(
          and(
            eq(communityJoinRequests.communityId, communityId),
            eq(communityJoinRequests.status, 'pending'),
          ),
        )
        .orderBy(desc(communityJoinRequests.createdAt));

      res.json({ requests: rows });
    } catch (error) {
      console.error('List circle join requests error:', error);
      res.status(500).json({ error: 'Unable to load join requests.' });
    }
  });

  app.patch('/api/circles/:id/requests/:requestId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = Number(req.params['id']);
      const requestId = Number(req.params['requestId']);
      const action = req.body?.action;
      if (
        !Number.isInteger(communityId) ||
        !Number.isInteger(requestId) ||
        !['approve', 'reject'].includes(action)
      ) {
        res.status(400).json({ error: 'Invalid approval parameters.' });
        return;
      }

      const [myMembership] = await db
        .select({ role: communityMembers.role })
        .from(communityMembers)
        .where(
          and(
            eq(communityMembers.communityId, communityId),
            eq(communityMembers.userId, req.authUser!.id),
          ),
        )
        .limit(1);

      if (!myMembership || !['owner', 'admin'].includes(myMembership.role)) {
        res.status(403).json({ error: 'Only circle admins can approve or reject members.' });
        return;
      }

      const [reqRow] = await db
        .select()
        .from(communityJoinRequests)
        .where(
          and(
            eq(communityJoinRequests.id, requestId),
            eq(communityJoinRequests.communityId, communityId),
          ),
        )
        .limit(1);

      if (!reqRow) {
        res.status(404).json({ error: 'Join request not found.' });
        return;
      }

      const nextStatus = action === 'approve' ? 'approved' : 'rejected';
      await db
        .update(communityJoinRequests)
        .set({ status: nextStatus, reviewedById: req.authUser!.id })
        .where(eq(communityJoinRequests.id, requestId));

      if (action === 'approve') {
        await db
          .insert(communityMembers)
          .values({
            communityId,
            userId: reqRow.userId,
            role: 'member',
          })
          .onConflictDoNothing();

        await createNotificationRow({
          userId: reqRow.userId,
          type: 'group_invite',
          title: 'Circle join request approved',
          body: 'You are now a member of the Deep Circle.',
        });
      }

      res.json({ ok: true, status: nextStatus });
    } catch (error) {
      console.error('Review circle join request error:', error);
      res.status(500).json({ error: 'Unable to update join request.' });
    }
  });

  // =========================================================================
  // 6. DEEP LIVE (AUDIO ROOMS, VIDEO MEETINGS, SCHEDULING & STAGE CONTROLS)
  // =========================================================================

  async function buildLiveRoomList(viewerId: number) {
    const rooms = await db
      .select()
      .from(liveRooms)
      .orderBy(
        sql`CASE WHEN ${liveRooms.status} = 'live' THEN 0 WHEN ${liveRooms.status} = 'scheduled' THEN 1 ELSE 2 END`,
        desc(liveRooms.createdAt),
      )
      .limit(50);

    if (rooms.length === 0) return [];

    const roomIds = rooms.map((r) => r.id);
    const hostIds = Array.from(new Set(rooms.map((r) => r.hostId)));
    const [hostRows, participantRows] = await Promise.all([
      db.select().from(users).where(inArray(users.id, hostIds)),
      db.select().from(liveRoomParticipants).where(inArray(liveRoomParticipants.roomId, roomIds)),
    ]);

    const hostMap = new Map(hostRows.map((u) => [u.id, u]));

    return rooms.map((r) => {
      const pList = participantRows.filter((p) => p.roomId === r.id);
      const joinedList = pList.filter((p) => p.rsvpStatus === 'joined');
      const rsvpList = pList.filter((p) => p.rsvpStatus === 'going' || p.rsvpStatus === 'joined');
      const me = pList.find((p) => p.userId === viewerId);
      const host = hostMap.get(r.hostId);
      return {
        ...r,
        host: host
          ? {
              id: host.id,
              displayName: host.displayName,
              username: host.username,
              avatarUrl: host.avatarUrl,
              isVerifiedBadge: host.isVerifiedBadge,
            }
          : null,
        participantsCount: joinedList.length,
        rsvpCount: rsvpList.length,
        isJoined: me?.rsvpStatus === 'joined',
        isRsvped: me?.rsvpStatus === 'going' || me?.rsvpStatus === 'joined',
        myRole: me?.role || (r.hostId === viewerId ? 'host' : null),
      };
    });
  }

  async function getRoomParticipantsDetailed(roomId: number) {
    const rows = await db
      .select({
        id: liveRoomParticipants.id,
        userId: liveRoomParticipants.userId,
        role: liveRoomParticipants.role,
        rsvpStatus: liveRoomParticipants.rsvpStatus,
        handRaised: liveRoomParticipants.handRaised,
        isMuted: liveRoomParticipants.isMuted,
        displayName: users.displayName,
        username: users.username,
        avatarUrl: users.avatarUrl,
        isVerifiedBadge: users.isVerifiedBadge,
      })
      .from(liveRoomParticipants)
      .innerJoin(users, eq(liveRoomParticipants.userId, users.id))
      .where(
        and(
          eq(liveRoomParticipants.roomId, roomId),
          eq(liveRoomParticipants.rsvpStatus, 'joined'),
        ),
      );
    return rows;
  }

  app.get('/api/live/rooms', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rooms = await buildLiveRoomList(req.authUser!.id);
      res.json({ rooms });
    } catch (error) {
      console.error('List Deep Live rooms error:', error);
      res.status(500).json({ error: 'Unable to load Deep Live rooms.' });
    }
  });

  const createLiveRoomSchema = z.object({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(400).default(''),
    roomType: z.enum(['audio', 'video']).default('audio'),
    category: z.string().trim().max(40).default('General'),
    captionsEnabled: z.boolean().default(true),
    isPrivate: z.boolean().default(false),
    communityId: z.number().int().positive().nullable().optional(),
    scheduledAt: z.string().datetime().nullable().optional(),
  });

  app.post('/api/live/rooms', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createLiveRoomSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid room details.' });
        return;
      }

      const scheduledDate = parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null;
      const isScheduledFuture =
        scheduledDate !== null && scheduledDate.getTime() > Date.now() + 60_000;

      const [room] = await db
        .insert(liveRooms)
        .values({
          hostId: req.authUser!.id,
          communityId: parsed.data.communityId ?? null,
          title: parsed.data.title,
          description: parsed.data.description,
          roomType: parsed.data.roomType,
          category: parsed.data.category,
          status: isScheduledFuture ? 'scheduled' : 'live',
          captionsEnabled: parsed.data.captionsEnabled,
          isPrivate: parsed.data.isPrivate,
          scheduledAt: scheduledDate,
          startedAt: isScheduledFuture ? null : new Date(),
        })
        .returning();

      await db.insert(liveRoomParticipants).values({
        roomId: room.id,
        userId: req.authUser!.id,
        role: 'host',
        rsvpStatus: isScheduledFuture ? 'going' : 'joined',
        handRaised: false,
        isMuted: false,
      });

      realtimeHub.broadcastAll({
        type: 'live:room-updated',
        roomId: room.id,
        status: room.status,
      });

      res.status(201).json({ room });
    } catch (error) {
      console.error('Create Deep Live room error:', error);
      res.status(500).json({ error: 'Unable to create Deep Live room.' });
    }
  });

  app.get('/api/live/rooms/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params['id']);
      if (!Number.isInteger(roomId)) {
        res.status(400).json({ error: 'Invalid room ID.' });
        return;
      }
      const rooms = await buildLiveRoomList(req.authUser!.id);
      const room = rooms.find((r) => r.id === roomId);
      if (!room) {
        res.status(404).json({ error: 'Room not found.' });
        return;
      }
      const participants = await getRoomParticipantsDetailed(roomId);
      res.json({ room, participants });
    } catch (error) {
      console.error('Get Deep Live room error:', error);
      res.status(500).json({ error: 'Unable to load room details.' });
    }
  });

  app.post('/api/live/rooms/:id/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params['id']);
      if (!Number.isInteger(roomId)) {
        res.status(400).json({ error: 'Invalid room ID.' });
        return;
      }
      const [room] = await db.select().from(liveRooms).where(eq(liveRooms.id, roomId)).limit(1);
      if (!room || room.status === 'ended') {
        res.status(404).json({ error: 'Room is no longer active.' });
        return;
      }

      const role = room.hostId === req.authUser!.id ? 'host' : room.roomType === 'video' ? 'speaker' : 'listener';
      await db
        .insert(liveRoomParticipants)
        .values({
          roomId,
          userId: req.authUser!.id,
          role,
          rsvpStatus: 'joined',
          handRaised: false,
          isMuted: role === 'listener',
        })
        .onConflictDoUpdate({
          target: [liveRoomParticipants.roomId, liveRoomParticipants.userId],
          set: { rsvpStatus: 'joined', handRaised: false },
        });

      const participants = await getRoomParticipantsDetailed(roomId);
      realtimeHub.broadcastToLiveRoom(roomId, {
        type: 'live:participants',
        roomId,
        participants,
      });

      res.json({ ok: true, participants });
    } catch (error) {
      console.error('Join Deep Live room error:', error);
      res.status(500).json({ error: 'Unable to join Deep Live room.' });
    }
  });

  app.post('/api/live/rooms/:id/leave', requireAuth, async (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params['id']);
      if (!Number.isInteger(roomId)) {
        res.status(400).json({ error: 'Invalid room ID.' });
        return;
      }
      await db
        .update(liveRoomParticipants)
        .set({ rsvpStatus: 'left', handRaised: false, isMuted: true })
        .where(
          and(
            eq(liveRoomParticipants.roomId, roomId),
            eq(liveRoomParticipants.userId, req.authUser!.id),
          ),
        );

      const participants = await getRoomParticipantsDetailed(roomId);
      realtimeHub.broadcastToLiveRoom(roomId, {
        type: 'live:participants',
        roomId,
        participants,
      });
      res.json({ ok: true, participants });
    } catch (error) {
      console.error('Leave Deep Live room error:', error);
      res.status(500).json({ error: 'Unable to leave room.' });
    }
  });

  app.post('/api/live/rooms/:id/rsvp', requireAuth, async (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params['id']);
      if (!Number.isInteger(roomId)) {
        res.status(400).json({ error: 'Invalid room ID.' });
        return;
      }
      const existing = await db
        .select()
        .from(liveRoomParticipants)
        .where(
          and(
            eq(liveRoomParticipants.roomId, roomId),
            eq(liveRoomParticipants.userId, req.authUser!.id),
          ),
        )
        .limit(1);

      if (existing.length > 0 && existing[0].rsvpStatus === 'going') {
        await db
          .delete(liveRoomParticipants)
          .where(eq(liveRoomParticipants.id, existing[0].id));
        res.json({ isRsvped: false });
        return;
      }

      await db
        .insert(liveRoomParticipants)
        .values({
          roomId,
          userId: req.authUser!.id,
          role: 'listener',
          rsvpStatus: 'going',
          isMuted: true,
        })
        .onConflictDoUpdate({
          target: [liveRoomParticipants.roomId, liveRoomParticipants.userId],
          set: { rsvpStatus: 'going' },
        });
      res.json({ isRsvped: true });
    } catch (error) {
      console.error('RSVP Deep Live error:', error);
      res.status(500).json({ error: 'Unable to update event RSVP.' });
    }
  });

  app.patch('/api/live/rooms/:id/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params['id']);
      if (!Number.isInteger(roomId)) {
        res.status(400).json({ error: 'Invalid room ID.' });
        return;
      }
      const [room] = await db.select().from(liveRooms).where(eq(liveRooms.id, roomId)).limit(1);
      if (!room) {
        res.status(404).json({ error: 'Room not found.' });
        return;
      }
      if (room.hostId !== req.authUser!.id && req.authUser!.role !== 'admin') {
        res.status(403).json({ error: 'Only the room host can change room state.' });
        return;
      }

      const nextStatus = req.body?.status;
      const captionsEnabled =
        typeof req.body?.captionsEnabled === 'boolean' ? req.body.captionsEnabled : room.captionsEnabled;

      const patch: Record<string, unknown> = { captionsEnabled };
      if (nextStatus === 'live') {
        patch['status'] = 'live';
        patch['startedAt'] = new Date();
      } else if (nextStatus === 'ended') {
        patch['status'] = 'ended';
        patch['endedAt'] = new Date();
      }

      const [updated] = await db
        .update(liveRooms)
        .set(patch)
        .where(eq(liveRooms.id, roomId))
        .returning();

      realtimeHub.broadcastAll({
        type: 'live:room-updated',
        roomId,
        status: updated.status,
        captionsEnabled: updated.captionsEnabled,
      });

      res.json({ room: updated });
    } catch (error) {
      console.error('Update Deep Live state error:', error);
      res.status(500).json({ error: 'Unable to update room state.' });
    }
  });

  app.patch('/api/live/rooms/:id/participant', requireAuth, async (req: AuthRequest, res) => {
    try {
      const roomId = Number(req.params['id']);
      if (!Number.isInteger(roomId)) {
        res.status(400).json({ error: 'Invalid room ID.' });
        return;
      }
      const [room] = await db.select().from(liveRooms).where(eq(liveRooms.id, roomId)).limit(1);
      if (!room) {
        res.status(404).json({ error: 'Room not found.' });
        return;
      }

      const targetUserId =
        typeof req.body?.targetUserId === 'number' ? req.body.targetUserId : req.authUser!.id;
      const isHost = room.hostId === req.authUser!.id;

      if (targetUserId !== req.authUser!.id && !isHost) {
        res.status(403).json({ error: 'Only the host can manage other speakers.' });
        return;
      }

      const patch: Record<string, unknown> = {};
      if (typeof req.body?.handRaised === 'boolean') patch['handRaised'] = req.body.handRaised;
      if (typeof req.body?.isMuted === 'boolean') patch['isMuted'] = req.body.isMuted;
      if (isHost && ['speaker', 'listener'].includes(req.body?.role)) {
        patch['role'] = req.body.role;
        if (req.body.role === 'speaker') patch['handRaised'] = false;
      }

      await db
        .update(liveRoomParticipants)
        .set(patch)
        .where(
          and(
            eq(liveRoomParticipants.roomId, roomId),
            eq(liveRoomParticipants.userId, targetUserId),
          ),
        );

      const participants = await getRoomParticipantsDetailed(roomId);
      realtimeHub.broadcastToLiveRoom(roomId, {
        type: 'live:participants',
        roomId,
        participants,
      });

      res.json({ ok: true, participants });
    } catch (error) {
      console.error('Update Deep Live participant error:', error);
      res.status(500).json({ error: 'Unable to update participant state.' });
    }
  });

  // =========================================================================
  // 7. DEEP CREATOR (REAL SQL CONTENT ANALYTICS)
  // =========================================================================

  app.get('/api/creator/analytics', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.authUser!.id;

      const [followersRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(follows)
        .where(and(eq(follows.followingId, uid), eq(follows.status, 'accepted')));

      const myPosts = await db
        .select()
        .from(posts)
        .where(and(eq(posts.authorId, uid), eq(posts.isRemoved, false)))
        .orderBy(desc(posts.createdAt));

      const myReels = await db
        .select()
        .from(reels)
        .where(and(eq(reels.authorId, uid), eq(reels.isRemoved, false)))
        .orderBy(desc(reels.viewsCount), desc(reels.createdAt));

      const myChannels = await db
        .select()
        .from(channels)
        .where(eq(channels.ownerId, uid));

      const postIds = myPosts.map((p) => p.id);
      const reelIds = myReels.map((r) => r.id);
      const channelIds = myChannels.map((c) => c.id);

      const [postLikesRows, reelLikesRows, postCommentsRows, channelFollowerRows, channelViewsRow] =
        await Promise.all([
          postIds.length
            ? db
                .select({ postId: likes.postId, count: sql<number>`count(*)::int` })
                .from(likes)
                .where(inArray(likes.postId, postIds))
                .groupBy(likes.postId)
            : Promise.resolve([]),
          reelIds.length
            ? db
                .select({ reelId: likes.reelId, count: sql<number>`count(*)::int` })
                .from(likes)
                .where(inArray(likes.reelId, reelIds))
                .groupBy(likes.reelId)
            : Promise.resolve([]),
          postIds.length
            ? db
                .select({ postId: comments.postId, count: sql<number>`count(*)::int` })
                .from(comments)
                .where(inArray(comments.postId, postIds))
                .groupBy(comments.postId)
            : Promise.resolve([]),
          channelIds.length
            ? db
                .select({ count: sql<number>`count(*)::int` })
                .from(channelMembers)
                .where(inArray(channelMembers.channelId, channelIds))
            : Promise.resolve([{ count: 0 }]),
          channelIds.length
            ? db
                .select({ totalViews: sql<number>`coalesce(sum(${channelPosts.viewsCount}), 0)::int` })
                .from(channelPosts)
                .where(inArray(channelPosts.channelId, channelIds))
            : Promise.resolve([{ totalViews: 0 }]),
        ]);

      const postLikesMap = new Map(postLikesRows.map((r) => [r.postId, Number(r.count ?? 0)]));
      const reelLikesMap = new Map(reelLikesRows.map((r) => [r.reelId, Number(r.count ?? 0)]));
      const postCommentsMap = new Map(postCommentsRows.map((r) => [r.postId, Number(r.count ?? 0)]));

      const totalPostLikes = Array.from(postLikesMap.values()).reduce((a, b) => a + b, 0);
      const totalReelLikes = Array.from(reelLikesMap.values()).reduce((a, b) => a + b, 0);
      const totalComments = Array.from(postCommentsMap.values()).reduce((a, b) => a + b, 0);
      const totalShares =
        myPosts.reduce((s, p) => s + p.sharesCount, 0) +
        myReels.reduce((s, r) => s + r.sharesCount, 0);
      const totalReelViews = myReels.reduce((s, r) => s + r.viewsCount, 0);

      const topPosts = myPosts
        .map((p) => ({
          id: p.id,
          caption: p.caption || '(Media post)',
          mediaType: p.mediaType,
          likesCount: postLikesMap.get(p.id) || 0,
          commentsCount: postCommentsMap.get(p.id) || 0,
          sharesCount: p.sharesCount,
          createdAt: p.createdAt,
        }))
        .sort((a, b) => b.likesCount + b.commentsCount + b.sharesCount - (a.likesCount + a.commentsCount + a.sharesCount))
        .slice(0, 6);

      const topReels = myReels.slice(0, 6).map((r) => ({
        id: r.id,
        caption: r.caption || '(Short video)',
        viewsCount: r.viewsCount,
        likesCount: reelLikesMap.get(r.id) || 0,
        sharesCount: r.sharesCount,
        createdAt: r.createdAt,
      }));

      res.json({
        followersCount: Number(followersRow?.count ?? 0),
        postsCount: myPosts.length,
        reelsCount: myReels.length,
        channelsCount: myChannels.length,
        channelFollowersCount: Number(channelFollowerRows[0]?.count ?? 0),
        totalLikes: totalPostLikes + totalReelLikes,
        totalComments,
        totalShares,
        totalReelViews,
        totalChannelViews: Number(channelViewsRow[0]?.totalViews ?? 0),
        topPosts,
        topReels,
      });
    } catch (error) {
      console.error('Creator analytics error:', error);
      res.status(500).json({ error: 'Unable to load creator analytics.' });
    }
  });

  // =========================================================================
  // 8. DEEP ID (USERNAME AVAILABILITY & ACCOUNT VERIFICATION REQUESTS)
  // =========================================================================

  app.get('/api/deep-id/check-username', requireAuth, async (req: AuthRequest, res) => {
    try {
      const raw = typeof req.query['username'] === 'string' ? req.query['username'].trim().toLowerCase() : '';
      if (!/^[a-z0-9_]{3,30}$/.test(raw)) {
        res.json({ available: false, reason: 'Use 3–30 letters, numbers, or underscores.' });
        return;
      }
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.username, raw), ne(users.id, req.authUser!.id)))
        .limit(1);
      res.json({ available: existing.length === 0 });
    } catch (error) {
      console.error('Check username error:', error);
      res.status(500).json({ error: 'Unable to check username.' });
    }
  });

  app.get('/api/deep-id/verification', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [latest] = await db
        .select()
        .from(verificationRequests)
        .where(eq(verificationRequests.userId, req.authUser!.id))
        .orderBy(desc(verificationRequests.createdAt))
        .limit(1);

      res.json({
        isVerifiedBadge: req.authUser!.isVerifiedBadge,
        request: latest || null,
      });
    } catch (error) {
      console.error('Get verification status error:', error);
      res.status(500).json({ error: 'Unable to load verification status.' });
    }
  });

  const verificationReqSchema = z.object({
    category: z.enum(['creator', 'organization', 'public_figure', 'community_leader']),
    fullName: z.string().trim().min(2).max(100),
    proofUrl: z.string().trim().max(300).default(''),
    statement: z.string().trim().min(10).max(600),
  });

  app.post('/api/deep-id/verification', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = verificationReqSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification request.' });
        return;
      }
      if (parsed.data.proofUrl && !isSafeHttpUrl(parsed.data.proofUrl)) {
        res.status(400).json({ error: 'Proof URL must start with https:// or http://.' });
        return;
      }

      const [created] = await db
        .insert(verificationRequests)
        .values({
          userId: req.authUser!.id,
          category: parsed.data.category,
          fullName: parsed.data.fullName,
          proofUrl: parsed.data.proofUrl,
          statement: parsed.data.statement,
          status: 'pending',
        })
        .returning();

      res.status(201).json({ request: created });
    } catch (error) {
      console.error('Submit verification request error:', error);
      res.status(500).json({ error: 'Unable to submit verification request.' });
    }
  });

  app.get('/api/admin/verifications', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(verificationRequests)
        .orderBy(desc(verificationRequests.createdAt))
        .limit(100);
      const userIds = Array.from(new Set(rows.map((r) => r.userId)));
      const userRows = userIds.length
        ? await db.select().from(users).where(inArray(users.id, userIds))
        : [];
      const userMap = new Map(userRows.map((u) => [u.id, sanitizeUser(u, false)]));

      res.json({
        requests: rows.map((r) => ({
          ...r,
          user: userMap.get(r.userId) ?? null,
        })),
      });
    } catch (error) {
      console.error('Admin list verifications error:', error);
      res.status(500).json({ error: 'Unable to load verification requests.' });
    }
  });

  app.patch('/api/admin/verifications/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      const status = req.body?.status;
      const reviewerNotes =
        typeof req.body?.reviewerNotes === 'string' ? req.body.reviewerNotes.trim().slice(0, 400) : '';
      if (!Number.isInteger(id) || !['approved', 'rejected'].includes(status)) {
        res.status(400).json({ error: 'Invalid verification decision.' });
        return;
      }

      const [updated] = await db
        .update(verificationRequests)
        .set({
          status,
          reviewerNotes,
          reviewedById: req.authUser!.id,
          updatedAt: new Date(),
        })
        .where(eq(verificationRequests.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Verification request not found.' });
        return;
      }

      await db
        .update(users)
        .set({ isVerifiedBadge: status === 'approved', updatedAt: new Date() })
        .where(eq(users.id, updated.userId));

      await createNotificationRow({
        userId: updated.userId,
        type: 'security',
        title:
          status === 'approved'
            ? 'Deep ID Verification Approved'
            : 'Deep ID Verification Update',
        body:
          status === 'approved'
            ? 'Your Deep Connect account now displays a verified Deep ID badge.'
            : reviewerNotes || 'Your verification request was not approved at this time.',
      });

      res.json({ request: updated });
    } catch (error) {
      console.error('Admin review verification error:', error);
      res.status(500).json({ error: 'Unable to update verification request.' });
    }
  });

  // =========================================================================
  // 9. DEEP SECURITY (DETERMINISTIC + OPTIONAL AI SPAM DETECTION)
  // =========================================================================

  const spamCheckSchema = z.object({
    text: z.string().trim().min(1).max(3000),
    targetType: z.enum(['message', 'post', 'comment', 'manual_check']).default('manual_check'),
    useAi: z.boolean().default(false),
  });

  app.post('/api/security/spam-check', requireAuth, async (req: AuthRequest, res) => {
    const model = 'gemini-4-hydrogen';
    try {
      const parsed = spamCheckSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter message or post text to scan for spam.' });
        return;
      }

      const heuristic = runDeterministicSpamAnalysis(parsed.data.text);
      let riskLevel: 'low' | 'medium' | 'high' =
        heuristic.score >= 55 ? 'high' : heuristic.score >= 25 ? 'medium' : 'low';
      const reasons = [...heuristic.reasons];
      let usedAi = false;
      let recommendation =
        riskLevel === 'high'
          ? 'High spam/phishing risk detected. Block sender or avoid clicking links.'
          : riskLevel === 'medium'
            ? 'Suspicious patterns found. Verify sender identity before acting.'
            : 'No obvious spam or phishing indicators detected.';

      if (parsed.data.useAi) {
        try {
          assertGeminiApiKey();
          await enforceAiQuota(req.authUser!, 'spam_check', model);

          const aiResp = await ai.models.generateContent({
            model,
            contents: `Analyze this message for spam, phishing, social engineering, or scam risk. Return JSON only.\n\nText:\n${parsed.data.text}`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  riskLevel: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
                  reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
                  recommendation: { type: Type.STRING },
                },
                required: ['riskLevel', 'reasons', 'recommendation'],
              },
            },
          });

          const out = JSON.parse((aiResp.text || '{}').trim()) as {
            riskLevel?: 'low' | 'medium' | 'high';
            reasons?: string[];
            recommendation?: string;
          };

          if (out.riskLevel && ['low', 'medium', 'high'].includes(out.riskLevel)) {
            const rank = { low: 0, medium: 1, high: 2 };
            if (rank[out.riskLevel] > rank[riskLevel]) {
              riskLevel = out.riskLevel;
            }
          }
          if (Array.isArray(out.reasons)) {
            for (const r of out.reasons.slice(0, 3)) {
              if (r && !reasons.includes(r)) reasons.push(r);
            }
          }
          if (out.recommendation) {
            recommendation = out.recommendation;
          }
          usedAi = true;

          await recordAiUsage({
            userId: req.authUser!.id,
            feature: 'spam_check',
            model,
            inputChars: parsed.data.text.length,
            outputChars: recommendation.length,
          });
        } catch (aiErr) {
          if (aiErr instanceof AiQuotaError) {
            reasons.push(`AI scan skipped: ${aiErr.message}`);
          }
        }
      }

      if (riskLevel !== 'low' || parsed.data.targetType === 'manual_check') {
        await db.insert(spamEvents).values({
          userId: req.authUser!.id,
          targetType: parsed.data.targetType,
          snippet: parsed.data.text.slice(0, 220),
          riskLevel,
          reasons: reasons.join(' | ').slice(0, 500),
          actionTaken: riskLevel === 'high' ? 'flagged' : 'allowed',
          usedAi,
        });
      }

      res.json({
        riskLevel,
        isSpam: riskLevel === 'high',
        reasons,
        usedAi,
        recommendation,
      });
    } catch (error) {
      handleQuotaOrApiError(res, error, 'Unable to run spam check.');
    }
  });

  app.get('/api/admin/spam-events', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(spamEvents)
        .orderBy(desc(spamEvents.createdAt))
        .limit(60);
      res.json({ events: rows });
    } catch (error) {
      console.error('Admin list spam events error:', error);
      res.status(500).json({ error: 'Unable to load spam events.' });
    }
  });
}
