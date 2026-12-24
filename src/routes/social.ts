import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express } from 'express';
import multer from 'multer';
import { and, desc, eq, gt, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  callParticipants,
  calls,
  comments,
  conversationMembers,
  conversations,
  follows,
  likes,
  posts,
  platformSettings,
  reels,
  savedPosts,
  stories,
  storyViews,
  users,
} from '../db/schema.ts';
import {
  createNotificationRow,
  getBlockedSet,
  getConversationMemberIds,
  getUserById,
  isConversationMember,
  listUserConversations,
  recordAdminAuditLog,
  sanitizeUser,
} from '../db/queries.ts';
import { requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { realtimeHub } from '../realtime/hub.ts';

const MEDIA_DIR = path.resolve(process.cwd(), 'uploads', 'media');
fs.mkdirSync(MEDIA_DIR, { recursive: true });

const ALLOWED_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const MEDIA_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const mediaUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
    filename: (_req, file, cb) => {
      const ext = MEDIA_EXT[file.mimetype] || '.bin';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MEDIA_MIMES.has(file.mimetype)) {
      cb(new Error('Only JPG, PNG, WebP, GIF images or MP4/WebM/MOV videos are supported.'));
      return;
    }
    cb(null, true);
  },
});

function isSafeFilename(filename: string): boolean {
  return /^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(filename);
}

function extractHashtags(caption: string, explicit = ''): string {
  const set = new Set<string>();
  const matches = `${caption} ${explicit}`.match(/#([a-zA-Z0-9_]{2,40})/g) ?? [];
  for (const m of matches) {
    set.add(m.slice(1).toLowerCase());
  }
  for (const part of explicit.split(/[,\s]+/)) {
    const clean = part.replace(/^#/, '').trim().toLowerCase();
    if (/^[a-z0-9_]{2,40}$/.test(clean)) set.add(clean);
  }
  return Array.from(set).slice(0, 15).join(',');
}

async function notifyMentions(params: {
  text: string;
  actorId: number;
  actorName: string;
  postId?: number | null;
  contextLabel: string;
}) {
  const handles = Array.from(
    new Set(
      (params.text.match(/@([a-zA-Z0-9_]{3,30})/g) ?? []).map((m) =>
        m.slice(1).toLowerCase(),
      ),
    ),
  ).slice(0, 8);
  if (handles.length === 0) return;

  const mentioned = await db
    .select({
      id: users.id,
      notifyMentions: users.notifyMentions,
    })
    .from(users)
    .where(and(inArray(users.username, handles), ne(users.id, params.actorId)));

  for (const u of mentioned) {
    if (!u.notifyMentions) continue;
    const notif = await createNotificationRow({
      userId: u.id,
      type: 'mention',
      title: `${params.actorName} mentioned you`,
      body: `${params.actorName} mentioned you in ${params.contextLabel}.`,
      relatedPostId: params.postId ?? null,
    });
    if (notif) {
      realtimeHub.sendToUser(u.id, {
        type: 'notification:created',
        notification: notif,
      });
    }
  }
}

export function registerSocialAndCallRoutes(app: Express) {
  // =========================================================================
  // PUBLIC / AUTHENTICATED SOCIAL MEDIA STREAMING (IMAGES & VIDEOS)
  // =========================================================================
  app.get('/api/media/:filename', (req, res) => {
    const filename = req.params['filename'] || '';
    if (!isSafeFilename(filename)) {
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }
    const resolved = path.resolve(MEDIA_DIR, filename);
    if (!resolved.startsWith(MEDIA_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  // =========================================================================
  // SOCIAL FEED & POSTS
  // =========================================================================
  app.get('/api/posts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const meId = req.authUser!.id;
      const tab = typeof req.query['tab'] === 'string' ? req.query['tab'] : 'for-you';
      const category = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
      const hashtag = typeof req.query['hashtag'] === 'string' ? req.query['hashtag'].trim().replace(/^#/, '').toLowerCase() : '';
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
      const authorIdParam = req.query['authorId'] ? Number(req.query['authorId']) : null;
      const page = Math.max(1, Number(req.query['page'] || 1));
      const limit = Math.min(30, Math.max(5, Number(req.query['limit'] || 12)));
      const offset = (page - 1) * limit;

      const { blockedByMe, blockedMe } = await getBlockedSet(meId);
      const myFollows = await db
        .select({ followingId: follows.followingId, status: follows.status })
        .from(follows)
        .where(eq(follows.followerId, meId));
      const acceptedFollowing = new Set(
        myFollows.filter((f) => f.status === 'accepted').map((f) => f.followingId),
      );
      const pendingFollowing = new Set(
        myFollows.filter((f) => f.status === 'pending').map((f) => f.followingId),
      );

      let savedPostIds: number[] | null = null;
      if (tab === 'saved') {
        const savedRows = await db
          .select({ postId: savedPosts.postId })
          .from(savedPosts)
          .where(eq(savedPosts.userId, meId));
        savedPostIds = savedRows.map((r) => r.postId);
        if (savedPostIds.length === 0) {
          res.json({ posts: [], page, hasMore: false });
          return;
        }
      }

      const conditions = [eq(posts.isRemoved, false)];
      if (category && category !== 'All') {
        conditions.push(eq(posts.category, category));
      }
      if (hashtag) {
        conditions.push(ilike(posts.hashtags, `%${hashtag}%`));
      }
      if (q) {
        conditions.push(
          or(
            ilike(posts.caption, `%${q}%`),
            ilike(posts.hashtags, `%${q}%`),
            ilike(posts.locationLabel, `%${q}%`),
          )!,
        );
      }
      if (authorIdParam && Number.isInteger(authorIdParam)) {
        conditions.push(eq(posts.authorId, authorIdParam));
      }
      if (tab === 'following') {
        const followingIds = [meId, ...Array.from(acceptedFollowing)];
        conditions.push(inArray(posts.authorId, followingIds));
      }
      if (savedPostIds !== null) {
        conditions.push(inArray(posts.id, savedPostIds));
      }

      const rawRows = await db
        .select({
          post: posts,
          author: users,
        })
        .from(posts)
        .innerJoin(users, eq(posts.authorId, users.id))
        .where(and(...conditions, eq(users.status, 'active')))
        .orderBy(desc(posts.createdAt))
        .limit(limit + 25)
        .offset(offset);

      const visible = rawRows
        .filter(({ author }) => {
          if (blockedByMe.has(author.id) || blockedMe.has(author.id)) return false;
          if (!author.isPrivate) return true;
          if (author.id === meId || req.authUser!.role === 'admin') return true;
          return acceptedFollowing.has(author.id);
        })
        .slice(0, limit + 1);

      const hasMore = visible.length > limit;
      const pageItems = visible.slice(0, limit);
      const postIds = pageItems.map((p) => p.post.id);

      const [allLikeRows, commentCounts, mySaves] =
        postIds.length > 0
          ? await Promise.all([
              db
                .select({
                  postId: likes.postId,
                  userId: likes.userId,
                  emoji: likes.emoji,
                })
                .from(likes)
                .where(inArray(likes.postId, postIds)),
              db
                .select({
                  postId: comments.postId,
                  count: sql<number>`count(*)::int`,
                })
                .from(comments)
                .where(inArray(comments.postId, postIds))
                .groupBy(comments.postId),
              db
                .select({ postId: savedPosts.postId })
                .from(savedPosts)
                .where(and(eq(savedPosts.userId, meId), inArray(savedPosts.postId, postIds))),
            ])
          : [[], [], []];

      const commentCountMap = new Map(commentCounts.map((r) => [r.postId!, r.count]));
      const mySaveSet = new Set(mySaves.map((r) => r.postId!));
      const postLikesByPost = new Map<
        number,
        Array<{ userId: number; emoji: string }>
      >();
      for (const row of allLikeRows) {
        if (!row.postId) continue;
        const arr = postLikesByPost.get(row.postId) ?? [];
        arr.push({ userId: row.userId, emoji: row.emoji || '❤️' });
        postLikesByPost.set(row.postId, arr);
      }

      res.json({
        posts: pageItems.map(({ post, author }) => {
          const rows = postLikesByPost.get(post.id) ?? [];
          const emojiMap = new Map<string, { count: number; reactedByMe: boolean }>();
          let myReaction: string | null = null;
          for (const r of rows) {
            const cur = emojiMap.get(r.emoji) ?? { count: 0, reactedByMe: false };
            cur.count += 1;
            if (r.userId === meId) {
              cur.reactedByMe = true;
              myReaction = r.emoji;
            }
            emojiMap.set(r.emoji, cur);
          }
          const reactions = Array.from(emojiMap.entries())
            .map(([emoji, info]) => ({ emoji, count: info.count, reactedByMe: info.reactedByMe }))
            .sort((a, b) => b.count - a.count);

          return {
            ...post,
            hashtagsList: post.hashtags ? post.hashtags.split(',').filter(Boolean) : [],
            author: sanitizeUser(author, false),
            likesCount: rows.length,
            commentsCount: commentCountMap.get(post.id) ?? 0,
            isLiked: myReaction !== null,
            myReaction,
            reactions,
            isSaved: mySaveSet.has(post.id),
            followStatus:
              author.id === meId
                ? 'self'
                : acceptedFollowing.has(author.id)
                  ? 'accepted'
                  : pendingFollowing.has(author.id)
                    ? 'pending'
                    : 'none',
          };
        }),
        page,
        hasMore,
      });
    } catch (error) {
      console.error('List posts error:', error);
      res.status(500).json({ error: 'Unable to load social feed.' });
    }
  });

  app.post(
    '/api/posts',
    requireAuth,
    (req, res, next) => {
      if (req.is('multipart/form-data')) {
        mediaUpload.single('media')(req, res, (err) => {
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
        const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim() : '';
        const category =
          typeof req.body?.category === 'string' && req.body.category.trim()
            ? req.body.category.trim().slice(0, 40)
            : 'General';
        const locationLabel =
          typeof req.body?.locationLabel === 'string'
            ? req.body.locationLabel.trim().slice(0, 80)
            : '';
        const explicitTags = typeof req.body?.hashtags === 'string' ? req.body.hashtags : '';
        const file = req.file;

        if (!caption && !file) {
          res.status(400).json({ error: 'Write a caption or attach a photo/video to publish.' });
          return;
        }
        if (caption.length > 2200) {
          res.status(400).json({ error: 'Caption exceeds 2,200 characters.' });
          return;
        }

        const mediaType = file
          ? file.mimetype.startsWith('video/')
            ? 'video'
            : 'image'
          : 'text';
        const mediaUrl = file ? `/api/media/${file.filename}` : null;
        const hashtags = extractHashtags(caption, explicitTags);

        const [created] = await db
          .insert(posts)
          .values({
            authorId: req.authUser!.id,
            caption,
            mediaUrl,
            mediaType,
            category,
            hashtags,
            locationLabel,
          })
          .returning();

        await notifyMentions({
          text: caption,
          actorId: req.authUser!.id,
          actorName: req.authUser!.displayName,
          postId: created.id,
          contextLabel: 'a post',
        });

        res.status(201).json({
          post: {
            ...created,
            hashtagsList: created.hashtags ? created.hashtags.split(',').filter(Boolean) : [],
            author: sanitizeUser(req.authUser!, false),
            likesCount: 0,
            commentsCount: 0,
            isLiked: false,
            isSaved: false,
            followStatus: 'self',
          },
        });
      } catch (error) {
        console.error('Create post error:', error);
        res.status(500).json({ error: 'Unable to publish post.' });
      }
    },
  );

  app.delete('/api/posts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['id']);
      if (!Number.isInteger(postId)) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const [existing] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      if (existing.authorId !== req.authUser!.id && req.authUser!.role !== 'admin') {
        res.status(403).json({ error: 'You do not have permission to delete this post.' });
        return;
      }
      await db.delete(posts).where(eq(posts.id, postId));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete post error:', error);
      res.status(500).json({ error: 'Unable to delete post.' });
    }
  });

  app.post('/api/posts/:id/like', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['id']);
      if (!Number.isInteger(postId)) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
      if (!post || post.isRemoved) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }

      const requestedEmoji =
        typeof req.body?.emoji === 'string' && req.body.emoji.trim().length > 0
          ? req.body.emoji.trim().slice(0, 12)
          : null;

      const existing = await db
        .select()
        .from(likes)
        .where(and(eq(likes.userId, req.authUser!.id), eq(likes.postId, postId)))
        .limit(1);

      let liked = false;
      let myReaction: string | null = null;
      if (existing.length > 0) {
        const currentEmoji = existing[0].emoji || '❤️';
        if (!requestedEmoji || currentEmoji === requestedEmoji) {
          await db.delete(likes).where(eq(likes.id, existing[0].id));
          liked = false;
          myReaction = null;
        } else {
          await db
            .update(likes)
            .set({ emoji: requestedEmoji })
            .where(eq(likes.id, existing[0].id));
          liked = true;
          myReaction = requestedEmoji;
        }
      } else {
        const emojiToStore = requestedEmoji || '❤️';
        await db.insert(likes).values({ userId: req.authUser!.id, postId, emoji: emojiToStore });
        liked = true;
        myReaction = emojiToStore;
        if (post.authorId !== req.authUser!.id) {
          const notif = await createNotificationRow({
            userId: post.authorId,
            type: 'like',
            title: `${req.authUser!.displayName} reacted ${emojiToStore} to your post`,
            body: post.caption ? post.caption.slice(0, 80) : 'Reacted to your shared media.',
            relatedPostId: post.id,
          });
          if (notif) {
            realtimeHub.sendToUser(post.authorId, {
              type: 'notification:created',
              notification: notif,
            });
          }
        }
      }

      const allRows = await db
        .select({ userId: likes.userId, emoji: likes.emoji })
        .from(likes)
        .where(eq(likes.postId, postId));
      const emojiMap = new Map<string, { count: number; reactedByMe: boolean }>();
      for (const r of allRows) {
        const em = r.emoji || '❤️';
        const cur = emojiMap.get(em) ?? { count: 0, reactedByMe: false };
        cur.count += 1;
        if (r.userId === req.authUser!.id) cur.reactedByMe = true;
        emojiMap.set(em, cur);
      }
      const reactions = Array.from(emojiMap.entries())
        .map(([emoji, info]) => ({ emoji, count: info.count, reactedByMe: info.reactedByMe }))
        .sort((a, b) => b.count - a.count);

      res.json({ liked, myReaction, likesCount: allRows.length, reactions });
    } catch (error) {
      console.error('Like post error:', error);
      res.status(500).json({ error: 'Unable to update reaction.' });
    }
  });

  app.post('/api/posts/:id/save', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['id']);
      if (!Number.isInteger(postId)) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const existing = await db
        .select()
        .from(savedPosts)
        .where(and(eq(savedPosts.userId, req.authUser!.id), eq(savedPosts.postId, postId)))
        .limit(1);

      let saved = false;
      if (existing.length > 0) {
        await db.delete(savedPosts).where(eq(savedPosts.id, existing[0].id));
      } else {
        await db
          .insert(savedPosts)
          .values({ userId: req.authUser!.id, postId })
          .onConflictDoNothing();
        saved = true;
      }
      res.json({ saved });
    } catch (error) {
      console.error('Save post error:', error);
      res.status(500).json({ error: 'Unable to save post.' });
    }
  });

  app.post('/api/posts/:id/share', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['id']);
      if (!Number.isInteger(postId)) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const [updated] = await db
        .update(posts)
        .set({ sharesCount: sql`${posts.sharesCount} + 1` })
        .where(eq(posts.id, postId))
        .returning({ sharesCount: posts.sharesCount });
      res.json({ sharesCount: updated?.sharesCount ?? 0 });
    } catch (error) {
      console.error('Share post error:', error);
      res.status(500).json({ error: 'Unable to record share.' });
    }
  });

  app.get('/api/posts/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['id']);
      if (!Number.isInteger(postId)) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const rows = await db
        .select({
          id: comments.id,
          body: comments.body,
          createdAt: comments.createdAt,
          author: users,
        })
        .from(comments)
        .innerJoin(users, eq(comments.userId, users.id))
        .where(eq(comments.postId, postId))
        .orderBy(desc(comments.createdAt))
        .limit(80);

      res.json({
        comments: rows.reverse().map((r) => ({
          id: r.id,
          body: r.body,
          createdAt: r.createdAt,
          author: sanitizeUser(r.author, false),
        })),
      });
    } catch (error) {
      console.error('List comments error:', error);
      res.status(500).json({ error: 'Unable to load comments.' });
    }
  });

  app.post('/api/posts/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['id']);
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      if (!Number.isInteger(postId) || !body || body.length > 1000) {
        res.status(400).json({ error: 'Please write a comment (1–1,000 characters).' });
        return;
      }
      const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
      if (!post || post.isRemoved) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }

      const [created] = await db
        .insert(comments)
        .values({ userId: req.authUser!.id, postId, body })
        .returning();

      if (post.authorId !== req.authUser!.id) {
        const notif = await createNotificationRow({
          userId: post.authorId,
          type: 'comment',
          title: `${req.authUser!.displayName} commented on your post`,
          body: body.slice(0, 90),
          relatedPostId: post.id,
        });
        if (notif) {
          realtimeHub.sendToUser(post.authorId, {
            type: 'notification:created',
            notification: notif,
          });
        }
      }

      await notifyMentions({
        text: body,
        actorId: req.authUser!.id,
        actorName: req.authUser!.displayName,
        postId: post.id,
        contextLabel: 'a comment',
      });

      res.status(201).json({
        comment: {
          id: created.id,
          body: created.body,
          createdAt: created.createdAt,
          author: sanitizeUser(req.authUser!, false),
        },
      });
    } catch (error) {
      console.error('Add comment error:', error);
      res.status(500).json({ error: 'Unable to post comment.' });
    }
  });

  // =========================================================================
  // FOLLOWS, FOLLOW REQUESTS & PUBLIC/PRIVATE PROFILES
  // =========================================================================
  app.get('/api/users/suggested', requireAuth, async (req: AuthRequest, res) => {
    try {
      const meId = req.authUser!.id;
      const { blockedByMe, blockedMe } = await getBlockedSet(meId);
      const myFollows = await db
        .select({ followingId: follows.followingId, status: follows.status })
        .from(follows)
        .where(eq(follows.followerId, meId));
      const followMap = new Map(myFollows.map((f) => [f.followingId, f.status]));

      const allUsers = await db
        .select()
        .from(users)
        .where(and(ne(users.id, meId), eq(users.status, 'active')))
        .orderBy(desc(users.lastSeenAt))
        .limit(40);

      const candidateIds = allUsers
        .filter((u) => !blockedByMe.has(u.id) && !blockedMe.has(u.id))
        .map((u) => u.id);

      const followerCounts =
        candidateIds.length > 0
          ? await db
              .select({
                followingId: follows.followingId,
                count: sql<number>`count(*)::int`,
              })
              .from(follows)
              .where(
                and(
                  inArray(follows.followingId, candidateIds),
                  eq(follows.status, 'accepted'),
                ),
              )
              .groupBy(follows.followingId)
          : [];
      const countMap = new Map(followerCounts.map((r) => [r.followingId, r.count]));

      res.json({
        users: allUsers
          .filter((u) => !blockedByMe.has(u.id) && !blockedMe.has(u.id))
          .map((u) => ({
            ...sanitizeUser(u, false),
            followersCount: countMap.get(u.id) ?? 0,
            followStatus: followMap.get(u.id) ?? 'none',
          })),
      });
    } catch (error) {
      console.error('Suggested users error:', error);
      res.status(500).json({ error: 'Unable to load suggested accounts.' });
    }
  });

  app.post('/api/users/:id/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params['id']);
      if (!Number.isInteger(targetId) || targetId <= 0 || targetId === req.authUser!.id) {
        res.status(400).json({ error: 'Invalid account to follow.' });
        return;
      }

      const target = await getUserById(targetId);
      if (!target || target.status !== 'active') {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const { blockedByMe, blockedMe } = await getBlockedSet(req.authUser!.id);
      if (blockedByMe.has(targetId) || blockedMe.has(targetId)) {
        res.status(403).json({ error: 'Follow action is blocked between these accounts.' });
        return;
      }

      const existing = await db
        .select()
        .from(follows)
        .where(and(eq(follows.followerId, req.authUser!.id), eq(follows.followingId, targetId)))
        .limit(1);

      if (existing.length > 0) {
        await db.delete(follows).where(eq(follows.id, existing[0].id));
        res.json({ followStatus: 'none' });
        return;
      }

      const nextStatus = target.isPrivate ? 'pending' : 'accepted';
      await db.insert(follows).values({
        followerId: req.authUser!.id,
        followingId: targetId,
        status: nextStatus,
      });

      const notif = await createNotificationRow({
        userId: targetId,
        type: 'follow',
        title:
          nextStatus === 'pending'
            ? `${req.authUser!.displayName} requested to follow you`
            : `${req.authUser!.displayName} started following you`,
        body: `@${req.authUser!.username} ${nextStatus === 'pending' ? 'sent a follow request.' : 'is now following your Deep Connect profile.'}`,
      });
      if (notif) {
        realtimeHub.sendToUser(targetId, {
          type: 'notification:created',
          notification: notif,
        });
      }

      res.json({ followStatus: nextStatus });
    } catch (error) {
      console.error('Follow user error:', error);
      res.status(500).json({ error: 'Unable to update follow status.' });
    }
  });

  app.get('/api/follows/requests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: follows.id,
          createdAt: follows.createdAt,
          follower: users,
        })
        .from(follows)
        .innerJoin(users, eq(follows.followerId, users.id))
        .where(and(eq(follows.followingId, req.authUser!.id), eq(follows.status, 'pending')))
        .orderBy(desc(follows.createdAt));

      res.json({
        requests: rows.map((r) => ({
          id: r.id,
          createdAt: r.createdAt,
          follower: sanitizeUser(r.follower, false),
        })),
      });
    } catch (error) {
      console.error('Follow requests error:', error);
      res.status(500).json({ error: 'Unable to load follow requests.' });
    }
  });

  app.patch('/api/follows/requests/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reqId = Number(req.params['id']);
      const action = req.body?.action;
      if (!Number.isInteger(reqId) || !['accept', 'decline'].includes(action)) {
        res.status(400).json({ error: 'Invalid follow request action.' });
        return;
      }
      const [row] = await db
        .select()
        .from(follows)
        .where(and(eq(follows.id, reqId), eq(follows.followingId, req.authUser!.id)))
        .limit(1);

      if (!row) {
        res.status(404).json({ error: 'Follow request not found.' });
        return;
      }

      if (action === 'decline') {
        await db.delete(follows).where(eq(follows.id, reqId));
        res.json({ status: 'declined' });
        return;
      }

      await db.update(follows).set({ status: 'accepted' }).where(eq(follows.id, reqId));
      const notif = await createNotificationRow({
        userId: row.followerId,
        type: 'follow',
        title: `${req.authUser!.displayName} accepted your follow request`,
        body: `You can now view @${req.authUser!.username}'s posts and stories.`,
      });
      if (notif) {
        realtimeHub.sendToUser(row.followerId, {
          type: 'notification:created',
          notification: notif,
        });
      }
      res.json({ status: 'accepted' });
    } catch (error) {
      console.error('Handle follow request error:', error);
      res.status(500).json({ error: 'Unable to update follow request.' });
    }
  });

  app.get('/api/profiles/:identifier', requireAuth, async (req: AuthRequest, res) => {
    try {
      const identifier = (req.params['identifier'] || '').trim();
      if (!identifier) {
        res.status(400).json({ error: 'Profile identifier required.' });
        return;
      }

      const targetRows = /^\d+$/.test(identifier)
        ? await db.select().from(users).where(eq(users.id, Number(identifier))).limit(1)
        : await db
            .select()
            .from(users)
            .where(eq(users.username, identifier.toLowerCase()))
            .limit(1);

      const target = targetRows[0];
      if (!target || target.status !== 'active') {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }

      const meId = req.authUser!.id;
      const { blockedByMe, blockedMe } = await getBlockedSet(meId);
      if (blockedMe.has(target.id)) {
        res.status(403).json({ error: 'This profile is unavailable.' });
        return;
      }

      const [[followersCnt], [followingCnt], [postsCnt], followRel] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(follows)
          .where(and(eq(follows.followingId, target.id), eq(follows.status, 'accepted'))),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(follows)
          .where(and(eq(follows.followerId, target.id), eq(follows.status, 'accepted'))),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(posts)
          .where(and(eq(posts.authorId, target.id), eq(posts.isRemoved, false))),
        target.id === meId
          ? Promise.resolve([])
          : db
              .select()
              .from(follows)
              .where(and(eq(follows.followerId, meId), eq(follows.followingId, target.id)))
              .limit(1),
      ]);

      const followStatus =
        target.id === meId ? 'self' : followRel[0]?.status ?? 'none';
      const canViewContent =
        !target.isPrivate ||
        target.id === meId ||
        req.authUser!.role === 'admin' ||
        followStatus === 'accepted';

      const userPosts = canViewContent
        ? await db
            .select()
            .from(posts)
            .where(and(eq(posts.authorId, target.id), eq(posts.isRemoved, false)))
            .orderBy(desc(posts.createdAt))
            .limit(36)
        : [];

      const highlightStories = canViewContent
        ? await db
            .select()
            .from(stories)
            .where(
              and(
                eq(stories.authorId, target.id),
                sql`${stories.highlightTitle} IS NOT NULL AND ${stories.highlightTitle} <> ''`,
              ),
            )
            .orderBy(desc(stories.createdAt))
            .limit(30)
        : [];

      res.json({
        profile: sanitizeUser(target, target.id === meId),
        followersCount: followersCnt?.count ?? 0,
        followingCount: followingCnt?.count ?? 0,
        postsCount: postsCnt?.count ?? 0,
        followStatus,
        isBlocked: blockedByMe.has(target.id),
        canViewContent,
        posts: userPosts,
        highlights: highlightStories,
      });
    } catch (error) {
      console.error('Get profile error:', error);
      res.status(500).json({ error: 'Unable to load profile.' });
    }
  });

  // =========================================================================
  // STORIES (24-HOUR EXPIRING + REACTIONS + VIEWERS + HIGHLIGHTS)
  // =========================================================================
  app.get('/api/stories', requireAuth, async (req: AuthRequest, res) => {
    try {
      const meId = req.authUser!.id;
      const now = new Date();
      const { blockedByMe, blockedMe } = await getBlockedSet(meId);
      const myFollows = await db
        .select({ followingId: follows.followingId })
        .from(follows)
        .where(and(eq(follows.followerId, meId), eq(follows.status, 'accepted')));
      const followingSet = new Set(myFollows.map((f) => f.followingId));

      const activeRows = await db
        .select({
          story: stories,
          author: users,
        })
        .from(stories)
        .innerJoin(users, eq(stories.authorId, users.id))
        .where(and(gt(stories.expiresAt, now), eq(users.status, 'active')))
        .orderBy(desc(stories.createdAt))
        .limit(100);

      const visible = activeRows.filter(({ story, author }) => {
        if (blockedByMe.has(author.id) || blockedMe.has(author.id)) return false;
        if (author.id === meId || req.authUser!.role === 'admin') return true;
        if (author.isPrivate || story.privacy === 'followers') {
          return followingSet.has(author.id);
        }
        return true;
      });

      const storyIds = visible.map((r) => r.story.id);
      const [viewCounts, myViews] =
        storyIds.length > 0
          ? await Promise.all([
              db
                .select({
                  storyId: storyViews.storyId,
                  count: sql<number>`count(*)::int`,
                })
                .from(storyViews)
                .where(inArray(storyViews.storyId, storyIds))
                .groupBy(storyViews.storyId),
              db
                .select({ storyId: storyViews.storyId, reaction: storyViews.reaction })
                .from(storyViews)
                .where(
                  and(eq(storyViews.viewerId, meId), inArray(storyViews.storyId, storyIds)),
                ),
            ])
          : [[], []];

      const viewCountMap = new Map(viewCounts.map((v) => [v.storyId, v.count]));
      const myViewMap = new Map(myViews.map((v) => [v.storyId, v.reaction]));

      const grouped = new Map<
        number,
        {
          author: ReturnType<typeof sanitizeUser>;
          hasUnseen: boolean;
          stories: Array<Record<string, unknown>>;
        }
      >();

      for (const { story, author } of visible) {
        const seen = myViewMap.has(story.id);
        const item = {
          ...story,
          viewsCount: viewCountMap.get(story.id) ?? 0,
          viewedByMe: seen,
          myReaction: myViewMap.get(story.id) ?? null,
        };
        const existing = grouped.get(author.id);
        if (existing) {
          existing.stories.push(item);
          if (!seen && author.id !== meId) existing.hasUnseen = true;
        } else {
          grouped.set(author.id, {
            author: sanitizeUser(author, false),
            hasUnseen: !seen && author.id !== meId,
            stories: [item],
          });
        }
      }

      // Put current user's stories first, then unseen, then seen
      const groups = Array.from(grouped.values()).sort((a, b) => {
        if (a.author.id === meId) return -1;
        if (b.author.id === meId) return 1;
        return Number(b.hasUnseen) - Number(a.hasUnseen);
      });

      res.json({ groups });
    } catch (error) {
      console.error('List stories error:', error);
      res.status(500).json({ error: 'Unable to load stories.' });
    }
  });

  app.post(
    '/api/stories',
    requireAuth,
    (req, res, next) => {
      if (req.is('multipart/form-data')) {
        mediaUpload.single('media')(req, res, (err) => {
          if (err) {
            res.status(400).json({ error: err instanceof Error ? err.message : 'Story upload failed.' });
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
        const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 400) : '';
        const backgroundStyle =
          typeof req.body?.backgroundStyle === 'string'
            ? req.body.backgroundStyle.trim().slice(0, 30)
            : 'navy';
        const privacy =
          req.body?.privacy === 'followers'
            ? 'followers'
            : req.authUser!.storyPrivacy === 'followers'
              ? 'followers'
              : 'everyone';
        const highlightTitle =
          typeof req.body?.highlightTitle === 'string' && req.body.highlightTitle.trim()
            ? req.body.highlightTitle.trim().slice(0, 40)
            : null;
        const file = req.file;

        if (!caption && !file) {
          res.status(400).json({ error: 'Add text or upload a photo/video for your story.' });
          return;
        }

        const mediaType = file
          ? file.mimetype.startsWith('video/')
            ? 'video'
            : 'image'
          : 'text';
        const mediaUrl = file ? `/api/media/${file.filename}` : null;
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

        const [created] = await db
          .insert(stories)
          .values({
            authorId: req.authUser!.id,
            mediaUrl,
            mediaType,
            caption,
            backgroundStyle,
            privacy,
            highlightTitle,
            expiresAt,
          })
          .returning();

        res.status(201).json({ story: created });
      } catch (error) {
        console.error('Create story error:', error);
        res.status(500).json({ error: 'Unable to publish story.' });
      }
    },
  );

  app.post('/api/stories/:id/view', requireAuth, async (req: AuthRequest, res) => {
    try {
      const storyId = Number(req.params['id']);
      const reaction =
        typeof req.body?.reaction === 'string' ? req.body.reaction.trim().slice(0, 12) : null;
      if (!Number.isInteger(storyId)) {
        res.status(400).json({ error: 'Invalid story ID.' });
        return;
      }

      const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
      if (!story) {
        res.status(404).json({ error: 'Story not found.' });
        return;
      }

      await db
        .insert(storyViews)
        .values({
          storyId,
          viewerId: req.authUser!.id,
          reaction,
        })
        .onConflictDoUpdate({
          target: [storyViews.storyId, storyViews.viewerId],
          set: {
            ...(reaction ? { reaction } : {}),
            viewedAt: new Date(),
          },
        });

      if (reaction && story.authorId !== req.authUser!.id) {
        const notif = await createNotificationRow({
          userId: story.authorId,
          type: 'story_reaction',
          title: `${req.authUser!.displayName} reacted ${reaction} to your story`,
          body: story.caption ? story.caption.slice(0, 80) : 'Reacted to your Deep Connect story.',
        });
        if (notif) {
          realtimeHub.sendToUser(story.authorId, {
            type: 'notification:created',
            notification: notif,
          });
        }
      }

      res.json({ ok: true, reaction });
    } catch (error) {
      console.error('View story error:', error);
      res.status(500).json({ error: 'Unable to record story view.' });
    }
  });

  app.get('/api/stories/:id/views', requireAuth, async (req: AuthRequest, res) => {
    try {
      const storyId = Number(req.params['id']);
      if (!Number.isInteger(storyId)) {
        res.status(400).json({ error: 'Invalid story ID.' });
        return;
      }
      const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
      if (!story || (story.authorId !== req.authUser!.id && req.authUser!.role !== 'admin')) {
        res.status(403).json({ error: 'Only the story creator can view the viewers list.' });
        return;
      }

      const rows = await db
        .select({
          viewedAt: storyViews.viewedAt,
          reaction: storyViews.reaction,
          viewer: users,
        })
        .from(storyViews)
        .innerJoin(users, eq(storyViews.viewerId, users.id))
        .where(eq(storyViews.storyId, storyId))
        .orderBy(desc(storyViews.viewedAt));

      res.json({
        viewers: rows.map((r) => ({
          viewedAt: r.viewedAt,
          reaction: r.reaction,
          viewer: sanitizeUser(r.viewer, false),
        })),
      });
    } catch (error) {
      console.error('Story viewers error:', error);
      res.status(500).json({ error: 'Unable to load story viewers.' });
    }
  });

  app.patch('/api/stories/:id/highlight', requireAuth, async (req: AuthRequest, res) => {
    try {
      const storyId = Number(req.params['id']);
      const highlightTitle =
        typeof req.body?.highlightTitle === 'string' && req.body.highlightTitle.trim()
          ? req.body.highlightTitle.trim().slice(0, 40)
          : null;
      if (!Number.isInteger(storyId)) {
        res.status(400).json({ error: 'Invalid story ID.' });
        return;
      }
      const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
      if (!story || story.authorId !== req.authUser!.id) {
        res.status(403).json({ error: 'Only the story author can manage highlights.' });
        return;
      }
      const [updated] = await db
        .update(stories)
        .set({ highlightTitle })
        .where(eq(stories.id, storyId))
        .returning();
      res.json({ story: updated });
    } catch (error) {
      console.error('Update highlight error:', error);
      res.status(500).json({ error: 'Unable to update story highlight.' });
    }
  });

  app.delete('/api/stories/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const storyId = Number(req.params['id']);
      if (!Number.isInteger(storyId)) {
        res.status(400).json({ error: 'Invalid story ID.' });
        return;
      }
      const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
      if (!story) {
        res.status(404).json({ error: 'Story not found.' });
        return;
      }
      if (story.authorId !== req.authUser!.id && req.authUser!.role !== 'admin') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      await db.delete(stories).where(eq(stories.id, storyId));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete story error:', error);
      res.status(500).json({ error: 'Unable to delete story.' });
    }
  });

  // =========================================================================
  // DEEP REELS (VERTICAL SHORT VIDEOS)
  // =========================================================================
  app.get('/api/reels', requireAuth, async (req: AuthRequest, res) => {
    try {
      const meId = req.authUser!.id;
      const category = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
      const hashtag = typeof req.query['hashtag'] === 'string' ? req.query['hashtag'].trim().replace(/^#/, '').toLowerCase() : '';
      const { blockedByMe, blockedMe } = await getBlockedSet(meId);

      const myFollows = await db
        .select({ followingId: follows.followingId, status: follows.status })
        .from(follows)
        .where(eq(follows.followerId, meId));
      const acceptedFollowing = new Set(
        myFollows.filter((f) => f.status === 'accepted').map((f) => f.followingId),
      );

      const conds = [eq(reels.isRemoved, false)];
      if (category && category !== 'All') conds.push(eq(reels.category, category));
      if (hashtag) conds.push(ilike(reels.hashtags, `%${hashtag}%`));

      const rows = await db
        .select({ reel: reels, author: users })
        .from(reels)
        .innerJoin(users, eq(reels.authorId, users.id))
        .where(and(...conds, eq(users.status, 'active')))
        .orderBy(desc(reels.createdAt))
        .limit(40);

      const visible = rows.filter(({ author }) => {
        if (blockedByMe.has(author.id) || blockedMe.has(author.id)) return false;
        if (!author.isPrivate || author.id === meId || req.authUser!.role === 'admin') return true;
        return acceptedFollowing.has(author.id);
      });

      const reelIds = visible.map((r) => r.reel.id);
      const [allReelLikes, commentCounts] =
        reelIds.length > 0
          ? await Promise.all([
              db
                .select({ reelId: likes.reelId, userId: likes.userId, emoji: likes.emoji })
                .from(likes)
                .where(inArray(likes.reelId, reelIds)),
              db
                .select({ reelId: comments.reelId, count: sql<number>`count(*)::int` })
                .from(comments)
                .where(inArray(comments.reelId, reelIds))
                .groupBy(comments.reelId),
            ])
          : [[], []];

      const commentMap = new Map(commentCounts.map((r) => [r.reelId!, r.count]));
      const reelLikesMap = new Map<number, Array<{ userId: number; emoji: string }>>();
      for (const row of allReelLikes) {
        if (!row.reelId) continue;
        const arr = reelLikesMap.get(row.reelId) ?? [];
        arr.push({ userId: row.userId, emoji: row.emoji || '❤️' });
        reelLikesMap.set(row.reelId, arr);
      }

      res.json({
        reels: visible.map(({ reel, author }) => {
          const rows = reelLikesMap.get(reel.id) ?? [];
          const emojiMap = new Map<string, { count: number; reactedByMe: boolean }>();
          let myReaction: string | null = null;
          for (const r of rows) {
            const cur = emojiMap.get(r.emoji) ?? { count: 0, reactedByMe: false };
            cur.count += 1;
            if (r.userId === meId) {
              cur.reactedByMe = true;
              myReaction = r.emoji;
            }
            emojiMap.set(r.emoji, cur);
          }
          const reactions = Array.from(emojiMap.entries())
            .map(([emoji, info]) => ({ emoji, count: info.count, reactedByMe: info.reactedByMe }))
            .sort((a, b) => b.count - a.count);

          return {
            ...reel,
            hashtagsList: reel.hashtags ? reel.hashtags.split(',').filter(Boolean) : [],
            author: sanitizeUser(author, false),
            likesCount: rows.length,
            commentsCount: commentMap.get(reel.id) ?? 0,
            isLiked: myReaction !== null,
            myReaction,
            reactions,
            isFollowingAuthor: acceptedFollowing.has(author.id),
          };
        }),
      });
    } catch (error) {
      console.error('List reels error:', error);
      res.status(500).json({ error: 'Unable to load Deep Reels.' });
    }
  });

  app.post(
    '/api/reels',
    requireAuth,
    (req, res, next) => {
      mediaUpload.single('video')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Video upload failed.' });
          return;
        }
        next();
      });
    },
    async (req: AuthRequest, res) => {
      try {
        const file = req.file;
        if (!file || !file.mimetype.startsWith('video/')) {
          res.status(400).json({ error: 'Please upload an MP4, WebM, or MOV short video.' });
          return;
        }
        const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 1000) : '';
        const category =
          typeof req.body?.category === 'string' && req.body.category.trim()
            ? req.body.category.trim().slice(0, 40)
            : 'Creators';
        const hashtags = extractHashtags(caption, typeof req.body?.hashtags === 'string' ? req.body.hashtags : '');

        const [created] = await db
          .insert(reels)
          .values({
            authorId: req.authUser!.id,
            videoUrl: `/api/media/${file.filename}`,
            caption,
            hashtags,
            category,
          })
          .returning();

        res.status(201).json({
          reel: {
            ...created,
            hashtagsList: created.hashtags ? created.hashtags.split(',').filter(Boolean) : [],
            author: sanitizeUser(req.authUser!, false),
            likesCount: 0,
            commentsCount: 0,
            isLiked: false,
            isFollowingAuthor: false,
          },
        });
      } catch (error) {
        console.error('Create reel error:', error);
        res.status(500).json({ error: 'Unable to publish Deep Reel.' });
      }
    },
  );

  app.post('/api/reels/:id/like', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reelId = Number(req.params['id']);
      if (!Number.isInteger(reelId)) {
        res.status(400).json({ error: 'Invalid reel ID.' });
        return;
      }
      const [reel] = await db.select().from(reels).where(eq(reels.id, reelId)).limit(1);
      if (!reel || reel.isRemoved) {
        res.status(404).json({ error: 'Reel not found.' });
        return;
      }

      const requestedEmoji =
        typeof req.body?.emoji === 'string' && req.body.emoji.trim().length > 0
          ? req.body.emoji.trim().slice(0, 12)
          : null;

      const existing = await db
        .select()
        .from(likes)
        .where(and(eq(likes.userId, req.authUser!.id), eq(likes.reelId, reelId)))
        .limit(1);

      let liked = false;
      let myReaction: string | null = null;
      if (existing.length > 0) {
        const currentEmoji = existing[0].emoji || '❤️';
        if (!requestedEmoji || currentEmoji === requestedEmoji) {
          await db.delete(likes).where(eq(likes.id, existing[0].id));
          liked = false;
          myReaction = null;
        } else {
          await db
            .update(likes)
            .set({ emoji: requestedEmoji })
            .where(eq(likes.id, existing[0].id));
          liked = true;
          myReaction = requestedEmoji;
        }
      } else {
        const emojiToStore = requestedEmoji || '❤️';
        await db.insert(likes).values({ userId: req.authUser!.id, reelId, emoji: emojiToStore });
        liked = true;
        myReaction = emojiToStore;
        if (reel.authorId !== req.authUser!.id) {
          const notif = await createNotificationRow({
            userId: reel.authorId,
            type: 'like',
            title: `${req.authUser!.displayName} reacted ${emojiToStore} to your Deep Reel`,
            body: reel.caption ? reel.caption.slice(0, 80) : 'Reacted to your short video.',
          });
          if (notif) {
            realtimeHub.sendToUser(reel.authorId, {
              type: 'notification:created',
              notification: notif,
            });
          }
        }
      }

      const allRows = await db
        .select({ userId: likes.userId, emoji: likes.emoji })
        .from(likes)
        .where(eq(likes.reelId, reelId));
      const emojiMap = new Map<string, { count: number; reactedByMe: boolean }>();
      for (const r of allRows) {
        const em = r.emoji || '❤️';
        const cur = emojiMap.get(em) ?? { count: 0, reactedByMe: false };
        cur.count += 1;
        if (r.userId === req.authUser!.id) cur.reactedByMe = true;
        emojiMap.set(em, cur);
      }
      const reactions = Array.from(emojiMap.entries())
        .map(([emoji, info]) => ({ emoji, count: info.count, reactedByMe: info.reactedByMe }))
        .sort((a, b) => b.count - a.count);

      res.json({ liked, myReaction, likesCount: allRows.length, reactions });
    } catch (error) {
      console.error('Like reel error:', error);
      res.status(500).json({ error: 'Unable to react to reel.' });
    }
  });

  app.post('/api/reels/:id/view', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reelId = Number(req.params['id']);
      if (!Number.isInteger(reelId)) {
        res.status(400).json({ error: 'Invalid reel ID.' });
        return;
      }
      const [updated] = await db
        .update(reels)
        .set({ viewsCount: sql`${reels.viewsCount} + 1` })
        .where(eq(reels.id, reelId))
        .returning({ viewsCount: reels.viewsCount });
      res.json({ viewsCount: updated?.viewsCount ?? 0 });
    } catch (error) {
      console.error('Reel view error:', error);
      res.status(500).json({ error: 'Unable to record view.' });
    }
  });

  app.post('/api/reels/:id/share', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reelId = Number(req.params['id']);
      if (!Number.isInteger(reelId)) {
        res.status(400).json({ error: 'Invalid reel ID.' });
        return;
      }
      const [updated] = await db
        .update(reels)
        .set({ sharesCount: sql`${reels.sharesCount} + 1` })
        .where(eq(reels.id, reelId))
        .returning({ sharesCount: reels.sharesCount });
      res.json({ sharesCount: updated?.sharesCount ?? 0 });
    } catch (error) {
      console.error('Share reel error:', error);
      res.status(500).json({ error: 'Unable to record share.' });
    }
  });

  app.get('/api/reels/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reelId = Number(req.params['id']);
      if (!Number.isInteger(reelId)) {
        res.status(400).json({ error: 'Invalid reel ID.' });
        return;
      }
      const rows = await db
        .select({
          id: comments.id,
          body: comments.body,
          createdAt: comments.createdAt,
          author: users,
        })
        .from(comments)
        .innerJoin(users, eq(comments.userId, users.id))
        .where(eq(comments.reelId, reelId))
        .orderBy(desc(comments.createdAt))
        .limit(60);

      res.json({
        comments: rows.reverse().map((r) => ({
          id: r.id,
          body: r.body,
          createdAt: r.createdAt,
          author: sanitizeUser(r.author, false),
        })),
      });
    } catch (error) {
      console.error('Reel comments error:', error);
      res.status(500).json({ error: 'Unable to load comments.' });
    }
  });

  app.post('/api/reels/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reelId = Number(req.params['id']);
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      if (!Number.isInteger(reelId) || !body || body.length > 1000) {
        res.status(400).json({ error: 'Please write a comment (1–1,000 characters).' });
        return;
      }
      const [reel] = await db.select().from(reels).where(eq(reels.id, reelId)).limit(1);
      if (!reel || reel.isRemoved) {
        res.status(404).json({ error: 'Reel not found.' });
        return;
      }
      const [created] = await db
        .insert(comments)
        .values({ userId: req.authUser!.id, reelId, body })
        .returning();

      if (reel.authorId !== req.authUser!.id) {
        const notif = await createNotificationRow({
          userId: reel.authorId,
          type: 'comment',
          title: `${req.authUser!.displayName} commented on your Deep Reel`,
          body: body.slice(0, 90),
        });
        if (notif) {
          realtimeHub.sendToUser(reel.authorId, {
            type: 'notification:created',
            notification: notif,
          });
        }
      }

      res.status(201).json({
        comment: {
          id: created.id,
          body: created.body,
          createdAt: created.createdAt,
          author: sanitizeUser(req.authUser!, false),
        },
      });
    } catch (error) {
      console.error('Add reel comment error:', error);
      res.status(500).json({ error: 'Unable to add comment.' });
    }
  });

  app.delete('/api/reels/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reelId = Number(req.params['id']);
      if (!Number.isInteger(reelId)) {
        res.status(400).json({ error: 'Invalid reel ID.' });
        return;
      }
      const [reel] = await db.select().from(reels).where(eq(reels.id, reelId)).limit(1);
      if (!reel) {
        res.status(404).json({ error: 'Reel not found.' });
        return;
      }
      if (reel.authorId !== req.authUser!.id && req.authUser!.role !== 'admin') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      await db.delete(reels).where(eq(reels.id, reelId));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete reel error:', error);
      res.status(500).json({ error: 'Unable to delete reel.' });
    }
  });

  // =========================================================================
  // DISCOVER / EXPLORE & COMMUNITIES
  // =========================================================================
  app.get('/api/discover', requireAuth, async (req: AuthRequest, res) => {
    try {
      const meId = req.authUser!.id;
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
      const category = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
      const { blockedByMe, blockedMe } = await getBlockedSet(meId);

      const myFollows = await db
        .select({ followingId: follows.followingId, status: follows.status })
        .from(follows)
        .where(eq(follows.followerId, meId));
      const followMap = new Map(myFollows.map((f) => [f.followingId, f.status]));

      // Matching creators/users
      const matchingUsers = await db
        .select()
        .from(users)
        .where(
          and(
            ne(users.id, meId),
            eq(users.status, 'active'),
            ...(q
              ? [
                  or(
                    ilike(users.displayName, `%${q}%`),
                    ilike(users.username, `%${q}%`),
                    ilike(users.bio, `%${q}%`),
                  )!,
                ]
              : []),
          ),
        )
        .orderBy(desc(users.lastSeenAt))
        .limit(20);

      // Trending / filtered posts
      const postConds = [eq(posts.isRemoved, false)];
      if (category && category !== 'All') postConds.push(eq(posts.category, category));
      if (q) {
        const cleanTag = q.replace(/^#/, '');
        postConds.push(
          or(
            ilike(posts.caption, `%${q}%`),
            ilike(posts.hashtags, `%${cleanTag}%`),
            ilike(posts.category, `%${q}%`),
          )!,
        );
      }

      const rawPosts = await db
        .select({ post: posts, author: users })
        .from(posts)
        .innerJoin(users, eq(posts.authorId, users.id))
        .where(and(...postConds, eq(users.status, 'active')))
        .orderBy(desc(posts.createdAt))
        .limit(36);

      const visiblePosts = rawPosts.filter(({ author }) => {
        if (blockedByMe.has(author.id) || blockedMe.has(author.id)) return false;
        if (!author.isPrivate || author.id === meId) return true;
        return followMap.get(author.id) === 'accepted';
      });

      // Compute trending hashtags from recent posts & reels
      const tagFreq = new Map<string, number>();
      for (const { post } of visiblePosts) {
        for (const t of post.hashtags.split(',').filter(Boolean)) {
          tagFreq.set(t, (tagFreq.get(t) ?? 0) + 1);
        }
      }
      const recentReelTags = await db
        .select({ hashtags: reels.hashtags })
        .from(reels)
        .where(eq(reels.isRemoved, false))
        .orderBy(desc(reels.createdAt))
        .limit(50);
      for (const r of recentReelTags) {
        for (const t of r.hashtags.split(',').filter(Boolean)) {
          tagFreq.set(t, (tagFreq.get(t) ?? 0) + 1);
        }
      }
      const trendingHashtags = Array.from(tagFreq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([tag, count]) => ({ tag, count }));

      // Public communities
      const commConds = [eq(conversations.type, 'community')];
      if (category && category !== 'All') commConds.push(eq(conversations.category, category));
      if (q) {
        commConds.push(
          or(
            ilike(conversations.name, `%${q}%`),
            ilike(conversations.description, `%${q}%`),
          )!,
        );
      }
      const commRows = await db
        .select()
        .from(conversations)
        .where(and(...commConds))
        .orderBy(desc(conversations.updatedAt))
        .limit(24);

      const commIds = commRows.map((c) => c.id);
      const [commCounts, myMemberships] =
        commIds.length > 0
          ? await Promise.all([
              db
                .select({
                  conversationId: conversationMembers.conversationId,
                  count: sql<number>`count(*)::int`,
                })
                .from(conversationMembers)
                .where(inArray(conversationMembers.conversationId, commIds))
                .groupBy(conversationMembers.conversationId),
              db
                .select({ conversationId: conversationMembers.conversationId })
                .from(conversationMembers)
                .where(
                  and(
                    eq(conversationMembers.userId, meId),
                    inArray(conversationMembers.conversationId, commIds),
                  ),
                ),
            ])
          : [[], []];

      const commCountMap = new Map(commCounts.map((c) => [c.conversationId, c.count]));
      const joinedSet = new Set(myMemberships.map((m) => m.conversationId));

      res.json({
        users: matchingUsers
          .filter((u) => !blockedByMe.has(u.id) && !blockedMe.has(u.id))
          .map((u) => ({
            ...sanitizeUser(u, false),
            followStatus: followMap.get(u.id) ?? 'none',
          })),
        posts: visiblePosts.slice(0, 24).map(({ post, author }) => ({
          ...post,
          hashtagsList: post.hashtags ? post.hashtags.split(',').filter(Boolean) : [],
          author: sanitizeUser(author, false),
        })),
        trendingHashtags,
        communities: commRows.map((c) => ({
          id: c.id,
          name: c.name || 'Community',
          description: c.description,
          category: c.category,
          membersCount: commCountMap.get(c.id) ?? 0,
          isJoined: joinedSet.has(c.id),
          updatedAt: c.updatedAt,
        })),
      });
    } catch (error) {
      console.error('Discover error:', error);
      res.status(500).json({ error: 'Unable to load Discover results.' });
    }
  });

  const createCommunitySchema = z.object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).optional(),
    category: z.string().trim().min(2).max(40).optional(),
  });

  app.post('/api/communities', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createCommunitySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid community details.' });
        return;
      }

      const [conv] = await db
        .insert(conversations)
        .values({
          type: 'community',
          name: parsed.data.name,
          description: parsed.data.description ?? '',
          category: parsed.data.category ?? 'Technology',
          createdById: req.authUser!.id,
        })
        .returning();

      await db.insert(conversationMembers).values({
        conversationId: conv.id,
        userId: req.authUser!.id,
        role: 'owner',
      });

      const list = await listUserConversations(req.authUser!.id);
      res.status(201).json({ conversation: list.find((c) => c.id === conv.id) });
    } catch (error) {
      console.error('Create community error:', error);
      res.status(500).json({ error: 'Unable to create community.' });
    }
  });

  app.post('/api/communities/:id/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params['id']);
      if (!Number.isInteger(convId)) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const [conv] = await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.id, convId), eq(conversations.type, 'community')))
        .limit(1);
      if (!conv) {
        res.status(404).json({ error: 'Community not found.' });
        return;
      }

      await db
        .insert(conversationMembers)
        .values({ conversationId: convId, userId: req.authUser!.id, role: 'member' })
        .onConflictDoNothing();

      const memberIds = await getConversationMemberIds(convId);
      realtimeHub.sendToUsers(memberIds, {
        type: 'conversation:updated',
        conversationId: convId,
      });

      const list = await listUserConversations(req.authUser!.id);
      res.json({ conversation: list.find((c) => c.id === convId) });
    } catch (error) {
      console.error('Join community error:', error);
      res.status(500).json({ error: 'Unable to join community.' });
    }
  });

  // =========================================================================
  // VOICE & VIDEO CALLS HISTORY + LIFECYCLE
  // =========================================================================
  app.get('/api/calls', requireAuth, async (req: AuthRequest, res) => {
    try {
      const meId = req.authUser!.id;
      const myConvs = await db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(eq(conversationMembers.userId, meId));
      const myConvIds = myConvs.map((c) => c.conversationId);

      const rows = await db
        .select()
        .from(calls)
        .where(
          or(
            eq(calls.callerId, meId),
            eq(calls.calleeId, meId),
            ...(myConvIds.length > 0 ? [inArray(calls.conversationId, myConvIds)] : []),
          ),
        )
        .orderBy(desc(calls.startedAt))
        .limit(60);

      const userIds = Array.from(
        new Set(
          rows
            .flatMap((c) => [c.callerId, c.calleeId])
            .filter((id): id is number => typeof id === 'number'),
        ),
      );
      const userRows =
        userIds.length > 0
          ? await db.select().from(users).where(inArray(users.id, userIds))
          : [];
      const userMap = new Map(userRows.map((u) => [u.id, sanitizeUser(u, false)]));

      res.json({
        calls: rows.map((c) => ({
          ...c,
          caller: userMap.get(c.callerId) ?? null,
          callee: c.calleeId ? userMap.get(c.calleeId) ?? null : null,
        })),
      });
    } catch (error) {
      console.error('List calls error:', error);
      res.status(500).json({ error: 'Unable to load call history.' });
    }
  });

  const createCallSchema = z.object({
    calleeId: z.number().int().positive().optional(),
    conversationId: z.number().int().positive().optional(),
    callType: z.enum(['voice', 'video', 'group']).default('voice'),
  });

  app.post('/api/calls', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createCallSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid call parameters.' });
        return;
      }

      const { calleeId, conversationId, callType } = parsed.data;
      if (conversationId) {
        const mem = await isConversationMember(conversationId, req.authUser!.id);
        if (!mem) {
          res.status(403).json({ error: 'You are not a member of this channel.' });
          return;
        }
      }

      if (calleeId) {
        const { blockedByMe, blockedMe } = await getBlockedSet(req.authUser!.id);
        if (blockedByMe.has(calleeId) || blockedMe.has(calleeId)) {
          res.status(403).json({ error: 'Cannot call while a block is active.' });
          return;
        }
      }

      const [created] = await db
        .insert(calls)
        .values({
          callerId: req.authUser!.id,
          calleeId: calleeId ?? null,
          conversationId: conversationId ?? null,
          callType,
          status: 'ringing',
        })
        .returning();

      try {
        await db
          .insert(callParticipants)
          .values([
            { callId: created.id, userId: req.authUser!.id, role: 'caller' },
            ...(calleeId ? [{ callId: created.id, userId: calleeId, role: 'callee' }] : []),
          ])
          .onConflictDoNothing();
      } catch {
        // non-blocking participant tracking
      }

      if (calleeId) {
        const notif = await createNotificationRow({
          userId: calleeId,
          type: 'call',
          title: `Incoming ${callType} call`,
          body: `${req.authUser!.displayName} started a ${callType} call with you.`,
          conversationId: conversationId ?? null,
        });
        if (notif) {
          realtimeHub.sendToUser(calleeId, {
            type: 'notification:created',
            notification: notif,
          });
        }
      }

      res.status(201).json({ call: created });
    } catch (error) {
      console.error('Create call error:', error);
      res.status(500).json({ error: 'Unable to start call.' });
    }
  });

  const updateCallSchema = z.object({
    status: z.enum(['active', 'ended', 'missed', 'rejected']),
    durationSec: z.number().int().min(0).max(86400).optional(),
  });

  app.patch('/api/calls/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const callId = Number(req.params['id']);
      if (!Number.isInteger(callId)) {
        res.status(400).json({ error: 'Invalid call ID.' });
        return;
      }
      const parsed = updateCallSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid call status update.' });
        return;
      }

      const [existing] = await db.select().from(calls).where(eq(calls.id, callId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Call not found.' });
        return;
      }
      const isParticipant =
        existing.callerId === req.authUser!.id ||
        existing.calleeId === req.authUser!.id ||
        (existing.conversationId
          ? Boolean(await isConversationMember(existing.conversationId, req.authUser!.id))
          : false);
      if (!isParticipant) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const endedNow =
        parsed.data.status === 'ended' ||
        parsed.data.status === 'missed' ||
        parsed.data.status === 'rejected'
          ? new Date()
          : null;

      const [updated] = await db
        .update(calls)
        .set({
          status: parsed.data.status,
          durationSec: parsed.data.durationSec ?? existing.durationSec,
          endedAt: endedNow ?? existing.endedAt,
        })
        .where(eq(calls.id, callId))
        .returning();

      if (endedNow) {
        try {
          await db
            .update(callParticipants)
            .set({ leftAt: endedNow })
            .where(eq(callParticipants.callId, callId));
        } catch {
          // non-blocking
        }
      } else if (parsed.data.status === 'active') {
        try {
          await db
            .insert(callParticipants)
            .values({ callId, userId: req.authUser!.id, role: 'participant' })
            .onConflictDoNothing();
        } catch {
          // non-blocking
        }
      }

      if (parsed.data.status === 'missed' && existing.calleeId && existing.calleeId !== req.authUser!.id) {
        const notif = await createNotificationRow({
          userId: existing.calleeId,
          type: 'missed_call',
          title: `Missed ${existing.callType} call`,
          body: `You missed a ${existing.callType} call from ${req.authUser!.displayName}.`,
          conversationId: existing.conversationId ?? null,
        });
        if (notif) {
          realtimeHub.sendToUser(existing.calleeId, {
            type: 'notification:created',
            notification: notif,
          });
        }
      }

      res.json({ call: updated });
    } catch (error) {
      console.error('Update call error:', error);
      res.status(500).json({ error: 'Unable to update call record.' });
    }
  });

  // =========================================================================
  // ADMIN CONTENT MODERATION & PLATFORM CONFIGURATION
  // =========================================================================
  app.get('/api/admin/content', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const [postRows, reelRows] = await Promise.all([
        db
          .select({ post: posts, author: users })
          .from(posts)
          .innerJoin(users, eq(posts.authorId, users.id))
          .orderBy(desc(posts.createdAt))
          .limit(60),
        db
          .select({ reel: reels, author: users })
          .from(reels)
          .innerJoin(users, eq(reels.authorId, users.id))
          .orderBy(desc(reels.createdAt))
          .limit(60),
      ]);

      res.json({
        posts: postRows.map(({ post, author }) => ({
          ...post,
          author: sanitizeUser(author, false),
        })),
        reels: reelRows.map(({ reel, author }) => ({
          ...reel,
          author: sanitizeUser(author, false),
        })),
      });
    } catch (error) {
      console.error('Admin content error:', error);
      res.status(500).json({ error: 'Unable to load content moderation queue.' });
    }
  });

  app.patch('/api/admin/posts/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params['id']);
      if (!Number.isInteger(postId) || typeof req.body?.isRemoved !== 'boolean') {
        res.status(400).json({ error: 'Invalid moderation update.' });
        return;
      }
      const [updated] = await db
        .update(posts)
        .set({ isRemoved: req.body.isRemoved, updatedAt: new Date() })
        .where(eq(posts.id, postId))
        .returning();
      await recordAdminAuditLog({
        adminUserId: req.authUser!.id,
        action: req.body.isRemoved ? 'post.remove' : 'post.restore',
        targetType: 'post',
        targetId: postId,
        details: `Post #${postId} marked ${req.body.isRemoved ? 'removed' : 'restored'}`,
        ipHint: String(req.ip || ''),
      });
      res.json({ post: updated });
    } catch (error) {
      console.error('Admin moderate post error:', error);
      res.status(500).json({ error: 'Unable to moderate post.' });
    }
  });

  app.patch('/api/admin/reels/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const reelId = Number(req.params['id']);
      if (!Number.isInteger(reelId) || typeof req.body?.isRemoved !== 'boolean') {
        res.status(400).json({ error: 'Invalid moderation update.' });
        return;
      }
      const [updated] = await db
        .update(reels)
        .set({ isRemoved: req.body.isRemoved })
        .where(eq(reels.id, reelId))
        .returning();
      await recordAdminAuditLog({
        adminUserId: req.authUser!.id,
        action: req.body.isRemoved ? 'reel.remove' : 'reel.restore',
        targetType: 'reel',
        targetId: reelId,
        details: `Reel #${reelId} marked ${req.body.isRemoved ? 'removed' : 'restored'}`,
        ipHint: String(req.ip || ''),
      });
      res.json({ reel: updated });
    } catch (error) {
      console.error('Admin moderate reel error:', error);
      res.status(500).json({ error: 'Unable to moderate reel.' });
    }
  });

  app.get('/api/admin/settings', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const rows = await db.select().from(platformSettings);
      const map: Record<string, string> = {
        brand_name: 'Deep Connect',
        brand_tagline: 'One App. Every Connection.',
        maintenance_mode: 'false',
        support_email: 'deepgroupshq@gmail.com',
        support_url: 'https://deepconnect.app/support',
        terms_url: 'https://deepconnect.app/terms',
        privacy_url: 'https://deepconnect.app/privacy',
        allow_public_registration: 'true',
        stories_ttl_hours: '24',
        max_media_upload_mb: '30',
        enable_deep_reels: 'true',
        enable_webrtc_calls: 'true',
        enable_channels: 'true',
        enable_communities: 'true',
        platform_announcement: '',
      };
      for (const r of rows) {
        map[r.key] = r.value;
      }
      res.json({ settings: map });
    } catch (error) {
      console.error('Admin get settings error:', error);
      res.status(500).json({ error: 'Unable to load platform configuration.' });
    }
  });

  app.put('/api/admin/settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const body = req.body?.settings;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Settings object required.' });
        return;
      }
      const allowedKeys = new Set([
        'brand_name',
        'brand_tagline',
        'maintenance_mode',
        'support_email',
        'support_url',
        'terms_url',
        'privacy_url',
        'allow_public_registration',
        'stories_ttl_hours',
        'max_media_upload_mb',
        'enable_deep_reels',
        'enable_webrtc_calls',
        'enable_channels',
        'enable_communities',
        'platform_announcement',
      ]);

      const updatedKeys: string[] = [];
      for (const [key, rawVal] of Object.entries(body as Record<string, unknown>)) {
        if (!allowedKeys.has(key)) continue;
        const val = String(rawVal ?? '').slice(0, 300);
        updatedKeys.push(key);
        await db
          .insert(platformSettings)
          .values({ key, value: val, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: platformSettings.key,
            set: { value: val, updatedAt: new Date() },
          });
      }
      await recordAdminAuditLog({
        adminUserId: req.authUser!.id,
        action: 'settings.update',
        targetType: 'platform_settings',
        targetId: 'global',
        details: `Updated keys: ${updatedKeys.join(', ')}`,
        ipHint: String(req.ip || ''),
      });
      res.json({ ok: true, message: 'Platform configuration saved.' });
    } catch (error) {
      console.error('Admin save settings error:', error);
      res.status(500).json({ error: 'Unable to save platform configuration.' });
    }
  });
}
