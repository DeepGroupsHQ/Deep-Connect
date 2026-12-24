import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  Share2,
  Smile,
  Trash2,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../lib/api.ts';
import {
  extractSpotifyLinksFromText,
  formatSpotifyAttachmentMessage,
} from '../../lib/spotify.ts';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext.tsx';
import type {
  CommentItem,
  ContentReactionSummary,
  ReelItem,
  UserProfile,
} from '../../types/deepconnect.ts';
import { Avatar } from '../Avatar.tsx';

const REEL_REACTIONS = ['❤️', '🔥', '😂', '😮', '🎉', '🎵', '👍'];

interface ReelsViewProps {
  user: UserProfile;
  onOpenProfile: (userId: number) => void;
  autoOpenUploadToken?: number;
}

export const ReelsView: React.FC<ReelsViewProps> = ({
  user,
  onOpenProfile,
  autoOpenUploadToken,
}) => {
  const { openMusicBrowser, playTrack } = useMusicPlayer();
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showReactionTray, setShowReactionTray] = useState(false);

  // Upload Reel Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState('Creators');
  const [uploading, setUploading] = useState(false);

  // Comments Drawer
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);

  // Report Modal
  const [reportReelId, setReportReelId] = useState<number | null>(null);
  const [reportReason, setReportReason] = useState('Inappropriate video content');

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const fetchReels = useCallback(async () => {
    try {
      setLoading(true);
      const data = await apiFetch<{ reels?: ReelItem[] }>('/api/reels');
      setReels(Array.isArray(data?.reels) ? data.reels : []);
      setActiveIndex(0);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchReels();
  }, [fetchReels]);

  useEffect(() => {
    if (autoOpenUploadToken && autoOpenUploadToken > 0) {
      setUploadOpen(true);
    }
  }, [autoOpenUploadToken]);

  const currentReel = reels[activeIndex] ?? null;

  useEffect(() => {
    setPaused(false);
    setVideoError(false);
    setCommentsOpen(false);
    if (currentReel) {
      void apiFetch(`/api/reels/${currentReel.id}/view`, { method: 'POST' }).catch(() => {});
    }
  }, [currentReel?.id]);

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v || !currentReel?.videoUrl || videoError) return;
    if (v.paused) {
      v.play()
        .then(() => setPaused(false))
        .catch((err: unknown) => {
          setPaused(true);
          if (err instanceof DOMException && err.name === 'NotSupportedError') {
            setVideoError(true);
          }
        });
    } else {
      v.pause();
      setPaused(true);
    }
  };

  const handleUploadReel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoFile) return;
    try {
      setUploading(true);
      const fd = new FormData();
      fd.append('video', videoFile);
      fd.append('caption', caption.trim());
      fd.append('category', category);
      const res = await apiFetch<{ reel: ReelItem }>('/api/reels', {
        method: 'POST',
        body: fd,
      });
      setReels((prev) => [res.reel, ...prev]);
      setActiveIndex(0);
      setUploadOpen(false);
      setVideoFile(null);
      if (videoPreview) URL.revokeObjectURL(videoPreview);
      setVideoPreview(null);
      setCaption('');
      showToast('Deep Reel published.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload Deep Reel.');
    } finally {
      setUploading(false);
    }
  };

  const handleLikeReel = async (reelId: number, emoji?: string) => {
    try {
      const res = await apiFetch<{
        liked: boolean;
        myReaction?: string | null;
        likesCount: number;
        reactions?: ContentReactionSummary[];
      }>(`/api/reels/${reelId}/like`, {
        method: 'POST',
        body: emoji ? JSON.stringify({ emoji }) : undefined,
      });
      setReels((prev) =>
        prev.map((r) =>
          r.id === reelId
            ? {
                ...r,
                isLiked: res.liked,
                myReaction: res.myReaction ?? null,
                likesCount: res.likesCount,
                reactions: res.reactions ?? r.reactions,
              }
            : r,
        ),
      );
      setShowReactionTray(false);
    } catch {
      // ignore
    }
  };

  const handleFollowCreator = async (authorId: number) => {
    try {
      const res = await apiFetch<{ followStatus: string }>(
        `/api/users/${authorId}/follow`,
        { method: 'POST' },
      );
      setReels((prev) =>
        prev.map((r) =>
          r.authorId === authorId
            ? { ...r, isFollowingAuthor: res.followStatus === 'accepted' }
            : r,
        ),
      );
    } catch {
      // ignore
    }
  };

  const handleOpenComments = async (reelId: number) => {
    setCommentsOpen(true);
    try {
      setLoadingComments(true);
      const data = await apiFetch<{ comments?: CommentItem[] }>(
        `/api/reels/${reelId}/comments`,
      );
      setComments(Array.isArray(data?.comments) ? data.comments : []);
    } catch {
      // ignore
    } finally {
      setLoadingComments(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentReel || !commentBody.trim()) return;
    try {
      const res = await apiFetch<{ comment: CommentItem }>(
        `/api/reels/${currentReel.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ body: commentBody.trim() }),
        },
      );
      setComments((prev) => [...prev, res.comment]);
      setReels((prev) =>
        prev.map((r) =>
          r.id === currentReel.id ? { ...r, commentsCount: r.commentsCount + 1 } : r,
        ),
      );
      setCommentBody('');
    } catch {
      // ignore
    }
  };

  const handleShareReel = async (reel: ReelItem) => {
    try {
      const res = await apiFetch<{ sharesCount: number }>(`/api/reels/${reel.id}/share`, {
        method: 'POST',
      });
      setReels((prev) =>
        prev.map((r) => (r.id === reel.id ? { ...r, sharesCount: res.sharesCount } : r)),
      );
      await navigator.clipboard?.writeText(`${window.location.origin}/?reel=${reel.id}`).catch(() => {});
      showToast('Deep Reel link copied.');
    } catch {
      // ignore
    }
  };

  const handleDeleteReel = async (reelId: number) => {
    try {
      await apiFetch(`/api/reels/${reelId}`, { method: 'DELETE' });
      setReels((prev) => prev.filter((r) => r.id !== reelId));
      setActiveIndex(0);
      showToast('Deep Reel deleted.');
    } catch {
      // ignore
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportReelId) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ reelId: reportReelId, reason: reportReason }),
      });
      setReportReelId(null);
      showToast('Reel reported to moderators.');
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-[#111115] dark:text-white">
            Deep Reels
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Vertical short videos from creators across Deep Connect
          </p>
        </div>

        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Upload Reel
        </button>
      </div>

      {toast && (
        <div className="px-4 py-2 rounded-lg bg-[#111115] dark:bg-blue-600 text-white text-xs font-semibold">
          {toast}
        </div>
      )}

      {loading ? (
        <div className="h-[68vh] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#4338CA]" /> Loading Deep Reels...
        </div>
      ) : !currentReel ? (
        <div className="h-[64vh] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] flex flex-col items-center justify-center text-center p-8 space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#4338CA] dark:text-blue-400 flex items-center justify-center">
            <Film className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#111115] dark:text-white">
              No Deep Reels uploaded yet
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm">
              Upload an MP4 or WebM short video with captions and hashtags to launch the vertical Deep Reels feed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="px-5 py-2.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-semibold cursor-pointer"
          >
            Upload First Reel
          </button>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row items-center justify-center gap-6">
          {/* Vertical 9:16 Player Stage */}
          <div className="relative w-full max-w-[390px] h-[72vh] min-h-[520px] max-h-[760px] rounded-2xl overflow-hidden bg-black border border-slate-800 shadow-2xl">
            {currentReel.videoUrl && !videoError ? (
              <video
                ref={videoRef}
                key={currentReel.id}
                src={currentReel.videoUrl}
                autoPlay
                loop
                muted={muted}
                playsInline
                onClick={togglePlayPause}
                onError={() => {
                  setVideoError(true);
                  setPaused(true);
                }}
                className="w-full h-full object-cover cursor-pointer"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-center px-8 gap-3 bg-[#09090B] text-slate-300">
                <Film className="w-10 h-10 text-slate-500" />
                <p className="text-sm font-semibold text-white">Video preview unavailable</p>
                <p className="text-xs text-slate-400">
                  This reel&apos;s video format could not be played in your browser.
                </p>
              </div>
            )}

            {/* Top Playback Controls */}
            <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-10">
              <span className="px-2.5 py-1 rounded-md bg-black/50 backdrop-blur-sm text-[11px] font-semibold text-white">
                {currentReel.category} · {activeIndex + 1}/{reels.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlayPause}
                  className="p-2 rounded-full bg-black/50 text-white hover:bg-black/80 cursor-pointer"
                  aria-label={paused ? 'Play' : 'Pause'}
                >
                  {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className="p-2 rounded-full bg-black/50 text-white hover:bg-black/80 cursor-pointer"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Right Action Rail */}
            <div className="absolute right-3 bottom-24 z-10 flex flex-col items-center gap-4 text-white">
              <button
                type="button"
                onClick={() => void handleLikeReel(currentReel.id, currentReel.myReaction || '❤️')}
                className="flex flex-col items-center gap-1 cursor-pointer"
              >
                <span className="p-2.5 rounded-full bg-black/50 hover:bg-black/75">
                  {currentReel.myReaction && currentReel.myReaction !== '❤️' ? (
                    <span className="text-lg leading-none">{currentReel.myReaction}</span>
                  ) : (
                    <Heart
                      className={`w-5 h-5 ${currentReel.isLiked ? 'fill-rose-500 text-rose-500' : ''}`}
                    />
                  )}
                </span>
                <span className="text-xs font-semibold tabular-nums">
                  {currentReel.likesCount}
                </span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowReactionTray((v) => !v)}
                  title="React with emoji"
                  className="p-2.5 rounded-full bg-black/50 hover:bg-black/75 cursor-pointer"
                >
                  <Smile className="w-5 h-5" />
                </button>
                {showReactionTray && (
                  <div className="absolute right-12 top-0 z-30 flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#111115]/95 border border-white/15 shadow-xl">
                    {REEL_REACTIONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => void handleLikeReel(currentReel.id, em)}
                        className="w-7 h-7 rounded-lg hover:bg-white/15 flex items-center justify-center text-base cursor-pointer"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleOpenComments(currentReel.id)}
                className="flex flex-col items-center gap-1 cursor-pointer"
              >
                <span className="p-2.5 rounded-full bg-black/50 hover:bg-black/75">
                  <MessageCircle className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold tabular-nums">
                  {currentReel.commentsCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleShareReel(currentReel)}
                className="flex flex-col items-center gap-1 cursor-pointer"
              >
                <span className="p-2.5 rounded-full bg-black/50 hover:bg-black/75">
                  <Share2 className="w-5 h-5" />
                </span>
                <span className="text-xs font-semibold tabular-nums">
                  {currentReel.sharesCount}
                </span>
              </button>

              {currentReel.authorId === user.id || user.role === 'admin' ? (
                <button
                  type="button"
                  onClick={() => handleDeleteReel(currentReel.id)}
                  className="p-2.5 rounded-full bg-black/50 hover:bg-rose-600 cursor-pointer"
                  title="Delete Reel"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setReportReelId(currentReel.id)}
                  className="p-2.5 rounded-full bg-black/50 hover:bg-amber-600 cursor-pointer"
                  title="Report Reel"
                >
                  <Flag className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Bottom Creator & Caption Overlay */}
            <div className="absolute bottom-0 inset-x-0 p-4 pr-16 bg-gradient-to-t from-black/90 via-black/50 to-transparent text-white space-y-2">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenProfile(currentReel.author.id)}
                  className="flex items-center gap-2 cursor-pointer"
                >
                  <Avatar
                    name={currentReel.author.displayName}
                    avatarUrl={currentReel.author.avatarUrl}
                    size="sm"
                  />
                  <span className="text-sm font-semibold hover:underline">
                    @{currentReel.author.username}
                  </span>
                </button>

                {currentReel.authorId !== user.id && (
                  <button
                    type="button"
                    onClick={() => handleFollowCreator(currentReel.authorId)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#4338CA] hover:bg-[#3730A3] cursor-pointer"
                  >
                    {currentReel.isFollowingAuthor ? (
                      <>
                        <UserCheck className="w-3 h-3" /> Following
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3 h-3" /> Follow
                      </>
                    )}
                  </button>
                )}
              </div>

              {currentReel.caption && (
                <p className="text-xs text-white/90 line-clamp-3 leading-relaxed">
                  {currentReel.caption}
                </p>
              )}

              {currentReel.hashtagsList.length > 0 && (
                <p className="text-[11px] text-blue-300 font-medium">
                  {currentReel.hashtagsList.map((t) => `#${t}`).join(' ')}
                </p>
              )}

              {currentReel.reactions && currentReel.reactions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {currentReel.reactions.slice(0, 5).map((r) => (
                    <button
                      key={r.emoji}
                      type="button"
                      onClick={() => void handleLikeReel(currentReel.id, r.emoji)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${
                        r.reactedByMe ? 'bg-[#4338CA] text-white' : 'bg-white/15 text-white'
                      }`}
                    >
                      <span>{r.emoji}</span>
                      <span className="font-mono tabular-nums">{r.count}</span>
                    </button>
                  ))}
                </div>
              )}

              {(() => {
                const spLinks = extractSpotifyLinksFromText(currentReel.caption || '');
                const sp = spLinks[0];
                if (!sp) return null;
                return (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold truncate">
                      <Music2 className="w-3.5 h-3.5 shrink-0" />
                      Linked Spotify {sp.kind}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          playTrack({
                            id: `sp-${sp.kind}-${sp.spotifyId}`,
                            kind: sp.kind,
                            title: `Reel Soundtrack`,
                            artist: `@${currentReel.author.username}`,
                            category: 'Spotify',
                            spotifyId: sp.spotifyId,
                            spotifyUrl: sp.spotifyUrl,
                            embedUrl: sp.embedUrl,
                          })
                        }
                        className="text-white font-semibold hover:underline cursor-pointer"
                      >
                        Play in Bar
                      </button>
                      <a
                        href={sp.spotifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#1DB954] font-semibold hover:underline"
                      >
                        Spotify <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Vertical Switcher + Comments Side Panel */}
          <div className="flex md:flex-col items-center gap-3">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="p-3 rounded-full border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] text-[#111115] dark:text-white disabled:opacity-30 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Previous Reel"
            >
              <ChevronUp className="w-5 h-5" />
            </button>
            <button
              type="button"
              disabled={activeIndex >= reels.length - 1}
              onClick={() => setActiveIndex((i) => Math.min(reels.length - 1, i + 1))}
              className="p-3 rounded-full border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] text-[#111115] dark:text-white disabled:opacity-30 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Next Reel"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>

          {commentsOpen && (
            <div className="w-full md:w-80 h-[68vh] rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white">
                  Comments ({currentReel.commentsCount})
                </h3>
                <button
                  type="button"
                  onClick={() => setCommentsOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {loadingComments ? (
                  <p className="text-xs text-slate-400">Loading comments...</p>
                ) : comments.length === 0 ? (
                  <p className="text-xs text-slate-400">No comments yet.</p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="space-y-0.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#111115] dark:text-white">
                          {c.author.displayName}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatRelativeTime(c.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{c.body}</p>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handleAddComment}
                className="p-3 border-t border-[#DFDDD5] dark:border-[#27272A] flex gap-2"
              >
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a comment..."
                  className="flex-1 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B] px-3 py-2 text-xs text-[#111115] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={!commentBody.trim()}
                  className="px-3 py-2 rounded-lg bg-[#4338CA] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Send
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* UPLOAD REEL MODAL */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#111115] dark:text-white">
                Upload Deep Reel
              </h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUploadReel} className="space-y-4">
              <label className="block rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-6 text-center cursor-pointer hover:border-[#4338CA]">
                {videoPreview ? (
                  <video
                    src={videoPreview}
                    controls
                    className="mx-auto max-h-56 rounded-lg bg-black"
                  />
                ) : (
                  <div className="space-y-2">
                    <Film className="w-8 h-8 mx-auto text-[#4338CA]" />
                    <p className="text-sm font-semibold text-[#111115] dark:text-white">
                      Select a short video (MP4, WebM, MOV)
                    </p>
                    <p className="text-xs text-slate-500">Up to 30 MB</p>
                  </div>
                )}
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setVideoFile(f);
                    if (videoPreview) URL.revokeObjectURL(videoPreview);
                    setVideoPreview(f ? URL.createObjectURL(f) : null);
                  }}
                  className="hidden"
                />
              </label>

              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                rows={3}
                placeholder="Add caption, #hashtags, or a Spotify song link..."
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#09090B] px-3 py-2 text-sm text-[#111115] dark:text-white"
              />

              <button
                type="button"
                onClick={() =>
                  openMusicBrowser({
                    contextLabel: 'Deep Reel',
                    onAttach: (item) => {
                      const formatted = formatSpotifyAttachmentMessage(item);
                      setCaption((prev) =>
                        prev.trim() ? `${prev.trim()}\n${formatted}` : formatted,
                      );
                    },
                  })
                }
                className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-[#1DB954] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
              >
                <Music2 className="w-4 h-4" />
                Link a Spotify Song / Playlist
              </button>

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] px-3 py-2 text-sm text-[#111115] dark:text-white"
              >
                {['Creators', 'Technology', 'Design', 'Travel', 'Music', 'Sports'].map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ),
                )}
              </select>

              <button
                type="submit"
                disabled={uploading || !videoFile}
                className="w-full py-2.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {uploading ? 'Uploading Reel...' : 'Publish Deep Reel'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* REPORT REEL MODAL */}
      {reportReelId !== null && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#111115] dark:text-white">
                Report Deep Reel
              </h3>
              <button
                type="button"
                onClick={() => setReportReelId(null)}
                className="p-1 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleReportSubmit} className="space-y-3">
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#09090B] px-3 py-2 text-sm text-[#111115] dark:text-white"
              >
                <option>Inappropriate video content</option>
                <option>Spam or misleading promotion</option>
                <option>Harassment or unsafe behavior</option>
                <option>Copyright violation</option>
              </select>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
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
