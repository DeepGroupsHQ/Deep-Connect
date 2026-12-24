import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  BadgeCheck,
  BarChart3,
  Bell,
  BellOff,
  Check,
  Copy,
  Eye,
  FileText,
  Flag,
  KeyRound,
  Lock,
  MessageCircle,
  Mic,
  Music2,
  Paperclip,
  Plus,
  QrCode,
  Radio,
  Search,
  Send,
  Shield,
  Square,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { UserAvatar } from '../BrandLogo.tsx';
import { SpotifyEmbedCard } from './SpotifyEmbedCard.tsx';
import { AnimatedAudioWaveform } from './chat/AnimatedAudioWaveform.tsx';
import { CircularVideoPlayer } from './chat/CircularVideoPlayer.tsx';
import { VideoReplyModal, type VideoReplyPayload } from './chat/VideoReplyModal.tsx';
import { VideoReplyPreviewModal } from './chat/VideoReplyPreviewModal.tsx';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext.tsx';
import { formatSpotifyAttachmentMessage } from '../../lib/spotify.ts';
import { apiFetch, formatRelativeTime, getActiveBearerToken } from '../../lib/api.ts';
import type {
  ChannelAnalytics,
  ChannelCommentItem,
  ChannelMemberItem,
  ChannelPollItem,
  ChannelPostItem,
  ChannelSummary,
} from '../../types/deepconnect.ts';

const CHANNEL_CATEGORIES = [
  'Technology',
  'News & Media',
  'Business',
  'Education',
  'Entertainment',
  'Sports',
  'Local Updates',
];

const CHANNEL_REACTIONS = ['👍', '❤️', '🔥', '😂', '😮', '🎉', '🎵', '🙏'];

interface ChannelsViewProps {
  autoOpenCreateToken?: number;
}

export const ChannelsView: React.FC<ChannelsViewProps> = ({ autoOpenCreateToken }) => {
  const { openMusicBrowser } = useMusicPlayer();
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [posts, setPosts] = useState<ChannelPostItem[]>([]);
  const [polls, setPolls] = useState<ChannelPollItem[]>([]);
  const [activeTab, setActiveTab] = useState<'updates' | 'polls'>('updates');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'following'>('all');
  const [loading, setLoading] = useState(true);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Channel Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState('Technology');
  const [newPrivate, setNewPrivate] = useState(false);
  const [newAllowComments, setNewAllowComments] = useState(true);
  const [creating, setCreating] = useState(false);

  // Join by Code Modal
  const [joinCodeOpen, setJoinCodeOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');

  // Share & QR Modal
  const [shareOpen, setShareOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Analytics & Admin Members Modal
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [analytics, setAnalytics] = useState<ChannelAnalytics | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);
  const [channelMembers, setChannelMembers] = useState<ChannelMemberItem[]>([]);

  // Create Poll Modal
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsInput, setPollOptionsInput] = useState(['', '']);
  const [pollAllowMulti, setPollAllowMulti] = useState(false);

  // Comments Drawer per Post
  const [openCommentPostId, setOpenCommentPostId] = useState<number | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<number, ChannelCommentItem[]>>({});
  const [commentDraft, setCommentDraft] = useState('');
  const [videoReplyPost, setVideoReplyPost] = useState<ChannelPostItem | null>(null);
  const [pendingChannelVideoPreview, setPendingChannelVideoPreview] = useState<{
    post: ChannelPostItem;
    payload: VideoReplyPayload;
  } | null>(null);

  // Report Channel Modal
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or misleading broadcasts');
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    if (autoOpenCreateToken && autoOpenCreateToken > 0) {
      setCreateOpen(true);
    }
  }, [autoOpenCreateToken]);

  // Channel Broadcast Composer + Voice Recording
  const [postBody, setPostBody] = useState('');
  const [postMedia, setPostMedia] = useState<File | null>(null);
  const [posting, setPosting] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const loadChannels = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    try {
      const url = q.trim()
        ? `/api/channels?q=${encodeURIComponent(q.trim())}`
        : '/api/channels';
      const data = await apiFetch<{ channels: ChannelSummary[] }>(url);
      setChannels(data.channels || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load channels.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadChannelFeed = useCallback(async (channelId: number) => {
    setLoadingPosts(true);
    try {
      const [postRes, pollRes] = await Promise.all([
        apiFetch<{ posts: ChannelPostItem[] }>(`/api/channels/${channelId}/posts`),
        apiFetch<{ polls: ChannelPollItem[] }>(`/api/channels/${channelId}/polls`),
      ]);
      setPosts(postRes.posts || []);
      setPolls(pollRes.polls || []);
    } catch {
      setPosts([]);
      setPolls([]);
    } finally {
      setLoadingPosts(false);
    }
  }, []);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (selectedId) {
      setOpenCommentPostId(null);
      void loadChannelFeed(selectedId);
    }
  }, [selectedId, loadChannelFeed]);

  const activeChannel = channels.find((c) => c.id === selectedId) ?? null;
  const visibleChannels = channels.filter((c) =>
    filter === 'following' ? c.isFollowing : true,
  );
  const isAdmin =
    activeChannel && (activeChannel.myRole === 'owner' || activeChannel.myRole === 'admin');
  const isOwner = activeChannel && activeChannel.myRole === 'owner';

  const shareUrl = activeChannel
    ? `${window.location.origin}/?channel=${encodeURIComponent(activeChannel.handle)}`
    : '';

  useEffect(() => {
    if (!shareOpen || !shareUrl) return;
    void QRCode.toDataURL(shareUrl, { width: 220, margin: 2 }).then(setQrDataUrl).catch(() => {});
  }, [shareOpen, shareUrl]);

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await apiFetch<{ channel: { id: number } }>('/api/channels', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          category: newCat,
          isPrivate: newPrivate,
          allowComments: newAllowComments,
        }),
      });
      setNewName('');
      setNewDesc('');
      setNewPrivate(false);
      setNewAllowComments(true);
      setCreateOpen(false);
      setNotice('Broadcast channel created.');
      await loadChannels(search);
      setSelectedId(res.channel.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create channel.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setError(null);
    try {
      const res = await apiFetch<{ channelId: number; name: string }>('/api/channels/join-code', {
        method: 'POST',
        body: JSON.stringify({ code: codeInput.trim() }),
      });
      setCodeInput('');
      setJoinCodeOpen(false);
      setNotice(`Joined ${res.name}.`);
      await loadChannels(search);
      setSelectedId(res.channelId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Channel not found.');
    }
  };

  const handleToggleFollow = async (ch: ChannelSummary) => {
    try {
      if (ch.isFollowing) {
        await apiFetch(`/api/channels/${ch.id}/follow`, { method: 'DELETE' });
      } else {
        await apiFetch(`/api/channels/${ch.id}/follow`, { method: 'POST' });
      }
      await loadChannels(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update channel subscription.');
    }
  };

  const handleToggleMute = async () => {
    if (!activeChannel) return;
    try {
      const res = await apiFetch<{ isMuted: boolean }>(`/api/channels/${activeChannel.id}/mute`, {
        method: 'PATCH',
        body: JSON.stringify({ isMuted: !activeChannel.isMuted }),
      });
      setNotice(res.isMuted ? 'Channel notifications muted.' : 'Channel notifications unmuted.');
      await loadChannels(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update notification preference.');
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (recordingVoice) {
      mediaRecorderRef.current?.stop();
      setRecordingVoice(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `voice-update-${Date.now()}.webm`, { type: 'audio/webm' });
        setPostMedia(file);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingVoice(true);
    } catch {
      setError('Microphone permission denied or unavailable.');
    }
  };

  const handlePublishUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || (!postBody.trim() && !postMedia)) return;
    setPosting(true);
    setError(null);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Sign in required.');
      let res: Response;
      if (postMedia) {
        const form = new FormData();
        form.append('body', postBody.trim());
        form.append('media', postMedia);
        res = await fetch(`/api/channels/${activeChannel.id}/posts`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Firebase-Id-Token': token,
          },
          body: form,
        });
      } else {
        res = await fetch(`/api/channels/${activeChannel.id}/posts`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Firebase-Id-Token': token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ body: postBody.trim() }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to publish update.');
      setPostBody('');
      setPostMedia(null);
      await Promise.all([loadChannelFeed(activeChannel.id), loadChannels(search)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish channel update.');
    } finally {
      setPosting(false);
    }
  };

  const handleReactPost = async (postId: number, emoji: string) => {
    try {
      await apiFetch(`/api/channels/posts/${postId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
      if (activeChannel) await loadChannelFeed(activeChannel.id);
    } catch {
      // ignore
    }
  };

  const handleToggleComments = async (postId: number) => {
    if (openCommentPostId === postId) {
      setOpenCommentPostId(null);
      return;
    }
    setOpenCommentPostId(postId);
    try {
      const res = await apiFetch<{ comments: ChannelCommentItem[] }>(
        `/api/channels/posts/${postId}/comments`,
      );
      setCommentsByPost((prev) => ({ ...prev, [postId]: res.comments || [] }));
    } catch {
      // ignore
    }
  };

  const handleSubmitComment = async (e: React.FormEvent, postId: number) => {
    e.preventDefault();
    if (!commentDraft.trim()) return;
    try {
      const res = await apiFetch<{ comment: ChannelCommentItem }>(
        `/api/channels/posts/${postId}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ body: commentDraft.trim() }),
        },
      );
      setCommentDraft('');
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), res.comment],
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentsCount: (p.commentsCount || 0) + 1 } : p)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add comment.');
    }
  };

  const handleSendChannelVideoReply = async (
    post: ChannelPostItem,
    payload: VideoReplyPayload,
  ) => {
    setError(null);
    const token = await getActiveBearerToken();
    if (!token) throw new Error('Sign in required to send a video reply.');

    const form = new FormData();
    form.append('video', payload.file);
    form.append('body', payload.caption || '');
    form.append('reactionEmoji', payload.reactionEmoji || '');
    form.append('replyKind', payload.kind);

    const res = await fetch(`/api/channels/posts/${post.id}/comments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Firebase-Id-Token': token,
      },
      body: form,
    });
    const data = (await res.json().catch(() => ({}))) as {
      comment?: ChannelCommentItem;
      error?: string;
    };
    if (!res.ok || !data.comment) {
      throw new Error(data.error || 'Unable to post video reply.');
    }

    setOpenCommentPostId(post.id);
    setCommentsByPost((prev) => ({
      ...prev,
      [post.id]: [...(prev[post.id] || []), data.comment!],
    }));
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, commentsCount: (p.commentsCount || 0) + 1 } : p)),
    );
    setVideoReplyPost(null);
    setNotice(
      payload.kind === 'video_reaction'
        ? 'Video reaction posted to channel update.'
        : 'Video reply posted to channel update.',
    );
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel) return;
    const cleanOpts = pollOptionsInput.map((x) => x.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleanOpts.length < 2) {
      setError('Enter a poll question and at least 2 options.');
      return;
    }
    try {
      await apiFetch(`/api/channels/${activeChannel.id}/polls`, {
        method: 'POST',
        body: JSON.stringify({
          question: pollQuestion.trim(),
          options: cleanOpts,
          allowMultiple: pollAllowMulti,
        }),
      });
      setPollQuestion('');
      setPollOptionsInput(['', '']);
      setPollAllowMulti(false);
      setPollOpen(false);
      setActiveTab('polls');
      await loadChannelFeed(activeChannel.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create poll.');
    }
  };

  const handleVotePoll = async (pollId: number, optionId: number) => {
    if (!activeChannel) return;
    try {
      await apiFetch(`/api/channels/polls/${pollId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      await loadChannelFeed(activeChannel.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cast vote.');
    }
  };

  const openAnalytics = async () => {
    if (!activeChannel) return;
    setAnalyticsOpen(true);
    try {
      const res = await apiFetch<{ analytics: ChannelAnalytics }>(
        `/api/channels/${activeChannel.id}/analytics`,
      );
      setAnalytics(res.analytics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.');
    }
  };

  const openMembersPanel = async () => {
    if (!activeChannel) return;
    setMembersOpen(true);
    try {
      const res = await apiFetch<{ members: ChannelMemberItem[] }>(
        `/api/channels/${activeChannel.id}/members`,
      );
      setChannelMembers(res.members || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load channel members.');
    }
  };

  const handleUpdateMemberRole = async (userId: number, role: 'admin' | 'follower') => {
    if (!activeChannel) return;
    try {
      await apiFetch(`/api/channels/${activeChannel.id}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await openMembersPanel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  const handleReportChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          channelId: activeChannel.id,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      setReportOpen(false);
      setReportDetails('');
      setNotice('Channel report submitted to Trust & Safety.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    }
  };

  return (
    <div className="h-full flex bg-[#F4F3EF] dark:bg-[#09090B] overflow-hidden">
      {/* Left Directory Column */}
      <aside
        className={`${
          activeChannel ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 flex-col border-r border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] shrink-0`}
      >
        <div className="p-4 border-b border-[#DFDDD5] dark:border-[#27272A] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#111115] dark:text-white flex items-center gap-2">
              <Radio className="w-5 h-5 text-[#0866FF]" />
              Channels
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setJoinCodeOpen(true)}
                title="Join private channel by code"
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0866FF] hover:bg-[#0653D6] rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                void loadChannels(e.target.value);
              }}
              placeholder="Search channels or invite code..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#09090B] text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
            />
          </div>

          <div className="flex gap-1.5">
            {(['all', 'following'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  filter === tab
                    ? 'bg-[#0866FF] text-white'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                }`}
              >
                {tab === 'all' ? 'Discover All' : 'Following'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]/80">
          {loading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-16 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
                />
              ))}
            </div>
          ) : visibleChannels.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-[#111115] dark:text-white">
                No channels found
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create a public or private broadcast channel for announcements, voice notes, polls, and documents.
              </p>
            </div>
          ) : (
            visibleChannels.map((ch) => (
              <div
                key={ch.id}
                onClick={() => setSelectedId(ch.id)}
                className={`p-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  selectedId === ch.id
                    ? 'bg-blue-50/80 dark:bg-[#0866FF]/20'
                    : 'hover:bg-slate-50 dark:hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar name={ch.name} avatarUrl={ch.avatarUrl} size="md" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#111115] dark:text-white truncate flex items-center gap-1">
                      {ch.isPrivate && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                      <span className="truncate">{ch.name}</span>
                      {ch.isVerified && (
                        <BadgeCheck className="w-3.5 h-3.5 text-[#0866FF] shrink-0" />
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {ch.latestPost?.body || ch.description || ch.category}
                    </p>
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      {ch.followersCount} followers · {ch.category}
                    </p>
                  </div>
                </div>
                {ch.myRole !== 'owner' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleFollow(ch);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md shrink-0 cursor-pointer ${
                      ch.isFollowing
                        ? 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        : 'bg-[#0866FF] text-white'
                    }`}
                  >
                    {ch.isFollowing ? 'Following' : 'Follow'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Right Channel Feed */}
      <section className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {error && (
          <div className="m-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {notice && (
          <div className="m-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-200 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {!activeChannel ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#07152F] via-[#0866FF] to-[#6428E8] text-white flex items-center justify-center">
              <Radio className="w-7 h-7" />
            </div>
            <h3 className="font-display text-xl font-bold text-[#111115] dark:text-white">
              Deep Connect Broadcast Channels
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md">
              Follow public or invite-only channels for rich media broadcasts, voice updates, documents, live polls, and analytics.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0866FF] hover:bg-[#0653D6] rounded-lg cursor-pointer"
              >
                Create Channel
              </button>
              <button
                type="button"
                onClick={() => setJoinCodeOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-[#111115] dark:text-white border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Join by Code
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Channel Header */}
            <header className="px-4 sm:px-5 py-3 bg-white dark:bg-[#111115] border-b border-[#DFDDD5] dark:border-[#27272A] space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="md:hidden text-xs font-semibold text-[#0866FF] cursor-pointer"
                  >
                    ← Back
                  </button>
                  <UserAvatar
                    name={activeChannel.name}
                    avatarUrl={activeChannel.avatarUrl}
                    size="md"
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white flex items-center gap-1.5 truncate">
                      {activeChannel.isPrivate && <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                      <span className="truncate">{activeChannel.name}</span>
                      {activeChannel.isVerified && (
                        <BadgeCheck className="w-4 h-4 text-[#0866FF] shrink-0" />
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Users className="w-3 h-3" />
                      <span className="tabular-nums">{activeChannel.followersCount} followers</span>
                      <span>·</span>
                      <span>@{activeChannel.handle}</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShareOpen(true)}
                    title="Share link & QR code"
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" />
                  </button>

                  {activeChannel.isFollowing && (
                    <button
                      type="button"
                      onClick={() => void handleToggleMute()}
                      title={activeChannel.isMuted ? 'Unmute notifications' : 'Mute notifications'}
                      className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {activeChannel.isMuted ? (
                        <BellOff className="w-4 h-4 text-amber-500" />
                      ) : (
                        <Bell className="w-4 h-4" />
                      )}
                    </button>
                  )}

                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => void openAnalytics()}
                        title="Channel Analytics"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <BarChart3 className="w-3.5 h-3.5 text-[#0866FF]" />
                        Stats
                      </button>
                      <button
                        type="button"
                        onClick={() => void openMembersPanel()}
                        title="Admins & Followers"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5 text-[#6428E8]" />
                        Admins
                      </button>
                    </>
                  )}

                  {activeChannel.myRole !== 'owner' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleToggleFollow(activeChannel)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer shrink-0 ${
                          activeChannel.isFollowing
                            ? 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            : 'bg-[#0866FF] text-white'
                        }`}
                      >
                        {activeChannel.isFollowing ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            Following
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" />
                            Follow
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportOpen(true)}
                        title="Report channel"
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('updates')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      activeTab === 'updates'
                        ? 'bg-[#0866FF] text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Updates ({posts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('polls')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      activeTab === 'polls'
                        ? 'bg-[#0866FF] text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Polls ({polls.length})
                  </button>
                </div>
                {isAdmin && activeTab === 'polls' && (
                  <button
                    type="button"
                    onClick={() => setPollOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#6428E8] rounded-md cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Poll
                  </button>
                )}
              </div>
            </header>

            {/* Channel Content Area */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {activeChannel.description && (
                <div className="max-w-2xl mx-auto p-3.5 rounded-xl bg-blue-50/70 dark:bg-[#111115] border border-blue-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 text-center">
                  {activeChannel.description}
                </div>
              )}

              {activeTab === 'polls' ? (
                <div className="max-w-2xl mx-auto space-y-4">
                  {polls.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                      No polls published in this channel yet.
                    </div>
                  ) : (
                    polls.map((poll) => (
                      <div
                        key={poll.id}
                        className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                            {poll.question}
                          </h4>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {poll.totalVotes} vote{poll.totalVotes === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="space-y-2">
                          {poll.options.map((opt) => {
                            const pct =
                              poll.totalVotes > 0
                                ? Math.round((opt.votesCount / poll.totalVotes) * 100)
                                : 0;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => void handleVotePoll(poll.id, opt.id)}
                                className={`w-full text-left p-2.5 rounded-lg border relative overflow-hidden cursor-pointer transition-colors ${
                                  opt.votedByMe
                                    ? 'border-[#0866FF] bg-blue-50/60 dark:bg-[#0866FF]/15'
                                    : 'border-[#DFDDD5] dark:border-[#27272A] hover:bg-slate-50 dark:hover:bg-white/5'
                                }`}
                              >
                                <div
                                  className="absolute inset-y-0 left-0 bg-[#0866FF]/15 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                                <div className="relative flex items-center justify-between text-xs">
                                  <span className="font-semibold text-[#111115] dark:text-white flex items-center gap-1.5">
                                    {opt.votedByMe && <Check className="w-3.5 h-3.5 text-[#0866FF]" />}
                                    {opt.label}
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                    {pct}% ({opt.votesCount})
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : loadingPosts ? (
                <div className="max-w-2xl mx-auto space-y-3">
                  {[1, 2].map((n) => (
                    <div
                      key={n}
                      className="h-28 rounded-xl bg-white dark:bg-[#111115] animate-pulse"
                    />
                  ))}
                </div>
              ) : posts.length === 0 ? (
                <div className="max-w-2xl mx-auto py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  No announcements posted in this channel yet.
                  {isAdmin && ' Use the broadcast composer below to share updates, voice notes, or documents.'}
                </div>
              ) : (
                <div className="max-w-2xl mx-auto space-y-4">
                  {posts.map((post) => (
                    <article
                      key={post.id}
                      className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-[#111115] dark:text-white">
                          {activeChannel.name}
                        </span>
                        <span className="flex items-center gap-2.5">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Eye className="w-3 h-3" /> {post.viewsCount}
                          </span>
                          <span>{formatRelativeTime(post.createdAt)}</span>
                        </span>
                      </div>

                      {post.mediaUrl && post.mediaType === 'image' && (
                        <img
                          src={post.mediaUrl}
                          alt="Channel update"
                          className="w-full max-h-96 object-cover rounded-lg border border-[#DFDDD5] dark:border-[#27272A]"
                        />
                      )}
                      {post.mediaUrl && post.mediaType === 'video' && (
                        <video
                          src={post.mediaUrl}
                          controls
                          playsInline
                          className="w-full max-h-96 rounded-lg bg-black"
                        />
                      )}
                      {post.mediaUrl && post.mediaType === 'audio' && (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] space-y-2">
                          <p className="text-[11px] font-semibold text-[#0866FF] flex items-center gap-1.5">
                            <Mic className="w-3.5 h-3.5" />
                            Voice Update · {post.attachmentName || 'Audio clip'}
                          </p>
                          <AnimatedAudioWaveform
                            src={post.mediaUrl}
                            seedKey={`ch-${post.id}-${post.attachmentName || ''}`}
                            variant="channel"
                            queueGroup={`channel-${activeChannel.id}`}
                          />
                        </div>
                      )}
                      {post.mediaUrl && post.mediaType === 'document' && (
                        <a
                          href={post.mediaUrl}
                          download={post.attachmentName || 'document'}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-[#DFDDD5] dark:border-[#27272A] hover:border-[#0866FF]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileText className="w-5 h-5 text-[#0866FF] shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                                {post.attachmentName || 'Attached Document'}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {post.attachmentMime || 'Document'} · Click to download
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-[#0866FF] shrink-0">
                            Download
                          </span>
                        </a>
                      )}

                      {post.body && (
                        <>
                          <p className="text-sm text-[#111115] dark:text-slate-100 whitespace-pre-wrap leading-relaxed break-words">
                            {post.body}
                          </p>
                          <SpotifyEmbedCard text={post.body} />
                        </>
                      )}

                      {/* Reactions + Optional Comments Toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {CHANNEL_REACTIONS.map((em) => {
                            const found = post.reactions.find((r) => r.emoji === em);
                            return (
                              <button
                                key={em}
                                type="button"
                                onClick={() => void handleReactPost(post.id, em)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                                  found?.reactedByMe
                                    ? 'bg-blue-50 dark:bg-blue-950/50 border-[#0866FF] text-[#0866FF]'
                                    : 'bg-slate-50 dark:bg-[#09090B] border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                <span>{em}</span>
                                {found && found.count > 0 && (
                                  <span className="font-mono text-[11px] tabular-nums">
                                    {found.count}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {activeChannel.allowComments !== false && (
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setVideoReplyPost(post)}
                              title="Record video reply or reaction"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0866FF] hover:text-[#0653D6] cursor-pointer"
                            >
                              <Video className="w-3.5 h-3.5" />
                              <span>Video Reply</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleComments(post.id)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0866FF] cursor-pointer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>{post.commentsCount || 0}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Expandable Comments */}
                      {openCommentPostId === post.id && activeChannel.allowComments !== false && (
                        <div className="pt-3 border-t border-[#DFDDD5] dark:border-[#27272A] space-y-2.5">
                          <div className="space-y-2 max-h-80 overflow-y-auto">
                            {(commentsByPost[post.id] || []).length === 0 ? (
                              <p className="text-[11px] text-slate-500">No comments yet.</p>
                            ) : (
                              (commentsByPost[post.id] || []).map((c) => (
                                <div key={c.id} className="text-xs flex items-start gap-2">
                                  <UserAvatar
                                    name={c.author?.displayName || 'Member'}
                                    avatarUrl={c.author?.avatarUrl || ''}
                                    size="sm"
                                  />
                                  <div className="bg-slate-50 dark:bg-[#09090B] rounded-xl px-3 py-2 flex-1 space-y-1.5">
                                    <p className="font-semibold text-[#111115] dark:text-white text-[11px] flex items-center gap-1.5 flex-wrap">
                                      <span>{c.author?.displayName || 'Member'}</span>
                                      <span className="font-normal text-slate-400">
                                        · {formatRelativeTime(c.createdAt)}
                                      </span>
                                      {c.mediaUrl && c.mediaType === 'video' && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-[#0866FF]/10 text-[#0866FF] text-[10px] font-semibold">
                                          {c.reactionEmoji ? `${c.reactionEmoji} ` : ''}
                                          {c.replyKind === 'video_reaction'
                                            ? 'Video Reaction'
                                            : 'Video Reply'}
                                        </span>
                                      )}
                                    </p>
                                    {c.mediaUrl && c.mediaType === 'video' && (
                                      <div className="pt-0.5">
                                        <CircularVideoPlayer
                                          src={c.mediaUrl}
                                          size="sm"
                                          reactionEmoji={c.reactionEmoji}
                                          badgeLabel={
                                            c.replyKind === 'video_reaction'
                                              ? 'Reaction'
                                              : 'Reply'
                                          }
                                        />
                                      </div>
                                    )}
                                    {c.body && (
                                      <p className="text-slate-700 dark:text-slate-300">{c.body}</p>
                                    )}
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                          <form
                            onSubmit={(e) => void handleSubmitComment(e, post.id)}
                            className="flex items-center gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => setVideoReplyPost(post)}
                              title="Record video reply or reaction"
                              className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[#0866FF] hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer shrink-0"
                            >
                              <Video className="w-4 h-4" />
                            </button>
                            <input
                              type="text"
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              placeholder="Write a comment or send a video reply..."
                              className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                            />
                            <button
                              type="submit"
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0866FF] rounded-lg cursor-pointer"
                            >
                              Reply
                            </button>
                          </form>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* Admin Broadcast Composer */}
            {isAdmin && activeTab === 'updates' && (
              <form
                onSubmit={handlePublishUpdate}
                className="p-4 bg-white dark:bg-[#111115] border-t border-[#DFDDD5] dark:border-[#27272A] shrink-0"
              >
                <div className="max-w-2xl mx-auto space-y-2">
                  {postMedia && (
                    <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-xs text-[#0866FF] dark:text-blue-300">
                      <span className="truncate">{postMedia.name}</span>
                      <button
                        type="button"
                        onClick={() => setPostMedia(null)}
                        className="cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      ref={mediaInputRef}
                      type="file"
                      accept="image/*,video/mp4,video/webm,video/quicktime,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
                      className="hidden"
                      onChange={(e) => setPostMedia(e.target.files?.[0] ?? null)}
                    />
                    <button
                      type="button"
                      onClick={() => mediaInputRef.current?.click()}
                      title="Attach photo, video, audio, or document"
                      className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleVoiceRecord()}
                      title={recordingVoice ? 'Stop voice recording' : 'Record voice update'}
                      className={`p-2.5 rounded-lg border cursor-pointer ${
                        recordingVoice
                          ? 'bg-rose-600 border-rose-600 text-white animate-pulse'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {recordingVoice ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openMusicBrowser({
                          contextLabel: activeChannel.name,
                          onAttach: (item) => {
                            const formatted = formatSpotifyAttachmentMessage(item);
                            setPostBody((prev) =>
                              prev.trim() ? `${prev.trim()}\n${formatted}` : formatted,
                            );
                          },
                        })
                      }
                      title="Attach Spotify track or playlist"
                      className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[#1DB954] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                    >
                      <Music2 className="w-4 h-4" />
                    </button>
                    <input
                      type="text"
                      value={postBody}
                      onChange={(e) => setPostBody(e.target.value)}
                      placeholder="Broadcast text, media, voice update, or document..."
                      className="flex-1 px-3.5 py-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#09090B] text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
                    />
                    <button
                      type="submit"
                      disabled={posting || (!postBody.trim() && !postMedia)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#0866FF] hover:bg-[#0653D6] rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Post
                    </button>
                  </div>
                </div>
              </form>
            )}
          </>
        )}
      </section>

      {/* Create Channel Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Create Broadcast Channel
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateChannel} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Channel Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={70}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Deep Technologies Updates"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category
                </label>
                <select
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                >
                  {CHANNEL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Tell followers what updates you'll share..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                />
              </div>
              <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newPrivate}
                    onChange={(e) => setNewPrivate(e.target.checked)}
                    className="accent-[#0866FF]"
                  />
                  Private (Invite Code Only)
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newAllowComments}
                    onChange={(e) => setNewAllowComments(e.target.checked)}
                    className="accent-[#0866FF]"
                  />
                  Allow Follower Comments
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0866FF] hover:bg-[#0653D6] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {creating ? 'Creating...' : 'Create Channel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Join by Code Modal */}
      {joinCodeOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Join Channel by Code or Handle
              </h3>
              <button
                type="button"
                onClick={() => setJoinCodeOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleJoinByCode} className="space-y-3">
              <input
                type="text"
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="e.g. CH-A1B2C3 or @channel_handle"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-[#0866FF] rounded-lg cursor-pointer"
              >
                Follow Channel
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Share Link & QR Code Modal */}
      {shareOpen && activeChannel && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-sm w-full p-6 space-y-4 text-center">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Share {activeChannel.name}
              </h3>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="Channel QR code"
                className="w-44 h-44 mx-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-2"
              />
            )}
            {activeChannel.inviteCode && (
              <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                Invite Code: <strong>{activeChannel.inviteCode}</strong>
              </p>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 px-2.5 py-1.5 text-[11px] font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(shareUrl);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0866FF] rounded-lg cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Poll Modal */}
      {pollOpen && activeChannel && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Create Channel Poll
              </h3>
              <button
                type="button"
                onClick={() => setPollOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreatePoll} className="space-y-3">
              <input
                type="text"
                required
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask your followers a question..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <div className="space-y-2">
                {pollOptionsInput.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    required={idx < 2}
                    value={opt}
                    onChange={(e) => {
                      const next = [...pollOptionsInput];
                      next[idx] = e.target.value;
                      setPollOptionsInput(next);
                    }}
                    placeholder={`Option ${idx + 1}`}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
                  />
                ))}
                {pollOptionsInput.length < 6 && (
                  <button
                    type="button"
                    onClick={() => setPollOptionsInput((prev) => [...prev, ''])}
                    className="text-xs font-semibold text-[#0866FF] cursor-pointer"
                  >
                    + Add Option
                  </button>
                )}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pollAllowMulti}
                  onChange={(e) => setPollAllowMulti(e.target.checked)}
                  className="accent-[#0866FF]"
                />
                Allow multiple answers
              </label>
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-[#6428E8] rounded-lg cursor-pointer"
              >
                Publish Poll
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Channel Analytics Modal */}
      {analyticsOpen && activeChannel && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#0866FF]" />
                Channel Analytics
              </h3>
              <button
                type="button"
                onClick={() => setAnalyticsOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {!analytics ? (
              <p className="text-xs text-slate-500 text-center py-6">Loading real metrics...</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Followers', val: analytics.followersCount },
                  { label: 'Broadcasts', val: analytics.postsCount },
                  { label: 'Total Views', val: analytics.totalViews },
                  { label: 'Reactions', val: analytics.totalReactions },
                  { label: 'Comments', val: analytics.totalComments },
                  { label: 'Engagement Rate', val: `${analytics.engagementRatePct}%` },
                  { label: 'Polls Published', val: analytics.pollsCount },
                  { label: 'Channel Admins', val: analytics.adminsCount },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="p-3 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B]"
                  >
                    <p className="text-[11px] text-slate-500">{m.label}</p>
                    <p className="text-lg font-bold text-[#111115] dark:text-white tabular-nums">
                      {m.val}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Channel Admins & Followers Modal */}
      {membersOpen && activeChannel && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-md w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-[#6428E8]" />
                Channel Permissions ({channelMembers.length})
              </h3>
              <button
                type="button"
                onClick={() => setMembersOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="divide-y divide-[#DFDDD5] dark:divide-[#27272A]">
              {channelMembers.map((m) => (
                <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar name={m.displayName} avatarUrl={m.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#111115] dark:text-white truncate">
                        {m.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 capitalize">
                        @{m.username} · {m.role}
                      </p>
                    </div>
                  </div>
                  {isOwner && m.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateMemberRole(
                          m.id,
                          m.role === 'admin' ? 'follower' : 'admin',
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {m.role === 'admin' ? 'Remove Admin' : 'Make Admin'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Report Channel Modal */}
      {reportOpen && activeChannel && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111115] rounded-xl border border-[#DFDDD5] dark:border-[#27272A] max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white flex items-center gap-1.5">
                <Flag className="w-4 h-4 text-rose-500" /> Report Channel
              </h3>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReportChannel} className="space-y-3">
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              >
                <option value="Spam or misleading broadcasts">Spam or misleading broadcasts</option>
                <option value="Impersonation or fraud">Impersonation or fraud</option>
                <option value="Harassment or abusive content">Harassment or abusive content</option>
                <option value="Unsafe or prohibited material">Unsafe or prohibited material</option>
              </select>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Details for moderation review..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white"
              />
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                Submit Report
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Channel Post Video Reply & Reaction Recorder */}
      {videoReplyPost && activeChannel && (
        <VideoReplyModal
          title="Channel Video Reply"
          contextLabel={`Replying to ${activeChannel.name}`}
          contextPreview={
            videoReplyPost.body.slice(0, 90) ||
            (videoReplyPost.mediaType ? `${videoReplyPost.mediaType} update` : 'Channel update')
          }
          onRecorded={(payload) => {
            setPendingChannelVideoPreview({ post: videoReplyPost, payload });
            setVideoReplyPost(null);
          }}
          onSend={(payload) => handleSendChannelVideoReply(videoReplyPost, payload)}
          onClose={() => setVideoReplyPost(null)}
        />
      )}

      {/* Channel Video Reply & Reaction Preview Modal */}
      {pendingChannelVideoPreview && activeChannel && (
        <VideoReplyPreviewModal
          payload={pendingChannelVideoPreview.payload}
          contextLabel={`Posting to ${activeChannel.name}`}
          contextPreview={
            pendingChannelVideoPreview.post.body.slice(0, 90) ||
            (pendingChannelVideoPreview.post.mediaType
              ? `${pendingChannelVideoPreview.post.mediaType} update`
              : 'Channel update')
          }
          sendLabel={
            pendingChannelVideoPreview.payload.kind === 'video_reaction'
              ? 'Post Reaction'
              : 'Post Video Reply'
          }
          onRetake={() => {
            const p = pendingChannelVideoPreview.post;
            setPendingChannelVideoPreview(null);
            setVideoReplyPost(p);
          }}
          onConfirmSend={async (finalPayload) => {
            await handleSendChannelVideoReply(pendingChannelVideoPreview.post, finalPayload);
            setPendingChannelVideoPreview(null);
          }}
          onClose={() => setPendingChannelVideoPreview(null)}
        />
      )}
    </div>
  );
};
