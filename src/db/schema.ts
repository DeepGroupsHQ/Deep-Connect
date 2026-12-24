import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull(),
  username: text('username').notNull().unique(),
  bio: text('bio').notNull().default(''),
  website: text('website').notNull().default(''),
  locationLabel: text('location_label').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  role: text('role').notNull().default('user'), // 'user' | 'admin'
  status: text('status').notNull().default('active'), // 'active' | 'suspended'
  emailVerified: boolean('email_verified').notNull().default(false),
  presenceStatus: text('presence_status').notNull().default('offline'), // 'online' | 'away' | 'busy' | 'offline'
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
  isPrivate: boolean('is_private').notNull().default(false),
  storyPrivacy: text('story_privacy').notNull().default('everyone'), // 'everyone' | 'followers'
  showOnlineStatus: boolean('show_online_status').notNull().default(true),
  showReadReceipts: boolean('show_read_receipts').notNull().default(true),
  showTypingIndicator: boolean('show_typing_indicator').notNull().default(true),
  allowDirectMessages: text('allow_direct_messages').notNull().default('everyone'), // 'everyone' | 'contacts'
  notifyMessages: boolean('notify_messages').notNull().default(true),
  notifyGroups: boolean('notify_groups').notNull().default(true),
  notifyMentions: boolean('notify_mentions').notNull().default(true),
  language: text('language').notNull().default('en'),
  themePreference: text('theme_preference').notNull().default('light'), // 'light' | 'dark'
  e2eePublicKey: text('e2ee_public_key'),
  e2eeKeyFingerprint: text('e2ee_key_fingerprint'),
  e2eeKeyUpdatedAt: timestamp('e2ee_key_updated_at'),
  e2eeEncryptedBackup: text('e2ee_encrypted_backup'),
  phoneNumber: text('phone_number').notNull().default(''),
  phoneVisibility: text('phone_visibility').notNull().default('contacts'), // 'everyone' | 'contacts' | 'nobody'
  profilePhotoVisibility: text('profile_photo_visibility').notNull().default('everyone'), // 'everyone' | 'contacts' | 'nobody'
  groupAddPrivacy: text('group_add_privacy').notNull().default('everyone'), // 'everyone' | 'contacts' | 'nobody'
  twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
  twoFactorPinHash: text('two_factor_pin_hash'),
  notificationSound: text('notification_sound').notNull().default('chime'), // 'chime' | 'pulse' | 'crystal' | 'pop' | 'silent'
  chatWallpaper: text('chat_wallpaper').notNull().default('default'),
  isVerifiedBadge: boolean('is_verified_badge').notNull().default(false),
  interests: text('interests').notNull().default('Technology,AI,Communication'),
  preferredTranslateLanguage: text('preferred_translate_language').notNull().default('en'),
  autoTranslateChats: boolean('auto_translate_chats').notNull().default(false),
  textScale: text('text_scale').notNull().default('normal'), // 'small' | 'normal' | 'large' | 'xlarge'
  highContrast: boolean('high_contrast').notNull().default(false),
  reducedMotion: boolean('reduced_motion').notNull().default(false),
  liveCaptionsEnabled: boolean('live_captions_enabled').notNull().default(false),
  voiceNavEnabled: boolean('voice_nav_enabled').notNull().default(false),
  ttsEngine: text('tts_engine').notNull().default('browser'), // 'browser' | 'gemini'
  spamShieldEnabled: boolean('spam_shield_enabled').notNull().default(true),
  dateOfBirth: text('date_of_birth').notNull().default(''),
  profileSetupCompleted: boolean('profile_setup_completed').notNull().default(false),
  aiFeaturesOptIn: text('ai_features_opt_in')
    .notNull()
    .default('{"translate":true,"transcribe":true,"tts":false,"captions":true,"memorySearch":true,"spamCheck":true}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const authTokens = pgTable('auth_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull(),
  purpose: text('purpose').notNull(), // 'verify_email' | 'reset_password'
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// =========================================================================
// SOCIAL GRAPH, FEED POSTS, STORIES & DEEP REELS
// =========================================================================

export const follows = pgTable(
  'follows',
  {
    id: serial('id').primaryKey(),
    followerId: integer('follower_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    followingId: integer('following_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('accepted'), // 'accepted' | 'pending'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('follows_follower_following_idx').on(
      table.followerId,
      table.followingId,
    ),
  ],
);

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  caption: text('caption').notNull().default(''),
  mediaUrl: text('media_url'),
  mediaType: text('media_type').notNull().default('text'), // 'text' | 'image' | 'video'
  category: text('category').notNull().default('General'),
  hashtags: text('hashtags').notNull().default(''),
  locationLabel: text('location_label').notNull().default(''),
  sharesCount: integer('shares_count').notNull().default(0),
  isRemoved: boolean('is_removed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const reels = pgTable('reels', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  videoUrl: text('video_url').notNull(),
  caption: text('caption').notNull().default(''),
  hashtags: text('hashtags').notNull().default(''),
  category: text('category').notNull().default('Creators'),
  viewsCount: integer('views_count').notNull().default(0),
  sharesCount: integer('shares_count').notNull().default(0),
  isRemoved: boolean('is_removed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const likes = pgTable('likes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
  reelId: integer('reel_id').references(() => reels.id, { onDelete: 'cascade' }),
  emoji: text('emoji').notNull().default('❤️'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const comments = pgTable('comments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
  reelId: integer('reel_id').references(() => reels.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedPosts = pgTable(
  'saved_posts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('saved_posts_user_post_idx').on(table.userId, table.postId),
  ],
);

export const stories = pgTable('stories', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  mediaUrl: text('media_url'),
  mediaType: text('media_type').notNull().default('image'), // 'image' | 'video' | 'text'
  caption: text('caption').notNull().default(''),
  backgroundStyle: text('background_style').notNull().default('navy'),
  privacy: text('privacy').notNull().default('everyone'), // 'everyone' | 'followers'
  highlightTitle: text('highlight_title'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const storyViews = pgTable(
  'story_views',
  {
    id: serial('id').primaryKey(),
    storyId: integer('story_id')
      .references(() => stories.id, { onDelete: 'cascade' })
      .notNull(),
    viewerId: integer('viewer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reaction: text('reaction'),
    viewedAt: timestamp('viewed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('story_views_story_viewer_idx').on(
      table.storyId,
      table.viewerId,
    ),
  ],
);

// =========================================================================
// MESSAGING, GROUPS, COMMUNITIES, E2EE KEYS & WEBRTC CALLS
// =========================================================================

export const conversations = pgTable('conversations', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(), // 'direct' | 'group' | 'community'
  name: text('name'),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('General'),
  avatarUrl: text('avatar_url').notNull().default(''),
  directKey: text('direct_key').unique(),
  e2eeKeyVersion: integer('e2ee_key_version').notNull().default(1),
  disappearingTtlSec: integer('disappearing_ttl_sec'),
  pinnedMessageId: integer('pinned_message_id'),
  wallpaper: text('wallpaper').notNull().default(''),
  createdById: integer('created_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const conversationMemberKeys = pgTable(
  'conversation_member_keys',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    keyVersion: integer('key_version').notNull().default(1),
    wrappedKey: text('wrapped_key').notNull(),
    wrappedByUserId: integer('wrapped_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('conv_member_keys_conv_user_ver_idx').on(
      table.conversationId,
      table.userId,
      table.keyVersion,
    ),
  ],
);

export const conversationMembers = pgTable(
  'conversation_members',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'), // 'owner' | 'admin' | 'member'
    lastReadMessageId: integer('last_read_message_id'),
    lastReadAt: timestamp('last_read_at'),
    isArchived: boolean('is_archived').notNull().default(false),
    isMuted: boolean('is_muted').notNull().default(false),
    isPinned: boolean('is_pinned').notNull().default(false),
    isLocked: boolean('is_locked').notNull().default(false),
    lockPinHash: text('lock_pin_hash'),
    draftText: text('draft_text').notNull().default(''),
    customSound: text('custom_sound').notNull().default(''),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('conversation_members_conv_user_idx').on(
      table.conversationId,
      table.userId,
    ),
  ],
);

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id')
    .references(() => conversations.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  body: text('body').notNull().default(''),
  messageType: text('message_type').notNull().default('text'), // 'text' | 'image' | 'video' | 'audio' | 'document' | 'location'
  isEncrypted: boolean('is_encrypted').notNull().default(false),
  ciphertext: text('ciphertext'),
  iv: text('iv'),
  encryptionAlgorithm: text('encryption_algorithm'),
  keyVersion: integer('key_version'),
  replyToMessageId: integer('reply_to_message_id'),
  forwardedFromId: integer('forwarded_from_id'),
  editedAt: timestamp('edited_at'),
  deletedAt: timestamp('deleted_at'),
  locationLat: text('location_lat'),
  locationLng: text('location_lng'),
  locationLabel: text('location_label'),
  isLiveLocation: boolean('is_live_location').notNull().default(false),
  liveLocationExpiresAt: timestamp('live_location_expires_at'),
  liveLocationStopped: boolean('live_location_stopped').notNull().default(false),
  attachmentUrl: text('attachment_url'),
  attachmentName: text('attachment_name'),
  attachmentMime: text('attachment_mime'),
  attachmentSize: integer('attachment_size'),
  attachmentEncrypted: boolean('attachment_encrypted').notNull().default(false),
  attachmentIv: text('attachment_iv'),
  contactCardJson: text('contact_card_json'),
  richCardJson: text('rich_card_json'),
  pollId: integer('poll_id'),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const calls = pgTable('calls', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id').references(() => conversations.id, {
    onDelete: 'set null',
  }),
  callerId: integer('caller_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  calleeId: integer('callee_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  callType: text('call_type').notNull().default('voice'), // 'voice' | 'video' | 'group'
  status: text('status').notNull().default('ringing'), // 'ringing' | 'active' | 'ended' | 'missed' | 'rejected'
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
  durationSec: integer('duration_sec').notNull().default(0),
});

export const callParticipants = pgTable(
  'call_participants',
  {
    id: serial('id').primaryKey(),
    callId: integer('call_id')
      .references(() => calls.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('participant'), // 'caller' | 'callee' | 'participant'
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
    leftAt: timestamp('left_at'),
  },
  (table) => [
    uniqueIndex('call_participants_call_user_idx').on(table.callId, table.userId),
  ],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'message' | 'group_invite' | 'like' | 'comment' | 'follow' | 'mention' | 'story_reaction' | 'call' | 'security'
  title: text('title').notNull(),
  body: text('body').notNull(),
  conversationId: integer('conversation_id').references(() => conversations.id, {
    onDelete: 'cascade',
  }),
  relatedPostId: integer('related_post_id').references(() => posts.id, {
    onDelete: 'cascade',
  }),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const blockedUsers = pgTable(
  'blocked_users',
  {
    id: serial('id').primaryKey(),
    blockerId: integer('blocker_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    blockedId: integer('blocked_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('blocked_users_pair_idx').on(table.blockerId, table.blockedId),
  ],
);

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reportedUserId: integer('reported_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  conversationId: integer('conversation_id').references(() => conversations.id, {
    onDelete: 'set null',
  }),
  postId: integer('post_id').references(() => posts.id, { onDelete: 'set null' }),
  reelId: integer('reel_id').references(() => reels.id, { onDelete: 'set null' }),
  commentId: integer('comment_id'),
  communityId: integer('community_id'),
  channelId: integer('channel_id'),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('open'), // 'open' | 'reviewing' | 'resolved' | 'dismissed'
  resolutionNotes: text('resolution_notes').notNull().default(''),
  reviewedById: integer('reviewed_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const contactInquiries = pgTable('contact_inquiries', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('general'),
  status: text('status').notNull().default('new'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// =========================================================================
// DEEP CONNECT AI STUDIO CHAT HISTORY
// =========================================================================

export const aiChatSessions = pgTable('ai_chat_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull().default('New Conversation'),
  model: text('model').notNull().default('gemini-4-hydrogen'),
  languageMode: text('language_mode').notNull().default('auto'), // 'auto' | 'en' | 'te'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiChatMessages = pgTable('ai_chat_messages', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id')
    .references(() => aiChatSessions.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // 'user' | 'model'
  text: text('text').notNull().default(''),
  model: text('model'),
  placesJson: text('places_json'),
  routeJson: text('route_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// =========================================================================
// WHATSAPP-STYLE REACTIONS, STARRED MESSAGES, POLLS, CHANNELS & COMMUNITIES
// =========================================================================

export const messageReactions = pgTable(
  'message_reactions',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    emoji: text('emoji').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('message_reactions_msg_user_idx').on(table.messageId, table.userId),
  ],
);

export const starredMessages = pgTable(
  'starred_messages',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('starred_messages_user_msg_idx').on(table.userId, table.messageId),
  ],
);

export const polls = pgTable('polls', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id')
    .references(() => conversations.id, { onDelete: 'cascade' })
    .notNull(),
  creatorId: integer('creator_id')
    .references(() => users.id, { onDelete: 'set null' }),
  question: text('question').notNull(),
  allowMultiple: boolean('allow_multiple').notNull().default(false),
  isClosed: boolean('is_closed').notNull().default(false),
  closedAt: timestamp('closed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pollOptions = pgTable('poll_options', {
  id: serial('id').primaryKey(),
  pollId: integer('poll_id')
    .references(() => polls.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const pollVotes = pgTable(
  'poll_votes',
  {
    id: serial('id').primaryKey(),
    pollId: integer('poll_id')
      .references(() => polls.id, { onDelete: 'cascade' })
      .notNull(),
    optionId: integer('option_id')
      .references(() => pollOptions.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('poll_votes_option_user_idx').on(table.optionId, table.userId),
  ],
);

export const channels = pgTable('channels', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  handle: text('handle').notNull().unique(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Technology'),
  avatarUrl: text('avatar_url').notNull().default(''),
  isPrivate: boolean('is_private').notNull().default(false),
  allowComments: boolean('allow_comments').notNull().default(true),
  inviteCode: text('invite_code').notNull().default(''),
  isVerified: boolean('is_verified').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const channelMembers = pgTable(
  'channel_members',
  {
    id: serial('id').primaryKey(),
    channelId: integer('channel_id')
      .references(() => channels.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('follower'), // 'owner' | 'admin' | 'follower'
    isMuted: boolean('is_muted').notNull().default(false),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('channel_members_chan_user_idx').on(table.channelId, table.userId),
  ],
);

export const channelPosts = pgTable('channel_posts', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id')
    .references(() => channels.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'set null' }),
  body: text('body').notNull().default(''),
  mediaUrl: text('media_url'),
  mediaType: text('media_type').notNull().default('text'), // 'text' | 'image' | 'video' | 'audio' | 'document'
  attachmentName: text('attachment_name'),
  attachmentMime: text('attachment_mime'),
  viewsCount: integer('views_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const channelPostReactions = pgTable(
  'channel_post_reactions',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => channelPosts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    emoji: text('emoji').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('channel_post_reactions_post_user_idx').on(table.postId, table.userId),
  ],
);

export const channelPostComments = pgTable('channel_post_comments', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => channelPosts.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const channelPolls = pgTable('channel_polls', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id')
    .references(() => channels.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'set null' }),
  question: text('question').notNull(),
  allowMultiple: boolean('allow_multiple').notNull().default(false),
  isClosed: boolean('is_closed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const channelPollOptions = pgTable('channel_poll_options', {
  id: serial('id').primaryKey(),
  pollId: integer('poll_id')
    .references(() => channelPolls.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  position: integer('position').notNull().default(0),
});

export const channelPollVotes = pgTable(
  'channel_poll_votes',
  {
    id: serial('id').primaryKey(),
    pollId: integer('poll_id')
      .references(() => channelPolls.id, { onDelete: 'cascade' })
      .notNull(),
    optionId: integer('option_id')
      .references(() => channelPollOptions.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('channel_poll_votes_option_user_idx').on(table.optionId, table.userId),
  ],
);

export const communities = pgTable('communities', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Technology'),
  avatarUrl: text('avatar_url').notNull().default(''),
  coverImageUrl: text('cover_image_url').notNull().default(''),
  rulesText: text('rules_text').notNull().default(''),
  inviteCode: text('invite_code').notNull().unique(),
  circleType: text('circle_type').notNull().default('private'), // 'private' | 'family' | 'friends' | 'professional'
  isPrivate: boolean('is_private').notNull().default(false),
  requireApproval: boolean('require_approval').notNull().default(false),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const communityMembers = pgTable(
  'community_members',
  {
    id: serial('id').primaryKey(),
    communityId: integer('community_id')
      .references(() => communities.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'), // 'owner' | 'admin' | 'member'
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('community_members_comm_user_idx').on(table.communityId, table.userId),
  ],
);

export const communityGroups = pgTable(
  'community_groups',
  {
    id: serial('id').primaryKey(),
    communityId: integer('community_id')
      .references(() => communities.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    addedById: integer('added_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('community_groups_comm_conv_idx').on(table.communityId, table.conversationId),
  ],
);

export const communityAnnouncements = pgTable('community_announcements', {
  id: serial('id').primaryKey(),
  communityId: integer('community_id')
    .references(() => communities.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  isPinned: boolean('is_pinned').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  deviceLabel: text('device_label').notNull().default('Web Browser'),
  browserName: text('browser_name').notNull().default('Browser'),
  osName: text('os_name').notNull().default('Desktop'),
  isQrLinked: boolean('is_qr_linked').notNull().default(false),
  userAgent: text('user_agent').notNull().default(''),
  ipHint: text('ip_hint').notNull().default(''),
  lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const qrLinkSessions = pgTable('qr_link_sessions', {
  id: serial('id').primaryKey(),
  qrTokenHash: text('qr_token_hash').notNull().unique(),
  pollSecretHash: text('poll_secret_hash').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'scanned' | 'approved' | 'consumed' | 'rejected' | 'expired'
  deviceLabel: text('device_label').notNull().default('Deep Connect Web'),
  browserName: text('browser_name').notNull().default('Web Browser'),
  osName: text('os_name').notNull().default('Desktop'),
  userAgent: text('user_agent').notNull().default(''),
  ipHint: text('ip_hint').notNull().default(''),
  scannedByUserId: integer('scanned_by_user_id').references(() => users.id, {
    onDelete: 'cascade',
  }),
  approvedUserId: integer('approved_user_id').references(() => users.id, {
    onDelete: 'cascade',
  }),
  linkedSessionId: integer('linked_session_id').references(() => userSessions.id, {
    onDelete: 'set null',
  }),
  expiresAt: timestamp('expires_at').notNull(),
  consumedAt: timestamp('consumed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const scheduledMessages = pgTable('scheduled_messages', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id')
    .references(() => conversations.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull().default(''),
  richCardJson: text('rich_card_json'),
  isReminder: boolean('is_reminder').notNull().default(false),
  scheduledFor: timestamp('scheduled_for').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'sent' | 'cancelled'
  sentAt: timestamp('sent_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// =========================================================================
// DEEP ECOSYSTEM: MEMORY, LIVE ROOMS, CIRCLE APPROVALS, DEEP ID, AI QUOTA & SPAM
// =========================================================================

export const memoryItems = pgTable('memory_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  itemType: text('item_type').notNull().default('note'), // 'note' | 'message' | 'file' | 'decision'
  title: text('title').notNull(),
  content: text('content').notNull().default(''),
  folder: text('folder').notNull().default('General'),
  tags: text('tags').notNull().default(''),
  sourceConversationId: integer('source_conversation_id').references(() => conversations.id, {
    onDelete: 'set null',
  }),
  sourceMessageId: integer('source_message_id').references(() => messages.id, {
    onDelete: 'set null',
  }),
  attachmentUrl: text('attachment_url'),
  attachmentName: text('attachment_name'),
  attachmentMime: text('attachment_mime'),
  isPinned: boolean('is_pinned').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const liveRooms = pgTable('live_rooms', {
  id: serial('id').primaryKey(),
  hostId: integer('host_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  communityId: integer('community_id').references(() => communities.id, {
    onDelete: 'set null',
  }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  roomType: text('room_type').notNull().default('audio'), // 'audio' | 'video'
  category: text('category').notNull().default('General'),
  status: text('status').notNull().default('live'), // 'scheduled' | 'live' | 'ended'
  captionsEnabled: boolean('captions_enabled').notNull().default(true),
  isPrivate: boolean('is_private').notNull().default(false),
  scheduledAt: timestamp('scheduled_at'),
  startedAt: timestamp('started_at'),
  endedAt: timestamp('ended_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const liveRoomParticipants = pgTable(
  'live_room_participants',
  {
    id: serial('id').primaryKey(),
    roomId: integer('room_id')
      .references(() => liveRooms.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('listener'), // 'host' | 'speaker' | 'listener'
    rsvpStatus: text('rsvp_status').notNull().default('joined'), // 'going' | 'joined' | 'left'
    handRaised: boolean('hand_raised').notNull().default(false),
    isMuted: boolean('is_muted').notNull().default(true),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('live_room_participants_room_user_idx').on(table.roomId, table.userId),
  ],
);

export const communityJoinRequests = pgTable(
  'community_join_requests',
  {
    id: serial('id').primaryKey(),
    communityId: integer('community_id')
      .references(() => communities.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    note: text('note').notNull().default(''),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    reviewedById: integer('reviewed_by_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('community_join_requests_comm_user_idx').on(table.communityId, table.userId),
  ],
);

export const verificationRequests = pgTable('verification_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull().default('creator'), // 'creator' | 'organization' | 'public_figure' | 'community_leader'
  fullName: text('full_name').notNull(),
  proofUrl: text('proof_url').notNull().default(''),
  statement: text('statement').notNull().default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  reviewerNotes: text('reviewer_notes').notNull().default(''),
  reviewedById: integer('reviewed_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiUsageLogs = pgTable('ai_usage_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  feature: text('feature').notNull(), // 'ai_chat' | 'translate' | 'transcribe' | 'tts' | 'creator_caption' | 'memory_search' | 'messaging_assist' | 'spam_check'
  model: text('model').notNull(),
  quotaUnits: integer('quota_units').notNull().default(1),
  inputChars: integer('input_chars').notNull().default(0),
  outputChars: integer('output_chars').notNull().default(0),
  estimatedMicroUsd: integer('estimated_micro_usd').notNull().default(100), // 100 = $0.0001
  status: text('status').notNull().default('ok'), // 'ok' | 'blocked_quota' | 'blocked_disabled' | 'error'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const spamEvents = pgTable('spam_events', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull(), // 'message' | 'post' | 'comment' | 'manual_check'
  snippet: text('snippet').notNull().default(''),
  riskLevel: text('risk_level').notNull().default('low'), // 'low' | 'medium' | 'high'
  reasons: text('reasons').notNull().default(''),
  actionTaken: text('action_taken').notNull().default('logged'), // 'allowed' | 'flagged' | 'blocked' | 'logged'
  usedAi: boolean('used_ai').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  adminUserId: integer('admin_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull().default(''),
  details: text('details').notNull().default(''),
  ipHint: text('ip_hint').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(conversationMembers),
  messages: many(messages),
  notifications: many(notifications),
  posts: many(posts),
  stories: many(stories),
  reels: many(reels),
  aiChatSessions: many(aiChatSessions),
}));

export const conversationsRelations = relations(conversations, ({ many }) => ({
  members: many(conversationMembers),
  messages: many(messages),
}));

export const conversationMembersRelations = relations(
  conversationMembers,
  ({ one }) => ({
    conversation: one(conversations, {
      fields: [conversationMembers.conversationId],
      references: [conversations.id],
    }),
    user: one(users, {
      fields: [conversationMembers.userId],
      references: [users.id],
    }),
  }),
);

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  sender: one(users, {
    fields: [messages.senderId],
    references: [users.id],
  }),
}));
