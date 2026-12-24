import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play, RotateCcw, Send, Square, Trash2 } from 'lucide-react';

const PREVIEW_BAR_COUNT = 48;
const LIVE_BAR_COUNT = 40;

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function normalizePeaks(samples: number[], targetCount: number): number[] {
  if (samples.length === 0) {
    return Array.from({ length: targetCount }, (_, i) =>
      Math.max(0.18, Math.min(0.65, 0.28 + Math.sin(i * 0.55) * 0.18)),
    );
  }
  const buckets: number[] = [];
  const step = samples.length / targetCount;
  for (let i = 0; i < targetCount; i += 1) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    let sum = 0;
    let peak = 0;
    let count = 0;
    for (let j = start; j < end && j < samples.length; j += 1) {
      const v = Math.abs(samples[j]);
      sum += v;
      if (v > peak) peak = v;
      count += 1;
    }
    const blended = count > 0 ? peak * 0.65 + (sum / count) * 0.35 : 0;
    buckets.push(blended);
  }
  const maxVal = Math.max(...buckets, 0.01);
  return buckets.map((b) => Math.max(0.12, Math.min(1, b / maxVal)));
}

export interface StagedVoiceNote {
  file: File;
  url: string;
  durationSec: number;
  livePeaks: number[];
}

interface VoiceNoteRecorderBarProps {
  mode: 'recording' | 'preview';
  recordSeconds: number;
  liveLevels: number[];
  stagedNote: StagedVoiceNote | null;
  sending: boolean;
  onStopRecording: () => void;
  onCancel: () => void;
  onReRecord: () => void;
  onSend: (note: StagedVoiceNote) => void;
}

export const VoiceNoteRecorderBar: React.FC<VoiceNoteRecorderBarProps> = ({
  mode,
  recordSeconds,
  liveLevels,
  stagedNote,
  sending,
  onStopRecording,
  onCancel,
  onReRecord,
  onSend,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);

  const [decodedPeaks, setDecodedPeaks] = useState<number[] | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(stagedNote?.durationSec || 0);

  // Decode actual audio samples from the recorded Blob for an accurate waveform
  useEffect(() => {
    if (mode !== 'preview' || !stagedNote) {
      setDecodedPeaks(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    setDuration(stagedNote.durationSec || 0);
    setCurrentTime(0);
    setIsPlaying(false);

    let cancelled = false;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return undefined;
    }

    let ctx: AudioContext | null = null;
    const decode = async () => {
      try {
        ctx = new AudioCtx();
        const arrayBuf = await stagedNote.file.arrayBuffer();
        const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
        if (cancelled) return;
        const channelData = audioBuf.getChannelData(0);
        const step = Math.max(1, Math.floor(channelData.length / (PREVIEW_BAR_COUNT * 12)));
        const sampled: number[] = [];
        for (let i = 0; i < channelData.length; i += step) {
          let max = 0;
          for (let j = 0; j < step && i + j < channelData.length; j += 1) {
            const abs = Math.abs(channelData[i + j]);
            if (abs > max) max = abs;
          }
          sampled.push(max);
        }
        setDecodedPeaks(normalizePeaks(sampled, PREVIEW_BAR_COUNT));
        if (Number.isFinite(audioBuf.duration) && audioBuf.duration > 0) {
          setDuration(audioBuf.duration);
        }
      } catch {
        // Gracefully fall back to captured live amplitude peaks
        if (!cancelled) {
          setDecodedPeaks(null);
        }
      } finally {
        if (ctx) {
          try {
            await ctx.close();
          } catch {
            // ignore
          }
        }
      }
    };
    void decode();

    return () => {
      cancelled = true;
    };
  }, [mode, stagedNote]);

  const previewBars = useMemo(() => {
    if (decodedPeaks && decodedPeaks.length > 0) return decodedPeaks;
    return normalizePeaks(stagedNote?.livePeaks ?? [], PREVIEW_BAR_COUNT);
  }, [decodedPeaks, stagedNote]);

  const liveBars = useMemo(() => {
    if (liveLevels.length >= LIVE_BAR_COUNT) {
      return liveLevels.slice(-LIVE_BAR_COUNT);
    }
    const pad = Array.from({ length: LIVE_BAR_COUNT - liveLevels.length }, () => 0.12);
    return [...pad, ...liveLevels];
  }, [liveLevels]);

  const effectiveDuration = Math.max(duration, stagedNote?.durationSec || 0, 0.1);
  const progress = Math.min(1, Math.max(0, currentTime / effectiveDuration));

  const seekToRatio = (ratio: number) => {
    const clamped = Math.min(1, Math.max(0, ratio));
    const target = clamped * effectiveDuration;
    setCurrentTime(target);
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = target;
      } catch {
        // ignore if metadata not loaded yet
      }
    }
  };

  const handleTrackPointer = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    seekToRatio((clientX - rect.left) / rect.width);
  };

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        if (currentTime >= effectiveDuration - 0.05) {
          audio.currentTime = 0;
          setCurrentTime(0);
        }
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  if (mode === 'recording') {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 8, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.985 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
        className="flex items-center gap-2.5 sm:gap-3 px-3 py-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/60"
        role="region"
        aria-label="Recording voice note"
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Discard voice recording"
          title="Discard recording"
          className="h-10 w-10 rounded-full bg-white dark:bg-[#18181D] border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse"
            aria-hidden="true"
          />
          <span className="font-mono text-xs font-bold text-rose-700 dark:text-rose-300 tabular-nums min-w-[34px]">
            {formatAudioTime(recordSeconds)}
          </span>
        </div>

        {/* Live amplitude waveform bars */}
        <div
          className="flex-1 h-9 flex items-center gap-[3px] overflow-hidden px-1"
          aria-hidden="true"
        >
          {liveBars.map((level, idx) => {
            const heightPct = Math.round(Math.max(14, Math.min(100, level * 100)));
            return (
              <span
                key={idx}
                className="flex-1 min-w-[2px] max-w-[4px] rounded-full bg-gradient-to-t from-rose-500 to-[#6428E8] transition-[height] duration-75"
                style={{ height: `${heightPct}%` }}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={onStopRecording}
          aria-label="Stop recording to preview"
          title="Stop & preview"
          className="h-10 px-3.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-rose-600/30 transition-colors cursor-pointer shrink-0"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
          <span className="hidden sm:inline">Preview</span>
        </button>
      </motion.div>
    );
  }

  if (!stagedNote) return null;

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.985 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
      className="flex items-center gap-2 sm:gap-2.5 px-3 py-2.5 rounded-2xl bg-[#F4F3EF] dark:bg-[#18181D] border border-[#DFDDD5] dark:border-[#27272A]"
      role="region"
      aria-label="Voice note preview and scrubber"
    >
      <audio
        ref={audioRef}
        src={stagedNote.url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
        }}
        onTimeUpdate={(e) => {
          if (!isDraggingRef.current) {
            setCurrentTime(e.currentTarget.currentTime);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        className="hidden"
      />

      <button
        type="button"
        onClick={onCancel}
        disabled={sending}
        aria-label="Discard voice note"
        title="Discard"
        className="h-9 w-9 rounded-full text-slate-500 dark:text-slate-400 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
      >
        <Trash2 className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onReRecord}
        disabled={sending}
        aria-label="Re-record voice note"
        title="Re-record"
        className="h-9 w-9 rounded-full text-slate-500 dark:text-slate-400 hover:bg-[#0866FF]/10 hover:text-[#0866FF] dark:hover:text-[#60A5FA] flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50 hidden sm:flex"
      >
        <RotateCcw className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={() => void togglePlayback()}
        aria-label={isPlaying ? 'Pause voice note preview' : 'Play voice note preview'}
        title={isPlaying ? 'Pause' : 'Play preview'}
        className="h-10 w-10 rounded-full bg-gradient-to-br from-[#0866FF] to-[#6428E8] hover:brightness-110 text-white flex items-center justify-center shadow-sm shadow-[#0866FF]/25 transition-all cursor-pointer shrink-0"
      >
        {isPlaying ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Interactive waveform visualizer + scrubber */}
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <div
          ref={trackRef}
          className="relative h-9 flex items-center gap-[2px] sm:gap-[3px] select-none touch-none cursor-pointer group"
          onPointerDown={(e) => {
            isDraggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            handleTrackPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!isDraggingRef.current) return;
            handleTrackPointer(e.clientX);
          }}
          onPointerUp={(e) => {
            if (!isDraggingRef.current) return;
            isDraggingRef.current = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
        >
          {previewBars.map((peak, idx) => {
            const barRatio = (idx + 0.5) / previewBars.length;
            const active = barRatio <= progress;
            const heightPct = Math.round(Math.max(16, Math.min(100, peak * 100)));
            return (
              <span
                key={idx}
                className={`flex-1 min-w-[2px] rounded-full transition-colors duration-75 ${
                  active
                    ? 'bg-gradient-to-t from-[#0866FF] to-[#6428E8]'
                    : 'bg-slate-300 dark:bg-white/20 group-hover:bg-slate-400/70 dark:group-hover:bg-white/30'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            );
          })}

          {/* Scrubber thumb */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white border-2 border-[#0866FF] shadow-md transition-[transform] duration-75 group-hover:scale-125"
            style={{ left: `${progress * 100}%` }}
          />

          {/* Screen-reader accessible range input synced to the waveform */}
          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={0.05}
            value={Math.min(currentTime, effectiveDuration)}
            aria-label="Seek voice note playback"
            onChange={(e) => seekToRatio(Number(e.target.value) / effectiveDuration)}
            className="sr-only"
          />
        </div>

        <div className="flex items-center justify-between px-0.5 text-[10px] font-mono text-[#525763] dark:text-[#A1A1AA] tabular-nums">
          <span>{formatAudioTime(isPlaying || currentTime > 0 ? currentTime : 0)}</span>
          <span className="font-sans text-[10px] text-[#525763] dark:text-[#A1A1AA] hidden sm:inline">
            Drag waveform to scrub
          </span>
          <span>{formatAudioTime(effectiveDuration)}</span>
        </div>
      </div>

      <button
        type="button"
        disabled={sending}
        onClick={() => onSend(stagedNote)}
        aria-label="Send voice note"
        title="Send voice note"
        className="h-10 px-3.5 sm:px-4 rounded-full bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-md shadow-[#0866FF]/30 transition-all cursor-pointer shrink-0 disabled:opacity-60"
      >
        <Send className="w-4 h-4" />
        <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
      </button>
    </motion.div>
  );
};
