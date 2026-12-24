import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ListMusic,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext.tsx';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const FloatingMusicPlayerBar: React.FC = () => {
  const {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    repeatMode,
    shuffle,
    barVisible,
    minimized,
    spotifyEmbedExpanded,
    previewFailed,
    playTrack,
    removeFromQueue,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    cycleRepeat,
    toggleShuffle,
    setMinimized,
    setSpotifyEmbedExpanded,
    closePlayer,
    openMusicBrowser,
  } = useMusicPlayer();

  const [queueOpen, setQueueOpen] = useState(false);

  if (!barVisible || !currentTrack) return null;

  // Compact minimized floating button in bottom-right corner
  if (minimized) {
    return (
      <div className="fixed bottom-16 md:bottom-5 right-5 z-40 flex items-center gap-2 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF]/95 dark:bg-[#111115]/95 backdrop-blur-md shadow-lg px-3 py-2 max-w-[260px]">
        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={isPlaying ? 'Pause music' : 'Play music'}
          className="w-8 h-8 rounded-lg bg-[#1DB954] hover:bg-[#1aa34a] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="min-w-0 text-left cursor-pointer"
        >
          <p className="text-xs font-semibold text-[#111318] dark:text-white truncate">
            {currentTrack.title}
          </p>
          <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] truncate">
            {currentTrack.artist}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          title="Expand player"
          className="p-1 text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white cursor-pointer shrink-0"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const hasAudioPreview = Boolean(currentTrack.previewUrl) && !previewFailed;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      role="region"
      aria-label="Background Music Player"
      className="fixed bottom-14 md:bottom-4 left-2 right-2 md:left-[252px] md:right-5 z-40 pointer-events-none"
    >
      <div className="max-w-5xl mx-auto pointer-events-auto space-y-2">
        {/* Optional Expandable Queue Popover */}
        {queueOpen && (
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF]/98 dark:bg-[#111115]/98 backdrop-blur-md shadow-xl p-4 max-h-64 overflow-y-auto space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#111318] dark:text-white">
                <ListMusic className="w-4 h-4 text-[#1DB954]" />
                <span>Up Next</span>
                <span className="font-mono text-[#525763] dark:text-[#A1A1AA] tabular-nums">({queue.length})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setQueueOpen(false);
                    openMusicBrowser();
                  }}
                  className="text-xs font-semibold text-[#0866FF] dark:text-[#60A5FA] hover:underline cursor-pointer"
                >
                  Browse Spotify
                </button>
                <button
                  type="button"
                  onClick={() => setQueueOpen(false)}
                  className="p-1 text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
              {queue.map((item, idx) => {
                const active = idx === currentIndex;
                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className={`py-2 flex items-center justify-between gap-2.5 ${
                      active ? 'text-[#1DB954]' : 'text-[#111318] dark:text-[#E4E4E7]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => playTrack(item, queue)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {item.artworkUrl ? (
                        <img
                          src={item.artworkUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded object-cover shrink-0 bg-[#EAE8E1] dark:bg-[#18181D]"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-[#F4F3EF] dark:bg-[#18181D] flex items-center justify-center shrink-0">
                          <Music2 className="w-4 h-4 text-[#1DB954]" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{item.title}</p>
                        <p className="text-[11px] text-[#525763] dark:text-[#A1A1AA] truncate">
                          {item.artist}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={item.spotifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open on Spotify"
                        className="p-1.5 rounded text-[#1DB954] hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => removeFromQueue(idx)}
                        title="Remove from queue"
                        className="p-1.5 rounded text-[#525763] dark:text-[#A1A1AA] hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Expandable Embedded Spotify Player Drawer (Streams Full Spotify Playlists & Tracks in Background) */}
        {spotifyEmbedExpanded && currentTrack.embedUrl && (
          <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF]/98 dark:bg-[#111115]/98 backdrop-blur-md shadow-xl overflow-hidden">
            <div className="px-3.5 py-2 border-b border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Music2 className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                <span className="font-semibold text-[#111318] dark:text-white truncate">
                  Spotify Embedded Player · {currentTrack.title}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={currentTrack.spotifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1DB954] hover:underline whitespace-nowrap"
                >
                  Open Spotify <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setSpotifyEmbedExpanded(false)}
                  title="Collapse Spotify player"
                  className="p-1 text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              title={`Spotify player for ${currentTrack.title}`}
              src={currentTrack.embedUrl}
              width="100%"
              height={currentTrack.kind === 'playlist' || currentTrack.kind === 'album' ? 352 : 152}
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              className="block w-full border-0 bg-[#121212]"
            />
          </div>
        )}

        {/* Main Compact Floating Bar */}
        <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#FFFFFF]/95 dark:bg-[#111115]/95 backdrop-blur-md shadow-lg px-3 py-2 flex items-center gap-3">
          {/* Left: Artwork + Track Metadata */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1 sm:flex-initial sm:w-56">
            {currentTrack.artworkUrl ? (
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-lg object-cover shrink-0 bg-[#EAE8E1] dark:bg-[#18181D] border border-[#DFDDD5] dark:border-[#27272A]"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-[#111318] dark:bg-[#18181D] text-[#1DB954] flex items-center justify-center shrink-0">
                <Music2 className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#111318] dark:text-white truncate">
                {currentTrack.title}
              </p>
              <div className="flex items-center gap-1.5 text-[11px] text-[#525763] dark:text-[#A1A1AA]">
                <span className="truncate">{currentTrack.artist}</span>
                <span aria-hidden="true">·</span>
                <a
                  href={currentTrack.spotifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1DB954] font-semibold hover:underline inline-flex items-center gap-0.5 shrink-0"
                >
                  Spotify
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Center: Playback Controls + Seek Bar */}
          <div className="flex flex-col items-center gap-1 flex-1 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                type="button"
                onClick={toggleShuffle}
                title={shuffle ? 'Shuffle on' : 'Shuffle off'}
                className={`hidden sm:inline-flex p-1.5 rounded-lg cursor-pointer transition-colors ${
                  shuffle
                    ? 'text-[#1DB954]'
                    : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={prevTrack}
                title="Previous track"
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                title={
                  hasAudioPreview
                    ? isPlaying
                      ? 'Pause'
                      : 'Play'
                    : spotifyEmbedExpanded
                      ? 'Hide Spotify embed'
                      : 'Open Spotify embed player'
                }
                className="w-9 h-9 rounded-full bg-[#1DB954] hover:bg-[#1aa34a] text-white flex items-center justify-center shadow-sm cursor-pointer transition-transform active:scale-95 shrink-0"
              >
                {hasAudioPreview ? (
                  isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5" />
                  )
                ) : (
                  <Music2 className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={nextTrack}
                title="Next track"
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={cycleRepeat}
                title={`Repeat: ${repeatMode}`}
                className={`hidden sm:inline-flex p-1.5 rounded-lg cursor-pointer transition-colors ${
                  repeatMode !== 'off'
                    ? 'text-[#1DB954]'
                    : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-3.5 h-3.5" />
                ) : (
                  <Repeat className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {hasAudioPreview ? (
              <div className="hidden sm:flex items-center gap-2 w-full max-w-md">
                <span className="text-[10px] font-mono tabular-nums text-[#525763] dark:text-[#A1A1AA] w-8 text-right">
                  {formatClock(currentTime)}
                </span>
                <div className="relative flex-1 h-1.5 flex items-center">
                  <input
                    type="range"
                    min={0}
                    max={duration || 30}
                    step={0.2}
                    value={Math.min(currentTime, duration || 30)}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    aria-label="Seek audio position"
                    className="w-full h-1.5 accent-[#1DB954] cursor-pointer"
                  />
                  <div
                    className="sr-only"
                    aria-hidden="true"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono tabular-nums text-[#525763] dark:text-[#A1A1AA] w-8">
                  {formatClock(duration)}
                </span>
              </div>
            ) : currentTrack.embedUrl ? (
              <button
                type="button"
                onClick={() => setSpotifyEmbedExpanded(!spotifyEmbedExpanded)}
                className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[#1DB954] hover:underline cursor-pointer"
              >
                {spotifyEmbedExpanded ? 'Hide Spotify Embed Player' : 'Show Spotify Embed Player'}
              </button>
            ) : null}
          </div>

          {/* Right: Volume + Spotify Embed Toggle + Queue + Browse + Minimize/Close */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {hasAudioPreview && (
              <div className="hidden lg:flex items-center gap-1.5 mr-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  title={isMuted ? 'Unmute' : 'Mute'}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#111115] dark:hover:text-white cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Music volume"
                  className="w-16 h-1 accent-[#1DB954] cursor-pointer"
                />
              </div>
            )}

            {currentTrack.embedUrl && (
              <button
                type="button"
                onClick={() => setSpotifyEmbedExpanded(!spotifyEmbedExpanded)}
                title="Toggle embedded Spotify player"
                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  spotifyEmbedExpanded
                    ? 'bg-[#1DB954] text-white'
                    : 'border border-[#DFDDD5] dark:border-[#27272A] text-slate-600 dark:text-slate-300 hover:border-[#1DB954]'
                }`}
              >
                Spotify
              </button>
            )}

            <button
              type="button"
              onClick={() => setQueueOpen((q) => !q)}
              title="Playback queue"
              className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                queueOpen
                  ? 'bg-[#F4F3EF] dark:bg-[#18181D] text-[#1DB954]'
                  : 'text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white'
              }`}
            >
              <ListMusic className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => openMusicBrowser()}
              title="Browse Spotify songs & playlists"
              className="hidden sm:inline-flex p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-[#0866FF] dark:hover:text-[#60A5FA] cursor-pointer transition-colors"
            >
              <Music2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setMinimized(true)}
              title="Minimize player"
              className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white cursor-pointer transition-colors"
            >
              <ChevronDown className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={closePlayer}
              title="Close player"
              className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
