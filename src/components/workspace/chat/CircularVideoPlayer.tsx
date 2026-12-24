import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';

interface CircularVideoPlayerProps {
  src: string;
  size?: 'sm' | 'md';
  badgeLabel?: string;
  reactionEmoji?: string | null;
  subtitleOverlay?: string;
  subtitleStyle?: 'pill' | 'accent' | 'minimal';
  onTimeUpdate?: (timeSec: number) => void;
  onError?: () => void;
  ariaLabel?: string;
}

export const CircularVideoPlayer: React.FC<CircularVideoPlayerProps> = ({
  src,
  size = 'md',
  badgeLabel,
  reactionEmoji,
  subtitleOverlay,
  subtitleStyle = 'pill',
  onTimeUpdate,
  onError,
  ariaLabel,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);

  const dims = size === 'sm' ? 'w-36 h-36 sm:w-40 sm:h-40' : 'w-52 h-52 sm:w-56 sm:h-56';
  const radius = size === 'sm' ? 76 : 108;
  const viewSize = size === 'sm' ? 160 : 224;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = videoRef.current;
    if (!el) return;
    const next = !muted;
    el.muted = next;
    setMuted(next);
  };

  const label = ariaLabel || badgeLabel || 'video message';

  return (
    <div className="relative inline-flex items-center justify-center">
      <div
        onClick={togglePlay}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            togglePlay();
          }
        }}
        aria-label={playing ? `Pause ${label}` : `Play ${label}`}
        className={`relative ${dims} rounded-full overflow-hidden bg-black cursor-pointer group transition-shadow duration-300 ${
          playing
            ? 'shadow-lg shadow-[#0866FF]/35'
            : 'shadow-md ring-2 ring-white/40 dark:ring-white/20'
        }`}
      >
        <video
          ref={videoRef}
          src={src}
          playsInline
          muted={muted}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            onTimeUpdate?.(el.currentTime);
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setProgress(el.currentTime / el.duration);
            }
          }}
          onError={onError}
          className="w-full h-full object-cover"
        />

        {/* Animated Circular Progress Ring */}
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full -rotate-90"
          viewBox={`0 0 ${viewSize} ${viewSize}`}
        >
          <circle
            cx={viewSize / 2}
            cy={viewSize / 2}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.2)"
            strokeWidth={size === 'sm' ? 4 : 5}
          />
          <circle
            cx={viewSize / 2}
            cy={viewSize / 2}
            r={radius}
            fill="none"
            stroke="#0866FF"
            strokeWidth={size === 'sm' ? 4 : 5}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={prefersReducedMotion ? '' : 'transition-[stroke-dashoffset] duration-150 ease-linear'}
          />
        </svg>

        {/* Center Play / Pause Overlay */}
        <div
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${
            playing ? 'bg-black/0 opacity-0 group-hover:opacity-100' : 'bg-black/25 opacity-100'
          }`}
        >
          <motion.span
            whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
            className={`${
              size === 'sm' ? 'w-10 h-10' : 'w-12 h-12'
            } rounded-full bg-black/55 backdrop-blur-sm text-white flex items-center justify-center shadow-lg border border-white/25`}
          >
            {playing ? (
              <Pause className={size === 'sm' ? 'w-4 h-4 fill-current' : 'w-5 h-5 fill-current'} />
            ) : (
              <Play
                className={`${size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} fill-current ml-0.5`}
              />
            )}
          </motion.span>
        </div>

        {/* Mute Toggle */}
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? 'Unmute video' : 'Mute video'}
          className={`absolute ${
            size === 'sm' ? 'bottom-2 w-6 h-6' : 'bottom-3 w-7 h-7'
          } left-1/2 -translate-x-1/2 rounded-full bg-black/65 backdrop-blur-sm text-white flex items-center justify-center hover:bg-black/85 cursor-pointer border border-white/20`}
        >
          {muted ? (
            <VolumeX className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          ) : (
            <Volume2 className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          )}
        </button>

        {/* Live Subtitle Overlay Preview */}
        {subtitleOverlay && (
          <div className="pointer-events-none absolute inset-x-0 bottom-10 flex justify-center px-5">
            <span
              className={`max-w-full text-center text-[11px] font-bold leading-snug text-white line-clamp-2 ${
                subtitleStyle === 'accent'
                  ? 'px-2.5 py-1 rounded-lg bg-[#0866FF]/90 border border-white/40 shadow'
                  : subtitleStyle === 'minimal'
                    ? 'drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]'
                    : 'px-2.5 py-1 rounded-lg bg-black/80 shadow'
              }`}
            >
              {subtitleOverlay}
            </span>
          </div>
        )}

        {/* Top Label Pill */}
        {badgeLabel && (
          <span
            className={`pointer-events-none absolute ${
              size === 'sm' ? 'top-2 text-[9px] px-1.5 py-0.5' : 'top-3 text-[10px] px-2 py-0.5'
            } left-1/2 -translate-x-1/2 rounded-full bg-black/60 backdrop-blur-sm font-semibold text-white whitespace-nowrap border border-white/15`}
          >
            {badgeLabel}
          </span>
        )}
      </div>

      {/* Corner Reaction Stamp */}
      {reactionEmoji && (
        <span
          className={`pointer-events-none absolute ${
            size === 'sm' ? 'top-0 right-0 w-7 h-7 text-sm' : 'top-2 right-2 w-9 h-9 text-lg'
          } rounded-full bg-white dark:bg-[#1E1E24] border-2 border-[#0866FF]/45 shadow-lg flex items-center justify-center`}
        >
          {reactionEmoji}
        </span>
      )}
    </div>
  );
};
