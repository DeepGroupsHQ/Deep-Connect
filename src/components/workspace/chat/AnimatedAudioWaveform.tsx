import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play } from 'lucide-react';

interface AnimatedAudioWaveformProps {
  src: string;
  seedKey?: string;
  variant?: 'own' | 'peer' | 'gallery' | 'channel';
  barCount?: number;
  compact?: boolean;
  queueGroup?: string;
  autoplayNext?: boolean;
  onError?: () => void;
}

const SPEEDS = [1, 1.5, 2] as const;

// Global lightweight coordinator so playback speed stays synced across voice notes,
// only one voice note plays at once, and finished notes can auto-play the next in queue.
let globalSpeedIndex = 0;
const speedListeners = new Set<(idx: number) => void>();
let activeStopperId: string | null = null;
let activeStopper: (() => void) | null = null;
const queueRegistry = new Map<string, Array<{ id: string; start: () => void }>>();

function setGlobalSpeedIndex(next: number) {
  globalSpeedIndex = next % SPEEDS.length;
  speedListeners.forEach((fn) => fn(globalSpeedIndex));
}

function registerQueueEntry(group: string, id: string, start: () => void) {
  const list = queueRegistry.get(group) || [];
  const filtered = list.filter((entry) => entry.id !== id);
  filtered.push({ id, start });
  queueRegistry.set(group, filtered);
}

function unregisterQueueEntry(group: string, id: string) {
  const list = queueRegistry.get(group);
  if (!list) return;
  const next = list.filter((entry) => entry.id !== id);
  if (next.length === 0) {
    queueRegistry.delete(group);
  } else {
    queueRegistry.set(group, next);
  }
}

function playNextInQueue(group: string, currentId: string) {
  const list = queueRegistry.get(group);
  if (!list || list.length < 2) return;
  const idx = list.findIndex((entry) => entry.id === currentId);
  if (idx >= 0 && idx + 1 < list.length) {
    list[idx + 1].start();
  }
}

function buildSeededBars(seedKey: string, count: number): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i += 1) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    hash ^= i * 31 + 17;
    hash = Math.imul(hash, 16777619);
    const norm = ((hash >>> 0) % 1000) / 1000;
    const envelope = 0.55 + 0.45 * Math.sin((i / Math.max(1, count - 1)) * Math.PI);
    bars.push(Math.max(0.18, Math.min(1, (0.28 + norm * 0.72) * envelope)));
  }
  return bars;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

// Cache decoded amplitude bars by src URL so toggling gallery/chat doesn't re-decode
const decodedPeaksCache = new Map<string, number[]>();

// Cache Web Audio element nodes per HTMLAudioElement to avoid InvalidStateError on re-connect
const analyserNodeCache = new WeakMap<
  HTMLAudioElement,
  { ctx: AudioContext; analyser: AnalyserNode; dataArray: Uint8Array<ArrayBuffer> }
>();

function getOrCreateAnalyser(el: HTMLAudioElement) {
  const existing = analyserNodeCache.get(el);
  if (existing) return existing;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(el);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.78;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    const entry = { ctx, analyser, dataArray };
    analyserNodeCache.set(el, entry);
    return entry;
  } catch {
    return null;
  }
}

export const AnimatedAudioWaveform: React.FC<AnimatedAudioWaveformProps> = ({
  src,
  seedKey,
  variant = 'peer',
  barCount = 34,
  compact = false,
  queueGroup,
  autoplayNext = true,
  onError,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const instanceIdRef = useRef<string>(
    `${seedKey || src}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState<number>(globalSpeedIndex);
  const [bars, setBars] = useState<number[]>(() =>
    buildSeededBars(seedKey || src, barCount),
  );
  const [isDragging, setIsDragging] = useState(false);
  const peakCapsRef = useRef<number[]>([]);

  const fallbackBars = useMemo(
    () => buildSeededBars(seedKey || src, barCount),
    [seedKey, src, barCount],
  );

  useEffect(() => {
    setBars(decodedPeaksCache.get(src) || fallbackBars);
  }, [src, fallbackBars]);

  // Sync playback speed across all mounted waveform players
  useEffect(() => {
    const listener = (idx: number) => setSpeedIndex(idx);
    speedListeners.add(listener);
    return () => {
      speedListeners.delete(listener);
    };
  }, []);

  // Decode real audio peaks asynchronously via Web Audio API for authentic static waveforms
  useEffect(() => {
    if (!src) return;
    if (decodedPeaksCache.has(src)) {
      setBars(decodedPeaksCache.get(src)!);
      return;
    }

    let cancelled = false;
    const decodePeaks = async () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const resp = await fetch(src);
        if (!resp.ok || cancelled) return;
        const arrBuf = await resp.arrayBuffer();
        if (cancelled || arrBuf.byteLength === 0) return;

        const ctx = new AudioCtx();
        try {
          const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
          if (cancelled) return;
          if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
            setDuration((prev) => (prev > 0 ? prev : decoded.duration));
          }
          const ch = decoded.getChannelData(0);
          const blockSize = Math.max(1, Math.floor(ch.length / barCount));
          const rawPeaks: number[] = [];
          for (let i = 0; i < barCount; i += 1) {
            const start = i * blockSize;
            const end = Math.min(ch.length, start + blockSize);
            let sumSq = 0;
            let count = 0;
            for (let j = start; j < end; j += 1) {
              const s = ch[j] || 0;
              sumSq += s * s;
              count += 1;
            }
            rawPeaks.push(count > 0 ? Math.sqrt(sumSq / count) : 0);
          }
          const maxPeak = Math.max(...rawPeaks, 0.001);
          const normalized = rawPeaks.map((p) => Math.max(0.16, Math.min(1, p / maxPeak)));
          decodedPeaksCache.set(src, normalized);
          setBars(normalized);
        } finally {
          void ctx.close().catch(() => {});
        }
      } catch {
        // Keep seeded waveform if codec/stream cannot be decoded by Web Audio
      }
    };

    void decodePeaks();
    return () => {
      cancelled = true;
    };
  }, [src, barCount]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = SPEEDS[speedIndex];
  }, [speedIndex]);

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const isOwn = variant === 'own';

  // Render static waveform OR live real-time frequency spectrum onto HiDPI canvas
  const drawCanvas = useCallback(
    (liveFreq?: Uint8Array | null, timeSec = 0) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const total = bars.length;
      const gap = 2;
      const barW = Math.max(2, (rect.width - gap * (total - 1)) / total);
      const maxH = rect.height - 2;
      const isDark = document.documentElement.classList.contains('dark');

      const activeGrad = ctx.createLinearGradient(0, rect.height, 0, 0);
      if (isOwn) {
        activeGrad.addColorStop(0, 'rgba(255,255,255,0.92)');
        activeGrad.addColorStop(1, 'rgba(219,234,254,1)');
      } else {
        activeGrad.addColorStop(0, '#0866FF');
        activeGrad.addColorStop(1, '#6428E8');
      }
      const inactiveColor = isOwn
        ? 'rgba(255,255,255,0.34)'
        : isDark
          ? 'rgba(148,163,184,0.35)'
          : 'rgba(148,163,184,0.52)';
      const peakCapColor = isOwn ? '#FFFFFF' : '#6428E8';

      if (peakCapsRef.current.length !== total) {
        peakCapsRef.current = new Array(total).fill(0);
      }

      const activeBarIdx = Math.floor(progress * total);

      for (let i = 0; i < total; i += 1) {
        let level = bars[i] ?? 0.25;
        let hasLiveEnergy = false;

        if (playing && !prefersReducedMotion) {
          if (liveFreq && liveFreq.length > 0) {
            // Focus on lower/mid vocal spectrum bins for expressive speech bars
            const binStart = Math.floor((i / total) * (liveFreq.length * 0.72));
            const binEnd = Math.max(
              binStart + 1,
              Math.floor(((i + 1) / total) * (liveFreq.length * 0.72)),
            );
            let sum = 0;
            for (let b = binStart; b < binEnd && b < liveFreq.length; b += 1) {
              sum += liveFreq[b] / 255;
            }
            const avg = sum / Math.max(1, binEnd - binStart);
            if (avg > 0.015) hasLiveEnergy = true;
            level = hasLiveEnergy
              ? Math.max(0.16, Math.min(1, avg * 1.18 + (bars[i] ?? 0.2) * 0.22))
              : Math.max(
                  0.16,
                  Math.min(
                    1,
                    (bars[i] ?? 0.25) * (0.72 + 0.28 * Math.sin(timeSec * 6.5 + i * 0.65)),
                  ),
                );
          } else {
            level = Math.max(
              0.16,
              Math.min(1, (bars[i] ?? 0.25) * (0.72 + 0.28 * Math.sin(timeSec * 6.5 + i * 0.65))),
            );
          }
        }

        const x = i * (barW + gap);
        const h = Math.max(4, Math.round(level * maxH));
        const y = rect.height - h;
        const filled = progress > 0 && i <= activeBarIdx;

        // Track floating peak cap while playing live frequency spectrum
        if (playing && !prefersReducedMotion) {
          const prevCap = peakCapsRef.current[i] || 0;
          peakCapsRef.current[i] = level > prevCap ? level : Math.max(level, prevCap - 0.02);
        } else {
          peakCapsRef.current[i] = 0;
        }

        ctx.fillStyle = filled || (playing && hasLiveEnergy && i <= activeBarIdx) ? activeGrad : inactiveColor;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, h, 2);
        ctx.fill();

        if (playing && !prefersReducedMotion && peakCapsRef.current[i] > level + 0.04) {
          const capY = Math.max(0, rect.height - Math.round(peakCapsRef.current[i] * maxH) - 2);
          ctx.fillStyle = filled ? peakCapColor : inactiveColor;
          ctx.fillRect(x, capY, barW, 2);
        }
      }
    },
    [bars, isOwn, playing, prefersReducedMotion, progress],
  );

  // Drive smooth rAF spectrum rendering while playing; render once when paused/progress changes
  useEffect(() => {
    if (!playing || prefersReducedMotion) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      drawCanvas(null, 0);
      return;
    }

    const tick = (now: number) => {
      const el = audioRef.current;
      let freq: Uint8Array | null = null;
      if (el) {
        const entry = getOrCreateAnalyser(el);
        if (entry) {
          if (entry.ctx.state === 'suspended') {
            void entry.ctx.resume().catch(() => {});
          }
          entry.analyser.getByteFrequencyData(entry.dataArray);
          freq = entry.dataArray;
        }
      }
      drawCanvas(freq, now / 1000);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [playing, prefersReducedMotion, drawCanvas]);

  const startPlayback = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    const myId = instanceIdRef.current;
    if (activeStopper && activeStopperId !== myId) {
      activeStopper();
    }
    const stopThis = () => {
      if (audioRef.current) audioRef.current.pause();
    };
    activeStopperId = myId;
    activeStopper = stopThis;
    const entry = getOrCreateAnalyser(el);
    if (entry && entry.ctx.state === 'suspended') {
      void entry.ctx.resume().catch(() => {});
    }
    el.playbackRate = SPEEDS[globalSpeedIndex];
    if (el.ended) el.currentTime = 0;
    void el.play().catch(() => {
      setPlaying(false);
      onError?.();
    });
  }, [onError]);

  useEffect(() => {
    const id = instanceIdRef.current;
    if (!queueGroup) return;
    registerQueueEntry(queueGroup, id, startPlayback);
    return () => {
      unregisterQueueEntry(queueGroup, id);
    };
  }, [queueGroup, startPlayback]);

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      startPlayback();
    }
  }, [playing, startPlayback]);

  const seekToClientX = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      const el = audioRef.current;
      if (!track || !el) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const targetDur = duration > 0 ? duration : Number.isFinite(el.duration) ? el.duration : 0;
      if (targetDur > 0) {
        el.currentTime = ratio * targetDur;
        setCurrentTime(ratio * targetDur);
      }
    },
    [duration],
  );

  const playBtnClass = isOwn
    ? 'bg-white text-[#0866FF] hover:bg-blue-50 shadow-sm'
    : 'bg-gradient-to-br from-[#0866FF] to-[#6428E8] text-white hover:brightness-110 shadow-sm';
  const metaTextClass = isOwn
    ? 'text-blue-100'
    : 'text-slate-500 dark:text-slate-400';

  const containerHeight = compact ? 'h-8' : 'h-10';

  return (
    <div
      className={`flex items-center gap-2.5 ${
        variant === 'gallery' ? 'w-full' : 'w-full min-w-[230px] max-w-[330px]'
      }`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        crossOrigin="anonymous"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
          if (queueGroup && autoplayNext) {
            playNextInQueue(queueGroup, instanceIdRef.current);
          }
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          if (!isDragging) setCurrentTime(e.currentTarget.currentTime);
        }}
        onError={() => onError?.()}
      />

      <motion.button
        type="button"
        whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`${
          compact ? 'w-8 h-8' : 'w-9 h-9'
        } rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer ${playBtnClass}`}
      >
        {playing ? (
          <Pause className={compact ? 'w-3.5 h-3.5 fill-current' : 'w-4 h-4 fill-current'} />
        ) : (
          <Play
            className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} fill-current translate-x-[1px]`}
          />
        )}
      </motion.button>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div
          ref={trackRef}
          role="slider"
          aria-label="Voice note spectrum progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => seekToClientX(e.clientX)}
          onPointerDown={(e) => {
            setIsDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
            seekToClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (isDragging) seekToClientX(e.clientX);
          }}
          onPointerUp={() => setIsDragging(false)}
          onPointerCancel={() => setIsDragging(false)}
          onKeyDown={(e) => {
            const el = audioRef.current;
            if (!el) return;
            if (e.key === 'ArrowRight') {
              el.currentTime = Math.min(duration || 0, el.currentTime + 2);
            } else if (e.key === 'ArrowLeft') {
              el.currentTime = Math.max(0, el.currentTime - 2);
            } else if (e.key === ' ') {
              e.preventDefault();
              togglePlay();
            }
          }}
          className={`relative w-full ${containerHeight} cursor-pointer select-none touch-none`}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
          <span className={metaTextClass}>
            {formatTime(playing || currentTime > 0 ? currentTime : 0)} / {formatTime(duration)}
          </span>
          <div
            role="group"
            aria-label="Playback speed"
            className={`inline-flex items-center rounded-md p-0.5 border ${
              isOwn
                ? 'bg-white/10 border-white/20'
                : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10'
            }`}
          >
            {SPEEDS.map((spd, idx) => {
              const active = speedIndex === idx;
              return (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setGlobalSpeedIndex(idx)}
                  aria-label={`Set playback speed to ${spd}x`}
                  aria-pressed={active}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold leading-none transition-colors cursor-pointer ${
                    active
                      ? isOwn
                        ? 'bg-white text-[#0866FF] shadow-sm'
                        : 'bg-[#0866FF] text-white shadow-sm'
                      : isOwn
                        ? 'text-blue-100 hover:bg-white/15'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                  }`}
                >
                  {spd}x
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
