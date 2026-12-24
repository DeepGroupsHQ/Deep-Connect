import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { aiUsageLogs, platformSettings, users } from '../db/schema.ts';
import type { DbUser } from '../db/queries.ts';

export type AiFeatureKey =
  | 'ai_chat'
  | 'translate'
  | 'transcribe'
  | 'tts'
  | 'creator_caption'
  | 'memory_search'
  | 'messaging_assist'
  | 'spam_check';

export const DEFAULT_DAILY_BUDGET_UNITS = 120;

export const DEFAULT_PLATFORM_AI_FLAGS: Record<AiFeatureKey, boolean> = {
  ai_chat: true,
  translate: true,
  transcribe: true,
  tts: true,
  creator_caption: true,
  memory_search: true,
  messaging_assist: true,
  spam_check: true,
};

export const FEATURE_UNIT_COST: Record<AiFeatureKey, number> = {
  ai_chat: 2,
  translate: 1,
  transcribe: 4,
  tts: 5,
  creator_caption: 2,
  memory_search: 2,
  messaging_assist: 1,
  spam_check: 1,
};

// Approximate micro-USD ($0.000001) estimates per 1k chars for transparent cost monitoring
const FEATURE_BASE_MICRO_USD: Record<AiFeatureKey, number> = {
  ai_chat: 180,
  translate: 90,
  transcribe: 650,
  tts: 850,
  creator_caption: 160,
  memory_search: 140,
  messaging_assist: 120,
  spam_check: 90,
};

export class AiQuotaError extends Error {
  status: number;
  code: 'QUOTA_EXCEEDED' | 'FEATURE_DISABLED';
  resetsAt?: string;

  constructor(
    status: number,
    code: 'QUOTA_EXCEEDED' | 'FEATURE_DISABLED',
    message: string,
    resetsAt?: string,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.resetsAt = resetsAt;
  }
}

export function getStartOfUtcDay(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function getNextUtcDayResetIso(): string {
  const d = getStartOfUtcDay();
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

export async function getPlatformAiConfig(): Promise<{
  dailyLimitUnits: number;
  platformFlags: Record<AiFeatureKey, boolean>;
}> {
  const rows = await db
    .select()
    .from(platformSettings)
    .where(
      sql`${platformSettings.key} IN ('ai_daily_budget_units', 'ai_feature_flags_json')`,
    );

  let dailyLimitUnits = DEFAULT_DAILY_BUDGET_UNITS;
  let platformFlags: Record<AiFeatureKey, boolean> = { ...DEFAULT_PLATFORM_AI_FLAGS };

  for (const row of rows) {
    if (row.key === 'ai_daily_budget_units') {
      const parsed = Number(row.value);
      if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 10000) {
        dailyLimitUnits = Math.round(parsed);
      }
    } else if (row.key === 'ai_feature_flags_json') {
      try {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
        for (const key of Object.keys(DEFAULT_PLATFORM_AI_FLAGS) as AiFeatureKey[]) {
          if (typeof parsed[key] === 'boolean') {
            platformFlags[key] = parsed[key] as boolean;
          }
        }
      } catch {
        // ignore malformed setting
      }
    }
  }

  return { dailyLimitUnits, platformFlags };
}

export function parseUserAiOptIn(raw: string | null | undefined): Record<string, boolean> {
  const defaults: Record<string, boolean> = {
    translate: true,
    transcribe: true,
    tts: false,
    captions: true,
    memorySearch: true,
    spamCheck: true,
  };
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      translate: typeof parsed['translate'] === 'boolean' ? parsed['translate'] : defaults['translate'],
      transcribe: typeof parsed['transcribe'] === 'boolean' ? parsed['transcribe'] : defaults['transcribe'],
      tts: typeof parsed['tts'] === 'boolean' ? parsed['tts'] : defaults['tts'],
      captions: typeof parsed['captions'] === 'boolean' ? parsed['captions'] : defaults['captions'],
      memorySearch: typeof parsed['memorySearch'] === 'boolean' ? parsed['memorySearch'] : defaults['memorySearch'],
      spamCheck: typeof parsed['spamCheck'] === 'boolean' ? parsed['spamCheck'] : defaults['spamCheck'],
    };
  } catch {
    return defaults;
  }
}

const FEATURE_TO_USER_OPT_KEY: Partial<Record<AiFeatureKey, string>> = {
  translate: 'translate',
  transcribe: 'transcribe',
  tts: 'tts',
  memory_search: 'memorySearch',
  spam_check: 'spamCheck',
};

export async function enforceAiQuota(
  user: DbUser,
  feature: AiFeatureKey,
  model: string,
): Promise<{ unitCost: number; dailyLimitUnits: number; usedUnitsToday: number }> {
  const { dailyLimitUnits, platformFlags } = await getPlatformAiConfig();
  const unitCost = FEATURE_UNIT_COST[feature] ?? 1;

  if (platformFlags[feature] === false) {
    await db.insert(aiUsageLogs).values({
      userId: user.id,
      feature,
      model,
      quotaUnits: 0,
      estimatedMicroUsd: 0,
      status: 'blocked_disabled',
    });
    throw new AiQuotaError(
      503,
      'FEATURE_DISABLED',
      `The "${feature.replace('_', ' ')}" AI feature is currently paused by the platform administrator.`,
    );
  }

  const userOptKey = FEATURE_TO_USER_OPT_KEY[feature];
  if (userOptKey) {
    const userFlags = parseUserAiOptIn(user.aiFeaturesOptIn);
    if (userFlags[userOptKey] === false) {
      throw new AiQuotaError(
        403,
        'FEATURE_DISABLED',
        `You have disabled optional AI "${feature.replace('_', ' ')}" in your AI Preferences. Enable it in Settings > AI Budget & Toggles to use it.`,
      );
    }
  }

  const startOfDay = getStartOfUtcDay();
  const [sumRow] = await db
    .select({
      totalUnits: sql<number>`coalesce(sum(${aiUsageLogs.quotaUnits}), 0)::int`,
    })
    .from(aiUsageLogs)
    .where(
      and(
        eq(aiUsageLogs.userId, user.id),
        eq(aiUsageLogs.status, 'ok'),
        gte(aiUsageLogs.createdAt, startOfDay),
      ),
    );

  const usedUnitsToday = Number(sumRow?.totalUnits ?? 0);
  if (usedUnitsToday + unitCost > dailyLimitUnits) {
    const resetsAt = getNextUtcDayResetIso();
    await db.insert(aiUsageLogs).values({
      userId: user.id,
      feature,
      model,
      quotaUnits: 0,
      estimatedMicroUsd: 0,
      status: 'blocked_quota',
    });
    throw new AiQuotaError(
      429,
      'QUOTA_EXCEEDED',
      `Daily AI budget reached (${usedUnitsToday}/${dailyLimitUnits} units used). Your quota resets at ${new Date(resetsAt).toUTCString()}.`,
      resetsAt,
    );
  }

  return { unitCost, dailyLimitUnits, usedUnitsToday };
}

export async function recordAiUsage(params: {
  userId: number;
  feature: AiFeatureKey;
  model: string;
  inputChars?: number;
  outputChars?: number;
  status?: 'ok' | 'error';
}): Promise<void> {
  const unitCost = params.status === 'error' ? 0 : FEATURE_UNIT_COST[params.feature] ?? 1;
  const inputChars = Math.max(0, Math.round(params.inputChars ?? 0));
  const outputChars = Math.max(0, Math.round(params.outputChars ?? 0));
  const base = FEATURE_BASE_MICRO_USD[params.feature] ?? 120;
  const charFactor = Math.max(1, Math.ceil((inputChars + outputChars) / 800));
  const estimatedMicroUsd = params.status === 'error' ? 0 : base * charFactor;

  try {
    await db.insert(aiUsageLogs).values({
      userId: params.userId,
      feature: params.feature,
      model: params.model,
      quotaUnits: unitCost,
      inputChars,
      outputChars,
      estimatedMicroUsd,
      status: params.status ?? 'ok',
    });
  } catch (err) {
    console.error('Failed to record AI usage log:', err);
  }
}

export async function getUserAiQuotaStatus(user: DbUser) {
  const { dailyLimitUnits, platformFlags } = await getPlatformAiConfig();
  const userFlags = parseUserAiOptIn(user.aiFeaturesOptIn);
  const startOfDay = getStartOfUtcDay();

  const rows = await db
    .select({
      feature: aiUsageLogs.feature,
      requests: sql<number>`count(*)::int`,
      units: sql<number>`coalesce(sum(${aiUsageLogs.quotaUnits}), 0)::int`,
      microUsd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedMicroUsd}), 0)::int`,
    })
    .from(aiUsageLogs)
    .where(
      and(
        eq(aiUsageLogs.userId, user.id),
        eq(aiUsageLogs.status, 'ok'),
        gte(aiUsageLogs.createdAt, startOfDay),
      ),
    )
    .groupBy(aiUsageLogs.feature);

  let usedUnitsToday = 0;
  let requestsToday = 0;
  let totalMicroUsd = 0;

  const byFeature = rows.map((r) => {
    const units = Number(r.units ?? 0);
    const requests = Number(r.requests ?? 0);
    const micro = Number(r.microUsd ?? 0);
    usedUnitsToday += units;
    requestsToday += requests;
    totalMicroUsd += micro;
    return {
      feature: r.feature,
      requests,
      units,
      estimatedUsd: Number((micro / 1_000_000).toFixed(5)),
    };
  });

  return {
    dailyLimitUnits,
    usedUnitsToday,
    remainingUnitsToday: Math.max(0, dailyLimitUnits - usedUnitsToday),
    estimatedCostTodayUsd: Number((totalMicroUsd / 1_000_000).toFixed(5)),
    requestsToday,
    resetsAt: getNextUtcDayResetIso(),
    platformFlags,
    userFlags,
    byFeature,
  };
}

export async function getAdminAiMonitoringSummary() {
  const { dailyLimitUnits, platformFlags } = await getPlatformAiConfig();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [totals24h] = await db
    .select({
      requests: sql<number>`count(*)::int`,
      units: sql<number>`coalesce(sum(${aiUsageLogs.quotaUnits}), 0)::int`,
      microUsd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedMicroUsd}), 0)::int`,
    })
    .from(aiUsageLogs)
    .where(and(eq(aiUsageLogs.status, 'ok'), gte(aiUsageLogs.createdAt, since24h)));

  const [totalsAll] = await db
    .select({
      requests: sql<number>`count(*)::int`,
      microUsd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedMicroUsd}), 0)::int`,
    })
    .from(aiUsageLogs)
    .where(eq(aiUsageLogs.status, 'ok'));

  const byFeatureRows = await db
    .select({
      feature: aiUsageLogs.feature,
      model: aiUsageLogs.model,
      requests: sql<number>`count(*)::int`,
      units: sql<number>`coalesce(sum(${aiUsageLogs.quotaUnits}), 0)::int`,
      microUsd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedMicroUsd}), 0)::int`,
    })
    .from(aiUsageLogs)
    .where(and(eq(aiUsageLogs.status, 'ok'), gte(aiUsageLogs.createdAt, since24h)))
    .groupBy(aiUsageLogs.feature, aiUsageLogs.model)
    .orderBy(desc(sql`coalesce(sum(${aiUsageLogs.quotaUnits}), 0)`));

  const topUserRows = await db
    .select({
      userId: aiUsageLogs.userId,
      displayName: users.displayName,
      username: users.username,
      requests: sql<number>`count(*)::int`,
      units: sql<number>`coalesce(sum(${aiUsageLogs.quotaUnits}), 0)::int`,
      microUsd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedMicroUsd}), 0)::int`,
    })
    .from(aiUsageLogs)
    .innerJoin(users, eq(aiUsageLogs.userId, users.id))
    .where(and(eq(aiUsageLogs.status, 'ok'), gte(aiUsageLogs.createdAt, since24h)))
    .groupBy(aiUsageLogs.userId, users.displayName, users.username)
    .orderBy(desc(sql`coalesce(sum(${aiUsageLogs.quotaUnits}), 0)`))
    .limit(10);

  return {
    dailyLimitUnits,
    platformFlags,
    totalRequests24h: Number(totals24h?.requests ?? 0),
    totalUnits24h: Number(totals24h?.units ?? 0),
    estimatedCost24hUsd: Number((Number(totals24h?.microUsd ?? 0) / 1_000_000).toFixed(5)),
    totalRequestsAllTime: Number(totalsAll?.requests ?? 0),
    estimatedCostAllTimeUsd: Number((Number(totalsAll?.microUsd ?? 0) / 1_000_000).toFixed(5)),
    byFeature: byFeatureRows.map((r) => ({
      feature: r.feature,
      model: r.model,
      requests: Number(r.requests ?? 0),
      units: Number(r.units ?? 0),
      estimatedUsd: Number((Number(r.microUsd ?? 0) / 1_000_000).toFixed(5)),
    })),
    topUsers: topUserRows.map((u) => ({
      userId: u.userId,
      displayName: u.displayName,
      username: u.username,
      requests: Number(u.requests ?? 0),
      units: Number(u.units ?? 0),
      estimatedUsd: Number((Number(u.microUsd ?? 0) / 1_000_000).toFixed(5)),
    })),
  };
}
