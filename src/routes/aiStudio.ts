import type { Express, Request, Response } from 'express';
import { Type, type FunctionDeclaration } from '@google/genai';
import multer from 'multer';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { aiChatMessages, aiChatSessions, posts, users } from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  ai,
  assertGeminiApiKey,
  decisionsAi,
  genieAi,
  imageBetaAi,
} from '../lib/geminiServer.ts';
import { AiQuotaError, enforceAiQuota, recordAiUsage } from '../lib/aiQuota.ts';
import {
  MapsApiError,
  computeDirections,
  searchNearbyPlaces,
  searchPlacesByText,
  type VerifiedPlace,
  type VerifiedRoute,
} from '../lib/mapsServer.ts';

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

const MAPS_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'search_places',
    description:
      'Search real-world cities, landmarks, restaurants, hospitals, schools, colleges, universities, cafes, addresses, or points of interest using Google Maps Places API (New). Always call this when the user asks about places in a city (e.g., Hyderabad) or specific venues.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            'Search query such as "restaurants in Hyderabad", "hospitals near Banjara Hills", or "educational institutions in Visakhapatnam".',
        },
        maxResults: {
          type: Type.INTEGER,
          description: 'Number of places to retrieve (1 to 8). Default is 6.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'find_nearby_places',
    description:
      'Find real verified places near the user current GPS coordinates or map center using Google Maps Nearby Search. Use when the user asks for places "near me" or "nearby".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description:
            'Category key: one of restaurants, hospitals, education, cafes, pharmacies, parks, transit, atms, hotels.',
        },
        radiusMeters: {
          type: Type.INTEGER,
          description: 'Search radius in meters (default 5000, max 25000).',
        },
      },
      required: ['category'],
    },
  },
  {
    name: 'get_directions',
    description:
      'Calculate real road/walking/transit directions, exact distance, estimated travel duration, and turn-by-turn steps between an origin and destination using Google Maps Routes API.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        origin: {
          type: Type.STRING,
          description:
            'Origin place name or address, or the exact string "USER_LOCATION" to use the user current GPS location.',
        },
        destination: {
          type: Type.STRING,
          description: 'Destination place name or address.',
        },
        travelMode: {
          type: Type.STRING,
          description: 'Travel mode: DRIVE, WALK, TRANSIT, or TWO_WHEELER. Default DRIVE.',
        },
      },
      required: ['origin', 'destination'],
    },
  },
];

function extractErrorMessage(err: unknown, fallback: string): { status: number; message: string } {
  if (err instanceof MapsApiError) {
    return { status: err.status, message: err.message };
  }
  if (err && typeof err === 'object') {
    const e = err as { status?: number; code?: number; message?: string };
    const status =
      typeof e.status === 'number' && e.status >= 400 && e.status < 600
        ? e.status
        : typeof e.code === 'number' && e.code >= 400 && e.code < 600
          ? e.code
          : 500;
    const rawMsg = e.message || fallback;

    if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('quota')) {
      return {
        status: 429,
        message:
          'AI rate limit or quota exceeded for the selected model/feature. Switch to Gemini 4 Hydrogen or Gemini 3.5 Flash-Lite, or wait a moment and retry.',
      };
    }
    if (status === 403 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
      return {
        status: 403,
        message:
          'Gemini API key is invalid or lacks permission for this model. Check GEMINI_API_KEY in AI Studio Secrets.',
      };
    }
    if (rawMsg.includes('timed out') || rawMsg.includes('AbortError')) {
      return {
        status: 504,
        message: 'The AI request timed out. Please retry your message.',
      };
    }
    return { status, message: rawMsg };
  }
  return { status: 500, message: err instanceof Error ? err.message : fallback };
}

function buildDeepConnectSystemPrompt(
  languageMode: 'auto' | 'en' | 'te',
  customInstruction?: string,
  userLocation?: { latitude: number; longitude: number },
): string {
  const langRule =
    languageMode === 'te'
      ? 'Respond fluently and naturally in Telugu (తెలుగు) using clear Telugu script (keep proper place names readable, optionally with English in parentheses).'
      : languageMode === 'en'
        ? 'Respond clearly and naturally in English.'
        : 'Respond naturally in the same language the user writes in — full fluent support for both English and Telugu (తెలుగు), including Telugu written in Telugu script or Romanized Telugu (Tenglish).';

  const locationContext = userLocation
    ? `The user has shared their current coordinates: latitude ${userLocation.latitude.toFixed(5)}, longitude ${userLocation.longitude.toFixed(5)}.`
    : 'The user has not shared GPS coordinates yet. If they ask for places "near me" without naming a city, tell them to tap "Enable GPS" or specify a city/area name (e.g., Hyderabad).';

  const base =
    customInstruction?.trim() ||
    'You are Deep Connect AI, an intelligent, accurate, helpful assistant inside the Deep Connect platform developed by Deep Technologies.';

  return [
    base,
    langRule,
    locationContext,
    'LOCATION & MAPS GROUNDING RULES (CRITICAL):',
    '1. Whenever the user asks to find places, restaurants, hospitals, schools, colleges, educational institutions, cafes, landmarks, cities, or directions/routes, you MUST call the provided Google Maps tools (`search_places`, `find_nearby_places`, or `get_directions`).',
    '2. NEVER invent, guess, or fabricate place names, addresses, ratings, opening hours, or distances. Only report real places and route distances/times returned by the tools.',
    '3. If a tool returns zero results or an error, explain that clearly and suggest how the user can refine the query.',
    '4. Format responses cleanly with bullet points or short paragraphs so they are easy to scan on mobile and desktop.',
  ].join('\n\n');
}

function sanitizeHistoryForGemini(
  history: Array<{ role: 'user' | 'model'; text: string }>,
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const normalized: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const turn of history) {
    const text = turn.text.trim();
    if (!text) continue;
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === turn.role) {
      prev.parts[0].text += `\n\n${text}`;
    } else {
      normalized.push({ role: turn.role, parts: [{ text }] });
    }
  }
  while (normalized.length > 0 && normalized[0].role !== 'user') {
    normalized.shift();
  }
  return normalized;
}

async function executeMapsFunctionCall(
  name: string,
  args: Record<string, unknown>,
  userLocation?: { latitude: number; longitude: number },
  languageMode: 'auto' | 'en' | 'te' = 'auto',
): Promise<{
  toolOutput: Record<string, unknown>;
  places: VerifiedPlace[];
  route: VerifiedRoute | null;
  statusLabel: string;
}> {
  const languageCode = languageMode === 'te' ? 'te' : 'en';

  if (name === 'search_places') {
    const query = typeof args['query'] === 'string' ? args['query'].trim() : '';
    const maxResults = typeof args['maxResults'] === 'number' ? args['maxResults'] : 6;
    if (!query) {
      return {
        toolOutput: { error: 'Missing search query.' },
        places: [],
        route: null,
        statusLabel: 'Searching Google Maps Places...',
      };
    }
    try {
      const places = await searchPlacesByText({
        query,
        latitude: userLocation?.latitude,
        longitude: userLocation?.longitude,
        maxResults,
        languageCode,
      });
      return {
        toolOutput: {
          query,
          count: places.length,
          places: places.map((p) => ({
            name: p.name,
            address: p.address,
            category: p.category,
            rating: p.rating,
            userRatingCount: p.userRatingCount,
            openNow: p.openNow,
            distanceKm: p.distanceKm,
            googleMapsUri: p.googleMapsUri,
          })),
        },
        places,
        route: null,
        statusLabel: `Found ${places.length} verified places for "${query}"`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Places search failed.';
      return {
        toolOutput: { error: msg },
        places: [],
        route: null,
        statusLabel: 'Places lookup returned an error',
      };
    }
  }

  if (name === 'find_nearby_places') {
    const category = typeof args['category'] === 'string' ? args['category'].trim() : 'restaurants';
    const radiusMeters = typeof args['radiusMeters'] === 'number' ? args['radiusMeters'] : 5000;
    if (!userLocation) {
      return {
        toolOutput: {
          error:
            'Current GPS location is not available. Ask the user to enable location access or provide a city/neighborhood name so search_places can be used.',
        },
        places: [],
        route: null,
        statusLabel: 'Location permission required for nearby search',
      };
    }
    try {
      const places = await searchNearbyPlaces({
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        category,
        radiusMeters,
        maxResults: 8,
        languageCode,
      });
      return {
        toolOutput: {
          category,
          center: userLocation,
          count: places.length,
          places: places.map((p) => ({
            name: p.name,
            address: p.address,
            category: p.category,
            rating: p.rating,
            userRatingCount: p.userRatingCount,
            openNow: p.openNow,
            distanceKm: p.distanceKm,
            googleMapsUri: p.googleMapsUri,
          })),
        },
        places,
        route: null,
        statusLabel: `Found ${places.length} nearby ${category}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nearby search failed.';
      return {
        toolOutput: { error: msg },
        places: [],
        route: null,
        statusLabel: 'Nearby lookup returned an error',
      };
    }
  }

  if (name === 'get_directions') {
    const originRaw = typeof args['origin'] === 'string' ? args['origin'].trim() : '';
    const destinationRaw =
      typeof args['destination'] === 'string' ? args['destination'].trim() : '';
    const travelModeRaw =
      typeof args['travelMode'] === 'string' ? args['travelMode'].toUpperCase() : 'DRIVE';
    const travelMode = (
      ['DRIVE', 'WALK', 'TRANSIT', 'TWO_WHEELER'].includes(travelModeRaw)
        ? travelModeRaw
        : 'DRIVE'
    ) as 'DRIVE' | 'WALK' | 'TRANSIT' | 'TWO_WHEELER';

    if (!destinationRaw) {
      return {
        toolOutput: { error: 'Missing destination.' },
        places: [],
        route: null,
        statusLabel: 'Directions require a destination',
      };
    }

    const useCurrentAsOrigin =
      !originRaw ||
      originRaw.toUpperCase() === 'USER_LOCATION' ||
      originRaw.toLowerCase().includes('my location') ||
      originRaw.toLowerCase().includes('current location');

    if (useCurrentAsOrigin && !userLocation) {
      return {
        toolOutput: {
          error:
            'Current GPS location is unavailable to use as starting point. Ask the user to enable GPS or specify a starting place/city.',
        },
        places: [],
        route: null,
        statusLabel: 'Starting location required for directions',
      };
    }

    try {
      const route = await computeDirections({
        origin: useCurrentAsOrigin && userLocation
          ? { lat: userLocation.latitude, lng: userLocation.longitude, label: 'Your Location' }
          : originRaw,
        destination: destinationRaw,
        travelMode,
        languageCode: languageMode === 'te' ? 'te-IN' : 'en-US',
      });
      return {
        toolOutput: {
          origin: route.originLabel,
          destination: route.destinationLabel,
          travelMode: route.travelMode,
          distance: route.distanceText,
          duration: route.durationText,
          googleMapsDirectionsUrl: route.googleMapsDirectionsUrl,
          steps: route.steps.slice(0, 12).map((s) => ({
            instruction: s.instruction,
            distanceMeters: s.distanceMeters,
          })),
        },
        places: [],
        route,
        statusLabel: `Route ready: ${route.distanceText} (${route.durationText})`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Route calculation failed.';
      return {
        toolOutput: { error: msg },
        places: [],
        route: null,
        statusLabel: 'Directions lookup returned an error',
      };
    }
  }

  return {
    toolOutput: { error: `Unknown tool "${name}".` },
    places: [],
    route: null,
    statusLabel: 'Unknown tool',
  };
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function extractInteractionText(interaction: unknown): string {
  const inter = interaction as {
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  let text = '';
  for (const step of inter.steps ?? []) {
    if (step.type === 'model_output') {
      for (const item of step.content ?? []) {
        if (item.type === 'text' && item.text) {
          text += (text ? '\n\n' : '') + item.text;
        }
      }
    }
  }
  return text;
}

export function registerAiStudioRoutes(app: Express) {
  // =========================================================================
  // 1A. AI CHAT PERSISTENT SESSIONS & HISTORY (CLOUD SQL POSTGRESQL)
  // =========================================================================
  app.get('/api/ai/chat/sessions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(aiChatSessions)
        .where(eq(aiChatSessions.userId, req.authUser!.id))
        .orderBy(desc(aiChatSessions.updatedAt))
        .limit(40);
      res.json({ sessions: rows });
    } catch (err) {
      console.error('List AI chat sessions error:', err);
      res.status(500).json({ error: 'Unable to load saved AI chat sessions.' });
    }
  });

  app.post('/api/ai/chat/sessions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 120)
          : 'New Conversation';
      const model =
        typeof req.body?.model === 'string' && ALLOWED_CHAT_MODELS.has(req.body.model)
          ? req.body.model
          : 'gemini-4-hydrogen';
      const languageMode =
        req.body?.languageMode === 'en' || req.body?.languageMode === 'te'
          ? req.body.languageMode
          : 'auto';

      const [created] = await db
        .insert(aiChatSessions)
        .values({
          userId: req.authUser!.id,
          title,
          model,
          languageMode,
        })
        .returning();

      res.status(201).json({ session: created });
    } catch (err) {
      console.error('Create AI chat session error:', err);
      res.status(500).json({ error: 'Unable to create new chat session.' });
    }
  });

  app.get(
    '/api/ai/chat/sessions/:id/messages',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const sessionId = Number(req.params['id']);
        if (!Number.isInteger(sessionId) || sessionId <= 0) {
          res.status(400).json({ error: 'Invalid chat session ID.' });
          return;
        }
        const [session] = await db
          .select()
          .from(aiChatSessions)
          .where(
            and(eq(aiChatSessions.id, sessionId), eq(aiChatSessions.userId, req.authUser!.id)),
          )
          .limit(1);
        if (!session) {
          res.status(404).json({ error: 'Chat session not found.' });
          return;
        }

        const rows = await db
          .select()
          .from(aiChatMessages)
          .where(eq(aiChatMessages.sessionId, sessionId))
          .orderBy(asc(aiChatMessages.createdAt), asc(aiChatMessages.id));

        const messages = rows.map((row) => {
          let places: VerifiedPlace[] = [];
          let route: VerifiedRoute | null = null;
          try {
            if (row.placesJson) places = JSON.parse(row.placesJson) as VerifiedPlace[];
          } catch {
            places = [];
          }
          try {
            if (row.routeJson) route = JSON.parse(row.routeJson) as VerifiedRoute;
          } catch {
            route = null;
          }
          return {
            id: String(row.id),
            role: row.role as 'user' | 'model',
            text: row.text,
            model: row.model || undefined,
            places,
            route,
            createdAt: row.createdAt,
          };
        });

        res.json({ session, messages });
      } catch (err) {
        console.error('Load AI chat messages error:', err);
        res.status(500).json({ error: 'Unable to load chat history.' });
      }
    },
  );

  app.delete(
    '/api/ai/chat/sessions/:id/messages',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const sessionId = Number(req.params['id']);
        if (!Number.isInteger(sessionId) || sessionId <= 0) {
          res.status(400).json({ error: 'Invalid chat session ID.' });
          return;
        }
        const [session] = await db
          .select()
          .from(aiChatSessions)
          .where(
            and(eq(aiChatSessions.id, sessionId), eq(aiChatSessions.userId, req.authUser!.id)),
          )
          .limit(1);
        if (!session) {
          res.status(404).json({ error: 'Chat session not found.' });
          return;
        }

        await db.delete(aiChatMessages).where(eq(aiChatMessages.sessionId, sessionId));
        await db
          .update(aiChatSessions)
          .set({ title: 'New Conversation', updatedAt: new Date() })
          .where(eq(aiChatSessions.id, sessionId));

        res.json({ cleared: true });
      } catch (err) {
        console.error('Clear AI chat messages error:', err);
        res.status(500).json({ error: 'Unable to clear chat messages.' });
      }
    },
  );

  app.delete(
    '/api/ai/chat/sessions/:id',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const sessionId = Number(req.params['id']);
        if (!Number.isInteger(sessionId) || sessionId <= 0) {
          res.status(400).json({ error: 'Invalid chat session ID.' });
          return;
        }
        const deleted = await db
          .delete(aiChatSessions)
          .where(
            and(eq(aiChatSessions.id, sessionId), eq(aiChatSessions.userId, req.authUser!.id)),
          )
          .returning();
        if (deleted.length === 0) {
          res.status(404).json({ error: 'Chat session not found.' });
          return;
        }
        res.json({ deleted: true });
      } catch (err) {
        console.error('Delete AI chat session error:', err);
        res.status(500).json({ error: 'Unable to delete chat session.' });
      }
    },
  );

  // =========================================================================
  // 1B. STREAMING MULTI-TURN GEMINI CHAT + REAL GOOGLE MAPS FUNCTION CALLING
  // =========================================================================
  const chatStreamSchema = z.object({
    sessionId: z.number().int().positive().nullable().optional(),
    model: z.string().optional(),
    languageMode: z.enum(['auto', 'en', 'te']).optional(),
    systemInstruction: z.string().max(4000).optional(),
    enableMapsTools: z.boolean().optional(),
    userLocation: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
      })
      .optional(),
    message: z.string().trim().min(1, 'Please enter a message.').max(16000),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'model']),
          text: z.string().min(1).max(16000),
        }),
      )
      .max(40)
      .optional(),
  });

  app.post('/api/ai/chat/stream', requireAuth, async (req: AuthRequest, res: Response) => {
    const parsed = chatStreamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat payload.' });
      return;
    }

    try {
      assertGeminiApiKey();
    } catch (err) {
      const { status, message } = extractErrorMessage(err, 'Gemini API key is missing.');
      res.status(status).json({ error: message });
      return;
    }

    const {
      message: userMessage,
      languageMode = 'auto',
      systemInstruction: customInstruction,
      enableMapsTools = true,
      userLocation,
    } = parsed.data;
    const requestedModel = parsed.data.model ?? 'gemini-4-hydrogen';
    const model = ALLOWED_CHAT_MODELS.has(requestedModel) ? requestedModel : 'gemini-4-hydrogen';

    try {
      await enforceAiQuota(req.authUser!, 'ai_chat', model);
    } catch (err) {
      if (err instanceof AiQuotaError) {
        res.status(err.status).json({ error: err.message, code: err.code, resetsAt: err.resetsAt });
        return;
      }
    }

    // Set SSE streaming headers
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, payload: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const timeoutMs = 45_000;
    const timeoutHandle = setTimeout(() => {
      sendEvent('error', {
        message: 'The AI response timed out after 45 seconds. Please retry.',
        code: 504,
      });
      if (!res.writableEnded) res.end();
    }, timeoutMs);

    try {
      // Ensure or create persistent session in PostgreSQL
      let activeSessionId = parsed.data.sessionId ?? null;
      let sessionTitle = userMessage.slice(0, 68);

      if (activeSessionId) {
        const [existingSession] = await db
          .select()
          .from(aiChatSessions)
          .where(
            and(
              eq(aiChatSessions.id, activeSessionId),
              eq(aiChatSessions.userId, req.authUser!.id),
            ),
          )
          .limit(1);
        if (!existingSession) {
          activeSessionId = null;
        } else {
          sessionTitle =
            existingSession.title === 'New Conversation' ? sessionTitle : existingSession.title;
        }
      }

      if (!activeSessionId) {
        const [created] = await db
          .insert(aiChatSessions)
          .values({
            userId: req.authUser!.id,
            title: sessionTitle,
            model,
            languageMode,
          })
          .returning();
        activeSessionId = created.id;
      } else {
        await db
          .update(aiChatSessions)
          .set({ title: sessionTitle, model, languageMode, updatedAt: new Date() })
          .where(eq(aiChatSessions.id, activeSessionId));
      }

      sendEvent('session', { sessionId: activeSessionId, title: sessionTitle });

      // Load recent persisted conversation context (or fallback to client-provided history)
      const dbHistoryRows = await db
        .select({ role: aiChatMessages.role, text: aiChatMessages.text })
        .from(aiChatMessages)
        .where(eq(aiChatMessages.sessionId, activeSessionId))
        .orderBy(asc(aiChatMessages.createdAt), asc(aiChatMessages.id));

      const priorTurns: Array<{ role: 'user' | 'model'; text: string }> =
        dbHistoryRows.length > 0
          ? dbHistoryRows.slice(-24).map((r) => ({
              role: r.role === 'model' ? 'model' : 'user',
              text: r.text,
            }))
          : (parsed.data.history ?? []).slice(-24);

      const contents = sanitizeHistoryForGemini([
        ...priorTurns,
        { role: 'user', text: userMessage },
      ]);

      const systemPrompt = buildDeepConnectSystemPrompt(
        languageMode,
        customInstruction,
        userLocation,
      );

      const config: Record<string, unknown> = {
        systemInstruction: systemPrompt,
      };
      if (enableMapsTools) {
        config['tools'] = [{ functionDeclarations: MAPS_TOOL_DECLARATIONS }];
      }

      // Persist user message before generating
      await db.insert(aiChatMessages).values({
        sessionId: activeSessionId,
        role: 'user',
        text: userMessage,
      });

      let fullReply = '';
      let collectedPlaces: VerifiedPlace[] = [];
      let collectedRoute: VerifiedRoute | null = null;

      // Pass 1: Stream directly (or catch tool calls for Google Places / Routes)
      const stream1 = await ai.models.generateContentStream({
        model,
        contents,
        config,
      });

      const pendingFunctionCalls: Array<{
        id?: string;
        name: string;
        args: Record<string, unknown>;
      }> = [];
      let modelToolParts: Array<Record<string, unknown>> = [];

      for await (const chunk of stream1) {
        const candidateParts = chunk.candidates?.[0]?.content?.parts as
          | Array<Record<string, unknown>>
          | undefined;
        if (candidateParts && candidateParts.length > 0) {
          for (const part of candidateParts) {
            if (part['functionCall']) {
              modelToolParts.push(part);
              const fc = part['functionCall'] as {
                id?: string;
                name?: string;
                args?: Record<string, unknown>;
              };
              if (fc.name) {
                pendingFunctionCalls.push({
                  id: fc.id,
                  name: fc.name,
                  args: fc.args ?? {},
                });
              }
            }
          }
        }
        if (chunk.text) {
          fullReply += chunk.text;
          sendEvent('delta', { text: chunk.text });
        }
      }

      // Pass 2: If Gemini invoked Google Maps Places/Routes tools, run them live and stream the grounded answer
      if (pendingFunctionCalls.length > 0) {
        sendEvent('status', { label: 'Fetching real-time Google Maps data...' });

        const functionResponseParts: Array<Record<string, unknown>> = [];

        for (const call of pendingFunctionCalls.slice(0, 3)) {
          const result = await executeMapsFunctionCall(
            call.name,
            call.args,
            userLocation,
            languageMode,
          );
          if (result.places.length > 0) {
            const seenIds = new Set(collectedPlaces.map((p) => p.id));
            for (const p of result.places) {
              if (!seenIds.has(p.id)) {
                seenIds.add(p.id);
                collectedPlaces.push(p);
              }
            }
          }
          if (result.route) {
            collectedRoute = result.route;
          }
          sendEvent('status', { label: result.statusLabel });

          functionResponseParts.push({
            functionResponse: {
              ...(call.id ? { id: call.id } : {}),
              name: call.name,
              response: result.toolOutput,
            },
          });
        }

        if (collectedPlaces.length > 0 || collectedRoute) {
          sendEvent('map_data', {
            places: collectedPlaces,
            route: collectedRoute,
          });
        }

        const followUpContents = [
          ...contents,
          { role: 'model', parts: modelToolParts },
          { role: 'user', parts: functionResponseParts },
        ];

        const stream2 = await ai.models.generateContentStream({
          model,
          contents: followUpContents as Parameters<typeof ai.models.generateContentStream>[0]['contents'],
          config,
        });

        for await (const chunk of stream2) {
          if (chunk.text) {
            fullReply += chunk.text;
            sendEvent('delta', { text: chunk.text });
          }
        }
      }

      if (!fullReply.trim()) {
        throw new Error('The AI model returned an empty response. Please try rephrasing or retry.');
      }

      // Persist assistant response to Cloud SQL PostgreSQL
      const [savedAssistant] = await db
        .insert(aiChatMessages)
        .values({
          sessionId: activeSessionId,
          role: 'model',
          text: fullReply,
          model,
          placesJson: collectedPlaces.length > 0 ? JSON.stringify(collectedPlaces) : null,
          routeJson: collectedRoute ? JSON.stringify(collectedRoute) : null,
        })
        .returning();

      await db
        .update(aiChatSessions)
        .set({ updatedAt: new Date() })
        .where(eq(aiChatSessions.id, activeSessionId));

      await recordAiUsage({
        userId: req.authUser!.id,
        feature: 'ai_chat',
        model,
        inputChars: userMessage.length,
        outputChars: fullReply.length,
      });

      sendEvent('done', {
        sessionId: activeSessionId,
        messageId: String(savedAssistant.id),
        model,
        places: collectedPlaces,
        route: collectedRoute,
      });
    } catch (err) {
      const { status, message } = extractErrorMessage(err, 'Unable to generate AI response.');
      console.error('AI chat stream error:', err);
      sendEvent('error', { message, code: status });
    } finally {
      clearTimeout(timeoutHandle);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // =========================================================================
  // 1C. NON-STREAMING CHAT ENDPOINT (ALSO BACKED BY REAL GOOGLE PLACES/ROUTES)
  // =========================================================================
  const chatSchema = z.object({
    model: z.string().optional(),
    languageMode: z.enum(['auto', 'en', 'te']).optional(),
    systemInstruction: z.string().max(4000).optional(),
    groundingMode: z.enum(['none', 'search', 'maps']).optional(),
    userLocation: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
      })
      .optional(),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'model']),
          text: z.string().min(1).max(16000),
        }),
      )
      .min(1)
      .max(40),
  });

  app.post('/api/ai/chat', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      assertGeminiApiKey();
      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat payload.' });
        return;
      }

      const groundingMode = parsed.data.groundingMode ?? 'maps';
      const languageMode = parsed.data.languageMode ?? 'auto';
      const requestedModel = parsed.data.model ?? 'gemini-4-hydrogen';
      const model = ALLOWED_CHAT_MODELS.has(requestedModel) ? requestedModel : 'gemini-4-hydrogen';
      const contents = sanitizeHistoryForGemini(parsed.data.history);

      const systemPrompt = buildDeepConnectSystemPrompt(
        languageMode,
        parsed.data.systemInstruction,
        parsed.data.userLocation,
      );

      const config: Record<string, unknown> = {
        systemInstruction: systemPrompt,
      };

      if (groundingMode === 'search') {
        config['tools'] = [{ googleSearch: {} }];
      } else {
        config['tools'] = [{ functionDeclarations: MAPS_TOOL_DECLARATIONS }];
      }

      const response1 = await ai.models.generateContent({
        model,
        contents,
        config,
      });

      const collectedPlaces: VerifiedPlace[] = [];
      let collectedRoute: VerifiedRoute | null = null;
      let replyText = response1.text || '';

      const fCalls = response1.functionCalls ?? [];
      if (fCalls.length > 0 && response1.candidates?.[0]?.content) {
        const functionResponseParts: Array<Record<string, unknown>> = [];
        for (const fc of fCalls.slice(0, 3)) {
          if (!fc.name) continue;
          const result = await executeMapsFunctionCall(
            fc.name,
            (fc.args as Record<string, unknown>) ?? {},
            parsed.data.userLocation,
            languageMode,
          );
          collectedPlaces.push(...result.places);
          if (result.route) collectedRoute = result.route;
          functionResponseParts.push({
            functionResponse: {
              ...(fc.id ? { id: fc.id } : {}),
              name: fc.name,
              response: result.toolOutput,
            },
          });
        }

        const response2 = await ai.models.generateContent({
          model,
          contents: [
            ...contents,
            response1.candidates[0].content,
            { role: 'user', parts: functionResponseParts },
          ] as Parameters<typeof ai.models.generateContent>[0]['contents'],
          config,
        });
        replyText = response2.text || replyText;
      }

      const mapSources = collectedPlaces.map((p) => ({
        title: p.name,
        uri:
          p.googleMapsUri ||
          `https://www.google.com/maps/search/?api=1&query=${p.location.lat},${p.location.lng}`,
        placeId: p.id,
        address: p.address,
        rating: p.rating,
        location: p.location,
      }));

      res.json({
        model,
        groundingMode,
        reply: replyText,
        searchQueries: [],
        webSources: [],
        mapSources,
        places: collectedPlaces,
        route: collectedRoute,
      });
    } catch (err) {
      const { status, message } = extractErrorMessage(err, 'Unable to generate chat response.');
      res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // 2. ANALYZE DOCS & FILES (.pdf, .docx, .xlsx, .pptx, .txt, .csv, images)
  // =========================================================================
  app.post(
    '/api/ai/analyze-doc',
    requireAuth,
    memoryUpload.single('file'),
    async (req: Request, res: Response) => {
      try {
        assertGeminiApiKey();
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please upload a document or file to analyze.' });
          return;
        }

        const task = typeof req.body?.task === 'string' ? req.body.task : 'summary';
        const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';

        let instruction =
          'Provide a clear executive summary, key takeaways, and notable figures or action items from this document.';
        if (task === 'extract') {
          instruction =
            'Extract structured key entities, dates, metrics, tables, and action items from this document in clean Markdown sections.';
        } else if (task === 'qa' && question) {
          instruction = `Answer the following question thoroughly and accurately based strictly on the uploaded document:\n\n${question}`;
        } else if (question) {
          instruction = `${instruction}\n\nAdditional focus: ${question}`;
        }

        const mimeType = file.mimetype || 'application/octet-stream';
        const base64Data = file.buffer.toString('base64');

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: base64Data,
                  },
                },
                { text: instruction },
              ],
            },
          ],
        });

        res.json({
          fileName: file.originalname,
          mimeType,
          fileSize: file.size,
          analysis: response.text || '',
        });
      } catch (err) {
        const { status, message } = extractErrorMessage(err, 'Failed to analyze uploaded document.');
        res.status(status).json({ error: message });
      }
    },
  );

  // =========================================================================
  // 3. TRANSCRIBE UPLOADED / RECORDED AUDIO (gemini-3.5-transcribe)
  // =========================================================================
  app.post(
    '/api/ai/transcribe',
    requireAuth,
    memoryUpload.single('audio'),
    async (req: Request, res: Response) => {
      try {
        assertGeminiApiKey();
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please upload or record an audio file to transcribe.' });
          return;
        }

        const mimeType = (file.mimetype || 'audio/webm').split(';')[0].trim();
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: file.buffer.toString('base64'),
                  },
                },
                {
                  text: 'Generate an accurate verbatim transcript of this audio. Include speaker labels if multiple speakers are audible.',
                },
              ],
            },
          ],
        });

        res.json({
          fileName: file.originalname,
          mimeType,
          transcript: response.text || '',
        });
      } catch (err) {
        const { status, message } = extractErrorMessage(err, 'Failed to transcribe audio.');
        res.status(status).json({ error: message });
      }
    },
  );

  // =========================================================================
  // 4. DEEP RESEARCH AGENT (deep-research-preview-04-2026, background + poll)
  // =========================================================================
  const researchStartSchema = z.object({
    prompt: z.string().trim().min(5, 'Enter a research topic of at least 5 characters.').max(4000),
  });

  app.post('/api/ai/research', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      assertGeminiApiKey();
      const parsed = researchStartSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid research prompt.' });
        return;
      }

      const interaction = await ai.interactions.create({
        agent: 'deep-research-preview-04-2026',
        input: parsed.data.prompt,
        background: true,
        agent_config: {
          type: 'deep-research',
          thinking_summaries: 'auto',
        },
      });

      res.status(202).json({
        interactionId: interaction.id,
        status: interaction.status || 'in_progress',
      });
    } catch (err) {
      const { status, message } = extractErrorMessage(err, 'Unable to start Deep Research.');
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/ai/research/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      assertGeminiApiKey();
      const id = String(req.params['id'] || '').trim();
      if (!id || id.length > 200) {
        res.status(400).json({ error: 'Invalid research interaction ID.' });
        return;
      }

      const result = await ai.interactions.get(id);
      const raw = result as unknown as {
        id: string;
        status?: string;
        error?: { message?: string } | string;
        steps?: Array<{
          type?: string;
          content?: Array<{ type?: string; text?: string; data?: string; mime_type?: string }>;
        }>;
      };

      const thoughts: string[] = [];
      const images: string[] = [];
      for (const step of raw.steps ?? []) {
        if (step.type === 'thought') {
          for (const item of step.content ?? []) {
            if (item.text) thoughts.push(item.text);
          }
        }
        if (step.type === 'model_output') {
          for (const item of step.content ?? []) {
            if (item.type === 'image' && item.data) {
              images.push(`data:${item.mime_type || 'image/png'};base64,${item.data}`);
            }
          }
        }
      }

      res.json({
        interactionId: raw.id,
        status: raw.status || 'in_progress',
        report: extractInteractionText(raw),
        thoughts,
        images,
        error:
          typeof raw.error === 'string'
            ? raw.error
            : raw.error?.message || null,
      });
    } catch (err) {
      const { status, message } = extractErrorMessage(err, 'Unable to check research status.');
      res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // 5. SMART SEMANTIC & MULTIMODAL SEARCH / MATCH (gemini-embedding-2)
  // =========================================================================
  app.post(
    '/api/ai/semantic-search',
    requireAuth,
    memoryUpload.single('media'),
    async (req: Request, res: Response) => {
      try {
        assertGeminiApiKey();
        const queryText = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
        const customItemsRaw =
          typeof req.body?.customItems === 'string' ? req.body.customItems : '';
        const mediaFile = req.file;

        if (!queryText && !mediaFile) {
          res.status(400).json({ error: 'Provide a search query or upload an image/audio reference.' });
          return;
        }

        // Gather candidates: recent Deep Connect posts + optional custom corpus items
        const dbPosts = await db
          .select({
            id: posts.id,
            caption: posts.caption,
            category: posts.category,
            hashtags: posts.hashtags,
            locationLabel: posts.locationLabel,
            authorName: users.displayName,
            authorUsername: users.username,
          })
          .from(posts)
          .innerJoin(users, eq(posts.authorId, users.id))
          .where(eq(posts.isRemoved, false))
          .orderBy(desc(posts.createdAt))
          .limit(20);

        const candidates: Array<{
          id: string;
          source: 'post' | 'custom';
          title: string;
          snippet: string;
          meta: string;
          textToEmbed: string;
        }> = dbPosts
          .filter((p) => p.caption.trim().length > 0)
          .map((p) => ({
            id: `post-${p.id}`,
            source: 'post',
            title: `${p.authorName} (@${p.authorUsername})`,
            snippet: p.caption,
            meta: [p.category, p.locationLabel, p.hashtags].filter(Boolean).join(' · '),
            textToEmbed: `${p.caption} ${p.category} ${p.hashtags} ${p.locationLabel}`.trim(),
          }));

        if (customItemsRaw.trim()) {
          const lines = customItemsRaw
            .split('\n')
            .map((l: string) => l.trim())
            .filter(Boolean)
            .slice(0, 25);
          lines.forEach((line: string, idx: number) => {
            candidates.push({
              id: `custom-${idx + 1}`,
              source: 'custom',
              title: `Candidate #${idx + 1}`,
              snippet: line,
              meta: 'Custom Corpus',
              textToEmbed: line,
            });
          });
        }

        if (candidates.length === 0) {
          res.json({
            model: 'gemini-embedding-2',
            querySummary: queryText || mediaFile?.originalname || 'Multimodal query',
            results: [],
          });
          return;
        }

        // Embed multimodal query (text and/or image/audio)
        const queryParts: Array<Record<string, unknown>> = [];
        if (queryText) queryParts.push({ text: queryText });
        if (mediaFile) {
          queryParts.push({
            inlineData: {
              mimeType: (mediaFile.mimetype || 'image/png').split(';')[0].trim(),
              data: mediaFile.buffer.toString('base64'),
            },
          });
        }

        const queryEmbedResp = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: [{ role: 'user', parts: queryParts }],
        });
        const queryVec =
          queryEmbedResp.embeddings?.[0]?.values ??
          (queryEmbedResp as unknown as { embedding?: { values?: number[] } }).embedding?.values ??
          [];

        if (queryVec.length === 0) {
          res.status(502).json({ error: 'Embedding model returned an empty query vector.' });
          return;
        }

        // Embed candidates in parallel batches
        const scored = await Promise.all(
          candidates.map(async (item) => {
            const emb = await ai.models.embedContent({
              model: 'gemini-embedding-2',
              contents: item.textToEmbed,
            });
            const vec =
              emb.embeddings?.[0]?.values ??
              (emb as unknown as { embedding?: { values?: number[] } }).embedding?.values ??
              [];
            const score = cosineSimilarity(queryVec, vec);
            return {
              id: item.id,
              source: item.source,
              title: item.title,
              snippet: item.snippet,
              meta: item.meta,
              similarity: Number(score.toFixed(4)),
              matchPercent: Math.max(0, Math.min(100, Math.round(score * 100))),
            };
          }),
        );

        scored.sort((a, b) => b.similarity - a.similarity);

        res.json({
          model: 'gemini-embedding-2',
          dimensions: queryVec.length,
          querySummary: queryText || mediaFile?.originalname || 'Multimodal query',
          results: scored.slice(0, 15),
        });
      } catch (err) {
        const { status, message } = extractErrorMessage(err, 'Semantic search failed.');
        res.status(status).json({ error: message });
      }
    },
  );

  // =========================================================================
  // 6. SORT, SCORE & DECIDE (Decisions API: gemini-decision-1 on v1beta)
  // =========================================================================
  const decideSchema = z.object({
    input: z.string().trim().min(1, 'Enter content to evaluate.').max(20000),
    preset: z.enum(['moderation', 'routing', 'quality', 'custom']).optional(),
    mode: z.enum(['noul', 'choice', 'score', 'bundle']).optional(),
    instructions: z.string().trim().max(1000).optional(),
    trueDescription: z.string().trim().max(500).optional(),
    falseDescription: z.string().trim().max(500).optional(),
    choices: z.record(z.string(), z.string()).optional(),
    rubricLevels: z.array(z.string().trim().min(1).max(300)).min(2).max(10).optional(),
  });

  app.post('/api/ai/decide', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      assertGeminiApiKey();
      const parsed = decideSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid decision request.' });
        return;
      }

      const { input, preset = 'moderation', mode = 'bundle' } = parsed.data;
      const questions: Record<string, unknown> = {};

      if (mode === 'bundle' || preset === 'moderation') {
        questions['policy_risk'] = {
          type: 'noul',
          instructions: 'Does this content violate community safety policies (harassment, spam, fraud, or unsafe claims)?',
          criteria: {
            true_description: 'Contains harassment, spam, scam links, hate speech, or clear policy violation.',
            false_description: 'Safe, constructive, or benign community communication.',
          },
        };
        questions['category'] = {
          type: 'choice',
          instructions: 'Which Deep Connect channel category best fits this content?',
          criteria: {
            announcement: 'Product updates, launches, or community news.',
            discussion: 'General conversation, opinions, or social updates.',
            support: 'Help requests, bug reports, or troubleshooting.',
            commerce: 'Promotions, sales, or commercial offers.',
            moderation_review: 'Suspicious, abusive, or spam content needing review.',
          },
        };
        questions['engagement_quality'] = {
          type: 'score',
          instructions: 'Rate the overall clarity, constructiveness, and value of this content.',
          criteria: [
            'Low quality: spammy, incoherent, or harmful.',
            'Basic: minimal context or low informational value.',
            'Solid: clear, relevant, and constructive.',
            'Exceptional: insightful, well-crafted, high community value.',
          ],
        };
      } else if (mode === 'noul') {
        questions['decision'] = {
          type: 'noul',
          instructions: parsed.data.instructions || 'Does this input satisfy the condition?',
          ...(parsed.data.trueDescription || parsed.data.falseDescription
            ? {
                criteria: {
                  true_description: parsed.data.trueDescription || 'Yes, matches criteria.',
                  false_description: parsed.data.falseDescription || 'No, does not match.',
                },
              }
            : {}),
        };
      } else if (mode === 'choice') {
        const choices = parsed.data.choices;
        if (!choices || Object.keys(choices).length < 2) {
          res.status(400).json({ error: 'Provide at least 2 category choices.' });
          return;
        }
        questions['category'] = {
          type: 'choice',
          instructions: parsed.data.instructions || 'Select the single best category for this input.',
          criteria: choices,
        };
      } else if (mode === 'score') {
        const rubricLevels = parsed.data.rubricLevels ?? [
          'Poor',
          'Fair',
          'Good',
          'Excellent',
        ];
        questions['rubric_score'] = {
          type: 'score',
          instructions: parsed.data.instructions || 'Rate this input on the rubric below.',
          criteria: rubricLevels,
        };
      }

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input,
        questions: questions as Parameters<typeof decisionsAi.decisions.create>[0]['questions'],
      });

      res.json({
        model: 'gemini-decision-1',
        answers: result.answers ?? {},
        promptFeedback: (result as unknown as { prompt_feedback?: unknown }).prompt_feedback ?? null,
      });
    } catch (err) {
      const { status, message } = extractErrorMessage(err, 'Decision evaluation failed.');
      res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // 7. GENERATE VIDEO FROM TEXT & ANIMATE IMAGE TO VIDEO (gemini-omni-1.2-flash)
  // =========================================================================
  app.post(
    '/api/ai/video',
    requireAuth,
    memoryUpload.single('image'),
    async (req: Request, res: Response) => {
      try {
        assertGeminiApiKey();
        const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
        const aspectRatio = req.body?.aspectRatio === '9:16' ? '9:16' : '16:9';
        const duration =
          typeof req.body?.duration === 'string' && /^\d+s$/.test(req.body.duration)
            ? req.body.duration
            : '6s';
        const imageFile = req.file;

        if (!prompt) {
          res.status(400).json({ error: 'Please describe the video scene or animation motion.' });
          return;
        }

        const input = imageFile
          ? [
              {
                type: 'image' as const,
                mime_type: (imageFile.mimetype || 'image/png').split(';')[0].trim(),
                data: imageFile.buffer.toString('base64'),
              },
              {
                type: 'text' as const,
                text: prompt,
              },
            ]
          : prompt;

        const interaction = await ai.interactions.create(
          {
            model: 'gemini-omni-1.2-flash',
            input,
            background: false,
            store: false,
            stream: false,
            response_format: {
              type: 'video',
              aspect_ratio: aspectRatio,
              duration,
              resolution: '720p',
            },
          } as Parameters<typeof ai.interactions.create>[0],
          { timeout: 300_000 },
        );

        const raw = interaction as unknown as {
          id?: string;
          output_video?: { data?: string; mime_type?: string };
          steps?: Array<{
            type?: string;
            content?: Array<{ type?: string; data?: string; mime_type?: string }>;
          }>;
        };

        let videoData = raw.output_video?.data || '';
        let videoMime = raw.output_video?.mime_type || 'video/mp4';

        if (!videoData) {
          for (const step of raw.steps ?? []) {
            if (step.type === 'model_output') {
              for (const block of step.content ?? []) {
                if (block.type === 'video' && block.data) {
                  videoData = block.data;
                  videoMime = block.mime_type || 'video/mp4';
                  break;
                }
              }
            }
          }
        }

        if (!videoData) {
          res.status(502).json({ error: 'Video generation completed without returning video data.' });
          return;
        }

        res.json({
          interactionId: raw.id,
          mimeType: videoMime,
          videoDataUrl: `data:${videoMime};base64,${videoData}`,
        });
      } catch (err) {
        const { status, message } = extractErrorMessage(err, 'Video generation failed.');
        res.status(status).json({ error: message });
      }
    },
  );

  // =========================================================================
  // 8. GENERATE MUSIC (Lyria: lyria-3-clip-preview / lyria-3-pro-preview)
  // =========================================================================
  app.post(
    '/api/ai/music',
    requireAuth,
    memoryUpload.single('image'),
    async (req: Request, res: Response) => {
      try {
        assertGeminiApiKey();
        const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
        const mode = req.body?.mode === 'pro' ? 'pro' : 'clip';
        const model = mode === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
        const imageFile = req.file;

        if (!prompt) {
          res.status(400).json({ error: 'Please describe the musical style, mood, or instruments.' });
          return;
        }

        const contents = imageFile
          ? {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    data: imageFile.buffer.toString('base64'),
                    mimeType: (imageFile.mimetype || 'image/jpeg').split(';')[0].trim(),
                  },
                },
              ],
            }
          : prompt;

        const stream = await ai.models.generateContentStream({
          model,
          contents,
        });

        const audioChunks: Buffer[] = [];
        let lyrics = '';
        let mimeType = 'audio/mpeg';

        for await (const chunk of stream) {
          const parts = chunk.candidates?.[0]?.content?.parts;
          if (!parts) continue;
          for (const part of parts) {
            if (part.inlineData?.data) {
              if (audioChunks.length === 0 && part.inlineData.mimeType) {
                mimeType = part.inlineData.mimeType;
              }
              audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
            }
            if (part.text) {
              lyrics += (lyrics ? '\n' : '') + part.text;
            }
          }
        }

        if (audioChunks.length === 0) {
          res.status(502).json({ error: 'Music generation returned no audio stream.' });
          return;
        }

        const audioBase64 = Buffer.concat(audioChunks).toString('base64');

        res.json({
          model,
          mimeType,
          lyrics: lyrics.trim(),
          audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
        });
      } catch (err) {
        const { status, message } = extractErrorMessage(err, 'Music generation failed.');
        res.status(status).json({ error: message });
      }
    },
  );

  // =========================================================================
  // 9. CREATE EDITABLE SVG LAYERS & TRANSPARENT CUTOUTS (gemini-nano-banana-3)
  // =========================================================================
  const layersSchema = z.object({
    prompt: z.string().trim().min(3, 'Describe the graphic or layered design.').max(2000),
    mode: z.enum(['svg_layers', 'transparent_png', 'standard_image']).optional(),
    aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  });

  app.post('/api/ai/layers', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      assertGeminiApiKey();
      const parsed = layersSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid design prompt.' });
        return;
      }

      const { prompt, mode = 'svg_layers', aspectRatio = '1:1' } = parsed.data;

      if (mode === 'svg_layers') {
        const interaction = await imageBetaAi.interactions.create({
          model: 'gemini-nano-banana-3',
          input: prompt,
          generation_config: {
            image_config: { task: 'svg_layering' },
            thinking_level: 'medium',
          },
          response_format: {
            type: 'image',
            aspect_ratio: aspectRatio,
            image_size: '1K',
          },
        } as Parameters<typeof imageBetaAi.interactions.create>[0]);

        const raw = interaction as unknown as {
          steps?: Array<{
            type?: string;
            content?: Array<{ type?: string; data?: string; mime_type?: string }>;
          }>;
        };

        let svgCode = '';
        let previewDataUrl = '';

        for (const step of raw.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'image' && block.data) {
                if (block.mime_type === 'image/svg+xml') {
                  svgCode = Buffer.from(block.data, 'base64').toString('utf-8');
                } else if (!previewDataUrl) {
                  previewDataUrl = `data:${block.mime_type || 'image/png'};base64,${block.data}`;
                }
              }
            }
          }
        }

        if (!svgCode && !previewDataUrl) {
          res.status(502).json({ error: 'Layered SVG generation returned no graphic output.' });
          return;
        }

        res.json({
          mode,
          svgCode,
          previewDataUrl,
        });
        return;
      }

      // Transparent PNG or Standard Image via imageBetaAi
      const interaction = await imageBetaAi.interactions.create({
        model: mode === 'transparent_png' ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image',
        input: prompt,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
          image_size: '1K',
          ...(mode === 'transparent_png' ? { background: 'transparent', mime_type: 'image/png' } : {}),
        },
      } as Parameters<typeof imageBetaAi.interactions.create>[0]);

      const raw = interaction as unknown as {
        steps?: Array<{
          type?: string;
          content?: Array<{ type?: string; data?: string; mime_type?: string }>;
        }>;
      };

      let previewDataUrl = '';
      for (const step of raw.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'image' && block.data) {
              previewDataUrl = `data:${block.mime_type || 'image/png'};base64,${block.data}`;
              break;
            }
          }
        }
      }

      if (!previewDataUrl) {
        res.status(502).json({ error: 'Image generation returned no output.' });
        return;
      }

      res.json({
        mode,
        svgCode: '',
        previewDataUrl,
      });
    } catch (err) {
      const { status, message } = extractErrorMessage(err, 'Layered design generation failed.');
      res.status(status).json({ error: message });
    }
  });

  // =========================================================================
  // 10. GENIE 4 PLAYABLE WORLDS — CREATE INTERACTION & EPHEMERAL AUTH TOKEN
  // =========================================================================
  app.post('/api/ai/genie/session', requireAuth, async (_req: AuthRequest, res: Response) => {
    try {
      assertGeminiApiKey();
      const interaction = (await genieAi.interactions.create({
        model: 'models/genie-4',
        api_version: 'v1beta',
      } as Parameters<typeof genieAi.interactions.create>[0])) as { id?: string };

      if (!interaction?.id) {
        throw new Error('Genie 4 interaction did not return an interaction ID.');
      }

      const tokenResp = await genieAi.interactions.authTokens.create(
        interaction.id,
        { api_version: 'v1beta' } as Parameters<typeof genieAi.interactions.authTokens.create>[1],
      );

      res.json({
        interactionId: interaction.id,
        authToken: (tokenResp as unknown as { auth_token?: string }).auth_token || '',
      });
    } catch (err) {
      const { status, message } = extractErrorMessage(
        err,
        'Unable to initialize Genie 4 playable world session.',
      );
      res.status(status).json({ error: message });
    }
  });
}
