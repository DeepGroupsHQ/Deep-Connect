import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Subtitles,
  Video,
  X,
} from 'lucide-react';
import { formatFileSize, getActiveBearerToken } from '../../../lib/api.ts';
import {
  buildSubtitleCues,
  burnSubtitlesIntoVideo,
  getActiveCueText,
  type SubtitleCue,
  type SubtitleStyle,
} from '../../../lib/videoSubtitles.ts';
import { CircularVideoPlayer } from './CircularVideoPlayer.tsx';
import type { VideoReplyPayload } from './VideoReplyModal.tsx';

const REACTION_STAMPS = ['❤️', '🔥', '😂', '👏', '😮', '👍', '🎉', '🙌'];

interface VideoReplyPreviewModalProps {
  payload: VideoReplyPayload;
  contextLabel?: string;
  contextPreview?: string;
  sendLabel?: string;
  onRetake: () => void;
  onStageInChat?: (finalPayload: VideoReplyPayload) => void;
  onConfirmSend: (finalPayload: VideoReplyPayload) => void | Promise<void>;
  onClose: () => void;
}

export const VideoReplyPreviewModal: React.FC<VideoReplyPreviewModalProps> = ({
  payload,
  contextLabel,
  contextPreview,
  sendLabel,
  onRetake,
  onStageInChat,
  onConfirmSend,
  onClose,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [kind, setKind] = useState<'video_reply' | 'video_reaction'>(payload.kind);
  const [reactionEmoji, setReactionEmoji] = useState(payload.reactionEmoji || '🔥');
  const [caption, setCaption] = useState(payload.caption || '');
  const [sending, setSending] = useState(false);
  const [burnProgress, setBurnProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Gemini Auto-Subtitle state
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(payload.autoSubtitles !== false);
  const [subtitleText, setSubtitleText] = useState('');
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>('pill');
  const [transcribing, setTranscribing] = useState(false);
  const [subtitleError, setSubtitleError] = useState<string | null>(null);
  const [playbackTime, setPlaybackTime] = useState(0);
  const didAutoTranscribeRef = useRef(false);

  useEffect(() => {
    const url = URL.createObjectURL(payload.file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [payload.file]);

  const cues: SubtitleCue[] = useMemo(
    () => (subtitlesEnabled ? buildSubtitleCues(subtitleText, payload.durationSec) : []),
    [subtitlesEnabled, subtitleText, payload.durationSec],
  );

  const activeSubtitleLine = useMemo(() => {
    if (!subtitlesEnabled || cues.length === 0) return '';
    return getActiveCueText(cues, playbackTime) || cues[0].text;
  }, [subtitlesEnabled, cues, playbackTime]);

  const runGeminiTranscription = useCallback(async () => {
    if (transcribing) return;
    setTranscribing(true);
    setSubtitleError(null);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Sign in required to generate AI subtitles.');

      const form = new FormData();
      const sourceMedia = payload.audioFile || payload.file;
      form.append('media', sourceMedia);
      form.append('durationSec', String(Math.max(1, payload.durationSec)));

      const res = await fetch('/api/ai/messaging/video-subtitles', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Firebase-Id-Token': token,
        },
        body: form,
      });
      const data = (await res.json().catch(() => ({}))) as {
        transcript?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to generate subtitles.');
      }

      const text = (data.transcript || '').trim();
      setSubtitleText(text);
      if (!text) {
        setSubtitleError('No clear speech detected. You can type subtitles manually below.');
      }
    } catch (err) {
      setSubtitleError(
        err instanceof Error ? err.message : 'Subtitle transcription failed. You can still send.',
      );
    } finally {
      setTranscribing(false);
    }
  }, [payload.audioFile, payload.file, payload.durationSec, transcribing]);

  // Automatically transcribe right when preview modal opens if Auto-subtitles is enabled
  useEffect(() => {
    if (payload.autoSubtitles !== false && !didAutoTranscribeRef.current) {
      didAutoTranscribeRef.current = true;
      void runGeminiTranscription();
    }
  }, [payload.autoSubtitles, runGeminiTranscription]);

  const prepareFinalPayload = async (): Promise<VideoReplyPayload> => {
    let finalFile = payload.file;
    const trimmedSub = subtitleText.trim();
    if (subtitlesEnabled && trimmedSub && cues.length > 0) {
      setBurnProgress(5);
      finalFile = await burnSubtitlesIntoVideo({
        sourceFile: payload.file,
        cues,
        style: subtitleStyle,
        reactionEmoji: kind === 'video_reaction' ? reactionEmoji : undefined,
        onProgress: (pct) => setBurnProgress(pct),
      });
    }
    return {
      ...payload,
      file: finalFile,
      kind,
      reactionEmoji: kind === 'video_reaction' ? reactionEmoji : '',
      caption: caption.trim().slice(0, 160),
    };
  };

  const handleConfirm = async () => {
    if (sending || transcribing) return;
    setSending(true);
    setError(null);
    try {
      const finalPayload = await prepareFinalPayload();
      await onConfirmSend(finalPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send video reply.');
      setSending(false);
      setBurnProgress(null);
    }
  };

  const handleStage = async () => {
    if (!onStageInChat || sending || transcribing) return;
    setSending(true);
    setError(null);
    try {
      const finalPayload = await prepareFinalPayload();
      onStageInChat(finalPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to prepare subtitled video.');
      setSending(false);
      setBurnProgress(null);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={(e) => {
          if (e.target === e.currentTarget && !sending) onClose();
        }}
        className="fixed inset-0 z-[55] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-sm w-full overflow-hidden shadow-2xl max-h-[92vh] flex flex-col"
        >
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#0866FF] to-[#6428E8] text-white flex items-center justify-center shrink-0">
                {kind === 'video_reaction' ? (
                  <Sparkles className="w-4 h-4" />
                ) : (
                  <Video className="w-4 h-4" />
                )}
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white truncate">
                  Preview {kind === 'video_reaction' ? 'Video Reaction' : 'Video Reply'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {contextLabel || 'Review before sending'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              aria-label="Close preview modal"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 flex flex-col items-center gap-3 overflow-y-auto">
            {contextPreview && (
              <div className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border-l-2 border-[#0866FF] text-[11px] text-slate-600 dark:text-slate-300 truncate shrink-0">
                {contextPreview}
              </div>
            )}

            {/* Mode Switch */}
            <div className="w-full grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-white/5 gap-1 shrink-0">
              <button
                type="button"
                disabled={sending}
                onClick={() => setKind('video_reply')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  kind === 'video_reply'
                    ? 'bg-white dark:bg-[#1E1E24] text-[#0866FF] dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Video Reply
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => setKind('video_reaction')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  kind === 'video_reaction'
                    ? 'bg-white dark:bg-[#1E1E24] text-[#6428E8] dark:text-purple-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Video Reaction
              </button>
            </div>

            {/* Interactive Circular Video Preview with Live Subtitle Overlay */}
            <div className="py-1 flex flex-col items-center gap-2 shrink-0">
              {previewUrl && (
                <CircularVideoPlayer
                  src={previewUrl}
                  size="md"
                  badgeLabel={kind === 'video_reaction' ? 'Reaction preview' : 'Reply preview'}
                  reactionEmoji={kind === 'video_reaction' ? reactionEmoji : null}
                  subtitleOverlay={activeSubtitleLine}
                  subtitleStyle={subtitleStyle}
                  onTimeUpdate={setPlaybackTime}
                />
              )}
              <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {Math.floor(payload.durationSec / 60)}:
                  {String(payload.durationSec % 60).padStart(2, '0')}
                </span>
                <span>·</span>
                <span>{formatFileSize(payload.file.size)}</span>
              </div>
            </div>

            {/* Reaction Emoji Stamp Picker */}
            {kind === 'video_reaction' && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 shrink-0">
                {REACTION_STAMPS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    disabled={sending}
                    onClick={() => setReactionEmoji(em)}
                    className={`w-8 h-8 rounded-full text-base flex items-center justify-center border transition-all cursor-pointer ${
                      reactionEmoji === em
                        ? 'bg-[#6428E8]/15 border-[#6428E8] scale-110'
                        : 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 hover:scale-105'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Gemini Burned Subtitles Control Box */}
            <div className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-3 space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#111115] dark:text-white">
                  <Subtitles className="w-3.5 h-3.5 text-[#6428E8]" />
                  Burned AI Subtitles
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={transcribing || sending}
                    onClick={() => void runGeminiTranscription()}
                    className="text-[10px] font-semibold text-[#0866FF] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {transcribing ? 'Transcribing...' : subtitleText ? 'Re-transcribe' : 'Generate'}
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => setSubtitlesEnabled((v) => !v)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition-colors ${
                      subtitlesEnabled
                        ? 'bg-[#6428E8] text-white border-[#6428E8]'
                        : 'border-slate-300 dark:border-white/20 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {subtitlesEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {transcribing && (
                <div className="flex items-center gap-2 text-[11px] text-[#6428E8] dark:text-purple-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Transcribing speech with Gemini...</span>
                </div>
              )}

              {subtitlesEnabled && (
                <>
                  <textarea
                    rows={2}
                    maxLength={280}
                    disabled={sending}
                    value={subtitleText}
                    onChange={(e) => setSubtitleText(e.target.value)}
                    placeholder="Subtitle text will appear here automatically (or type your own)..."
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] text-[#111115] dark:text-white placeholder:text-slate-400 resize-none focus:outline-none focus:ring-1 focus:ring-[#6428E8]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Style:</span>
                    <div className="inline-flex items-center gap-1">
                      {(
                        [
                          { id: 'pill', label: 'Bold Pill' },
                          { id: 'accent', label: 'Blue Glow' },
                          { id: 'minimal', label: 'Minimal' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={sending}
                          onClick={() => setSubtitleStyle(opt.id)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                            subtitleStyle === opt.id
                              ? 'bg-[#0866FF] text-white border-[#0866FF]'
                              : 'border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {subtitleError && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400">{subtitleError}</p>
              )}
            </div>

            {/* Editable Message Caption */}
            <div className="w-full space-y-1 shrink-0">
              <input
                type="text"
                maxLength={160}
                disabled={sending}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={
                  kind === 'video_reaction'
                    ? 'Add a reaction note (optional)...'
                    : 'Add a message caption (optional)...'
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
              />
              <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
                <span>Subtitles are burned right into the video</span>
                <span className="tabular-nums">{caption.length}/160</span>
              </div>
            </div>

            {/* Live Subtitle Burning Progress Bar */}
            {burnProgress !== null && (
              <div className="w-full space-y-1 shrink-0">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#0866FF] dark:text-blue-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {burnProgress >= 100 ? 'Uploading video...' : 'Burning subtitles onto video...'}
                  </span>
                  <span className="font-mono tabular-nums">{burnProgress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0866FF] to-[#6428E8] transition-all duration-150"
                    style={{ width: `${burnProgress}%` }}
                  />
                </div>
              </div>
            )}

            {error && (
              <p className="w-full text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/20 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            {/* Action Buttons */}
            <div className="w-full flex flex-wrap items-center justify-center gap-2 pt-1 shrink-0">
              <button
                type="button"
                disabled={sending}
                onClick={onRetake}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retake
              </button>
              {onStageInChat && (
                <button
                  type="button"
                  disabled={sending || transcribing}
                  onClick={() => void handleStage()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0866FF]/40 bg-[#0866FF]/10 text-[#0866FF] dark:text-blue-300 text-xs font-semibold hover:bg-[#0866FF]/20 cursor-pointer disabled:opacity-50"
                >
                  Stage in Chat
                </button>
              )}
              <button
                type="button"
                disabled={sending || transcribing}
                onClick={() => void handleConfirm()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 text-white text-xs font-semibold shadow-md cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {sending
                  ? burnProgress !== null && burnProgress < 100
                    ? `Burning ${burnProgress}%...`
                    : 'Sending...'
                  : sendLabel ||
                    (kind === 'video_reaction'
                      ? `Send ${reactionEmoji} Reaction`
                      : 'Send Reply')}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
