import crypto from 'crypto';
import { and, desc, eq, gt, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminAuditLogs,
  authTokens,
  blockedUsers,
  calls,
  contactInquiries,
  conversationMemberKeys,
  conversationMembers,
  conversations,
  messageReactions,
  messages,
  notifications,
  pollOptions,
  polls,
  pollVotes,
  posts,
  reels,
  reports,
  starredMessages,
  stories,
  users,
} from './schema.ts';
import { isInitialAdminEmail } from '../lib/auth-crypto.ts';

export type DbUser = typeof users.$inferSelect;

export function sanitizeUser(user: DbUser, includePrivate = false) {
  const showAvatarPublicly = includePrivate || user.profilePhotoVisibility !== 'nobody';
  const showPhonePublicly = includePrivate || user.phoneVisibility === 'everyone';
  const base = {
    id: user.id,
    uid: user.uid,
    displayName: user.displayName,
    username: user.username,
    bio: user.bio,
    website: user.website,
    locationLabel: user.locationLabel,
    avatarUrl: showAvatarPublicly ? user.avatarUrl : '',
    role: user.role,
    status: user.status,
    isPrivate: user.isPrivate,
    storyPrivacy: user.storyPrivacy,
    presenceStatus: user.showOnlineStatus ? user.presenceStatus : 'offline',
    lastSeenAt: user.showOnlineStatus ? user.lastSeenAt : null,
    showOnlineStatus: user.showOnlineStatus,
    e2eePublicKey: user.e2eePublicKey,
    e2eeKeyFingerprint: user.e2eeKeyFingerprint,
    phoneNumber: showPhonePublicly ? user.phoneNumber || null : null,
    isVerifiedBadge: user.isVerifiedBadge,
    interests: user.interests,
    createdAt: user.createdAt,
  };
  if (!includePrivate) {
    return base;
  }
  return {
    ...base,
    email: user.email,
    emailVerified: user.emailVerified,
    presenceStatus: user.presenceStatus,
    lastSeenAt: user.lastSeenAt,
    showReadReceipts: user.showReadReceipts,
    showTypingIndicator: user.showTypingIndicator,
    allowDirectMessages: user.allowDirectMessages,
    notifyMessages: user.notifyMessages,
    notifyGroups: user.notifyGroups,
    notifyMentions: user.notifyMentions,
    language: user.language,
    themePreference: user.themePreference,
    hasPassword: Boolean(user.passwordHash),
    hasE2eeBackup: Boolean(user.e2eeEncryptedBackup),
    phoneNumber: user.phoneNumber,
    phoneVisibility: user.phoneVisibility,
    profilePhotoVisibility: user.profilePhotoVisibility,
    groupAddPrivacy: user.groupAddPrivacy,
    twoFactorEnabled: user.twoFactorEnabled,
    notificationSound: user.notificationSound,
    chatWallpaper: user.chatWallpaper,
    preferredTranslateLanguage: user.preferredTranslateLanguage,
    autoTranslateChats: user.autoTranslateChats,
    textScale: user.textScale,
    highContrast: user.highContrast,
    reducedMotion: user.reducedMotion,
    liveCaptionsEnabled: user.liveCaptionsEnabled,
    voiceNavEnabled: user.voiceNavEnabled,
    ttsEngine: user.ttsEngine,
    spamShieldEnabled: user.spamShieldEnabled,
    dateOfBirth: user.dateOfBirth,
    profileSetupCompleted: Boolean(user.profileSetupCompleted),
    aiFeaturesOptIn: user.aiFeaturesOptIn,
  };
}

function slugifyUsername(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 22);
  return cleaned.length >= 3 ? cleaned : `member_${crypto.randomBytes(3).toString('hex')}`;
}

export async function generateUniqueUsername(base: string): Promise<string> {
  const seed = slugifyUsername(base);
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, seed))
    .limit(1);
  if (existing.length === 0) return seed;
  return `${seed.slice(0, 18)}_${crypto.randomBytes(2).toString('hex')}`;
}

export async function getOrSyncFirebaseUser(params: {
  uid: string;
  email: string;
  name?: string;
  picture?: string;
  emailVerified?: boolean;
  phoneNumber?: string;
}): Promise<DbUser> {
  try {
    const emailLower = params.email.trim().toLowerCase();
    const existingByUid = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    if (existingByUid.length > 0) {
      const current = existingByUid[0];
      const shouldBeAdmin =
        params.emailVerified && isInitialAdminEmail(emailLower) ? 'admin' : current.role;
      const [updated] = await db
        .update(users)
        .set({
          email: emailLower,
          emailVerified: params.emailVerified ?? current.emailVerified,
          phoneNumber: params.phoneNumber || current.phoneNumber,
          role: shouldBeAdmin,
          updatedAt: new Date(),
        })
        .where(eq(users.id, current.id))
        .returning();
      return updated;
    }

    // Check if an email/password user already exists with this verified email and link uid atomically
    if (params.emailVerified) {
      const existingByEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, emailLower))
        .limit(1);

      if (existingByEmail.length > 0) {
        const current = existingByEmail[0];
        const shouldBeAdmin = isInitialAdminEmail(emailLower) ? 'admin' : current.role;
        const [linked] = await db
          .update(users)
          .set({
            uid: params.uid,
            emailVerified: true,
            phoneNumber: params.phoneNumber || current.phoneNumber,
            role: shouldBeAdmin,
            avatarUrl: current.avatarUrl || params.picture || '',
            updatedAt: new Date(),
          })
          .where(eq(users.id, current.id))
          .returning();
        return linked;
      }
    }

    const displayName =
      params.name?.trim() ||
      (params.phoneNumber ? `Member ${params.phoneNumber.slice(-4)}` : emailLower.split('@')[0]) ||
      'Deep Connect User';
    const username = await generateUniqueUsername(displayName);
    const role = params.emailVerified && isInitialAdminEmail(emailLower) ? 'admin' : 'user';

    try {
      const [created] = await db
        .insert(users)
        .values({
          uid: params.uid,
          email: emailLower,
          displayName,
          username,
          avatarUrl: params.picture || '',
          phoneNumber: params.phoneNumber || '',
          role,
          emailVerified: params.emailVerified ?? true,
          profileSetupCompleted: false,
          presenceStatus: 'online',
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: emailLower, updatedAt: new Date() },
        })
        .returning();

      return created;
    } catch (insertError) {
      // Handle concurrent first-time sign-in race on unique email/username
      const pgCode =
        typeof insertError === 'object' && insertError && 'code' in insertError
          ? String((insertError as { code?: unknown }).code)
          : '';
      const causeCode =
        typeof insertError === 'object' &&
        insertError &&
        'cause' in insertError &&
        typeof (insertError as { cause?: unknown }).cause === 'object' &&
        (insertError as { cause?: { code?: unknown } }).cause?.code
          ? String((insertError as { cause: { code: unknown } }).cause.code)
          : '';
      if (pgCode === '23505' || causeCode === '23505') {
        const retryByUid = await db
          .select()
          .from(users)
          .where(eq(users.uid, params.uid))
          .limit(1);
        if (retryByUid.length > 0) return retryByUid[0];

        const retryByEmail = await db
          .select()
          .from(users)
          .where(eq(users.email, emailLower))
          .limit(1);
        if (retryByEmail.length > 0) {
          const [linked] = await db
            .update(users)
            .set({ uid: params.uid, updatedAt: new Date() })
            .where(eq(users.id, retryByEmail[0].id))
            .returning();
          return linked;
        }
      }
      throw insertError;
    }
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Unable to synchronize user account.', { cause: error });
  }
}

export async function getUserByUid(uid: string): Promise<DbUser | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getUserByUid failed:', error);
    throw new Error('Unable to load user profile.', { cause: error });
  }
}

export async function getUserByEmail(email: string): Promise<DbUser | null> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getUserByEmail failed:', error);
    throw new Error('Unable to look up account.', { cause: error });
  }
}

export async function getUserById(id: number): Promise<DbUser | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database getUserById failed:', error);
    throw new Error('Unable to load user.', { cause: error });
  }
}

export async function createEmailUser(params: {
  email: string;
  passwordHash: string;
  displayName: string;
  username?: string;
}): Promise<DbUser> {
  try {
    const emailLower = params.email.trim().toLowerCase();
    const uid = `dc_${crypto.randomUUID()}`;
    const username = await generateUniqueUsername(
      params.username?.trim() || params.displayName,
    );
    const role = isInitialAdminEmail(emailLower) ? 'admin' : 'user';

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email: emailLower,
        passwordHash: params.passwordHash,
        displayName: params.displayName.trim(),
        username,
        role,
        emailVerified: false,
        profileSetupCompleted: false,
        presenceStatus: 'online',
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Database createEmailUser failed:', error);
    const pgCode =
      typeof error === 'object' && error && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const causeCode =
      typeof error === 'object' &&
      error &&
      'cause' in error &&
      typeof (error as { cause?: unknown }).cause === 'object' &&
      (error as { cause?: { code?: unknown } }).cause?.code
        ? String((error as { cause: { code: unknown } }).cause.code)
        : '';
    if (pgCode === '23505' || causeCode === '23505') {
      const conflictErr = new Error(
        'An account with this email or username already exists. Please sign in instead.',
        { cause: error },
      ) as Error & { code?: string; status?: number };
      conflictErr.code = 'DUPLICATE_ACCOUNT';
      conflictErr.status = 409;
      throw conflictErr;
    }
    throw new Error('Unable to create account right now. Please try again.', {
      cause: error,
    });
  }
}

export async function storeAuthToken(params: {
  userId: number;
  tokenHash: string;
  purpose: 'verify_email' | 'reset_password' | 'email_otp';
  ttlMinutes: number;
}) {
  try {
    const expiresAt = new Date(Date.now() + params.ttlMinutes * 60 * 1000);
    await db.insert(authTokens).values({
      userId: params.userId,
      tokenHash: params.tokenHash,
      purpose: params.purpose,
      expiresAt,
    });
  } catch (error) {
    console.error('Database storeAuthToken failed:', error);
    throw new Error('Unable to issue verification code.', { cause: error });
  }
}

export async function consumeAuthToken(params: {
  userId: number;
  tokenHash: string;
  purpose: 'verify_email' | 'reset_password' | 'email_otp';
}): Promise<boolean> {
  try {
    const now = new Date();
    const rows = await db
      .select()
      .from(authTokens)
      .where(
        and(
          eq(authTokens.userId, params.userId),
          eq(authTokens.tokenHash, params.tokenHash),
          eq(authTokens.purpose, params.purpose),
          gt(authTokens.expiresAt, now),
          sql`${authTokens.usedAt} IS NULL`,
        ),
      )
      .orderBy(desc(authTokens.createdAt))
      .limit(1);

    if (rows.length === 0) return false;
    await db
      .update(authTokens)
      .set({ usedAt: now })
      .where(eq(authTokens.id, rows[0].id));
    return true;
  } catch (error) {
    console.error('Database consumeAuthToken failed:', error);
    throw new Error('Unable to verify code.', { cause: error });
  }
}

export async function getBlockedSet(userId: number) {
  try {
    const rows = await db
      .select()
      .from(blockedUsers)
      .where(or(eq(blockedUsers.blockerId, userId), eq(blockedUsers.blockedId, userId)));
    const blockedByMe = new Set<number>();
    const blockedMe = new Set<number>();
    for (const r of rows) {
      if (r.blockerId === userId) blockedByMe.add(r.blockedId);
      if (r.blockedId === userId) blockedMe.add(r.blockerId);
    }
    return { blockedByMe, blockedMe };
  } catch (error) {
    console.error('Database getBlockedSet failed:', error);
    throw new Error('Unable to load privacy filters.', { cause: error });
  }
}

export async function searchDirectoryUsers(currentUserId: number, query: string) {
  try {
    const { blockedMe } = await getBlockedSet(currentUserId);
    const trimmed = query.trim();

    const rows = trimmed
      ? await db
          .select()
          .from(users)
          .where(
            and(
              ne(users.id, currentUserId),
              eq(users.status, 'active'),
              or(
                ilike(users.displayName, `%${trimmed}%`),
                ilike(users.username, `%${trimmed}%`),
                ilike(users.email, `%${trimmed}%`),
                and(
                  ne(users.phoneVisibility, 'nobody'),
                  ne(users.phoneNumber, ''),
                  ilike(users.phoneNumber, `%${trimmed}%`),
                ),
              ),
            ),
          )
          .orderBy(desc(users.lastSeenAt))
          .limit(40)
      : await db
          .select()
          .from(users)
          .where(and(ne(users.id, currentUserId), eq(users.status, 'active')))
          .orderBy(desc(users.lastSeenAt))
          .limit(40);

    return rows
      .filter((u) => !blockedMe.has(u.id))
      .map((u) => sanitizeUser(u, false));
  } catch (error) {
    console.error('Database searchDirectoryUsers failed:', error);
    throw new Error('Unable to search contacts.', { cause: error });
  }
}

export async function listUserConversations(userId: number) {
  try {
    const myMemberships = await db
      .select()
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId));

    if (myMemberships.length === 0) return [];

    const convIds = myMemberships.map((m) => m.conversationId);
    const convRows = await db
      .select()
      .from(conversations)
      .where(inArray(conversations.id, convIds))
      .orderBy(desc(conversations.updatedAt));

    const allMembers = await db
      .select({
        conversationId: conversationMembers.conversationId,
        role: conversationMembers.role,
        lastReadMessageId: conversationMembers.lastReadMessageId,
        lastReadAt: conversationMembers.lastReadAt,
        user: users,
      })
      .from(conversationMembers)
      .innerJoin(users, eq(conversationMembers.userId, users.id))
      .where(inArray(conversationMembers.conversationId, convIds));

    const memberMap = new Map<
      number,
      Array<{
        id: number;
        displayName: string;
        username: string;
        avatarUrl: string;
        bio: string;
        presenceStatus: string;
        lastSeenAt: Date | null;
        role: string;
        lastReadMessageId: number | null;
        showReadReceipts: boolean;
        e2eePublicKey: string | null;
        e2eeKeyFingerprint: string | null;
      }>
    >();

    for (const row of allMembers) {
      const list = memberMap.get(row.conversationId) ?? [];
      list.push({
        id: row.user.id,
        displayName: row.user.displayName,
        username: row.user.username,
        avatarUrl: row.user.avatarUrl,
        bio: row.user.bio,
        presenceStatus: row.user.showOnlineStatus ? row.user.presenceStatus : 'offline',
        lastSeenAt: row.user.showOnlineStatus ? row.user.lastSeenAt : null,
        role: row.role,
        lastReadMessageId: row.user.showReadReceipts ? row.lastReadMessageId : null,
        showReadReceipts: row.user.showReadReceipts,
        e2eePublicKey: row.user.e2eePublicKey,
        e2eeKeyFingerprint: row.user.e2eeKeyFingerprint,
      });
      memberMap.set(row.conversationId, list);
    }

    const myMembershipMap = new Map(myMemberships.map((m) => [m.conversationId, m]));

    const results = await Promise.all(
      convRows.map(async (conv) => {
        const lastMsgRows = await db
          .select({
            id: messages.id,
            body: messages.body,
            messageType: messages.messageType,
            isEncrypted: messages.isEncrypted,
            ciphertext: messages.ciphertext,
            iv: messages.iv,
            keyVersion: messages.keyVersion,
            deletedAt: messages.deletedAt,
            locationLabel: messages.locationLabel,
            attachmentName: messages.attachmentName,
            senderId: messages.senderId,
            createdAt: messages.createdAt,
            senderName: users.displayName,
          })
          .from(messages)
          .leftJoin(users, eq(messages.senderId, users.id))
          .where(eq(messages.conversationId, conv.id))
          .orderBy(desc(messages.id))
          .limit(1);

        const myMem = myMembershipMap.get(conv.id);
        const lastReadId = myMem?.lastReadMessageId ?? 0;

        const unreadRows = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(messages)
          .where(
            and(
              eq(messages.conversationId, conv.id),
              gt(messages.id, lastReadId),
              or(ne(messages.senderId, userId), sql`${messages.senderId} IS NULL`),
            ),
          );

        return {
          id: conv.id,
          type: conv.type,
          name: conv.name,
          description: conv.description,
          category: conv.category,
          avatarUrl: conv.avatarUrl,
          e2eeKeyVersion: conv.e2eeKeyVersion,
          disappearingTtlSec: conv.disappearingTtlSec,
          pinnedMessageId: conv.pinnedMessageId,
          wallpaper: conv.wallpaper,
          createdById: conv.createdById,
          updatedAt: conv.updatedAt,
          members: memberMap.get(conv.id) ?? [],
          myRole: myMem?.role ?? 'member',
          isArchived: myMem?.isArchived ?? false,
          isMuted: myMem?.isMuted ?? false,
          isPinned: myMem?.isPinned ?? false,
          isLocked: myMem?.isLocked ?? false,
          draftText: myMem?.draftText ?? '',
          customSound: myMem?.customSound ?? '',
          lastMessage: lastMsgRows[0] ?? null,
          unreadCount: unreadRows[0]?.count ?? 0,
        };
      }),
    );

    results.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    return results;
  } catch (error) {
    console.error('Database listUserConversations failed:', error);
    throw new Error('Unable to load conversations.', { cause: error });
  }
}

export async function isConversationMember(
  conversationId: number,
  userId: number,
) {
  const rows = await db
    .select()
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function getConversationMemberIds(
  conversationId: number,
): Promise<number[]> {
  const rows = await db
    .select({ userId: conversationMembers.userId })
    .from(conversationMembers)
    .where(eq(conversationMembers.conversationId, conversationId));
  return rows.map((r) => r.userId);
}

export async function getConversationMessages(
  conversationId: number,
  limit = 100,
  viewerUserId?: number,
) {
  try {
    const now = new Date();
    const rows = await db
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        senderId: messages.senderId,
        body: messages.body,
        messageType: messages.messageType,
        isEncrypted: messages.isEncrypted,
        ciphertext: messages.ciphertext,
        iv: messages.iv,
        encryptionAlgorithm: messages.encryptionAlgorithm,
        keyVersion: messages.keyVersion,
        replyToMessageId: messages.replyToMessageId,
        forwardedFromId: messages.forwardedFromId,
        editedAt: messages.editedAt,
        deletedAt: messages.deletedAt,
        locationLat: messages.locationLat,
        locationLng: messages.locationLng,
        locationLabel: messages.locationLabel,
        isLiveLocation: messages.isLiveLocation,
        liveLocationExpiresAt: messages.liveLocationExpiresAt,
        liveLocationStopped: messages.liveLocationStopped,
        attachmentUrl: messages.attachmentUrl,
        attachmentName: messages.attachmentName,
        attachmentMime: messages.attachmentMime,
        attachmentSize: messages.attachmentSize,
        attachmentEncrypted: messages.attachmentEncrypted,
        attachmentIv: messages.attachmentIv,
        contactCardJson: messages.contactCardJson,
        richCardJson: messages.richCardJson,
        pollId: messages.pollId,
        expiresAt: messages.expiresAt,
        createdAt: messages.createdAt,
        senderDisplayName: users.displayName,
        senderUsername: users.username,
        senderAvatarUrl: users.avatarUrl,
      })
      .from(messages)
      .leftJoin(users, eq(messages.senderId, users.id))
      .where(
        and(
          eq(messages.conversationId, conversationId),
          or(sql`${messages.expiresAt} IS NULL`, gt(messages.expiresAt, now)),
        ),
      )
      .orderBy(desc(messages.id))
      .limit(limit);

    const chronological = rows.reverse();
    if (chronological.length === 0) return [];

    const msgIds = chronological.map((m) => m.id);
    const pollIds = chronological
      .map((m) => m.pollId)
      .filter((id): id is number => typeof id === 'number');

    const [reactionRows, starredRows, pollRows, optionRows, voteRows] = await Promise.all([
      db.select().from(messageReactions).where(inArray(messageReactions.messageId, msgIds)),
      viewerUserId
        ? db
            .select({ messageId: starredMessages.messageId })
            .from(starredMessages)
            .where(
              and(
                eq(starredMessages.userId, viewerUserId),
                inArray(starredMessages.messageId, msgIds),
              ),
            )
        : Promise.resolve([]),
      pollIds.length > 0
        ? db.select().from(polls).where(inArray(polls.id, pollIds))
        : Promise.resolve([]),
      pollIds.length > 0
        ? db.select().from(pollOptions).where(inArray(pollOptions.pollId, pollIds))
        : Promise.resolve([]),
      pollIds.length > 0
        ? db.select().from(pollVotes).where(inArray(pollVotes.pollId, pollIds))
        : Promise.resolve([]),
    ]);

    const starredSet = new Set(starredRows.map((s) => s.messageId));

    // Group reactions by messageId -> emoji
    const reactionMap = new Map<
      number,
      Map<string, { count: number; reactedByMe: boolean }>
    >();
    for (const r of reactionRows) {
      let byEmoji = reactionMap.get(r.messageId);
      if (!byEmoji) {
        byEmoji = new Map();
        reactionMap.set(r.messageId, byEmoji);
      }
      const existing = byEmoji.get(r.emoji) || { count: 0, reactedByMe: false };
      existing.count += 1;
      if (viewerUserId && r.userId === viewerUserId) {
        existing.reactedByMe = true;
      }
      byEmoji.set(r.emoji, existing);
    }

    // Group polls
    const pollMap = new Map<
      number,
      {
        id: number;
        creatorId: number | null;
        question: string;
        allowMultiple: boolean;
        isClosed: boolean;
        closedAt: string | null;
        totalVotes: number;
        options: Array<{ id: number; label: string; votesCount: number; votedByMe: boolean }>;
      }
    >();
    for (const p of pollRows) {
      const opts = optionRows
        .filter((o) => o.pollId === p.id)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const votesForPoll = voteRows.filter((v) => v.pollId === p.id);
      const mappedOpts = opts.map((o) => {
        const optVotes = votesForPoll.filter((v) => v.optionId === o.id);
        return {
          id: o.id,
          label: o.label,
          votesCount: optVotes.length,
          votedByMe: Boolean(viewerUserId && optVotes.some((v) => v.userId === viewerUserId)),
        };
      });
      pollMap.set(p.id, {
        id: p.id,
        creatorId: p.creatorId,
        question: p.question,
        allowMultiple: p.allowMultiple,
        isClosed: p.isClosed,
        closedAt: p.closedAt ? p.closedAt.toISOString() : null,
        totalVotes: votesForPoll.length,
        options: mappedOpts,
      });
    }

    return chronological.map((m) => {
      const byEmoji = reactionMap.get(m.id);
      const reactions = byEmoji
        ? Array.from(byEmoji.entries()).map(([emoji, info]) => ({
            emoji,
            count: info.count,
            reactedByMe: info.reactedByMe,
          }))
        : [];
      return {
        ...m,
        reactions,
        isStarred: starredSet.has(m.id),
        poll: m.pollId ? pollMap.get(m.pollId) ?? null : null,
      };
    });
  } catch (error) {
    console.error('Database getConversationMessages failed:', error);
    throw new Error('Unable to load message history.', { cause: error });
  }
}

export async function getConversationKeysForUser(
  conversationId: number,
  userId: number,
) {
  try {
    const [conv] = await db
      .select({
        id: conversations.id,
        e2eeKeyVersion: conversations.e2eeKeyVersion,
      })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);

    if (!conv) return null;

    const myKeys = await db
      .select({
        keyVersion: conversationMemberKeys.keyVersion,
        wrappedKey: conversationMemberKeys.wrappedKey,
        wrappedByUserId: conversationMemberKeys.wrappedByUserId,
        createdAt: conversationMemberKeys.createdAt,
      })
      .from(conversationMemberKeys)
      .where(
        and(
          eq(conversationMemberKeys.conversationId, conversationId),
          eq(conversationMemberKeys.userId, userId),
        ),
      )
      .orderBy(desc(conversationMemberKeys.keyVersion));

    const currentVersionRows = await db
      .select({ userId: conversationMemberKeys.userId })
      .from(conversationMemberKeys)
      .where(
        and(
          eq(conversationMemberKeys.conversationId, conversationId),
          eq(conversationMemberKeys.keyVersion, conv.e2eeKeyVersion),
        ),
      );
    const provisionedIds = new Set(currentVersionRows.map((r) => r.userId));

    const members = await db
      .select({
        userId: users.id,
        displayName: users.displayName,
        username: users.username,
        e2eePublicKey: users.e2eePublicKey,
        e2eeKeyFingerprint: users.e2eeKeyFingerprint,
      })
      .from(conversationMembers)
      .innerJoin(users, eq(conversationMembers.userId, users.id))
      .where(eq(conversationMembers.conversationId, conversationId));

    return {
      conversationId: conv.id,
      currentKeyVersion: conv.e2eeKeyVersion,
      myKeys,
      members: members.map((m) => ({
        ...m,
        hasCurrentKey: provisionedIds.has(m.userId),
      })),
    };
  } catch (error) {
    console.error('Database getConversationKeysForUser failed:', error);
    throw new Error('Unable to load channel encryption keys.', { cause: error });
  }
}

export async function createNotificationRow(params: {
  userId: number;
  type:
    | 'message'
    | 'group_invite'
    | 'group_update'
    | 'like'
    | 'comment'
    | 'follow'
    | 'mention'
    | 'story_reaction'
    | 'call'
    | 'missed_call'
    | 'channel_update'
    | 'security'
    | 'reminder'
    | 'system';
  title: string;
  body: string;
  conversationId?: number | null;
  relatedPostId?: number | null;
}) {
  try {
    const [created] = await db
      .insert(notifications)
      .values({
        userId: params.userId,
        type: params.type,
        title: params.title,
        body: params.body,
        conversationId: params.conversationId ?? null,
        relatedPostId: params.relatedPostId ?? null,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Database createNotificationRow failed:', error);
    return null;
  }
}

export async function recordAdminAuditLog(params: {
  adminUserId: number;
  action: string;
  targetType: string;
  targetId?: string | number | null;
  details?: string;
  ipHint?: string;
}) {
  try {
    await db.insert(adminAuditLogs).values({
      adminUserId: params.adminUserId,
      action: params.action.slice(0, 80),
      targetType: params.targetType.slice(0, 50),
      targetId: params.targetId != null ? String(params.targetId).slice(0, 60) : '',
      details: (params.details || '').slice(0, 400),
      ipHint: (params.ipHint || '').slice(0, 40),
    });
  } catch (error) {
    console.error('Failed to record admin audit log:', error);
  }
}

export async function getAdminPlatformStats() {
  try {
    const [userCounts] = await db
      .select({
        totalUsers: sql<number>`count(*)::int`,
        activeUsers: sql<number>`count(*) filter (where ${users.status} = 'active')::int`,
        suspendedUsers: sql<number>`count(*) filter (where ${users.status} = 'suspended')::int`,
        verifiedUsers: sql<number>`count(*) filter (where ${users.emailVerified} = true)::int`,
        onlineUsers: sql<number>`count(*) filter (where ${users.presenceStatus} = 'online')::int`,
      })
      .from(users);

    const [convCounts] = await db
      .select({
        totalConversations: sql<number>`count(*)::int`,
        directChats: sql<number>`count(*) filter (where ${conversations.type} = 'direct')::int`,
        groupChats: sql<number>`count(*) filter (where ${conversations.type} = 'group')::int`,
        communitiesCount: sql<number>`count(*) filter (where ${conversations.type} = 'community')::int`,
      })
      .from(conversations);

    const [msgCounts] = await db
      .select({
        totalMessages: sql<number>`count(*)::int`,
        messagesLast24h: sql<number>`count(*) filter (where ${messages.createdAt} > now() - interval '24 hours')::int`,
      })
      .from(messages);

    const [socialCounts] = await db
      .select({
        totalPosts: sql<number>`count(*)::int`,
        removedPosts: sql<number>`count(*) filter (where ${posts.isRemoved} = true)::int`,
      })
      .from(posts);

    const [reelCounts] = await db
      .select({ totalReels: sql<number>`count(*)::int` })
      .from(reels);

    const [storyCounts] = await db
      .select({ totalStories: sql<number>`count(*)::int` })
      .from(stories);

    const [callCounts] = await db
      .select({ totalCalls: sql<number>`count(*)::int` })
      .from(calls);

    const [reportCounts] = await db
      .select({
        totalReports: sql<number>`count(*)::int`,
        openReports: sql<number>`count(*) filter (where ${reports.status} in ('open', 'reviewing'))::int`,
      })
      .from(reports);

    const [inquiryCounts] = await db
      .select({
        totalInquiries: sql<number>`count(*)::int`,
        newInquiries: sql<number>`count(*) filter (where ${contactInquiries.status} = 'new')::int`,
      })
      .from(contactInquiries);

    return {
      ...userCounts,
      ...convCounts,
      ...msgCounts,
      ...socialCounts,
      ...reelCounts,
      ...storyCounts,
      ...callCounts,
      ...reportCounts,
      ...inquiryCounts,
    };
  } catch (error) {
    console.error('Database getAdminPlatformStats failed:', error);
    throw new Error('Unable to load platform statistics.', { cause: error });
  }
}
