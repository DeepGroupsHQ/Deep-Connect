import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bookmark,
  Check,
  Copy,
  Film,
  Globe,
  Grid,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  Play,
  QrCode,
  Settings,
  Share2,
  Sparkles,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import type { PostItem, ProfileViewData, ReelItem, UserProfile } from '../../types/deepconnect.ts';
import { Avatar } from '../Avatar.tsx';

interface UserProfileViewProps {
  currentUser: UserProfile;
  targetIdentifier: string | number;
  onStartDirectChat: (userId: number) => Promise<void>;
  onStartCall: (params: {
    targetUser: { id: number; displayName: string; username: string; avatarUrl?: string };
    callType: 'voice' | 'video';
  }) => void;
  onOpenSettings: () => void;
  onBackToMyProfile?: () => void;
}

export const UserProfileView: React.FC<UserProfileViewProps> = ({
  currentUser,
  targetIdentifier,
  onStartDirectChat,
  onStartCall,
  onOpenSettings,
  onBackToMyProfile,
}) => {
  const [data, setData] = useState<ProfileViewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<'posts' | 'reels' | 'saved'>('posts');
  const [userReels, setUserReels] = useState<ReelItem[]>([]);
  const [savedPosts, setSavedPosts] = useState<PostItem[]>([]);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setProfileTab('posts');
      const res = await apiFetch<ProfileViewData>(
        `/api/profiles/${encodeURIComponent(String(targetIdentifier))}`,
      );
      setData(res);

      // Load user's reels and (if own profile) saved posts in parallel
      const [reelsRes, savedRes] = await Promise.all([
        apiFetch<{ reels?: ReelItem[] }>('/api/reels').catch(() => ({ reels: [] })),
        res.profile.id === currentUser.id
          ? apiFetch<{ posts?: PostItem[] }>('/api/posts?tab=saved&limit=24').catch(() => ({
              posts: [],
            }))
          : Promise.resolve({ posts: [] as PostItem[] }),
      ]);
      setUserReels(
        Array.isArray(reelsRes.reels)
          ? reelsRes.reels.filter((r) => r.authorId === res.profile.id)
          : [],
      );
      setSavedPosts(Array.isArray(savedRes.posts) ? savedRes.posts : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
    } finally {
      setLoading(false);
    }
  }, [targetIdentifier, currentUser.id]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const profileUrl = data
    ? `${window.location.origin}/?profile=${encodeURIComponent(data.profile.username)}`
    : window.location.origin;

  useEffect(() => {
    if (!qrOpen || !data) return;
    QRCode.toDataURL(profileUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#111115', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [qrOpen, data, profileUrl]);

  const handleToggleFollow = async () => {
    if (!data) return;
    try {
      const res = await apiFetch<{ followStatus: string }>(
        `/api/users/${data.profile.id}/follow`,
        { method: 'POST' },
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              followStatus: res.followStatus,
              followersCount:
                res.followStatus === 'accepted'
                  ? prev.followersCount + 1
                  : prev.followStatus === 'accepted' && res.followStatus === 'none'
                    ? Math.max(0, prev.followersCount - 1)
                    : prev.followersCount,
            }
          : prev,
      );
    } catch {
      // ignore
    }
  };

  const handleCopyProfileLink = async () => {
    await navigator.clipboard?.writeText(profileUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleShareProfile = async () => {
    if (data && typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({
          title: `${data.profile.displayName} (@${data.profile.username}) on Deep Connect`,
          text: data.profile.bio || `Connect with @${data.profile.username} on Deep Connect`,
          url: profileUrl,
        });
        return;
      } catch {
        // fall back to clipboard
      }
    }
    await navigator.clipboard?.writeText(profileUrl).catch(() => {});
    setSharedFeedback(true);
    setTimeout(() => setSharedFeedback(false), 2200);
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#4338CA]" /> Loading profile...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-6 text-sm text-rose-700 dark:text-rose-300">
          {error || 'Profile not found.'}
        </div>
      </div>
    );
  }

  const isOwn = data.profile.id === currentUser.id;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {!isOwn && onBackToMyProfile && (
        <button
          type="button"
          onClick={onBackToMyProfile}
          className="text-xs font-semibold text-[#4338CA] dark:text-blue-400 hover:underline cursor-pointer"
        >
          ← Return to my profile
        </button>
      )}

      {/* Profile Header Card */}
      <section className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start gap-6">
          <Avatar
            name={data.profile.displayName}
            avatarUrl={data.profile.avatarUrl}
            size="xl"
            ring={data.profile.presenceStatus === 'online' ? 'online' : 'none'}
          />

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#111115] dark:text-white flex items-center gap-2">
                  <span>{data.profile.displayName}</span>
                  {data.profile.isPrivate && (
                    <Lock
                      className="w-4 h-4 text-slate-400"
                      aria-label="Private Account"
                    />
                  )}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  @{data.profile.username} ·{' '}
                  <span className="capitalize">{data.profile.presenceStatus}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isOwn ? (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-[#111115] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Edit Profile & Privacy
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleFollow}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                        data.followStatus === 'accepted'
                          ? 'bg-slate-100 dark:bg-slate-800 text-[#111115] dark:text-white'
                          : data.followStatus === 'pending'
                            ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                            : 'bg-[#4338CA] hover:bg-[#3730A3] text-white'
                      }`}
                    >
                      {data.followStatus === 'accepted' ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" /> Following
                        </>
                      ) : data.followStatus === 'pending' ? (
                        'Requested'
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" /> Follow
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void onStartDirectChat(data.profile.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-[#111115] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Message
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onStartCall({ targetUser: data.profile, callType: 'voice' })
                      }
                      className="p-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      title="Voice Call"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onStartCall({ targetUser: data.profile, callType: 'video' })
                      }
                      className="p-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-[#4338CA] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                      title="Video Call"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => void handleShareProfile()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                  title="Share Profile"
                >
                  {sharedFeedback ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  )}
                  {sharedFeedback ? 'Link Copied' : 'Share Profile'}
                </button>

                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-[#111318] dark:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer"
                  title="Deep Connect QR Profile"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#A78BFA]" />
                  QR Code
                </button>
              </div>
            </div>

            {/* Stats Row */}
            <div className="flex items-center gap-6 text-sm pt-1">
              <div>
                <span className="font-display font-bold text-[#111115] dark:text-white tabular-nums">
                  {data.postsCount}
                </span>{' '}
                <span className="text-slate-500 dark:text-slate-400 text-xs">posts</span>
              </div>
              <div>
                <span className="font-display font-bold text-[#111115] dark:text-white tabular-nums">
                  {data.followersCount}
                </span>{' '}
                <span className="text-slate-500 dark:text-slate-400 text-xs">followers</span>
              </div>
              <div>
                <span className="font-display font-bold text-[#111115] dark:text-white tabular-nums">
                  {data.followingCount}
                </span>{' '}
                <span className="text-slate-500 dark:text-slate-400 text-xs">following</span>
              </div>
            </div>

            {data.profile.bio && (
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-xl">
                {data.profile.bio}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              {data.profile.locationLabel && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {data.profile.locationLabel}
                </span>
              )}
              {data.profile.website && (
                <span className="inline-flex items-center gap-1 text-[#4338CA] dark:text-blue-400">
                  <Globe className="w-3.5 h-3.5" />
                  {data.profile.website}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Story Highlights Row */}
        {data.canViewContent && data.highlights.length > 0 && (
          <div className="pt-5 border-t border-[#DFDDD5]/70 dark:border-[#27272A] space-y-3">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#4338CA]" />
              Story Highlights
            </h2>
            <div className="flex items-center gap-4 overflow-x-auto pb-1">
              {data.highlights.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-20 text-center"
                >
                  <div className="w-14 h-14 rounded-full p-0.5 bg-gradient-to-tr from-[#111115] to-[#4338CA]">
                    {h.mediaUrl && h.mediaType === 'image' ? (
                      <img
                        src={h.mediaUrl}
                        alt={h.highlightTitle || 'Highlight'}
                        className="w-full h-full rounded-full object-cover border-2 border-white dark:border-[#111115]"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-[#111115] text-white text-[10px] font-semibold flex items-center justify-center px-1 border-2 border-white dark:border-[#111115]">
                        {(h.highlightTitle || 'Story').slice(0, 6)}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate w-full">
                    {h.highlightTitle}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Posts Grid or Private Gate */}
      {!data.canViewContent ? (
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-12 text-center space-y-2">
          <Lock className="w-8 h-8 mx-auto text-slate-400" />
          <h2 className="font-display text-base font-bold text-[#111115] dark:text-white">
            This account is private
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Follow @{data.profile.username} to see their photos, videos, and story highlights.
          </p>
        </div>
      ) : (
        <section className="space-y-4">
          {/* Segmented Posts / Reels / Saved Tabs */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#EAE8E1] dark:bg-[#18181D] border border-[#DFDDD5] dark:border-[#27272A] w-fit">
            <button
              type="button"
              onClick={() => setProfileTab('posts')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                profileTab === 'posts'
                  ? 'bg-[#FFFFFF] dark:bg-[#111115] text-[#111318] dark:text-white shadow-2xs'
                  : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
              }`}
            >
              <Grid className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              Posts ({data.posts.length})
            </button>
            <button
              type="button"
              onClick={() => setProfileTab('reels')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                profileTab === 'reels'
                  ? 'bg-[#FFFFFF] dark:bg-[#111115] text-[#111318] dark:text-white shadow-2xs'
                  : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#A78BFA]" />
              Reels ({userReels.length})
            </button>
            {isOwn && (
              <button
                type="button"
                onClick={() => setProfileTab('saved')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  profileTab === 'saved'
                    ? 'bg-[#FFFFFF] dark:bg-[#111115] text-[#111318] dark:text-white shadow-2xs'
                    : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#818CF8]" />
                Saved ({savedPosts.length})
              </button>
            )}
          </div>

          {profileTab === 'posts' && (
            data.posts.length === 0 ? (
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-10 text-center text-sm text-[#525763] dark:text-[#A1A1AA]">
                No posts published yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {data.posts.map((post) => (
                  <div
                    key={post.id}
                    className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] overflow-hidden flex flex-col"
                  >
                    {post.mediaUrl ? (
                      <div className="aspect-square bg-slate-100 dark:bg-black overflow-hidden">
                        {post.mediaType === 'video' ? (
                          <video
                            src={post.mediaUrl}
                            controls
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={post.mediaUrl}
                            alt={post.caption || 'Profile post'}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                    ) : (
                      <div className="aspect-square bg-gradient-to-br from-[#2563EB] to-[#7C3AED] text-white p-5 flex items-center justify-center text-center">
                        <p className="text-sm font-medium line-clamp-5">{post.caption}</p>
                      </div>
                    )}
                    <div className="p-3 space-y-1">
                      {post.mediaUrl && post.caption && (
                        <p className="text-xs text-[#111318] dark:text-slate-200 line-clamp-2">
                          {post.caption}
                        </p>
                      )}
                      <p className="text-[11px] text-[#71717A]">
                        {post.category} · {formatRelativeTime(post.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {profileTab === 'reels' && (
            userReels.length === 0 ? (
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-10 text-center text-sm text-[#525763] dark:text-[#A1A1AA]">
                No Deep Reels uploaded yet.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {userReels.map((reel) => (
                  <div
                    key={reel.id}
                    className="relative aspect-[9/14] rounded-xl overflow-hidden bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A]"
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-[#2563EB]/25 via-transparent to-black/85" />
                    <div className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/15 backdrop-blur-xs text-white flex items-center justify-center">
                      <Play className="w-3.5 h-3.5 ml-0.5" />
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-3 space-y-1">
                      <p className="text-xs font-semibold text-white line-clamp-2">
                        {reel.caption || 'Deep Reel'}
                      </p>
                      <p className="text-[10px] text-slate-300 tabular-nums">
                        {reel.viewsCount} views · {reel.likesCount} likes
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {profileTab === 'saved' && isOwn && (
            savedPosts.length === 0 ? (
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-10 text-center text-sm text-[#525763] dark:text-[#A1A1AA]">
                Posts you bookmark from the Home feed will be saved privately here.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {savedPosts.map((post) => (
                  <div
                    key={post.id}
                    className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] overflow-hidden flex flex-col"
                  >
                    {post.mediaUrl ? (
                      <div className="aspect-square bg-slate-100 dark:bg-black overflow-hidden">
                        {post.mediaType === 'video' ? (
                          <video
                            src={post.mediaUrl}
                            controls
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={post.mediaUrl}
                            alt={post.caption || 'Saved post'}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                    ) : (
                      <div className="aspect-square bg-gradient-to-br from-[#111318] to-[#4338CA] text-white p-5 flex items-center justify-center text-center">
                        <p className="text-sm font-medium line-clamp-5">{post.caption}</p>
                      </div>
                    )}
                    <div className="p-3 space-y-1">
                      <p className="text-xs font-semibold text-[#111318] dark:text-white truncate">
                        @{post.author.username}
                      </p>
                      {post.caption && (
                        <p className="text-xs text-[#525763] dark:text-[#A1A1AA] line-clamp-2">
                          {post.caption}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </section>
      )}

      {/* DEEP CONNECT QR PROFILE MODAL */}
      {qrOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 text-center space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Deep Connect QR Profile
              </h3>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 rounded-xl bg-gradient-to-br from-[#09090B] via-[#111115] to-[#3730A3] text-white space-y-4">
              <div className="mx-auto bg-white p-3 rounded-xl inline-block">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR code for @${data.profile.username}`}
                    className="w-48 h-48"
                  />
                ) : (
                  <div className="w-48 h-48 flex items-center justify-center text-slate-400 text-xs">
                    Generating QR...
                  </div>
                )}
              </div>
              <div>
                <p className="font-display text-base font-bold">{data.profile.displayName}</p>
                <p className="text-xs text-blue-200">@{data.profile.username}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyProfileLink}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] text-white text-xs font-semibold cursor-pointer"
            >
              {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedLink ? 'Profile Link Copied!' : 'Copy Profile Link'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
