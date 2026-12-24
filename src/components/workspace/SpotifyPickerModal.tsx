import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Link2,
  ListPlus,
  Loader2,
  Music2,
  Play,
  Search,
  Send,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext.tsx';
import type { SpotifyMusicItem } from '../../types/deepconnect.ts';

const CATEGORIES = ['All', 'Trending', 'Telugu', 'Hindi', 'Focus', 'Chill', 'Hip-Hop', 'Workout'];

export const SpotifyPickerModal: React.FC = () => {
  const {
    pickerOpen,
    pickerCallback,
    pickerContextLabel,
    closeMusicBrowser,
    playTrack,
    addToQueue,
  } = useMusicPlayer();

  const [tab, setTab] = useState<'browse' | 'search' | 'paste'>('browse');
  const [kindFilter, setKindFilter] = useState<'all' | 'playlist' | 'track'>('all');
  const [category, setCategory] = useState('All');
  const [catalog, setCatalog] = useState<SpotifyMusicItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchSongs, setSearchSongs] = useState<SpotifyMusicItem[]>([]);
  const [searchSpotifyMatches, setSearchSpotifyMatches] = useState<SpotifyMusicItem[]>([]);
  const [searching, setSearching] = useState(false);

  const [pasteUrl, setPasteUrl] = useState('');
  const [resolving, setResolving] = useState(false);
  const [resolvedItem, setResolvedItem] = useState<SpotifyMusicItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [queuedId, setQueuedId] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (category !== 'All') params.set('category', category);
      if (kindFilter !== 'all') params.set('kind', kindFilter);
      const res = await apiFetch<{ items: SpotifyMusicItem[] }>(
        `/api/music/catalog?${params.toString()}`,
      );
      setCatalog(Array.isArray(res.items) ? res.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Spotify catalog.');
    } finally {
      setLoadingCatalog(false);
    }
  }, [category, kindFilter]);

  useEffect(() => {
    if (pickerOpen && tab === 'browse') {
      void loadCatalog();
    }
  }, [pickerOpen, tab, loadCatalog]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const res = await apiFetch<{
        songs?: SpotifyMusicItem[];
        spotifyMatches?: SpotifyMusicItem[];
      }>(`/api/music/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchSongs(Array.isArray(res.songs) ? res.songs : []);
      setSearchSpotifyMatches(Array.isArray(res.spotifyMatches) ? res.spotifyMatches : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search songs.');
    } finally {
      setSearching(false);
    }
  };

  const handleResolveSpotifyLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteUrl.trim()) return;
    setResolving(true);
    setError(null);
    setResolvedItem(null);
    try {
      const res = await apiFetch<{ item: SpotifyMusicItem }>(
        `/api/music/spotify-resolve?url=${encodeURIComponent(pasteUrl.trim())}`,
      );
      setResolvedItem(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve that Spotify URL.');
    } finally {
      setResolving(false);
    }
  };

  const handleAttach = (item: SpotifyMusicItem) => {
    if (pickerCallback) {
      pickerCallback(item);
      closeMusicBrowser();
    } else {
      playTrack(item);
      closeMusicBrowser();
    }
  };

  const handleQueue = (item: SpotifyMusicItem) => {
    addToQueue(item);
    setQueuedId(item.id);
    setTimeout(() => setQueuedId(null), 1500);
  };

  if (!pickerOpen) return null;

  const isAttachMode = Boolean(pickerCallback);

  const renderItemRow = (item: SpotifyMusicItem, allList?: SpotifyMusicItem[]) => (
    <div
      key={item.id}
      className="p-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] flex items-center justify-between gap-3 hover:border-[#1DB954]/60 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {item.artworkUrl ? (
          <img
            src={item.artworkUrl}
            alt={item.title}
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-lg object-cover shrink-0 bg-slate-200 dark:bg-slate-800"
          />
        ) : (
          <div className="w-12 h-12 rounded-lg bg-[#111115] text-[#1DB954] flex items-center justify-center shrink-0">
            <Music2 className="w-5 h-5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#111115] dark:text-white truncate">
            {item.title}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {item.artist} · {item.kind === 'playlist' ? 'Spotify Playlist' : item.category}
          </p>
          <div className="flex items-center gap-2.5 pt-0.5 text-[11px]">
            <a
              href={item.spotifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#1DB954] hover:underline"
            >
              Open on Spotify
              <ExternalLink className="w-3 h-3" />
            </a>
            {item.embedUrl && (
              <span className="text-[#525763] dark:text-[#A1A1AA]">· Embeddable</span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => playTrack(item, allList)}
          title="Play in floating bottom bar"
          className="p-2 rounded-lg bg-[#F4F3EF] dark:bg-[#18181D] text-[#111318] dark:text-white hover:bg-[#1DB954] hover:text-white transition-colors cursor-pointer"
        >
          <Play className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => handleQueue(item)}
          title="Add to background queue"
          className="p-2 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-[#525763] dark:text-[#A1A1AA] hover:border-[#0866FF] hover:text-[#0866FF] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
        >
          {queuedId === item.id ? (
            <Check className="w-4 h-4 text-emerald-500" />
          ) : (
            <ListPlus className="w-4 h-4" />
          )}
        </button>
        {isAttachMode && (
          <button
            type="button"
            onClick={() => handleAttach(item)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:opacity-95 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            Attach
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Spotify Music & Playlist Browser"
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#F4F3EF] dark:bg-[#09090B] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white dark:bg-[#111115] border-b border-[#DFDDD5] dark:border-[#27272A] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#111115] dark:text-white flex items-center gap-2">
              <Music2 className="w-5 h-5 text-[#1DB954] shrink-0" />
              <span className="truncate">
                {isAttachMode
                  ? `Attach Spotify Music${pickerContextLabel ? ` to ${pickerContextLabel}` : ''}`
                  : 'Deep Music · Spotify Browser & Player'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Browse Spotify playlists & tracks, search songs linked to Spotify, or paste any Spotify URL to embed.
            </p>
          </div>
          <button
            type="button"
            onClick={closeMusicBrowser}
            aria-label="Close music browser"
            className="p-2 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] hover:text-[#111318] dark:hover:text-white cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 pb-2 bg-white dark:bg-[#111115] border-b border-[#DFDDD5] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#09090B] rounded-lg">
            {[
              { id: 'browse' as const, label: 'Spotify Playlists & Tracks' },
              { id: 'search' as const, label: 'Search All Songs' },
              { id: 'paste' as const, label: 'Paste Spotify Link' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setError(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-white dark:bg-[#111115] text-[#111115] dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111115] dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'browse' && (
            <div className="flex items-center gap-1">
              {(['all', 'playlist', 'track'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer capitalize ${
                    kindFilter === k
                      ? 'bg-[#1DB954] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {k === 'all' ? 'All' : `${k}s`}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {/* TAB 1: Curated Spotify Playlists & Verified Tracks */}
          {tab === 'browse' && (
            <>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      category === cat
                        ? 'bg-gradient-to-r from-[#0866FF] to-[#6428E8] text-white'
                        : 'bg-white dark:bg-[#111115] text-[#525763] dark:text-[#D4D4D8] border border-[#DFDDD5] dark:border-[#27272A] hover:border-[#0866FF]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {loadingCatalog ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#1DB954]" />
                  Loading verified Spotify playlists & tracks...
                </div>
              ) : catalog.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No items match this filter. Try switching to All categories.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {catalog.map((item) => renderItemRow(item, catalog))}
                </div>
              )}
            </>
          )}

          {/* TAB 2: Live Song Search (Every Song Linked to Spotify + Streamable Preview) */}
          {tab === 'search' && (
            <div className="space-y-4">
              <form onSubmit={handleSearch} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search any Telugu, Hindi, English song, artist, or movie..."
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111115] text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1DB954]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching || !searchQuery.trim()}
                  className="px-4 py-2.5 rounded-lg bg-[#1DB954] hover:bg-[#1aa34a] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {searching ? 'Searching...' : 'Search Songs'}
                </button>
              </form>

              {searchSpotifyMatches.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-[#111115] dark:text-white">
                    Direct Spotify Embed Matches
                  </h3>
                  <div className="grid grid-cols-1 gap-2">
                    {searchSpotifyMatches.map((item) => renderItemRow(item, searchSpotifyMatches))}
                  </div>
                </div>
              )}

              {searchSongs.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-[#111115] dark:text-white">
                    Songs (Streamable in Background Bar · All Linked to Spotify)
                  </h3>
                  <div className="grid grid-cols-1 gap-2">
                    {searchSongs.map((item) => renderItemRow(item, searchSongs))}
                  </div>
                </div>
              ) : (
                !searching && (
                  <div className="py-10 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
                    <p>Search for any song title or artist — e.g. "Arijit Singh", "Sid Sriram", "Devara", or "The Weeknd".</p>
                    <p>Every song includes instant background playback and a direct Spotify link.</p>
                  </div>
                )
              )}
            </div>
          )}

          {/* TAB 3: Paste Any Spotify URL to Embed */}
          {tab === 'paste' && (
            <div className="space-y-4">
              <form onSubmit={handleResolveSpotifyLink} className="space-y-3">
                <label className="block text-xs font-semibold text-[#111115] dark:text-white">
                  Spotify Track, Playlist, Album, or Episode URL
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pasteUrl}
                      onChange={(e) => setPasteUrl(e.target.value)}
                      placeholder="https://open.spotify.com/track/... or /playlist/..."
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111115] text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1DB954]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={resolving || !pasteUrl.trim()}
                    className="px-4 py-2.5 rounded-lg bg-[#1DB954] hover:bg-[#1aa34a] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {resolving ? 'Checking...' : 'Preview Embed'}
                  </button>
                </div>
              </form>

              {resolvedItem && (
                <div className="space-y-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111115] dark:text-white truncate">
                        {resolvedItem.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                        Verified Spotify {resolvedItem.kind}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => playTrack(resolvedItem)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#111115] dark:text-white hover:border-[#1DB954] cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 text-[#1DB954]" />
                        Play in Bar
                      </button>
                      {isAttachMode && (
                        <button
                          type="button"
                          onClick={() => handleAttach(resolvedItem)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:opacity-95 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Attach Embed
                        </button>
                      )}
                    </div>
                  </div>
                  {resolvedItem.embedUrl && (
                    <iframe
                      title={`Preview ${resolvedItem.title}`}
                      src={resolvedItem.embedUrl}
                      width="100%"
                      height={resolvedItem.kind === 'playlist' || resolvedItem.kind === 'album' ? 280 : 152}
                      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                      loading="lazy"
                      className="block w-full rounded-lg border-0 bg-[#121212]"
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
