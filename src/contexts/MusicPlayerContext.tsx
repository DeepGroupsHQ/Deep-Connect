import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { apiFetch } from '../lib/api.ts';
import type { SpotifyMusicItem } from '../types/deepconnect.ts';

interface MusicPlayerContextValue {
  queue: SpotifyMusicItem[];
  currentIndex: number;
  currentTrack: SpotifyMusicItem | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  repeatMode: 'off' | 'all' | 'one';
  shuffle: boolean;
  barVisible: boolean;
  minimized: boolean;
  spotifyEmbedExpanded: boolean;
  previewFailed: boolean;
  pickerOpen: boolean;
  pickerCallback: ((item: SpotifyMusicItem) => void) | null;
  pickerContextLabel: string | null;
  playTrack: (item: SpotifyMusicItem, replaceQueue?: SpotifyMusicItem[]) => void;
  addToQueue: (item: SpotifyMusicItem) => void;
  removeFromQueue: (index: number) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (val: number) => void;
  toggleMute: () => void;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  setMinimized: (val: boolean) => void;
  setSpotifyEmbedExpanded: (val: boolean) => void;
  closePlayer: () => void;
  openMusicBrowser: (opts?: {
    onAttach?: (item: SpotifyMusicItem) => void;
    contextLabel?: string;
  }) => void;
  closeMusicBrowser: () => void;
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

function isValidAudioSource(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:audio/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/')
  );
}

export const MusicPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<SpotifyMusicItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('all');
  const [shuffle, setShuffle] = useState(false);
  const [barVisible, setBarVisible] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [spotifyEmbedExpanded, setSpotifyEmbedExpanded] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerContextLabel, setPickerContextLabel] = useState<string | null>(null);
  const pickerCallbackRef = useRef<((item: SpotifyMusicItem) => void) | null>(null);

  const currentTrack = queue[currentIndex] ?? null;
  const currentTrackRef = useRef<SpotifyMusicItem | null>(currentTrack);
  currentTrackRef.current = currentTrack;

  // Create persistent single HTML5 Audio instance
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = 0.8;
    audioRef.current = audio;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      setPreviewFailed(false);
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onError = () => {
      // Ignore error events fired when src has intentionally been cleared
      if (!audio.getAttribute('src')) return;
      setIsPlaying(false);
      setPreviewFailed(true);
      audio.pause();
      audio.removeAttribute('src');
      if (currentTrackRef.current?.embedUrl) {
        setSpotifyEmbedExpanded(true);
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMeta);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('error', onError);

    return () => {
      audio.pause();
      audio.removeAttribute('src');
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMeta);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('error', onError);
    };
  }, []);

  // Sync audio ended behavior with latest repeat/shuffle/queue state
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => {
      const hasSrc = Boolean(audio.getAttribute('src'));
      if (repeatMode === 'one') {
        if (!hasSrc) {
          setIsPlaying(false);
          return;
        }
        audio.currentTime = 0;
        void audio.play().catch(() => setIsPlaying(false));
        return;
      }
      if (queue.length <= 1) {
        if (repeatMode === 'all' && hasSrc) {
          audio.currentTime = 0;
          void audio.play().catch(() => setIsPlaying(false));
        } else {
          setIsPlaying(false);
        }
        return;
      }
      if (shuffle) {
        const nextIdx = Math.floor(Math.random() * queue.length);
        setCurrentIndex(nextIdx);
        return;
      }
      if (currentIndex + 1 < queue.length) {
        setCurrentIndex(currentIndex + 1);
      } else if (repeatMode === 'all') {
        setCurrentIndex(0);
      } else {
        setIsPlaying(false);
      }
    };
    audio.addEventListener('ended', onEnded);
    return () => audio.removeEventListener('ended', onEnded);
  }, [queue.length, currentIndex, repeatMode, shuffle]);

  // Load new track into audio element when currentTrack changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    setCurrentTime(0);
    setDuration(currentTrack.durationSec || 30);
    setPreviewFailed(false);

    if (isValidAudioSource(currentTrack.previewUrl)) {
      audio.src = currentTrack.previewUrl.trim();
      audio.load();
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch((err: unknown) => {
          setIsPlaying(false);
          const name = err instanceof DOMException ? err.name : '';
          if (name === 'NotSupportedError') {
            setPreviewFailed(true);
            audio.removeAttribute('src');
            if (currentTrack.embedUrl) {
              setSpotifyEmbedExpanded(true);
            }
          }
        });
    } else {
      audio.pause();
      audio.removeAttribute('src');
      setIsPlaying(false);
      // If it's a Spotify playlist/album/track without an audio preview, auto-open the Spotify embed player
      if (currentTrack.embedUrl) {
        setSpotifyEmbedExpanded(true);
      }
    }
  }, [currentTrack?.id, currentTrack?.previewUrl]);

  // Keep volume & mute synced
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  // Pre-seed default queue lazily when browser opens or user triggers playback with empty queue
  const ensureCatalogLoaded = useCallback(async () => {
    if (queue.length > 0) return queue;
    try {
      const res = await apiFetch<{ items: SpotifyMusicItem[] }>('/api/music/catalog?kind=track');
      const playable = (res.items || []).filter((i) => Boolean(i.previewUrl || i.embedUrl));
      if (playable.length > 0) {
        setQueue(playable);
        return playable;
      }
    } catch {
      // non-blocking
    }
    return [];
  }, [queue]);

  const playTrack = useCallback((item: SpotifyMusicItem, replaceQueue?: SpotifyMusicItem[]) => {
    setBarVisible(true);
    setMinimized(false);
    if (replaceQueue && replaceQueue.length > 0) {
      const idx = Math.max(
        0,
        replaceQueue.findIndex((t) => t.id === item.id),
      );
      setQueue(replaceQueue);
      setCurrentIndex(idx);
      if (!item.previewUrl && item.embedUrl) {
        setSpotifyEmbedExpanded(true);
      }
      return;
    }

    setQueue((prev) => {
      const existingIdx = prev.findIndex((t) => t.id === item.id);
      if (existingIdx >= 0) {
        setCurrentIndex(existingIdx);
        return prev;
      }
      const next = [item, ...prev];
      setCurrentIndex(0);
      return next;
    });
    if (!item.previewUrl && item.embedUrl) {
      setSpotifyEmbedExpanded(true);
    }
  }, []);

  const addToQueue = useCallback((item: SpotifyMusicItem) => {
    setBarVisible(true);
    setQueue((prev) => {
      if (prev.some((t) => t.id === item.id)) return prev;
      return [...prev, item];
    });
  }, []);

  const removeFromQueue = useCallback(
    (index: number) => {
      setQueue((prev) => {
        const next = prev.filter((_, i) => i !== index);
        if (next.length === 0) {
          audioRef.current?.pause();
          setIsPlaying(false);
          setBarVisible(false);
          setCurrentIndex(0);
        } else if (index < currentIndex) {
          setCurrentIndex(Math.max(0, currentIndex - 1));
        } else if (index === currentIndex) {
          setCurrentIndex(Math.min(index, next.length - 1));
        }
        return next;
      });
    },
    [currentIndex],
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!currentTrack) {
      void ensureCatalogLoaded().then((items) => {
        if (items.length > 0) {
          setBarVisible(true);
          setCurrentIndex(0);
        }
      });
      return;
    }
    if ((!isValidAudioSource(currentTrack.previewUrl) || previewFailed) && currentTrack.embedUrl) {
      setSpotifyEmbedExpanded((prev) => !prev);
      return;
    }
    if (!audio || previewFailed || !isValidAudioSource(currentTrack.previewUrl)) return;
    if (audio.paused) {
      if (!audio.getAttribute('src')) {
        audio.src = currentTrack.previewUrl.trim();
        audio.load();
      }
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch((err: unknown) => {
          setIsPlaying(false);
          if (err instanceof DOMException && err.name === 'NotSupportedError') {
            setPreviewFailed(true);
            audio.removeAttribute('src');
            if (currentTrack.embedUrl) {
              setSpotifyEmbedExpanded(true);
            }
          }
        });
    } else {
      audio.pause();
    }
  }, [currentTrack, previewFailed, ensureCatalogLoaded]);

  const nextTrack = useCallback(() => {
    if (queue.length === 0) return;
    if (shuffle && queue.length > 1) {
      setCurrentIndex(Math.floor(Math.random() * queue.length));
      return;
    }
    setCurrentIndex((prev) => (prev + 1) % queue.length);
  }, [queue.length, shuffle]);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (queue.length === 0) return;
    setCurrentIndex((prev) => (prev - 1 + queue.length) % queue.length);
  }, [queue.length]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !audio.getAttribute('src') || !Number.isFinite(seconds)) return;
    const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : seconds;
    audio.currentTime = Math.max(0, Math.min(seconds, maxDur));
    setCurrentTime(audio.currentTime);
  }, []);

  const setVolume = useCallback((val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    setVolumeState(clamped);
    if (clamped > 0) setIsMuted(false);
  }, []);

  const toggleMute = useCallback(() => setIsMuted((m) => !m), []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);

  const closePlayer = useCallback(() => {
    audioRef.current?.pause();
    setIsPlaying(false);
    setBarVisible(false);
    setSpotifyEmbedExpanded(false);
  }, []);

  const openMusicBrowser = useCallback(
    (opts?: { onAttach?: (item: SpotifyMusicItem) => void; contextLabel?: string }) => {
      pickerCallbackRef.current = opts?.onAttach ?? null;
      setPickerContextLabel(opts?.contextLabel ?? null);
      setPickerOpen(true);
    },
    [],
  );

  const closeMusicBrowser = useCallback(() => {
    setPickerOpen(false);
    pickerCallbackRef.current = null;
    setPickerContextLabel(null);
  }, []);

  return (
    <MusicPlayerContext.Provider
      value={{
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
        pickerOpen,
        pickerCallback: pickerCallbackRef.current,
        pickerContextLabel,
        playTrack,
        addToQueue,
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
        closeMusicBrowser,
      }}
    >
      {children}
    </MusicPlayerContext.Provider>
  );
};

export function useMusicPlayer(): MusicPlayerContextValue {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) {
    throw new Error('useMusicPlayer must be used within a MusicPlayerProvider');
  }
  return ctx;
}
