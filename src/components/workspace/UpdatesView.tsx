import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Lock,
  Plus,
  Radio,
  Send,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react';
import { UserAvatar } from '../BrandLogo.tsx';
import { apiFetch, apiUpload, formatRelativeTime } from '../../lib/api.ts';
import type {
  ChannelSummary,
  StoryGroup,
  StoryViewerItem,
  UserProfile,
} from '../../types/deepconnect.ts';

interface UpdatesViewProps {
  currentUser: UserProfile;
  onStartDirectChat: (userId: number, initialMessage?: string) => Promise<void>;
  onOpenChannels: () => void;
  onOpenProfile: (userId: number) => void;
}

const STATUS_BACKGROUNDS: Array<{ id: string; label: string; cls: string }> = [
  { id: 'navy', label: 'Deep Navy', cls: 'bg-gradient-to-br from-[#111115] via-[#13294B] to-[#4338CA]' },
  { id: 'electric', label: 'Electric Blue', cls: 'bg-gradient-to-br from-[#4338CA] via-[#06B6D4] to-[#7C3AED]' },
  { id: 'violet', label: 'Cyan Purple', cls: 'bg-gradient-to-br from-[#4F46E5] via-[#7C3AED] to-[#0EA5E9]' },
  { id: 'emerald', label: 'Emerald Night', cls: 'bg-gradient-to-br from-[#064E3B] via-[#0D9488] to-[#111115]' },
  { id: 'amber', label: 'Sunset Glow', cls: 'bg-gradient-to-br from-[#B45309] via-[#DB2777] to-[#4C1D95]' },
];

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '👏', '😮', '🙏'];

function bgClassForStyle(style?: string): string {
  return STATUS_BACKGROUNDS.find((b) => b.id === style)?.cls || STATUS_BACKGROUNDS[0].cls;
}

export const UpdatesView: React.FC<UpdatesViewProps> = ({
  currentUser,
  onStartDirectChat,
  onOpenChannels,
  onOpenProfile,
}) => {
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Composer modal
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<'text' | 'media'>('text');
  const [caption, setCaption] = useState('');
  const [bgStyle, setBgStyle] = useState('electric');
  const [privacy, setPrivacy] = useState<'everyone' | 'followers'>(
    currentUser.storyPrivacy === 'followers' ? 'followers' : 'everyone',
  );
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [publishing, setPublishing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Viewer modal
  const [viewingGroupIdx, setViewingGroupIdx] = useState<number | null>(null);
  const [viewingStoryIdx, setViewingStoryIdx] = useState(0);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersList, setViewersList] = useState<StoryViewerItem[]>([]);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [reactionToast, setReactionToast] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [storiesRes, chanRes] = await Promise.all([
        apiFetch<{ groups: StoryGroup[] }>('/api/stories'),
        apiFetch<{ channels: ChannelSummary[] }>('/api/channels'),
      ]);
      setGroups(storiesRes.groups || []);
      setChannels(chanRes.channels || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load status updates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeGroup = viewingGroupIdx !== null ? groups[viewingGroupIdx] ?? null : null;
  const activeStory = activeGroup ? activeGroup.stories[viewingStoryIdx] ?? null : null;

  useEffect(() => {
    if (!activeStory) return;
    void apiFetch(`/api/stories/${activeStory.id}/view`, {
      method: 'POST',
      body: JSON.stringify({}),
    }).catch(() => {});
  }, [activeStory?.id]);

  const handlePublishStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (composerMode === 'text' && !caption.trim()) return;
    if (composerMode === 'media' && !mediaFile) return;
    setPublishing(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('caption', caption.trim());
      form.append('backgroundStyle', bgStyle);
      form.append('privacy', privacy);
      if (composerMode === 'media' && mediaFile) {
        form.append('media', mediaFile);
      }
      await apiUpload('/api/stories', form, 'POST');
      setCaption('');
      setMediaFile(null);
      setComposerOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish status.');
    } finally {
      setPublishing(false);
    }
  };

  const handleOpenViewers = async (storyId: number) => {
    setViewersOpen(true);
    setLoadingViewers(true);
    try {
      const data = await apiFetch<{ viewers: StoryViewerItem[] }>(
        `/api/stories/${storyId}/views`,
      );
      setViewersList(data.viewers || []);
    } catch {
      setViewersList([]);
    } finally {
      setLoadingViewers(false);
    }
  };

  const handleReactStatus = async (emoji: string) => {
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/view`, {
        method: 'POST',
        body: JSON.stringify({ reaction: emoji }),
      });
      setReactionToast(`Reacted ${emoji}`);
      setTimeout(() => setReactionToast(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleReplyStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !activeStory || !replyDraft.trim()) return;
    setSendingReply(true);
    try {
      const snippet = activeStory.caption
        ? `"${activeStory.caption.slice(0, 48)}"`
        : 'your 24h status';
      await onStartDirectChat(
        activeGroup.author.id,
        `Replying to ${snippet}: ${replyDraft.trim()}`,
      );
      setReplyDraft('');
      setViewingGroupIdx(null);
    } finally {
      setSendingReply(false);
    }
  };

  const handleDeleteStatus = async (storyId: number) => {
    try {
      await apiFetch(`/api/stories/${storyId}`, { method: 'DELETE' });
      setViewingGroupIdx(null);
      await loadData();
    } catch {
      // ignore
    }
  };

  const myGroupIndex = groups.findIndex((g) => g.author.id === currentUser.id);
  const myGroup = myGroupIndex >= 0 ? groups[myGroupIndex] : null;
  const contactGroups = groups
    .map((g, idx) => ({ group: g, idx }))
    .filter((item) => item.group.author.id !== currentUser.id);

  const followedChannels = channels.filter((c) => c.isFollowing);

  return (
    <div className="h-full overflow-y-auto bg-[#F4F3EF] dark:bg-[#09090B] p-5 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#111115] dark:text-white">
              Status & Updates
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Share photo, video, and text status updates that automatically disappear after 24 hours.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setComposerMode('text');
                setComposerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#111115] dark:text-white bg-white dark:bg-[#111115] border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Type className="w-3.5 h-3.5 text-[#4338CA]" />
              Text Status
            </button>
            <button
              type="button"
              onClick={() => {
                setComposerMode('media');
                setComposerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#4338CA] to-[#7C3AED] hover:opacity-95 rounded-lg cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Photo / Video Status
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {/* My Status Card */}
        <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (myGroup) {
                  setViewingGroupIdx(myGroupIndex);
                  setViewingStoryIdx(0);
                  setViewersOpen(false);
                } else {
                  setComposerOpen(true);
                }
              }}
              className="relative shrink-0 cursor-pointer"
            >
              <div
                className={`p-0.5 rounded-full ${
                  myGroup
                    ? 'bg-gradient-to-tr from-[#4338CA] via-[#06B6D4] to-[#7C3AED]'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              >
                <div className="p-0.5 rounded-full bg-white dark:bg-[#111115]">
                  <UserAvatar
                    name={currentUser.displayName}
                    avatarUrl={currentUser.avatarUrl}
                    size="lg"
                  />
                </div>
              </div>
              {!myGroup && (
                <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#4338CA] text-white flex items-center justify-center border-2 border-white dark:border-[#111115]">
                  <Plus className="w-3.5 h-3.5" />
                </span>
              )}
            </button>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#111115] dark:text-white">
                My Status
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {myGroup
                  ? `${myGroup.stories.length} active update${myGroup.stories.length > 1 ? 's' : ''} · Updated ${formatRelativeTime(myGroup.stories[myGroup.stories.length - 1].createdAt)}`
                  : 'Tap to add a photo, video, or text status visible for 24 hours'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {myGroup && (
              <button
                type="button"
                onClick={() => {
                  setViewingGroupIdx(myGroupIndex);
                  setViewingStoryIdx(0);
                  setViewersOpen(false);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-[#4338CA] dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
              >
                View ({myGroup.stories.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg cursor-pointer"
            >
              Add Update
            </button>
          </div>
        </div>

        {/* Contact Status Updates */}
        <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#06B6D4]" />
              Recent Updates from Contacts ({contactGroups.length})
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Auto-expires after 24h
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-44 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : contactGroups.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-semibold text-[#111115] dark:text-white">
                No contact updates right now
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                When people you follow share a 24-hour status, their updates will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {contactGroups.map(({ group, idx }) => {
                const latest = group.stories[group.stories.length - 1];
                return (
                  <button
                    key={group.author.id}
                    type="button"
                    onClick={() => {
                      setViewingGroupIdx(idx);
                      setViewingStoryIdx(0);
                      setViewersOpen(false);
                    }}
                    className="group relative h-52 rounded-xl overflow-hidden border border-[#DFDDD5] dark:border-[#27272A] text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                  >
                    {latest.mediaUrl && latest.mediaType === 'image' ? (
                      <img
                        src={latest.mediaUrl}
                        alt={group.author.displayName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div
                        className={`w-full h-full p-3 flex items-center justify-center text-center text-white text-xs font-semibold ${bgClassForStyle(latest.backgroundStyle)}`}
                      >
                        <span className="line-clamp-4">{latest.caption || 'Video status'}</span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/30" />
                    <div className="absolute top-2.5 left-2.5">
                      <div
                        className={`p-0.5 rounded-full ${
                          group.hasUnseen
                            ? 'bg-gradient-to-tr from-[#4338CA] via-[#06B6D4] to-[#7C3AED]'
                            : 'bg-white/50'
                        }`}
                      >
                        <UserAvatar
                          name={group.author.displayName}
                          avatarUrl={group.author.avatarUrl}
                          size="xs"
                        />
                      </div>
                    </div>
                    <div className="absolute bottom-2.5 inset-x-2.5">
                      <p className="text-xs font-semibold text-white truncate">
                        {group.author.displayName}
                      </p>
                      <p className="text-[10px] text-slate-200/90">
                        {formatRelativeTime(latest.createdAt)} · {group.stories.length} update
                        {group.stories.length > 1 ? 's' : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Channels Highlights Strip */}
        <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#7C3AED]" />
                Public Channels
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Stay updated on announcements from creators, teams, and organizations.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenChannels}
              className="px-3 py-1.5 text-xs font-semibold text-[#4338CA] dark:text-blue-400 hover:underline cursor-pointer shrink-0"
            >
              Explore Channels →
            </button>
          </div>

          {followedChannels.length === 0 ? (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A]">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                You aren’t following any channels yet. Browse or launch your own broadcast channel.
              </p>
              <button
                type="button"
                onClick={onOpenChannels}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#111115] dark:bg-[#4338CA] rounded-lg cursor-pointer shrink-0"
              >
                Open Channels
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
              {followedChannels.slice(0, 5).map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={onOpenChannels}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-lg cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar name={ch.name} avatarUrl={ch.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#111115] dark:text-white truncate">
                        {ch.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {ch.latestPost?.body || ch.description || `@${ch.handle}`}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                    {ch.followersCount} followers
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Status Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Create 24-Hour Status
              </h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#09090B]">
              <button
                type="button"
                onClick={() => setComposerMode('text')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  composerMode === 'text'
                    ? 'bg-white dark:bg-[#4338CA] text-[#111115] dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                Text Status
              </button>
              <button
                type="button"
                onClick={() => setComposerMode('media')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  composerMode === 'media'
                    ? 'bg-white dark:bg-[#4338CA] text-[#111115] dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                Photo / Video
              </button>
            </div>

            <form onSubmit={handlePublishStatus} className="space-y-4">
              {composerMode === 'text' ? (
                <>
                  <div
                    className={`rounded-xl p-6 min-h-[160px] flex items-center justify-center ${bgClassForStyle(bgStyle)}`}
                  >
                    <textarea
                      rows={4}
                      maxLength={320}
                      required
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="Type a status update..."
                      className="w-full bg-transparent text-white placeholder-white/70 text-center text-base font-semibold focus:outline-none resize-none"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    {STATUS_BACKGROUNDS.map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        title={bg.label}
                        onClick={() => setBgStyle(bg.id)}
                        className={`w-7 h-7 rounded-full cursor-pointer ${bg.cls} ${
                          bgStyle === bg.id ? 'ring-2 ring-offset-2 ring-[#4338CA]' : ''
                        }`}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-10 px-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#4338CA] text-center space-y-1.5 cursor-pointer"
                  >
                    <Camera className="w-7 h-7 text-[#4338CA] mx-auto" />
                    <p className="text-xs font-semibold text-[#111115] dark:text-white">
                      {mediaFile ? mediaFile.name : 'Choose a photo or short video'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      JPG, PNG, WebP, GIF, MP4, WebM
                    </p>
                  </button>
                  <input
                    type="text"
                    maxLength={240}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Add an optional caption..."
                    className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                  />
                </>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {privacy === 'followers' ? (
                    <Lock className="w-3.5 h-3.5 text-[#4338CA]" />
                  ) : (
                    <Users className="w-3.5 h-3.5 text-[#06B6D4]" />
                  )}
                  <select
                    value={privacy}
                    onChange={(e) => setPrivacy(e.target.value as 'everyone' | 'followers')}
                    className="bg-transparent font-semibold text-[#111115] dark:text-white focus:outline-none"
                  >
                    <option value="everyone" className="text-slate-900">
                      Everyone
                    </option>
                    <option value="followers" className="text-slate-900">
                      Followers / Contacts only
                    </option>
                  </select>
                </label>

                <button
                  type="submit"
                  disabled={publishing}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4338CA] hover:bg-[#3730A3] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {publishing ? 'Publishing...' : 'Publish Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Status Viewer Modal */}
      {activeGroup && activeStory && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="relative w-full max-w-md h-[82vh] max-h-[680px] rounded-2xl overflow-hidden bg-[#111115] flex flex-col border border-white/15">
            {/* Progress bars */}
            <div className="absolute top-2.5 inset-x-3 z-20 flex gap-1">
              {activeGroup.stories.map((st, idx) => (
                <div
                  key={st.id}
                  className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className={`h-full bg-white transition-all ${
                      idx <= viewingStoryIdx ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Top Author Bar */}
            <div className="relative z-20 pt-6 px-4 pb-3 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent">
              <button
                type="button"
                onClick={() => {
                  setViewingGroupIdx(null);
                  onOpenProfile(activeGroup.author.id);
                }}
                className="flex items-center gap-2.5 text-left cursor-pointer"
              >
                <UserAvatar
                  name={activeGroup.author.displayName}
                  avatarUrl={activeGroup.author.avatarUrl}
                  size="sm"
                />
                <div>
                  <p className="text-xs font-bold text-white">
                    {activeGroup.author.displayName}
                  </p>
                  <p className="text-[10px] text-slate-300">
                    {formatRelativeTime(activeStory.createdAt)} ·{' '}
                    {activeStory.privacy === 'followers' ? 'Contacts only' : 'Public'}
                  </p>
                </div>
              </button>
              <div className="flex items-center gap-1">
                {activeGroup.author.id === currentUser.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteStatus(activeStory.id)}
                    title="Delete status"
                    className="p-1.5 rounded-lg text-rose-300 hover:bg-white/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setViewingGroupIdx(null);
                    setViewersOpen(false);
                  }}
                  className="p-1.5 rounded-lg text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Story Body */}
            <div className="flex-1 relative flex items-center justify-center overflow-hidden">
              {activeStory.mediaUrl && activeStory.mediaType === 'image' ? (
                <img
                  src={activeStory.mediaUrl}
                  alt={activeStory.caption || 'Status'}
                  className="w-full h-full object-contain bg-black"
                />
              ) : activeStory.mediaUrl && activeStory.mediaType === 'video' ? (
                <video
                  src={activeStory.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <div
                  className={`w-full h-full flex items-center justify-center p-8 text-center text-white text-xl font-display font-bold leading-snug ${bgClassForStyle(activeStory.backgroundStyle)}`}
                >
                  {activeStory.caption}
                </div>
              )}

              {/* Prev / Next Navigation */}
              {viewingStoryIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setViewingStoryIdx((i) => i - 1)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40 text-white hover:bg-black/60 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {viewingStoryIdx < activeGroup.stories.length - 1 && (
                <button
                  type="button"
                  onClick={() => setViewingStoryIdx((i) => i + 1)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40 text-white hover:bg-black/60 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}

              {reactionToast && (
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/75 text-white text-xs font-semibold">
                  {reactionToast}
                </div>
              )}
            </div>

            {/* Caption overlay for media */}
            {activeStory.mediaUrl && activeStory.caption && (
              <div className="px-4 py-2 bg-black/70 text-center text-xs text-white">
                {activeStory.caption}
              </div>
            )}

            {/* Bottom Controls: Viewers (if owner) OR React & Reply */}
            <div className="p-3 bg-[#09090B] border-t border-white/10 space-y-2.5">
              {activeGroup.author.id === currentUser.id ? (
                <button
                  type="button"
                  onClick={() => void handleOpenViewers(activeStory.id)}
                  className="w-full py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/15 rounded-lg flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-[#06B6D4]" />
                  Viewers ({activeStory.viewsCount ?? 0})
                </button>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-2">
                    {QUICK_REACTIONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => void handleReactStatus(em)}
                        className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-base cursor-pointer"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleReplyStatus} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder={`Reply to ${activeGroup.author.displayName}...`}
                      className="flex-1 px-3 py-2 text-xs rounded-lg bg-white/10 border border-white/15 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyDraft.trim()}
                      className="p-2 rounded-lg bg-[#4338CA] text-white disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </>
              )}
            </div>

            {/* Viewers Drawer */}
            {viewersOpen && (
              <div className="absolute inset-x-0 bottom-0 h-1/2 bg-[#111115] border-t border-white/15 p-4 flex flex-col z-30">
                <div className="flex items-center justify-between pb-2 border-b border-white/10">
                  <p className="text-xs font-bold text-white">
                    Viewed by ({viewersList.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setViewersOpen(false)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-white/10 pt-2">
                  {loadingViewers ? (
                    <p className="text-xs text-slate-400 py-4 text-center">Loading viewers...</p>
                  ) : viewersList.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">No views yet.</p>
                  ) : (
                    viewersList.map((v) => (
                      <div
                        key={v.viewer.id}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            name={v.viewer.displayName}
                            avatarUrl={v.viewer.avatarUrl}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">
                              {v.viewer.displayName}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {formatRelativeTime(v.viewedAt)}
                            </p>
                          </div>
                        </div>
                        {v.reaction && <span className="text-base">{v.reaction}</span>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
