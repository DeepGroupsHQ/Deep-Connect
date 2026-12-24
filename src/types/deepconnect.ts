export type PublicRoute =
  | 'landing'
  | 'login'
  | 'signup'
  | 'forgot-password'
  | 'web-link'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'support';

export type WorkspaceTab =
  | 'feed'
  | 'updates'
  | 'channels'
  | 'communities'
  | 'reels'
  | 'discover'
  | 'messages'
  | 'calls'
  | 'ai-studio'
  | 'maps'
  | 'spatial-lab'
  | 'memory'
  | 'live'
  | 'creator'
  | 'deep-id'
  | 'contacts'
  | 'notifications'
  | 'profile'
  | 'security'
  | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  username: string;
  bio: string;
  website?: string;
  locationLabel?: string;
  avatarUrl: string;
  role: 'user' | 'admin' | string;
  status: 'active' | 'suspended' | string;
  emailVerified: boolean;
  isPrivate?: boolean;
  storyPrivacy?: 'everyone' | 'followers' | string;
  presenceStatus: 'online' | 'away' | 'busy' | 'offline' | string;
  lastSeenAt: string | null;
  showOnlineStatus: boolean;
  showReadReceipts: boolean;
  showTypingIndicator?: boolean;
  allowDirectMessages: 'everyone' | 'contacts' | string;
  notifyMessages: boolean;
  notifyGroups: boolean;
  notifyMentions: boolean;
  language?: string;
  themePreference?: 'light' | 'dark' | string;
  hasPassword?: boolean;
  e2eePublicKey?: string | null;
  e2eeKeyFingerprint?: string | null;
  hasE2eeBackup?: boolean;
  phoneNumber?: string;
  phoneVisibility?: 'everyone' | 'contacts' | 'nobody' | string;
  profilePhotoVisibility?: 'everyone' | 'contacts' | 'nobody' | string;
  groupAddPrivacy?: 'everyone' | 'contacts' | 'nobody' | string;
  twoFactorEnabled?: boolean;
  notificationSound?: string;
  chatWallpaper?: string;
  isVerifiedBadge?: boolean;
  deepIdVerified?: boolean;
  verificationStatus?: string;
  interests?: string;
  preferredTranslateLanguage?: string;
  autoTranslateChats?: boolean;
  textScale?: 'small' | 'normal' | 'large' | 'xlarge' | string;
  highContrast?: boolean;
  reducedMotion?: boolean;
  liveCaptionsEnabled?: boolean;
  voiceNavEnabled?: boolean;
  ttsEngine?: 'browser' | 'gemini' | string;
  spamShieldEnabled?: boolean;
  dateOfBirth?: string;
  profileSetupCompleted?: boolean;
  aiFeaturesOptIn?: string;
  createdAt: string;
}

export interface DirectoryUser {
  id: number;
  uid: string;
  displayName: string;
  username: string;
  bio: string;
  website?: string;
  locationLabel?: string;
  avatarUrl: string;
  role: string;
  status: string;
  isPrivate?: boolean;
  isVerifiedBadge?: boolean;
  interests?: string;
  storyPrivacy?: string;
  presenceStatus: string;
  lastSeenAt: string | null;
  showOnlineStatus: boolean;
  e2eePublicKey?: string | null;
  e2eeKeyFingerprint?: string | null;
  isBlocked?: boolean;
  followersCount?: number;
  followStatus?: 'none' | 'pending' | 'accepted' | 'self' | string;
  phoneNumber?: string | null;
  createdAt?: string;
}

export interface ContentReactionSummary {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface PostItem {
  id: number;
  authorId: number;
  caption: string;
  mediaUrl: string | null;
  mediaType: 'text' | 'image' | 'video' | string;
  category: string;
  hashtags: string;
  hashtagsList: string[];
  locationLabel: string;
  sharesCount: number;
  isRemoved: boolean;
  createdAt: string;
  author: DirectoryUser;
  likesCount: number;
  commentsCount: number;
  isLiked: boolean;
  myReaction?: string | null;
  reactions?: ContentReactionSummary[];
  isSaved: boolean;
  followStatus: 'none' | 'pending' | 'accepted' | 'self' | string;
}

export interface CommentItem {
  id: number;
  body: string;
  createdAt: string;
  author: DirectoryUser;
}

export interface StoryItem {
  id: number;
  authorId: number;
  mediaUrl: string | null;
  mediaType: 'image' | 'video' | 'text' | string;
  caption: string;
  backgroundStyle: string;
  privacy: 'everyone' | 'followers' | string;
  highlightTitle: string | null;
  expiresAt: string;
  createdAt: string;
  viewsCount?: number;
  viewedByMe?: boolean;
  myReaction?: string | null;
}

export interface StoryGroup {
  author: DirectoryUser;
  hasUnseen: boolean;
  stories: StoryItem[];
}

export interface StoryViewerItem {
  viewedAt: string;
  reaction: string | null;
  viewer: DirectoryUser;
}

export interface ReelItem {
  id: number;
  authorId: number;
  videoUrl: string;
  caption: string;
  hashtags: string;
  hashtagsList: string[];
  category: string;
  viewsCount: number;
  sharesCount: number;
  isRemoved: boolean;
  createdAt: string;
  author: DirectoryUser;
  likesCount: number;
  commentsCount: number;
  isLiked: boolean;
  myReaction?: string | null;
  reactions?: ContentReactionSummary[];
  isFollowingAuthor: boolean;
}

export interface SpotifyMusicItem {
  id: string;
  kind: 'track' | 'playlist' | 'album' | 'episode';
  title: string;
  artist: string;
  category: string;
  spotifyId?: string;
  spotifyUrl: string;
  embedUrl?: string;
  artworkUrl?: string;
  previewUrl?: string;
  durationSec?: number;
}

export interface CommunityItem {
  id: number;
  name: string;
  description: string;
  category: string;
  membersCount: number;
  isJoined: boolean;
  updatedAt: string;
}

export interface ProfileViewData {
  profile: DirectoryUser;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  followStatus: 'none' | 'pending' | 'accepted' | 'self' | string;
  isBlocked: boolean;
  canViewContent: boolean;
  posts: Array<{
    id: number;
    caption: string;
    mediaUrl: string | null;
    mediaType: string;
    category: string;
    locationLabel: string;
    createdAt: string;
  }>;
  highlights: StoryItem[];
}

export interface FollowRequestItem {
  id: number;
  createdAt: string;
  follower: DirectoryUser;
}

export interface CallRecord {
  id: number;
  conversationId: number | null;
  callerId: number;
  calleeId: number | null;
  callType: 'voice' | 'video' | 'group' | string;
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'rejected' | string;
  startedAt: string;
  endedAt: string | null;
  durationSec: number;
  caller: DirectoryUser | null;
  callee: DirectoryUser | null;
}

export interface ActiveCallSession {
  callId: number | null;
  callType: 'voice' | 'video' | 'group';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'active';
  peerUserId: number;
  peerDisplayName: string;
  peerUsername: string;
  peerAvatarUrl?: string;
  conversationId?: number | null;
  startedAt?: number | null;
  pendingOffer?: RTCSessionDescriptionInit | null;
}

export interface ConversationMember {
  id: number;
  displayName: string;
  username: string;
  avatarUrl: string;
  bio: string;
  presenceStatus: string;
  lastSeenAt: string | null;
  role: 'owner' | 'admin' | 'member' | string;
  lastReadMessageId: number | null;
  showReadReceipts: boolean;
  e2eePublicKey?: string | null;
  e2eeKeyFingerprint?: string | null;
}

export interface ConversationSummary {
  id: number;
  type: 'direct' | 'group' | 'community' | string;
  name: string | null;
  description: string;
  category?: string;
  avatarUrl: string;
  e2eeKeyVersion: number;
  disappearingTtlSec?: number | null;
  pinnedMessageId?: number | null;
  wallpaper?: string;
  createdById: number | null;
  updatedAt: string;
  members: ConversationMember[];
  myRole: string;
  isArchived?: boolean;
  isMuted?: boolean;
  isPinned?: boolean;
  isLocked?: boolean;
  draftText?: string;
  customSound?: string;
  lastMessage: {
    id: number;
    body: string;
    messageType?: string;
    isEncrypted?: boolean;
    ciphertext?: string | null;
    iv?: string | null;
    keyVersion?: number | null;
    deletedAt?: string | null;
    locationLabel?: string | null;
    attachmentName: string | null;
    senderId: number | null;
    createdAt: string;
    senderName: string | null;
  } | null;
  unreadCount: number;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number | null;
  body: string;
  messageType?: 'text' | 'image' | 'video' | 'audio' | 'document' | 'location' | string;
  isEncrypted?: boolean;
  ciphertext?: string | null;
  iv?: string | null;
  encryptionAlgorithm?: string | null;
  keyVersion?: number | null;
  decryptedBody?: string | null;
  decryptionError?: boolean;
  replyToMessageId?: number | null;
  forwardedFromId?: number | null;
  editedAt?: string | null;
  deletedAt?: string | null;
  locationLat?: string | null;
  locationLng?: string | null;
  locationLabel?: string | null;
  isLiveLocation?: boolean;
  liveLocationExpiresAt?: string | null;
  liveLocationStopped?: boolean;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSize: number | null;
  attachmentEncrypted?: boolean;
  attachmentIv?: string | null;
  contactCardJson?: string | null;
  richCardJson?: string | null;
  pollId?: number | null;
  poll?: PollData | null;
  expiresAt?: string | null;
  reactions?: Array<{ emoji: string; count: number; reactedByMe: boolean }>;
  isStarred?: boolean;
  createdAt: string;
  senderDisplayName: string | null;
  senderUsername: string | null;
  senderAvatarUrl: string | null;
}

export type RichCardPayload =
  | {
      kind: 'event';
      title: string;
      date: string;
      time: string;
      location?: string;
      meetingUrl?: string;
      description?: string;
    }
  | {
      kind: 'link';
      url: string;
      title?: string;
      description?: string;
      domain?: string;
    }
  | {
      kind: 'note';
      title: string;
      content: string;
      accent?: 'blue' | 'purple' | 'navy' | 'amber';
    }
  | {
      kind: 'gif';
      url: string;
      title: string;
      previewUrl?: string;
      provider?: string;
    }
  | {
      kind: 'sticker';
      stickerId?: string;
      emoji: string;
      label: string;
      pack: string;
      bgClass?: string;
      accent?: string;
    }
  | {
      kind: 'qr';
      content?: string;
      payload?: string;
      label: string;
    }
  | {
      kind: 'checklist';
      title: string;
      items: Array<{ id: string; text: string; checked: boolean }>;
    }
  | {
      kind: 'reminder';
      title: string;
      remindAt: string;
      notes?: string;
    }
  | {
      kind: 'announcement';
      title: string;
      body: string;
      priority?: 'normal' | 'important';
    };

export interface ScheduledMessageItem {
  id: number;
  conversationId: number;
  senderId: number;
  body: string;
  richCardJson?: string | null;
  isReminder: boolean;
  scheduledFor: string;
  status: 'pending' | 'sent' | 'cancelled' | string;
  createdAt: string;
}

export interface PollOptionData {
  id: number;
  label: string;
  votesCount: number;
  votedByMe: boolean;
}

export interface PollData {
  id: number;
  creatorId?: number | null;
  question: string;
  allowMultiple: boolean;
  isClosed?: boolean;
  closedAt?: string | null;
  totalVotes: number;
  options: PollOptionData[];
}

export interface ChannelSummary {
  id: number;
  ownerId: number;
  name: string;
  handle: string;
  description: string;
  category: string;
  avatarUrl: string;
  isPrivate?: boolean;
  allowComments?: boolean;
  inviteCode?: string;
  isVerified: boolean;
  isSuspended?: boolean;
  followersCount: number;
  postsCount: number;
  isFollowing: boolean;
  myRole: 'owner' | 'admin' | 'follower' | null;
  isMuted: boolean;
  owner: { id: number; displayName: string; username: string; avatarUrl: string } | null;
  latestPost?: { body: string; mediaType: string; createdAt: string } | null;
  createdAt: string;
}

export interface ChannelPostItem {
  id: number;
  channelId: number;
  body: string;
  mediaUrl: string | null;
  mediaType: 'text' | 'image' | 'video' | 'audio' | 'document' | string;
  attachmentName?: string | null;
  attachmentMime?: string | null;
  viewsCount: number;
  commentsCount?: number;
  createdAt: string;
  author: { id: number; displayName: string; username: string; avatarUrl: string } | null;
  reactions: Array<{ emoji: string; count: number; reactedByMe: boolean }>;
}

export interface ChannelCommentItem {
  id: number;
  postId: number;
  body: string;
  mediaUrl?: string | null;
  mediaType?: 'video' | null;
  attachmentName?: string | null;
  attachmentMime?: string | null;
  reactionEmoji?: string | null;
  replyKind?: 'video_reply' | 'video_reaction' | null;
  createdAt: string;
  author: { id: number; displayName: string; username: string; avatarUrl: string } | null;
}

export interface ChannelPollItem {
  id: number;
  channelId: number;
  question: string;
  allowMultiple: boolean;
  isClosed: boolean;
  totalVotes: number;
  createdAt: string;
  options: Array<{
    id: number;
    label: string;
    votesCount: number;
    votedByMe: boolean;
  }>;
}

export interface ChannelAnalytics {
  channelId: number;
  followersCount: number;
  postsCount: number;
  pollsCount: number;
  totalViews: number;
  totalReactions: number;
  totalComments: number;
  engagementRatePct: number;
  adminsCount: number;
}

export interface ChannelMemberItem {
  id: number;
  displayName: string;
  username: string;
  avatarUrl: string;
  role: 'owner' | 'admin' | 'follower' | string;
  joinedAt: string;
}

export interface CommunityHubItem {
  id: number;
  ownerId: number;
  name: string;
  description: string;
  category: string;
  avatarUrl: string;
  coverImageUrl?: string;
  rulesText?: string;
  inviteCode: string;
  circleType?: 'private' | 'family' | 'friends' | 'professional' | string;
  isPrivate?: boolean;
  requireApproval?: boolean;
  hasPendingRequest?: boolean;
  isSuspended?: boolean;
  membersCount: number;
  groupsCount: number;
  announcementsCount: number;
  isJoined: boolean;
  myRole: 'owner' | 'admin' | 'moderator' | 'member' | null;
  createdAt: string;
}

export interface CommunityDetailData {
  community: CommunityHubItem;
  groups: Array<{
    id: number;
    name: string;
    description: string;
    avatarUrl: string;
    membersCount: number;
    isMember: boolean;
  }>;
  announcements: Array<{
    id: number;
    title: string;
    body: string;
    isPinned?: boolean;
    createdAt: string;
    author: { id: number; displayName: string; username: string; avatarUrl: string } | null;
  }>;
  members: Array<{
    id: number;
    displayName: string;
    username: string;
    avatarUrl: string;
    role: string;
    presenceStatus: string;
  }>;
}

export interface UserSessionItem {
  id: number;
  deviceLabel: string;
  browserName?: string;
  osName?: string;
  isQrLinked?: boolean;
  userAgent: string;
  ipHint: string;
  lastActiveAt: string;
  revokedAt: string | null;
  createdAt: string;
  isCurrent?: boolean;
}

export interface StorageUsageSummary {
  totalBytes: number;
  totalFiles: number;
  imagesBytes: number;
  videosBytes: number;
  audioBytes: number;
  documentsBytes: number;
}

export interface ChannelKeysResponse {
  conversationId: number;
  currentKeyVersion: number;
  myKeys: Array<{
    keyVersion: number;
    wrappedKey: string;
    wrappedByUserId: number | null;
    createdAt: string;
  }>;
  members: Array<{
    userId: number;
    displayName: string;
    username: string;
    e2eePublicKey: string | null;
    e2eeKeyFingerprint: string | null;
    hasCurrentKey: boolean;
  }>;
}

export interface NotificationItem {
  id: number;
  userId: number;
  type: string;
  title: string;
  body: string;
  conversationId: number | null;
  relatedPostId?: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface BlockedEntry {
  id: number;
  createdAt: string;
  user: DirectoryUser;
}

export interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  verifiedUsers: number;
  onlineUsers: number;
  totalConversations: number;
  directChats: number;
  groupChats: number;
  communitiesCount?: number;
  totalMessages: number;
  messagesLast24h: number;
  totalPosts?: number;
  removedPosts?: number;
  totalReels?: number;
  totalStories?: number;
  totalCalls?: number;
  totalReports: number;
  openReports: number;
  totalInquiries: number;
  newInquiries: number;
}

export interface AdminReport {
  id: number;
  reporterId: number | null;
  reportedUserId: number | null;
  conversationId: number | null;
  postId?: number | null;
  reelId?: number | null;
  commentId?: number | null;
  communityId?: number | null;
  channelId?: number | null;
  reason: string;
  details: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed' | string;
  resolutionNotes: string;
  createdAt: string;
  updatedAt: string;
  reporter: DirectoryUser | null;
  reportedUser: DirectoryUser | null;
  reviewedBy: DirectoryUser | null;
}

export interface AdminAuditLogItem {
  id: number;
  adminUserId: number | null;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  ipHint: string;
  createdAt: string;
  admin: { id: number; displayName: string; username: string; email: string } | null;
}

export interface AdminAnalyticsData {
  newUsers24h: number;
  newUsers7d: number;
  newUsers30d: number;
  activeUsers24h: number;
  messages7d: number;
  callsTotal: number;
  calls7d: number;
  posts7d: number;
  likesTotal: number;
  commentsTotal: number;
  channelsTotal: number;
  communitiesTotal: number;
  storageBytes: number;
  storageFiles: number;
  uptimeSec: number;
  memoryRssMb: number;
  dbStatus: string;
}

export interface AdminCommentItem {
  id: number;
  postId: number | null;
  reelId: number | null;
  body: string;
  createdAt: string;
  author: { id: number; displayName: string; username: string; avatarUrl: string } | null;
}

export interface AdminSessionItem {
  id: number;
  userId: number;
  deviceLabel: string;
  browserName: string;
  osName: string;
  ipHint: string;
  lastActiveAt: string;
  createdAt: string;
  user: { id: number; displayName: string; username: string; email: string } | null;
}

export interface ContactInquiry {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  category: string;
  status: string;
  createdAt: string;
}

export interface MemoryItemRecord {
  id: number;
  userId: number;
  itemType: 'note' | 'message' | 'file' | 'decision' | string;
  title: string;
  content: string;
  folder: string;
  tags: string;
  sourceConversationId: number | null;
  sourceMessageId: number | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LiveRoomParticipantItem {
  id: number;
  userId: number;
  displayName: string;
  username: string;
  avatarUrl: string;
  isVerifiedBadge?: boolean;
  role: 'host' | 'speaker' | 'listener' | string;
  rsvpStatus: string;
  handRaised: boolean;
  isMuted: boolean;
}

export interface LiveRoomItem {
  id: number;
  hostId: number;
  communityId: number | null;
  title: string;
  description: string;
  roomType: 'audio' | 'video' | string;
  category: string;
  status: 'scheduled' | 'live' | 'ended' | string;
  captionsEnabled: boolean;
  isPrivate: boolean;
  scheduledAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  host: { id: number; displayName: string; username: string; avatarUrl: string; isVerifiedBadge?: boolean } | null;
  participantsCount: number;
  rsvpCount: number;
  isJoined: boolean;
  isRsvped: boolean;
  myRole: 'host' | 'speaker' | 'listener' | null;
}

export interface LiveCaptionLine {
  id: string;
  userId: number;
  speakerName: string;
  text: string;
  translatedText?: string;
  language?: string;
  timestamp: string;
}

export interface CreatorAnalyticsSummary {
  followersCount: number;
  postsCount: number;
  reelsCount: number;
  channelsCount: number;
  channelFollowersCount: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  totalReelViews: number;
  totalChannelViews: number;
  topPosts: Array<{
    id: number;
    caption: string;
    mediaType: string;
    likesCount: number;
    commentsCount: number;
    sharesCount: number;
    createdAt: string;
  }>;
  topReels: Array<{
    id: number;
    caption: string;
    viewsCount: number;
    likesCount: number;
    sharesCount: number;
    createdAt: string;
  }>;
}

export interface VerificationRequestItem {
  id: number;
  userId: number;
  category: string;
  fullName: string;
  proofUrl: string;
  statement: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  reviewerNotes: string;
  createdAt: string;
  updatedAt: string;
  user?: DirectoryUser | null;
}

export interface AiQuotaStatus {
  dailyLimitUnits: number;
  usedUnitsToday: number;
  remainingUnitsToday: number;
  estimatedCostTodayUsd: number;
  requestsToday: number;
  resetsAt: string;
  platformFlags: Record<string, boolean>;
  userFlags: Record<string, boolean>;
  byFeature: Array<{
    feature: string;
    requests: number;
    units: number;
    estimatedUsd: number;
  }>;
}

export interface AdminAiMonitoringSummary {
  dailyLimitUnits: number;
  platformFlags: Record<string, boolean>;
  totalRequests24h: number;
  totalUnits24h: number;
  estimatedCost24hUsd: number;
  totalRequestsAllTime: number;
  estimatedCostAllTimeUsd: number;
  byFeature: Array<{
    feature: string;
    model: string;
    requests: number;
    units: number;
    estimatedUsd: number;
  }>;
  topUsers: Array<{
    userId: number;
    displayName: string;
    username: string;
    requests: number;
    units: number;
    estimatedUsd: number;
  }>;
}

export interface SpamCheckResult {
  riskLevel: 'low' | 'medium' | 'high';
  isSpam: boolean;
  reasons: string[];
  usedAi: boolean;
  recommendation: string;
}

