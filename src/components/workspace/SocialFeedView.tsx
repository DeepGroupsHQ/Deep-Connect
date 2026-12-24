import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Flag,
  Heart,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageCircle,
  Music2,
  Plus,
  Send,
  Share2,
  Smile,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import { formatSpotifyAttachmentMessage } from '../../lib/spotify.ts';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext.tsx';
import { SpotifyEmbedCard } from './SpotifyEmbedCard.tsx';
import type {
  CommentItem,
  CommunityItem,
  ContentReactionSummary,
  ConversationSummary,
  DirectoryUser,
  PostItem,
  StoryGroup,
  StoryViewerItem,
  UserProfile,
} from '../../types/deepconnect.ts';
import { Avatar } from '../Avatar.tsx';

const POST_REACTIONS = ['❤️', '👍', '🔥', '😂', '😮', '🎉', '🎵', '🙏'];

interface SocialFeedViewProps {
  user: UserProfile;
  initialHashtag?: string | null;
  onClearHashtag?: () => void;
  onOpenProfile: (userIdOrUsername: string | number) => void;
  onStartDirectChat: (targetUserId: number, initialMessage?: string) => Promise<void>;
  onJoinedCommunity?: (conversation: ConversationSummary) => void;
  onOpenExplore?: () => void;
  createActionIntent?: { kind: 'post' | 'story'; token: number } | null;
}

const CATEGORIES = [
  'General',
  'Technology',
  'Design',
  'Travel',
  'Photography',
  'Music',
  'Fitness',
  'Business',
];

const STORY_BACKGROUNDS: Record<string, string> = {
  navy: 'from-[#09090B] via-[#111115] to-[#3730A3]',
  electric: 'from-[#3730A3] via-[#4338CA] to-[#0EA5E9]',
  midnight: 'from-[#0F172A] via-[#1E293B] to-[#334155]',
  aurora: 'from-[#111115] via-[#1E3A8A] to-[#0284C7]',
};

const STORY_REACTIONS = ['❤️', '🔥', '👏', '😮', '😂', '🚀'];

export const SocialFeedView: React.FC<SocialFeedViewProps> = ({
  user,
  initialHashtag,
  onClearHashtag,
  onOpenProfile,
  onStartDirectChat,
  onJoinedCommunity,
  onOpenExplore,
  createActionIntent,
}) => {
  const { openMusicBrowser } = useMusicPlayer();
  const [feedTab, setFeedTab] = useState<'for-you' | 'following' | 'saved'>('for-you');
  const [openReactionPostId, setOpenReactionPostId] = useState<number | null>(null);
  const [activeHashtag, setActiveHashtag] = useState<string>(initialHashtag || '');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);

  // Stories state
  const [storyGroups, setStoryGroups] = useState<StoryGroup[]>([]);
  const [loadingStories, setLoadingStories] = useState(true);
  const [activeStoryGroupIdx, setActiveStoryGroupIdx] = useState<number | null>(null);
  const [activeStoryIdx, setActiveStoryIdx] = useState(0);
  const [storyViewers, setStoryViewers] = useState<StoryViewerItem[]>([]);
  const [showViewersDrawer, setShowViewersDrawer] = useState(false);
  const [storyReplyText, setStoryReplyText] = useState('');
  const [storyHighlightInput, setStoryHighlightInput] = useState('');
  const [storyActionNote, setStoryActionNote] = useState<string | null>(null);

  // Create Story modal
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [storyCaption, setStoryCaption] = useState('');
  const [storyBg, setStoryBg] = useState('navy');
  const [storyPrivacy, setStoryPrivacy] = useState<'everyone' | 'followers'>(
    user.storyPrivacy === 'followers' ? 'followers' : 'everyone',
  );
  const [storyHighlightName, setStoryHighlightName] = useState('');
  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storyPreview, setStoryPreview] = useState<string | null>(null);
  const [publishingStory, setPublishingStory] = useState(false);

  // Post Composer state
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState('General');
  const [locationLabel, setLocationLabel] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [publishingPost, setPublishingPost] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Comments drawer per post
  const [openCommentsPostId, setOpenCommentsPostId] = useState<number | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<number, CommentItem[]>>({});
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Suggested accounts & Trending communities
  const [suggestedUsers, setSuggestedUsers] = useState<DirectoryUser[]>([]);
  const [trendingCommunities, setTrendingCommunities] = useState<CommunityItem[]>([]);
  const [joiningCommunityId, setJoiningCommunityId] = useState<number | null>(null);

  // Report modal
  const [reportPostId, setReportPostId] = useState<number | null>(null);
  const [reportReason, setReportReason] = useState('Spam or misleading content');
  const [reportDetails, setReportDetails] = useState('');
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (initialHashtag !== undefined) {
      setActiveHashtag(initialHashtag || '');
    }
  }, [initialHashtag]);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 3200);
  };

  const fetchPosts = useCallback(
    async (targetPage: number, replace: boolean) => {
      try {
        if (replace) setLoadingPosts(true);
        else setLoadingMore(true);
        setFeedError(null);
        const params = new URLSearchParams({
          tab: feedTab,
          page: String(targetPage),
          limit: '10',
        });
        if (activeHashtag) params.set('hashtag', activeHashtag);
        const data = await apiFetch<{ posts?: PostItem[]; page?: number; hasMore?: boolean }>(
          `/api/posts?${params.toString()}`,
        );
        const incomingPosts = Array.isArray(data?.posts) ? data.posts : [];
        setPosts((prev) => (replace ? incomingPosts : [...prev, ...incomingPosts]));
        setPage(typeof data?.page === 'number' ? data.page : targetPage);
        setHasMore(Boolean(data?.hasMore));
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Unable to load social feed.');
      } finally {
        setLoadingPosts(false);
        setLoadingMore(false);
      }
    },
    [feedTab, activeHashtag],
  );

  const fetchStories = useCallback(async () => {
    try {
      setLoadingStories(true);
      const data = await apiFetch<{ groups?: StoryGroup[] }>('/api/stories');
      setStoryGroups(Array.isArray(data?.groups) ? data.groups : []);
    } catch {
      // ignore non-critical story error
    } finally {
      setLoadingStories(false);
    }
  }, []);

  const fetchSuggested = useCallback(async () => {
    try {
      const [usersData, discoverData] = await Promise.all([
        apiFetch<{ users?: DirectoryUser[] }>('/api/users/suggested').catch(() => ({ users: [] })),
        apiFetch<{ communities?: CommunityItem[] }>('/api/discover').catch(() => ({ communities: [] })),
      ]);
      setSuggestedUsers(Array.isArray(usersData.users) ? usersData.users.slice(0, 6) : []);
      setTrendingCommunities(
        Array.isArray(discoverData.communities) ? discoverData.communities.slice(0, 5) : [],
      );
    } catch {
      // ignore
    }
  }, []);

  const handleJoinTrendingCommunity = async (commId: number) => {
    setJoiningCommunityId(commId);
    try {
      const res = await apiFetch<{ conversation?: ConversationSummary }>(
        `/api/communities/${commId}/join`,
        { method: 'POST' },
      );
      if (res.conversation && onJoinedCommunity) {
        onJoinedCommunity(res.conversation);
      } else {
        showToast('Joined community!');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to join community.');
    } finally {
      setJoiningCommunityId(null);
    }
  };

  useEffect(() => {
    void fetchPosts(1, true);
  }, [fetchPosts]);

  useEffect(() => {
    void fetchStories();
    void fetchSuggested();
  }, [fetchStories, fetchSuggested]);

  useEffect(() => {
    if (!createActionIntent) return;
    if (createActionIntent.kind === 'story') {
      setCreateStoryOpen(true);
    } else if (createActionIntent.kind === 'post') {
      composerInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => composerInputRef.current?.focus(), 180);
    }
  }, [createActionIntent?.token]);

  // Infinite scrolling via IntersectionObserver
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore || loadingMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loadingMore) {
          void fetchPosts(page + 1, false);
        }
      },
      { rootMargin: '220px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, page, fetchPosts]);

  // Mark story viewed when opened
  const activeGroup =
    activeStoryGroupIdx !== null ? storyGroups[activeStoryGroupIdx] ?? null : null;
  const activeStory = activeGroup ? activeGroup.stories[activeStoryIdx] ?? null : null;

  useEffect(() => {
    if (!activeStory) return;
    setShowViewersDrawer(false);
    setStoryHighlightInput(activeStory.highlightTitle || '');
    void apiFetch(`/api/stories/${activeStory.id}/view`, {
      method: 'POST',
      body: JSON.stringify({}),
    }).catch(() => {});
  }, [activeStory?.id]);

  const handleMediaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setMediaFile(file);
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaPreview(file ? URL.createObjectURL(file) : null);
  };

  const handleStoryFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setStoryFile(file);
    if (storyPreview) URL.revokeObjectURL(storyPreview);
    setStoryPreview(file ? URL.createObjectURL(file) : null);
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim() && !mediaFile) {
      setComposerError('Write a caption or attach a photo or video.');
      return;
    }
    try {
      setPublishingPost(true);
      setComposerError(null);
      const formData = new FormData();
      formData.append('caption', caption.trim());
      formData.append('category', category);
      if (locationLabel.trim()) formData.append('locationLabel', locationLabel.trim());
      if (mediaFile) formData.append('media', mediaFile);

      const res = await apiFetch<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: formData,
      });

      setPosts((prev) => [res.post, ...prev]);
      setCaption('');
      setLocationLabel('');
      setMediaFile(null);
      if (mediaPreview) URL.revokeObjectURL(mediaPreview);
      setMediaPreview(null);
      showToast('Post published to Deep Connect.');
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Unable to publish post.');
    } finally {
      setPublishingPost(false);
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storyCaption.trim() && !storyFile) return;
    try {
      setPublishingStory(true);
      const formData = new FormData();
      formData.append('caption', storyCaption.trim());
      formData.append('backgroundStyle', storyBg);
      formData.append('privacy', storyPrivacy);
      if (storyHighlightName.trim()) {
        formData.append('highlightTitle', storyHighlightName.trim());
      }
      if (storyFile) formData.append('media', storyFile);

      await apiFetch('/api/stories', { method: 'POST', body: formData });
      setCreateStoryOpen(false);
      setStoryCaption('');
      setStoryHighlightName('');
      setStoryFile(null);
      if (storyPreview) URL.revokeObjectURL(storyPreview);
      setStoryPreview(null);
      await fetchStories();
      showToast('Story published for 24 hours.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Story upload failed.');
    } finally {
      setPublishingStory(false);
    }
  };

  const handleToggleLike = async (postId: number, emoji?: string) => {
    try {
      const res = await apiFetch<{
        liked: boolean;
        myReaction?: string | null;
        likesCount: number;
        reactions?: ContentReactionSummary[];
      }>(`/api/posts/${postId}/like`, {
        method: 'POST',
        body: emoji ? JSON.stringify({ emoji }) : undefined,
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                isLiked: res.liked,
                myReaction: res.myReaction ?? null,
                likesCount: res.likesCount,
                reactions: res.reactions ?? p.reactions,
              }
            : p,
        ),
      );
      setOpenReactionPostId(null);
    } catch {
      // ignore
    }
  };

  const handleToggleSave = async (postId: number) => {
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/posts/${postId}/save`, {
        method: 'POST',
      });
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, isSaved: res.saved } : p)),
      );
      showToast(res.saved ? 'Saved to bookmarks.' : 'Removed from saved posts.');
    } catch {
      // ignore
    }
  };

  const handleSharePost = async (post: PostItem) => {
    try {
      const res = await apiFetch<{ sharesCount: number }>(`/api/posts/${post.id}/share`, {
        method: 'POST',
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, sharesCount: res.sharesCount } : p,
        ),
      );
      const shareUrl = `${window.location.origin}/?post=${post.id}`;
      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
      showToast('Post link copied to clipboard.');
    } catch {
      // ignore
    }
  };

  const handleDeletePost = async (postId: number) => {
    try {
      await apiFetch(`/api/posts/${postId}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast('Post deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete post.');
    }
  };

  const handleOpenComments = async (postId: number) => {
    if (openCommentsPostId === postId) {
      setOpenCommentsPostId(null);
      return;
    }
    setOpenCommentsPostId(postId);
    try {
      setLoadingComments(true);
      const data = await apiFetch<{ comments: CommentItem[] }>(
        `/api/posts/${postId}/comments`,
      );
      setCommentsByPost((prev) => ({ ...prev, [postId]: data.comments }));
    } catch {
      // ignore
    } finally {
      setLoadingComments(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent, postId: number) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    try {
      setPostingComment(true);
      const res = await apiFetch<{ comment: CommentItem }>(
        `/api/posts/${postId}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ body: commentInput.trim() }),
        },
      );
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] ?? []), res.comment],
      }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p,
        ),
      );
      setCommentInput('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleToggleFollow = async (targetUserId: number) => {
    try {
      const res = await apiFetch<{ followStatus: string }>(
        `/api/users/${targetUserId}/follow`,
        { method: 'POST' },
      );
      setPosts((prev) =>
        prev.map((p) =>
          p.authorId === targetUserId ? { ...p, followStatus: res.followStatus } : p,
        ),
      );
      setSuggestedUsers((prev) =>
        prev.map((u) =>
          u.id === targetUserId ? { ...u, followStatus: res.followStatus } : u,
        ),
      );
      showToast(
        res.followStatus === 'accepted'
          ? 'Now following account.'
          : res.followStatus === 'pending'
            ? 'Follow request sent.'
            : 'Unfollowed account.',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update follow.');
    }
  };

  const handleReactStory = async (emoji: string) => {
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/view`, {
        method: 'POST',
        body: JSON.stringify({ reaction: emoji }),
      });
      setStoryActionNote(`Reacted ${emoji}`);
      setTimeout(() => setStoryActionNote(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleReplyToStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !activeStory || !storyReplyText.trim()) return;
    const text = `Replied to story: "${storyReplyText.trim()}"`;
    setStoryReplyText('');
    setActiveStoryGroupIdx(null);
    await onStartDirectChat(activeGroup.author.id, text);
  };

  const handleLoadStoryViewers = async () => {
    if (!activeStory) return;
    try {
      const data = await apiFetch<{ viewers?: StoryViewerItem[] }>(
        `/api/stories/${activeStory.id}/views`,
      );
      setStoryViewers(Array.isArray(data?.viewers) ? data.viewers : []);
      setShowViewersDrawer(true);
    } catch {
      // ignore
    }
  };

  const handleSaveHighlight = async () => {
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/highlight`, {
        method: 'PATCH',
        body: JSON.stringify({ highlightTitle: storyHighlightInput.trim() || null }),
      });
      setStoryActionNote(
        storyHighlightInput.trim()
          ? `Pinned to "${storyHighlightInput.trim()}" highlight`
          : 'Removed from highlights',
      );
      await fetchStories();
      setTimeout(() => setStoryActionNote(null), 2200);
    } catch {
      // ignore
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportPostId) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          postId: reportPostId,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      setReportPostId(null);
      setReportDetails('');
      showToast('Report submitted to Trust & Safety.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit report.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Main Feed Column */}
      <div className="lg:col-span-8 space-y-5">
        {statusToast && (
          <div className="px-4 py-2.5 rounded-lg bg-[#111115] dark:bg-blue-600 text-white text-sm font-medium flex items-center justify-between">
            <span>{statusToast}</span>
            <button
              type="button"
              onClick={() => setStatusToast(null)}
              className="text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STORIES TRAY */}
        <section className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white">
              Stories
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              24-hour updates · Highlights saved on profile
            </span>
          </div>
          <div className="flex items-center gap-4 overflow-x-auto pb-1">
            {/* Add Story Button */}
            <button
              type="button"
              onClick={() => setCreateStoryOpen(true)}
              className="flex flex-col items-center gap-1.5 shrink-0 w-18 group cursor-pointer"
            >
              <div className="relative">
                <Avatar name={user.displayName} avatarUrl={user.avatarUrl} size="lg" />
                <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#4338CA] text-white flex items-center justify-center ring-2 ring-white dark:ring-[#111115] group-hover:scale-105 transition-transform">
                  <Plus className="w-3.5 h-3.5" />
                </span>
              </div>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate w-full text-center">
                Your Story
              </span>
            </button>

            {loadingStories ? (
              <div className="flex items-center gap-2 text-xs text-slate-400 pl-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading stories...
              </div>
            ) : storyGroups.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 pl-2">
                Share a photo, video, or quick note—stories expire automatically after 24 hours.
              </p>
            ) : (
              storyGroups.map((group, idx) => (
                <button
                  key={group.author.id}
                  type="button"
                  onClick={() => {
                    setActiveStoryGroupIdx(idx);
                    setActiveStoryIdx(0);
                  }}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-18 cursor-pointer group"
                >
                  <Avatar
                    name={group.author.displayName}
                    avatarUrl={group.author.avatarUrl}
                    size="lg"
                    ring={group.hasUnseen ? 'unseen' : 'seen'}
                  />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate w-full text-center group-hover:text-[#4338CA]">
                    {group.author.id === user.id ? 'You' : group.author.username}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        {/* POST COMPOSER */}
        <section className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-display text-sm font-bold text-[#111318] dark:text-white">
              Create Post
            </h2>
            <button
              type="button"
              onClick={() => composerInputRef.current?.focus()}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#7C3AED] text-white text-xs font-semibold hover:opacity-95 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Post
            </button>
          </div>
          <form onSubmit={handlePublishPost} className="space-y-3">
            <div className="flex items-start gap-3">
              <Avatar name={user.displayName} avatarUrl={user.avatarUrl} size="md" />
              <div className="flex-1 space-y-2">
                <textarea
                  ref={composerInputRef}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  rows={2}
                  maxLength={2200}
                  placeholder="Share a moment, update, #hashtag, or @mention..."
                  className="w-full resize-none rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B] px-3.5 py-2.5 text-sm text-[#111115] dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
                {mediaPreview && mediaFile && (
                  <div className="relative rounded-lg overflow-hidden border border-[#DFDDD5] dark:border-[#27272A] max-h-72 bg-black/5">
                    {mediaFile.type.startsWith('video/') ? (
                      <video
                        src={mediaPreview}
                        controls
                        className="w-full max-h-72 object-contain bg-black"
                      />
                    ) : (
                      <img
                        src={mediaPreview}
                        alt="Upload preview"
                        className="w-full max-h-72 object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMediaFile(null);
                        if (mediaPreview) URL.revokeObjectURL(mediaPreview);
                        setMediaPreview(null);
                      }}
                      className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
                      aria-label="Remove media"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {composerError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{composerError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DFDDD5]/70 dark:border-[#27272A]">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                  <ImageIcon className="w-4 h-4 text-[#4338CA]" />
                  Photo / Video
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    onChange={handleMediaFileChange}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    openMusicBrowser({
                      contextLabel: 'Feed Post',
                      onAttach: (item) => {
                        const formatted = formatSpotifyAttachmentMessage(item);
                        setCaption((prev) =>
                          prev.trim() ? `${prev.trim()}\n${formatted}` : formatted,
                        );
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                >
                  <Music2 className="w-4 h-4 text-[#1DB954]" />
                  Spotify Song
                </button>

                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg text-xs border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-slate-700 dark:text-slate-200"
                  aria-label="Post Category"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <div className="relative flex items-center">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={locationLabel}
                    onChange={(e) => setLocationLabel(e.target.value)}
                    placeholder="Add location"
                    maxLength={80}
                    className="pl-7 pr-2.5 py-1.5 w-36 sm:w-44 rounded-lg text-xs border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] text-slate-700 dark:text-slate-200 placeholder-slate-400"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={publishingPost}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {publishingPost ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Publish Post
              </button>
            </div>
          </form>
        </section>

        {/* FEED FILTER BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-1">
            {(
              [
                { id: 'for-you', label: 'For You' },
                { id: 'following', label: 'Following' },
                { id: 'saved', label: 'Saved' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFeedTab(t.id)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  feedTab === t.id
                    ? 'bg-[#111115] dark:bg-[#4338CA] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#111115] dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeHashtag && (
            <button
              type="button"
              onClick={() => {
                setActiveHashtag('');
                onClearHashtag?.();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-xs font-semibold text-[#4338CA] dark:text-blue-300 cursor-pointer"
            >
              #{activeHashtag}
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* FEED POSTS LIST */}
        {loadingPosts ? (
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-12 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#4338CA]" />
            Loading your Deep Connect feed...
          </div>
        ) : feedError ? (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-6 text-sm text-rose-700 dark:text-rose-300">
            {feedError}
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-12 text-center space-y-2">
            <p className="font-display text-base font-bold text-[#111115] dark:text-white">
              {feedTab === 'saved'
                ? 'No saved posts yet'
                : feedTab === 'following'
                  ? 'Your Following feed is quiet'
                  : 'Be the first to share on Deep Connect'}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {feedTab === 'saved'
                ? 'Bookmark posts you want to revisit and they will appear here.'
                : 'Publish a photo, video, or update above—or follow suggested creators on the right.'}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {posts.map((post) => (
              <article
                key={post.id}
                className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] overflow-hidden"
              >
                {/* Post Header */}
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(post.author.id)}
                    className="flex items-center gap-3 text-left min-w-0 cursor-pointer group"
                  >
                    <Avatar
                      name={post.author.displayName}
                      avatarUrl={post.author.avatarUrl}
                      size="sm"
                      ring={post.author.presenceStatus === 'online' ? 'online' : 'none'}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111115] dark:text-white truncate group-hover:text-[#4338CA]">
                        {post.author.displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        @{post.author.username} · {formatRelativeTime(post.createdAt)}
                        {post.locationLabel ? ` · ${post.locationLabel}` : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {post.followStatus !== 'self' && (
                      <button
                        type="button"
                        onClick={() => handleToggleFollow(post.authorId)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          post.followStatus === 'accepted'
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            : post.followStatus === 'pending'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                              : 'bg-[#4338CA] text-white hover:bg-[#3730A3]'
                        }`}
                      >
                        {post.followStatus === 'accepted' ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" /> Following
                          </>
                        ) : post.followStatus === 'pending' ? (
                          'Requested'
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" /> Follow
                          </>
                        )}
                      </button>
                    )}

                    {(post.authorId === user.id || user.role === 'admin') ? (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Delete post"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setReportPostId(post.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                        title="Report post"
                      >
                        <Flag className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Post Media */}
                {post.mediaUrl && (
                  <div className="bg-slate-100 dark:bg-black/40 border-y border-[#DFDDD5]/70 dark:border-[#27272A]">
                    {post.mediaType === 'video' ? (
                      <video
                        src={post.mediaUrl}
                        controls
                        playsInline
                        className="w-full max-h-[520px] object-contain bg-black"
                      />
                    ) : (
                      <img
                        src={post.mediaUrl}
                        alt={post.caption || 'Shared photo'}
                        className="w-full max-h-[540px] object-cover"
                      />
                    )}
                  </div>
                )}

                {/* Caption + Hashtags + Actions */}
                <div className="p-4 space-y-3">
                  {post.caption && (
                    <>
                      <p className="text-sm text-[#111115] dark:text-slate-100 whitespace-pre-wrap leading-relaxed break-words">
                        {post.caption}
                      </p>
                      <SpotifyEmbedCard text={post.caption} />
                    </>
                  )}

                  {post.hashtagsList.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {post.hashtagsList.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setActiveHashtag(tag)}
                          className="font-medium text-[#4338CA] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          #{tag}
                        </button>
                      ))}
                      <span className="text-slate-400">· {post.category}</span>
                    </div>
                  )}

                  {/* Grouped Multi-Emoji Reactions Summary */}
                  {post.reactions && post.reactions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {post.reactions.map((r) => (
                        <button
                          key={r.emoji}
                          type="button"
                          onClick={() => void handleToggleLike(post.id, r.emoji)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs border cursor-pointer transition-colors ${
                            r.reactedByMe
                              ? 'bg-blue-50 dark:bg-blue-950/50 border-[#4338CA] text-[#111115] dark:text-white'
                              : 'bg-slate-50 dark:bg-[#09090B] border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300 hover:border-[#4338CA]'
                          }`}
                        >
                          <span>{r.emoji}</span>
                          <span className="font-mono text-[11px] tabular-nums">{r.count}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#DFDDD5]/70 dark:border-[#27272A] flex items-center justify-between gap-2 relative">
                    <div className="flex items-center gap-4">
                      <div className="relative flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleLike(post.id, post.myReaction || '❤️')}
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            post.isLiked
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-600 dark:text-slate-300 hover:text-rose-600'
                          }`}
                        >
                          {post.myReaction && post.myReaction !== '❤️' ? (
                            <span className="text-sm leading-none">{post.myReaction}</span>
                          ) : (
                            <Heart className={`w-4 h-4 ${post.isLiked ? 'fill-current' : ''}`} />
                          )}
                          <span className="tabular-nums">{post.likesCount}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenReactionPostId((cur) => (cur === post.id ? null : post.id))
                          }
                          title="Choose reaction"
                          className="p-1 rounded text-slate-400 hover:text-[#4338CA] cursor-pointer"
                        >
                          <Smile className="w-3.5 h-3.5" />
                        </button>

                        {openReactionPostId === post.id && (
                          <div className="absolute bottom-full left-0 mb-2 z-20 flex items-center gap-1 px-2 py-1.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] shadow-lg">
                            {POST_REACTIONS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => void handleToggleLike(post.id, em)}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center text-base hover:bg-slate-100 dark:hover:bg-slate-800 transition-transform hover:scale-110 cursor-pointer ${
                                  post.myReaction === em
                                    ? 'bg-blue-50 dark:bg-blue-950/60 ring-1 ring-[#4338CA]'
                                    : ''
                                }`}
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenComments(post.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#4338CA] cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span className="tabular-nums">{post.commentsCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSharePost(post)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#4338CA] cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                        <span className="tabular-nums">{post.sharesCount}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleSave(post.id)}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        post.isSaved
                          ? 'text-[#4338CA] dark:text-blue-400'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#4338CA]'
                      }`}
                      title={post.isSaved ? 'Remove bookmark' : 'Save post'}
                    >
                      <Bookmark className={`w-4 h-4 ${post.isSaved ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  {/* Comments Section */}
                  {openCommentsPostId === post.id && (
                    <div className="pt-3 border-t border-[#DFDDD5]/70 dark:border-[#27272A] space-y-3">
                      {loadingComments ? (
                        <p className="text-xs text-slate-400">Loading comments...</p>
                      ) : (commentsByPost[post.id] ?? []).length === 0 ? (
                        <p className="text-xs text-slate-400">
                          No comments yet. Start the conversation below.
                        </p>
                      ) : (
                        <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                          {(commentsByPost[post.id] ?? []).map((c) => (
                            <div key={c.id} className="flex items-start gap-2.5 text-xs">
                              <button
                                type="button"
                                onClick={() => onOpenProfile(c.author.id)}
                                className="shrink-0 cursor-pointer"
                              >
                                <Avatar
                                  name={c.author.displayName}
                                  avatarUrl={c.author.avatarUrl}
                                  size="xs"
                                />
                              </button>
                              <div className="flex-1 bg-slate-50 dark:bg-[#09090B] rounded-lg px-3 py-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[#111115] dark:text-white">
                                    {c.author.displayName}
                                  </span>
                                  <span className="text-[11px] text-slate-400">
                                    {formatRelativeTime(c.createdAt)}
                                  </span>
                                </div>
                                <p className="text-slate-700 dark:text-slate-300 mt-0.5">
                                  {c.body}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => handleAddComment(e, post.id)}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={commentInput}
                          onChange={(e) => setCommentInput(e.target.value)}
                          placeholder="Add a comment..."
                          className="flex-1 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B] px-3 py-2 text-xs text-[#111115] dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={postingComment || !commentInput.trim()}
                          className="px-3 py-2 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                        >
                          Post
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              </article>
            ))}

            {/* Infinite scroll sentinel & manual load more */}
            <div ref={loadMoreRef} className="py-2 text-center">
              {hasMore ? (
                <button
                  type="button"
                  onClick={() => fetchPosts(page + 1, false)}
                  disabled={loadingMore}
                  className="px-4 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {loadingMore ? 'Loading more...' : 'Load More Posts'}
                </button>
              ) : (
                <p className="text-xs text-slate-400">You are all caught up.</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right Rail: Suggested Accounts & Quick Info */}
      <aside className="lg:col-span-4 space-y-5">
        <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4 sticky top-20">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white">
              Suggested Accounts
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">Live directory</span>
          </div>

          {suggestedUsers.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Invite teammates or friends to join Deep Connect to discover suggested creators here.
            </p>
          ) : (
            <div className="space-y-3.5">
              {suggestedUsers.map((person) => (
                <div
                  key={person.id}
                  className="flex items-center justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(person.id)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                  >
                    <Avatar
                      name={person.displayName}
                      avatarUrl={person.avatarUrl}
                      size="sm"
                      ring={person.presenceStatus === 'online' ? 'online' : 'none'}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#111115] dark:text-white truncate group-hover:text-[#4338CA]">
                        {person.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        @{person.username} · {person.followersCount ?? 0} followers
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleFollow(person.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        person.followStatus === 'accepted'
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                          : person.followStatus === 'pending'
                            ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                            : 'bg-[#4338CA] text-white hover:bg-[#3730A3]'
                      }`}
                    >
                      {person.followStatus === 'accepted'
                        ? 'Following'
                        : person.followStatus === 'pending'
                          ? 'Requested'
                          : 'Follow'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Trending Communities */}
          <div className="pt-4 border-t border-[#DFDDD5]/70 dark:border-[#27272A] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#111318] dark:text-white">
                Trending Communities
              </h3>
              {onOpenExplore && (
                <button
                  type="button"
                  onClick={onOpenExplore}
                  className="text-xs font-semibold text-[#2563EB] dark:text-[#818CF8] hover:underline cursor-pointer"
                >
                  Explore all
                </button>
              )}
            </div>

            {trendingCommunities.length === 0 ? (
              <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                Create or join a Deep Circle to collaborate with communities around your interests.
              </p>
            ) : (
              <div className="space-y-2.5">
                {trendingCommunities.map((comm) => (
                  <div
                    key={comm.id}
                    className="flex items-center justify-between gap-2.5 p-2.5 rounded-lg bg-[#F4F3EF] dark:bg-[#18181D] border border-[#DFDDD5]/70 dark:border-[#27272A]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#111318] dark:text-white truncate">
                        {comm.name}
                      </p>
                      <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] truncate tabular-nums">
                        {comm.category} · {comm.membersCount} members
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={joiningCommunityId === comm.id}
                      onClick={() => void handleJoinTrendingCommunity(comm.id)}
                      className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#7C3AED] hover:opacity-95 disabled:opacity-50 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                    >
                      {joiningCommunityId === comm.id ? '...' : comm.isJoined ? 'Open' : 'Join'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#DFDDD5]/70 dark:border-[#27272A] text-[11px] text-[#525763] dark:text-[#A1A1AA] space-y-1">
            <p className="font-semibold text-[#111318] dark:text-slate-200">DEEP CONNECT</p>
            <p>Developed by DEEP TECHNOLOGIES</p>
            <p>A Division of DEEP GROUPS</p>
          </div>
        </div>
      </aside>

      {/* CREATE STORY MODAL */}
      {createStoryOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111115] dark:text-white">
                Create 24-Hour Story
              </h3>
              <button
                type="button"
                onClick={() => setCreateStoryOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePublishStory} className="space-y-4">
              {/* Live Story Preview */}
              <div
                className={`relative rounded-xl overflow-hidden aspect-[9/12] max-h-72 w-full bg-gradient-to-br ${STORY_BACKGROUNDS[storyBg] || STORY_BACKGROUNDS.navy} flex items-center justify-center p-5 text-center`}
              >
                {storyPreview && storyFile ? (
                  storyFile.type.startsWith('video/') ? (
                    <video
                      src={storyPreview}
                      controls
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={storyPreview}
                      alt="Story preview"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )
                ) : (
                  <p className="text-white font-display font-semibold text-lg leading-snug">
                    {storyCaption || 'Your 24-hour story preview'}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <Film className="w-4 h-4 text-[#4338CA]" />
                  {storyFile ? 'Change Media' : 'Upload Photo / Video'}
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    onChange={handleStoryFileChange}
                    className="hidden"
                  />
                </label>

                <div className="flex items-center gap-1.5">
                  {Object.keys(STORY_BACKGROUNDS).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStoryBg(key)}
                      className={`w-6 h-6 rounded-full bg-gradient-to-br ${STORY_BACKGROUNDS[key]} cursor-pointer ${
                        storyBg === key ? 'ring-2 ring-[#4338CA] ring-offset-2' : ''
                      }`}
                      aria-label={`Background ${key}`}
                    />
                  ))}
                </div>
              </div>

              <input
                type="text"
                value={storyCaption}
                onChange={(e) => setStoryCaption(e.target.value)}
                maxLength={400}
                placeholder="Write a story caption or overlay text..."
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B] px-3.5 py-2 text-sm text-[#111115] dark:text-white"
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Story Privacy
                  </label>
                  <select
                    value={storyPrivacy}
                    onChange={(e) =>
                      setStoryPrivacy(e.target.value === 'followers' ? 'followers' : 'everyone')
                    }
                    className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-[#111115] dark:text-white"
                  >
                    <option value="everyone">Everyone</option>
                    <option value="followers">Followers Only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Highlight (Optional)
                  </label>
                  <input
                    type="text"
                    value={storyHighlightName}
                    onChange={(e) => setStoryHighlightName(e.target.value)}
                    placeholder="e.g. Travel"
                    maxLength={40}
                    className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-[#111115] dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={publishingStory || (!storyCaption.trim() && !storyFile)}
                className="w-full py-2.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {publishingStory ? 'Publishing Story...' : 'Share Story'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* FULL-SCREEN STORY VIEWER MODAL */}
      {activeGroup && activeStory && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="relative w-full max-w-md h-[82vh] max-h-[760px] rounded-2xl overflow-hidden bg-gradient-to-br from-[#09090B] to-[#3730A3] border border-white/15 flex flex-col">
            {/* Progress Segments */}
            <div className="absolute top-3 left-3 right-3 z-20 flex gap-1.5">
              {activeGroup.stories.map((st, idx) => (
                <div
                  key={st.id}
                  className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden"
                >
                  <div
                    className={`h-full bg-white transition-all ${
                      idx <= activeStoryIdx ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Header */}
            <div className="relative z-20 pt-7 px-4 pb-3 bg-gradient-to-b from-black/70 to-transparent flex items-center justify-between text-white">
              <div className="flex items-center gap-2.5">
                <Avatar
                  name={activeGroup.author.displayName}
                  avatarUrl={activeGroup.author.avatarUrl}
                  size="sm"
                />
                <div>
                  <p className="text-sm font-semibold">{activeGroup.author.displayName}</p>
                  <p className="text-[11px] text-white/75">
                    {formatRelativeTime(activeStory.createdAt)} ·{' '}
                    {activeStory.privacy === 'followers' ? 'Followers' : 'Public'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveStoryGroupIdx(null)}
                className="p-1.5 rounded-full bg-black/40 hover:bg-black/70 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Story Body */}
            <div
              className={`flex-1 relative flex items-center justify-center bg-gradient-to-br ${
                STORY_BACKGROUNDS[activeStory.backgroundStyle] || STORY_BACKGROUNDS.navy
              }`}
            >
              {activeStory.mediaUrl ? (
                activeStory.mediaType === 'video' ? (
                  <video
                    src={activeStory.mediaUrl}
                    autoPlay
                    controls
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <img
                    src={activeStory.mediaUrl}
                    alt={activeStory.caption || 'Story'}
                    className="w-full h-full object-contain"
                  />
                )
              ) : (
                <p className="px-8 text-center text-white font-display text-2xl font-bold leading-snug">
                  {activeStory.caption}
                </p>
              )}

              {activeStory.mediaUrl && activeStory.caption && (
                <div className="absolute bottom-4 left-4 right-4 px-3.5 py-2 rounded-lg bg-black/60 text-white text-sm text-center">
                  {activeStory.caption}
                </div>
              )}

              {storyActionNote && (
                <div className="absolute top-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-black/80 text-white text-xs font-semibold">
                  {storyActionNote}
                </div>
              )}

              {/* Prev / Next Navigation */}
              {activeStoryIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveStoryIdx((i) => Math.max(0, i - 1))}
                  className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 text-white hover:bg-black/80 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {activeStoryIdx < activeGroup.stories.length - 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveStoryIdx((i) => Math.min(activeGroup.stories.length - 1, i + 1))
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/50 text-white hover:bg-black/80 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Footer Controls */}
            <div className="relative z-20 p-4 bg-black/80 text-white space-y-3">
              {activeGroup.author.id === user.id ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleLoadStoryViewers}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300 hover:text-white cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      {activeStory.viewsCount ?? 0} viewers
                    </button>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={storyHighlightInput}
                        onChange={(e) => setStoryHighlightInput(e.target.value)}
                        placeholder="Highlight name"
                        className="w-32 px-2.5 py-1 rounded bg-white/10 text-xs text-white placeholder-white/50 border border-white/15"
                      />
                      <button
                        type="button"
                        onClick={handleSaveHighlight}
                        className="px-2.5 py-1 rounded bg-[#4338CA] text-xs font-semibold cursor-pointer"
                      >
                        Save Highlight
                      </button>
                    </div>
                  </div>
                  {showViewersDrawer && (
                    <div className="max-h-36 overflow-y-auto rounded-lg bg-white/10 p-2.5 space-y-2">
                      {storyViewers.length === 0 ? (
                        <p className="text-xs text-white/70">No viewers yet.</p>
                      ) : (
                        storyViewers.map((v) => (
                          <div
                            key={v.viewer.id}
                            className="flex items-center justify-between text-xs"
                          >
                            <span>
                              {v.viewer.displayName} (@{v.viewer.username})
                            </span>
                            <span>{v.reaction || formatRelativeTime(v.viewedAt)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-1">
                    {STORY_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleReactStory(emoji)}
                        className="text-lg hover:scale-125 transition-transform px-1.5 cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleReplyToStory} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={storyReplyText}
                      onChange={(e) => setStoryReplyText(e.target.value)}
                      placeholder={`Reply to ${activeGroup.author.displayName}...`}
                      className="flex-1 rounded-lg bg-white/15 border border-white/20 px-3 py-2 text-xs text-white placeholder-white/60"
                    />
                    <button
                      type="submit"
                      disabled={!storyReplyText.trim()}
                      className="p-2 rounded-lg bg-[#4338CA] disabled:opacity-40 text-white cursor-pointer"
                      aria-label="Send story reply"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REPORT POST MODAL */}
      {reportPostId !== null && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Report Post
              </h3>
              <button
                type="button"
                onClick={() => setReportPostId(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitReport} className="space-y-3">
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] px-3 py-2 text-sm text-[#111115] dark:text-white"
              >
                <option>Spam or misleading content</option>
                <option>Harassment or hate speech</option>
                <option>Inappropriate media</option>
                <option>Impersonation or fraud</option>
              </select>
              <textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
                placeholder="Additional details for moderators (optional)..."
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B] px-3 py-2 text-sm text-[#111115] dark:text-white"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
              >
                Submit Report
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
