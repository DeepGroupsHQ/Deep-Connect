import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  Calendar,
  Compass,
  Film,
  Hash,
  Loader2,
  Play,
  Plus,
  Radio,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import type {
  CommunityItem,
  ConversationSummary,
  DirectoryUser,
  LiveRoomItem,
  PostItem,
  ReelItem,
} from '../../types/deepconnect.ts';
import { Avatar } from '../Avatar.tsx';

interface DiscoverViewProps {
  initialSearchQuery?: string;
  onOpenProfile: (userId: number) => void;
  onSelectHashtag: (tag: string) => void;
  onJoinedCommunity: (conversation: ConversationSummary) => void;
  onOpenChannels?: () => void;
  onOpenReels?: () => void;
  onOpenLive?: () => void;
}

const DISCOVER_CATEGORIES = [
  'All',
  'Technology',
  'Design',
  'Creators',
  'Photography',
  'Travel',
  'Music',
  'Business',
  'General',
];

const UNIVERSE_INTERESTS = [
  'Technology',
  'AI',
  'Creators',
  'Family',
  'Travel',
  'Design',
  'Music',
  'Business',
  'Education',
  'Sports',
  'Telugu Culture',
  'Photography',
];

interface UniverseRecommendedPerson {
  id: number;
  displayName: string;
  username: string;
  avatarUrl: string;
  bio: string;
  isVerifiedBadge?: boolean;
  sharedInterests?: string[];
  interests?: string | string[];
  followStatus?: string;
}

interface UniverseRecommendedChannel {
  id: number;
  name: string;
  handle: string;
  category: string;
  isVerified: boolean;
}

interface UniverseRecommendations {
  interests?: string[];
  recommendedPeople?: UniverseRecommendedPerson[];
  people?: UniverseRecommendedPerson[];
  recommendedChannels?: UniverseRecommendedChannel[];
  channels?: UniverseRecommendedChannel[];
}

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  initialSearchQuery = '',
  onOpenProfile,
  onSelectHashtag,
  onJoinedCommunity,
  onOpenChannels,
  onOpenReels,
  onOpenLive,
}) => {
  const [query, setQuery] = useState(initialSearchQuery);
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [popularReels, setPopularReels] = useState<ReelItem[]>([]);
  const [events, setEvents] = useState<LiveRoomItem[]>([]);
  const [trendingHashtags, setTrendingHashtags] = useState<
    Array<{ tag: string; count: number }>
  >([]);
  const [communities, setCommunities] = useState<CommunityItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  // Deep Universe Interests & Recommendations
  const [myInterests, setMyInterests] = useState<string[]>([]);
  const [savingInterests, setSavingInterests] = useState(false);
  const [recs, setRecs] = useState<UniverseRecommendations | null>(null);

  // Create Community Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [commName, setCommName] = useState('');
  const [commDesc, setCommDesc] = useState('');
  const [commCategory, setCommCategory] = useState('Technology');
  const [creatingComm, setCreatingComm] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const loadRecommendations = useCallback(async () => {
    try {
      const [recData, reelsData, eventsData] = await Promise.all([
        apiFetch<UniverseRecommendations>('/api/universe/recommendations').catch(() => null),
        apiFetch<{ reels?: ReelItem[] }>('/api/reels').catch(() => ({ reels: [] })),
        apiFetch<{ rooms?: LiveRoomItem[] }>('/api/live/rooms').catch(() => ({ rooms: [] })),
      ]);
      if (recData) {
        setRecs(recData);
        setMyInterests(Array.isArray(recData.interests) ? recData.interests : []);
      }
      setPopularReels(Array.isArray(reelsData.reels) ? reelsData.reels.slice(0, 6) : []);
      setEvents(Array.isArray(eventsData.rooms) ? eventsData.rooms.slice(0, 6) : []);
    } catch {
      // non-blocking
    }
  }, []);

  const loadDiscover = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (category !== 'All') params.set('category', category);
      const data = await apiFetch<{
        users?: DirectoryUser[];
        posts?: PostItem[];
        trendingHashtags?: Array<{ tag: string; count: number }>;
        communities?: CommunityItem[];
      }>(`/api/discover?${params.toString()}`);
      setUsers(Array.isArray(data.users) ? data.users : []);
      setPosts(Array.isArray(data.posts) ? data.posts : []);
      setTrendingHashtags(Array.isArray(data.trendingHashtags) ? data.trendingHashtags : []);
      setCommunities(Array.isArray(data.communities) ? data.communities : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [query, category]);

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadDiscover();
    }, 220);
    return () => clearTimeout(t);
  }, [loadDiscover]);

  const handleToggleInterest = async (interest: string) => {
    const next = myInterests.includes(interest)
      ? myInterests.filter((i) => i !== interest)
      : [...myInterests, interest].slice(0, 12);
    setMyInterests(next);
    setSavingInterests(true);
    try {
      await apiFetch('/api/universe/interests', {
        method: 'PATCH',
        body: JSON.stringify({ interests: next }),
      });
      await loadRecommendations();
    } catch {
      showToast('Unable to save interests.');
    } finally {
      setSavingInterests(false);
    }
  };

  const handleToggleFollow = async (targetId: number) => {
    try {
      const res = await apiFetch<{ followStatus: string }>(
        `/api/users/${targetId}/follow`,
        { method: 'POST' },
      );
      setUsers((prev) =>
        prev.map((u) => (u.id === targetId ? { ...u, followStatus: res.followStatus } : u)),
      );
      showToast(res.followStatus === 'accepted' ? 'Following creator!' : 'Follow status updated.');
    } catch {
      // ignore
    }
  };

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commName.trim()) return;
    try {
      setCreatingComm(true);
      const res = await apiFetch<{ conversation: ConversationSummary }>('/api/communities', {
        method: 'POST',
        body: JSON.stringify({
          name: commName.trim(),
          description: commDesc.trim(),
          category: commCategory,
        }),
      });
      setCreateOpen(false);
      setCommName('');
      setCommDesc('');
      if (res.conversation) {
        onJoinedCommunity(res.conversation);
      }
      await loadDiscover();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create community.');
    } finally {
      setCreatingComm(false);
    }
  };

  const handleJoinCommunity = async (commId: number) => {
    try {
      const res = await apiFetch<{ conversation: ConversationSummary }>(
        `/api/communities/${commId}/join`,
        { method: 'POST' },
      );
      if (res.conversation) {
        onJoinedCommunity(res.conversation);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to join community.');
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#09090B]">
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#111115] dark:text-white flex items-center gap-2">
            <Compass className="w-5 h-5 text-[#4338CA]" />
            Deep Universe · Discover
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Interest-based recommendations for people, creators, Deep Circles, public channels, and trending posts
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] text-white text-xs font-semibold cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Circle / Community
        </button>
      </div>

      {toast && (
        <div className="px-4 py-2 rounded-lg bg-[#111115] dark:bg-blue-600 text-white text-xs font-semibold">
          {toast}
        </div>
      )}

      {/* Deep Universe Interest Picker & Personalized Recommendations */}
      <section className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#4338CA]" />
              Personalize Your Deep Universe
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select topics you care about to tune people, circle, and creator recommendations.
            </p>
          </div>
          {savingInterests && (
            <span className="text-[11px] text-[#4338CA] flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" /> Updating...
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {UNIVERSE_INTERESTS.map((interest) => {
            const active = myInterests.includes(interest);
            return (
              <button
                key={interest}
                type="button"
                onClick={() => void handleToggleInterest(interest)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#4338CA] text-white'
                    : 'bg-slate-50 dark:bg-[#09090B] text-slate-600 dark:text-slate-300 border border-[#DFDDD5] dark:border-[#27272A] hover:border-[#4338CA]'
                }`}
              >
                {active ? '✓ ' : '+ '}
                {interest}
              </button>
            );
          })}
        </div>

        {(() => {
          const recPeople = recs?.recommendedPeople ?? recs?.people ?? [];
          const recChannels = recs?.recommendedChannels ?? recs?.channels ?? [];
          if (recPeople.length === 0 && recChannels.length === 0) return null;
          return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#DFDDD5]/70 dark:border-[#27272A]">
              {recPeople.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-[#111115] dark:text-white">
                    Recommended Creators & People
                  </p>
                  <div className="space-y-2">
                    {recPeople.slice(0, 4).map((p) => {
                      const tags = Array.isArray(p.sharedInterests) && p.sharedInterests.length > 0
                        ? p.sharedInterests
                        : Array.isArray(p.interests)
                          ? p.interests
                          : typeof p.interests === 'string' && p.interests.trim()
                            ? p.interests.split(',').map((s) => s.trim()).filter(Boolean)
                            : [];
                      return (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A]"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenProfile(p.id)}
                            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                          >
                            <Avatar name={p.displayName} avatarUrl={p.avatarUrl} size="xs" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#111115] dark:text-white truncate flex items-center gap-1">
                                {p.displayName}
                                {p.isVerifiedBadge && (
                                  <BadgeCheck className="w-3.5 h-3.5 text-[#4338CA] shrink-0" />
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                @{p.username}
                                {tags.length > 0 ? ` · ${tags.slice(0, 2).join(', ')}` : ''}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleFollow(p.id)}
                            className="px-2.5 py-1 rounded-md bg-[#4338CA] text-white text-[11px] font-semibold cursor-pointer shrink-0"
                          >
                            {p.followStatus === 'accepted' ? 'Following' : 'Follow'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {recChannels.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                      <Radio className="w-3.5 h-3.5 text-[#06B6D4]" />
                      Trending Public Channels
                    </p>
                    {onOpenChannels && (
                      <button
                        type="button"
                        onClick={onOpenChannels}
                        className="text-[11px] font-semibold text-[#4338CA] hover:underline cursor-pointer"
                      >
                        Browse all →
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {recChannels.slice(0, 4).map((ch) => (
                      <div
                        key={ch.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5]/70 dark:border-[#27272A]"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#111115] dark:text-white truncate flex items-center gap-1">
                            {ch.name}
                            {ch.isVerified && (
                              <BadgeCheck className="w-3.5 h-3.5 text-[#4338CA] shrink-0" />
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            @{ch.handle} · {ch.category}
                          </p>
                        </div>
                        {onOpenChannels && (
                          <button
                            type="button"
                            onClick={onOpenChannels}
                            className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-[#111115] dark:text-white cursor-pointer shrink-0"
                          >
                            Open
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </section>

      {/* Search + Category Filter Bar */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search creators, @usernames, #hashtags, posts, or communities..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] text-sm text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {DISCOVER_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                category === cat
                  ? 'bg-[#111115] dark:bg-[#4338CA] text-white'
                  : 'bg-white dark:bg-[#111115] text-slate-600 dark:text-slate-300 border border-[#DFDDD5] dark:border-[#27272A] hover:border-[#4338CA]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#4338CA]" /> Searching Deep Universe...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 8 cols: Trending Posts & Communities */}
          <div className="lg:col-span-8 space-y-6">
            {/* Trending Hashtags */}
            {trendingHashtags.length > 0 && (
              <section className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
                <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                  <Hash className="w-4 h-4 text-[#4338CA]" />
                  Trending Hashtags
                </h2>
                <div className="flex flex-wrap gap-2">
                  {trendingHashtags.map((item) => (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => onSelectHashtag(item.tag)}
                      className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] text-xs font-semibold text-[#111115] dark:text-slate-200 hover:border-[#4338CA] hover:text-[#4338CA] cursor-pointer"
                    >
                      #{item.tag}{' '}
                      <span className="text-slate-400 font-normal tabular-nums">
                        · {item.count}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Popular Reels */}
            <section className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#111318] dark:text-white flex items-center gap-1.5">
                  <Film className="w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]" />
                  Popular Reels ({popularReels.length})
                </h2>
                {onOpenReels && (
                  <button
                    type="button"
                    onClick={onOpenReels}
                    className="text-xs font-semibold text-[#2563EB] dark:text-[#818CF8] hover:underline cursor-pointer"
                  >
                    Watch all →
                  </button>
                )}
              </div>
              {popularReels.length === 0 ? (
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                  No short reels published yet. Use Create (+) to publish the first Deep Reel.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {popularReels.map((reel) => (
                    <button
                      key={reel.id}
                      type="button"
                      onClick={() => onOpenReels?.()}
                      className="group relative aspect-[9/14] rounded-xl overflow-hidden bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] text-left cursor-pointer"
                    >
                      <div className="absolute inset-0 bg-gradient-to-b from-[#1E1B4B]/60 via-[#09090B]/40 to-black/85" />
                      <div className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-white/15 backdrop-blur-xs text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Play className="w-3.5 h-3.5 ml-0.5" />
                      </div>
                      <div className="absolute inset-x-0 bottom-0 p-3 space-y-1">
                        <p className="text-xs font-semibold text-white line-clamp-2">
                          {reel.caption || 'Deep Reel'}
                        </p>
                        <p className="text-[10px] text-slate-300 truncate tabular-nums">
                          @{reel.author.username} · {reel.viewsCount} views
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Live & Upcoming Events */}
            <section className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#111318] dark:text-white flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                  Events & Live Stages ({events.length})
                </h2>
                {onOpenLive && (
                  <button
                    type="button"
                    onClick={onOpenLive}
                    className="text-xs font-semibold text-[#2563EB] dark:text-[#818CF8] hover:underline cursor-pointer"
                  >
                    Open Deep Live →
                  </button>
                )}
              </div>
              {events.length === 0 ? (
                <p className="text-xs text-[#525763] dark:text-[#A1A1AA]">
                  No live rooms or upcoming events scheduled yet. Launch one from Create (+).
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {events.map((room) => (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => onOpenLive?.()}
                      className="p-3.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF]/70 dark:bg-[#18181D] hover:border-[#2563EB] dark:hover:border-[#7C3AED] text-left space-y-1.5 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#2563EB] dark:text-[#A78BFA] uppercase tracking-wide">
                          {room.status === 'live' ? 'Live Now' : 'Scheduled Event'}
                        </span>
                        <span className="text-[#525763] dark:text-[#A1A1AA] tabular-nums">
                          {room.participantsCount} joined
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#111318] dark:text-white truncate">
                        {room.title}
                      </p>
                      <p className="text-xs text-[#525763] dark:text-[#A1A1AA] truncate">
                        Hosted by {room.host?.displayName || 'Deep Host'} · {room.category}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Explore Posts Grid */}
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                Explore Posts ({posts.length})
              </h2>
              {posts.length === 0 ? (
                <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  No posts match this filter yet. Publish a post in Home Feed to appear in Discover.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {posts.map((post) => (
                    <div
                      key={post.id}
                      className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] overflow-hidden flex flex-col"
                    >
                      {post.mediaUrl && (
                        <div className="aspect-[16/10] bg-slate-100 dark:bg-black overflow-hidden">
                          {post.mediaType === 'video' ? (
                            <video
                              src={post.mediaUrl}
                              controls
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={post.mediaUrl}
                              alt={post.caption || 'Explore post'}
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                      )}
                      <div className="p-4 space-y-2 flex-1 flex flex-col">
                        <button
                          type="button"
                          onClick={() => onOpenProfile(post.author.id)}
                          className="flex items-center gap-2 text-left cursor-pointer"
                        >
                          <Avatar
                            name={post.author.displayName}
                            avatarUrl={post.author.avatarUrl}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                              {post.author.displayName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {post.category} · {formatRelativeTime(post.createdAt)}
                            </p>
                          </div>
                        </button>
                        {post.caption && (
                          <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-3">
                            {post.caption}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Communities */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#4338CA]" />
                  Public Communities ({communities.length})
                </h2>
              </div>
              {communities.length === 0 ? (
                <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#111115] dark:text-white">
                    No communities created yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Start a public interest community—members can discover and join directly from here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {communities.map((comm) => (
                    <div
                      key={comm.id}
                      className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="font-display text-sm font-bold text-[#111115] dark:text-white">
                          {comm.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {comm.category} · {comm.membersCount} members
                        </p>
                        {comm.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 pt-1">
                            {comm.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleJoinCommunity(comm.id)}
                        className={`w-full py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                          comm.isJoined
                            ? 'bg-slate-100 dark:bg-slate-800 text-[#111115] dark:text-white'
                            : 'bg-[#4338CA] hover:bg-[#3730A3] text-white'
                        }`}
                      >
                        {comm.isJoined ? 'Open Community Chat' : 'Join Community'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right 4 cols: Suggested Creators */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
              <h2 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                People & Creators ({users.length})
              </h2>
              {users.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No matching accounts found.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {users.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProfile(u.id)}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                      >
                        <Avatar
                          name={u.displayName}
                          avatarUrl={u.avatarUrl}
                          size="sm"
                          ring={u.presenceStatus === 'online' ? 'online' : 'none'}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#111115] dark:text-white truncate group-hover:text-[#4338CA]">
                            {u.displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            @{u.username}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFollow(u.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0 ${
                          u.followStatus === 'accepted'
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            : u.followStatus === 'pending'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                              : 'bg-[#4338CA] hover:bg-[#3730A3] text-white'
                        }`}
                      >
                        {u.followStatus === 'accepted' ? (
                          <>
                            <UserCheck className="w-3 h-3" /> Following
                          </>
                        ) : u.followStatus === 'pending' ? (
                          'Requested'
                        ) : (
                          <>
                            <UserPlus className="w-3 h-3" /> Follow
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* CREATE COMMUNITY MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111115] dark:text-white">
                Create Public Community
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCommunity} className="space-y-3">
              <input
                type="text"
                required
                minLength={2}
                value={commName}
                onChange={(e) => setCommName(e.target.value)}
                placeholder="Community name (e.g. Deep Tech Builders)"
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B] px-3.5 py-2.5 text-sm text-[#111115] dark:text-white"
              />
              <textarea
                rows={3}
                value={commDesc}
                onChange={(e) => setCommDesc(e.target.value)}
                placeholder="What is this community about?"
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B] px-3.5 py-2 text-sm text-[#111115] dark:text-white"
              />
              <select
                value={commCategory}
                onChange={(e) => setCommCategory(e.target.value)}
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] px-3 py-2 text-sm text-[#111115] dark:text-white"
              >
                {DISCOVER_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={creatingComm}
                className="w-full py-2.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-semibold cursor-pointer"
              >
                {creatingComm ? 'Creating...' : 'Create & Open Community'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
    </div>
  );
};
