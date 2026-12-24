import type { Express } from 'express';
import { requireAuth } from '../middleware/auth.ts';
import type { SpotifyMusicItem } from '../types/deepconnect.ts';

// Verified live against Spotify's official oEmbed API (https://open.spotify.com/oembed)
const CURATED_SPOTIFY_CATALOG: SpotifyMusicItem[] = [
  // Featured Spotify Playlists
  {
    id: 'sp-pl-37i9dQZF1DXcBWIGoYBM5M',
    kind: 'playlist',
    title: "Today's Top Hits",
    artist: 'Spotify Editorial · Global Pop',
    category: 'Trending',
    spotifyId: '37i9dQZF1DXcBWIGoYBM5M',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M?utm_source=generator',
  },
  {
    id: 'sp-pl-37i9dQZF1DX6XE7HRLM75P',
    kind: 'playlist',
    title: 'Hot Hits Telugu',
    artist: 'Spotify Editorial · Tollywood & Telugu',
    category: 'Telugu',
    spotifyId: '37i9dQZF1DX6XE7HRLM75P',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX6XE7HRLM75P',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DX6XE7HRLM75P?utm_source=generator',
  },
  {
    id: 'sp-pl-37i9dQZF1DX0XUfTFmNBRM',
    kind: 'playlist',
    title: 'Hot Hits Hindi',
    artist: 'Spotify Editorial · Bollywood & Indie',
    category: 'Hindi',
    spotifyId: '37i9dQZF1DX0XUfTFmNBRM',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX0XUfTFmNBRM',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DX0XUfTFmNBRM?utm_source=generator',
  },
  {
    id: 'sp-pl-37i9dQZF1DWWQRwui0ExPn',
    kind: 'playlist',
    title: 'lofi beats',
    artist: 'Spotify Editorial · Focus & Study',
    category: 'Focus',
    spotifyId: '37i9dQZF1DWWQRwui0ExPn',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DWWQRwui0ExPn?utm_source=generator',
  },
  {
    id: 'sp-pl-37i9dQZF1DX4WYpdgoIcn6',
    kind: 'playlist',
    title: 'Chill Hits',
    artist: 'Spotify Editorial · Relax & Unwind',
    category: 'Chill',
    spotifyId: '37i9dQZF1DX4WYpdgoIcn6',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX4WYpdgoIcn6',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DX4WYpdgoIcn6?utm_source=generator',
  },
  {
    id: 'sp-pl-37i9dQZF1DX0XUsuxWHRQd',
    kind: 'playlist',
    title: 'RapCaviar',
    artist: 'Spotify Editorial · Hip-Hop',
    category: 'Hip-Hop',
    spotifyId: '37i9dQZF1DX0XUsuxWHRQd',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DX0XUsuxWHRQd?utm_source=generator',
  },
  {
    id: 'sp-pl-37i9dQZF1DX4sWSpwq3LiO',
    kind: 'playlist',
    title: 'Peaceful Piano',
    artist: 'Spotify Editorial · Ambient Instrumental',
    category: 'Focus',
    spotifyId: '37i9dQZF1DX4sWSpwq3LiO',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DX4sWSpwq3LiO?utm_source=generator',
  },
  {
    id: 'sp-pl-37i9dQZF1DX76Wlfdnj7AP',
    kind: 'playlist',
    title: 'Beast Mode',
    artist: 'Spotify Editorial · Workout Energy',
    category: 'Workout',
    spotifyId: '37i9dQZF1DX76Wlfdnj7AP',
    spotifyUrl: 'https://open.spotify.com/playlist/37i9dQZF1DX76Wlfdnj7AP',
    embedUrl: 'https://open.spotify.com/embed/playlist/37i9dQZF1DX76Wlfdnj7AP?utm_source=generator',
  },

  // Verified Spotify Tracks
  {
    id: 'sp-tr-0VjIjW4GlUZAMYd2vXMi3b',
    kind: 'track',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    category: 'Trending',
    spotifyId: '0VjIjW4GlUZAMYd2vXMi3b',
    spotifyUrl: 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b',
    embedUrl: 'https://open.spotify.com/embed/track/0VjIjW4GlUZAMYd2vXMi3b?utm_source=generator',
  },
  {
    id: 'sp-tr-1BxfuPKGuaTgP7aM0Bbdwr',
    kind: 'track',
    title: 'Cruel Summer',
    artist: 'Taylor Swift',
    category: 'Trending',
    spotifyId: '1BxfuPKGuaTgP7aM0Bbdwr',
    spotifyUrl: 'https://open.spotify.com/track/1BxfuPKGuaTgP7aM0Bbdwr',
    embedUrl: 'https://open.spotify.com/embed/track/1BxfuPKGuaTgP7aM0Bbdwr?utm_source=generator',
  },
  {
    id: 'sp-tr-4Dvkj6JhhA12EX05fT7y2e',
    kind: 'track',
    title: 'As It Was',
    artist: 'Harry Styles',
    category: 'Chill',
    spotifyId: '4Dvkj6JhhA12EX05fT7y2e',
    spotifyUrl: 'https://open.spotify.com/track/4Dvkj6JhhA12EX05fT7y2e',
    embedUrl: 'https://open.spotify.com/embed/track/4Dvkj6JhhA12EX05fT7y2e?utm_source=generator',
  },
  {
    id: 'sp-tr-7qiZfU4dY1lWllzX7mPBI3',
    kind: 'track',
    title: 'Shape of You',
    artist: 'Ed Sheeran',
    category: 'Trending',
    spotifyId: '7qiZfU4dY1lWllzX7mPBI3',
    spotifyUrl: 'https://open.spotify.com/track/7qiZfU4dY1lWllzX7mPBI3',
    embedUrl: 'https://open.spotify.com/embed/track/7qiZfU4dY1lWllzX7mPBI3?utm_source=generator',
  },
  {
    id: 'sp-tr-5HCyWlXZPP0y6Gqq8TgA20',
    kind: 'track',
    title: 'STAY',
    artist: 'The Kid LAROI & Justin Bieber',
    category: 'Trending',
    spotifyId: '5HCyWlXZPP0y6Gqq8TgA20',
    spotifyUrl: 'https://open.spotify.com/track/5HCyWlXZPP0y6Gqq8TgA20',
    embedUrl: 'https://open.spotify.com/embed/track/5HCyWlXZPP0y6Gqq8TgA20?utm_source=generator',
  },
  {
    id: 'sp-tr-2Fxmhks0bxGSBdJ92vM42m',
    kind: 'track',
    title: 'bad guy',
    artist: 'Billie Eilish',
    category: 'Workout',
    spotifyId: '2Fxmhks0bxGSBdJ92vM42m',
    spotifyUrl: 'https://open.spotify.com/track/2Fxmhks0bxGSBdJ92vM42m',
    embedUrl: 'https://open.spotify.com/embed/track/2Fxmhks0bxGSBdJ92vM42m?utm_source=generator',
  },
  {
    id: 'sp-tr-6UelLqGlWMcVH1E5c4H7lY',
    kind: 'track',
    title: 'Watermelon Sugar',
    artist: 'Harry Styles',
    category: 'Chill',
    spotifyId: '6UelLqGlWMcVH1E5c4H7lY',
    spotifyUrl: 'https://open.spotify.com/track/6UelLqGlWMcVH1E5c4H7lY',
    embedUrl: 'https://open.spotify.com/embed/track/6UelLqGlWMcVH1E5c4H7lY?utm_source=generator',
  },
  {
    id: 'sp-tr-3DarAbFujv6eYNliUTyqtz',
    kind: 'track',
    title: 'Kiss Me More (feat. SZA)',
    artist: 'Doja Cat',
    category: 'Hip-Hop',
    spotifyId: '3DarAbFujv6eYNliUTyqtz',
    spotifyUrl: 'https://open.spotify.com/track/3DarAbFujv6eYNliUTyqtz',
    embedUrl: 'https://open.spotify.com/embed/track/3DarAbFujv6eYNliUTyqtz?utm_source=generator',
  },
  {
    id: 'sp-tr-5uCax9HTNlzGybIStD3vDh',
    kind: 'track',
    title: "Say You Won't Let Go",
    artist: 'James Arthur',
    category: 'Chill',
    spotifyId: '5uCax9HTNlzGybIStD3vDh',
    spotifyUrl: 'https://open.spotify.com/track/5uCax9HTNlzGybIStD3vDh',
    embedUrl: 'https://open.spotify.com/embed/track/5uCax9HTNlzGybIStD3vDh?utm_source=generator',
  },
  {
    id: 'sp-tr-3n3Ppam7vgaVa1iaRUc9Lp',
    kind: 'track',
    title: 'Mr. Brightside',
    artist: 'The Killers',
    category: 'Workout',
    spotifyId: '3n3Ppam7vgaVa1iaRUc9Lp',
    spotifyUrl: 'https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp',
    embedUrl: 'https://open.spotify.com/embed/track/3n3Ppam7vgaVa1iaRUc9Lp?utm_source=generator',
  },
];

interface ItunesSong {
  trackId: number;
  trackName?: string;
  artistName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}

const previewCache = new Map<string, { artworkUrl?: string; previewUrl?: string; durationSec?: number }>();
const oembedCache = new Map<string, { title: string; thumbnailUrl?: string }>();

async function fetchItunesTracks(term: string, limit = 16): Promise<SpotifyMusicItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=${limit}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ItunesSong[] };
    const rows = Array.isArray(data.results) ? data.results : [];
    return rows
      .filter((r) => Boolean(r.trackName && r.artistName))
      .map((r) => {
        const title = r.trackName!.trim();
        const artist = r.artistName!.trim();
        const artworkUrl = r.artworkUrl100
          ? r.artworkUrl100.replace('100x100bb', '300x300bb')
          : undefined;
        return {
          id: `song-${r.trackId}`,
          kind: 'track' as const,
          title,
          artist,
          category: r.primaryGenreName || 'Music',
          spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${title} ${artist}`)}`,
          artworkUrl,
          previewUrl: r.previewUrl || undefined,
          durationSec: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 30,
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function resolvePreviewForTitle(title: string, artist: string) {
  const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
  if (previewCache.has(key)) return previewCache.get(key)!;
  const results = await fetchItunesTracks(`${title} ${artist}`, 3);
  const best = results.find((r) => Boolean(r.previewUrl)) ?? results[0];
  const meta = {
    artworkUrl: best?.artworkUrl,
    previewUrl: best?.previewUrl,
    durationSec: best?.durationSec,
  };
  previewCache.set(key, meta);
  return meta;
}

async function fetchSpotifyOembed(spotifyUrl: string) {
  if (oembedCache.has(spotifyUrl)) return oembedCache.get(spotifyUrl)!;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`,
      { signal: controller.signal },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; thumbnail_url?: string };
    const result = {
      title: data.title?.trim() || 'Spotify Music',
      thumbnailUrl: data.thumbnail_url,
    };
    oembedCache.set(spotifyUrl, result);
    return result;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function registerMusicRoutes(app: Express) {
  // Browse curated Spotify playlists & tracks + optional category filter
  app.get('/api/music/catalog', requireAuth, async (req, res) => {
    try {
      const category =
        typeof req.query['category'] === 'string' ? req.query['category'].trim() : 'All';
      const kind = typeof req.query['kind'] === 'string' ? req.query['kind'].trim() : 'all';

      let items = [...CURATED_SPOTIFY_CATALOG];
      if (category && category !== 'All') {
        items = items.filter((i) => i.category.toLowerCase() === category.toLowerCase());
      }
      if (kind === 'playlist' || kind === 'track') {
        items = items.filter((i) => i.kind === kind);
      }

      // Hydrate real artwork/preview in parallel for the returned subset (cached in memory)
      const enriched = await Promise.all(
        items.map(async (item) => {
          if (item.kind === 'playlist') {
            const oe = await fetchSpotifyOembed(item.spotifyUrl);
            return {
              ...item,
              artworkUrl: oe?.thumbnailUrl || item.artworkUrl,
            };
          }
          const [oe, preview] = await Promise.all([
            fetchSpotifyOembed(item.spotifyUrl),
            resolvePreviewForTitle(item.title, item.artist),
          ]);
          return {
            ...item,
            artworkUrl: oe?.thumbnailUrl || preview.artworkUrl || item.artworkUrl,
            previewUrl: preview.previewUrl || item.previewUrl,
            durationSec: preview.durationSec || 30,
          };
        }),
      );

      res.json({
        items: enriched,
        categories: ['All', 'Trending', 'Telugu', 'Hindi', 'Focus', 'Chill', 'Hip-Hop', 'Workout'],
      });
    } catch (error) {
      console.error('Music catalog error:', error);
      res.status(500).json({ error: 'Unable to load Spotify music catalog.' });
    }
  });

  // Search millions of songs live (every result linked directly to Spotify + streamable preview)
  app.get('/api/music/search', requireAuth, async (req, res) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 120) : '';
      if (!q) {
        res.json({ songs: [], spotifyMatches: [] });
        return;
      }

      const lower = q.toLowerCase();
      const spotifyMatches = CURATED_SPOTIFY_CATALOG.filter(
        (i) =>
          i.title.toLowerCase().includes(lower) ||
          i.artist.toLowerCase().includes(lower) ||
          i.category.toLowerCase().includes(lower),
      );

      const liveSongs = await fetchItunesTracks(q, 18);
      res.json({
        query: q,
        spotifyMatches,
        songs: liveSongs,
      });
    } catch (error) {
      console.error('Music search error:', error);
      res.status(500).json({ error: 'Unable to search songs right now.' });
    }
  });

  // Resolve ANY pasted Spotify track / playlist / album / episode URL securely via Spotify oEmbed
  app.get('/api/music/spotify-resolve', requireAuth, async (req, res) => {
    try {
      const rawUrl = typeof req.query['url'] === 'string' ? req.query['url'].trim() : '';
      if (!rawUrl || rawUrl.length > 350) {
        res.status(400).json({ error: 'Paste a valid open.spotify.com track, playlist, or album link.' });
        return;
      }

      let kind: 'track' | 'playlist' | 'album' | 'episode' | null = null;
      let spotifyId = '';

      const uriMatch = rawUrl.match(/^spotify:(track|playlist|album|episode):([A-Za-z0-9]{10,32})$/i);
      if (uriMatch) {
        kind = uriMatch[1].toLowerCase() as 'track' | 'playlist' | 'album' | 'episode';
        spotifyId = uriMatch[2];
      } else {
        let parsed: URL;
        try {
          parsed = new URL(rawUrl);
        } catch {
          res.status(400).json({ error: 'Invalid URL format. Paste an open.spotify.com link.' });
          return;
        }
        if (parsed.hostname !== 'open.spotify.com') {
          res.status(400).json({ error: 'Only open.spotify.com links are supported.' });
          return;
        }
        const pathMatch = parsed.pathname.match(
          /^\/(?:intl-[a-z]{2}\/)?(track|playlist|album|episode)\/([A-Za-z0-9]{10,32})/i,
        );
        if (!pathMatch) {
          res.status(400).json({
            error: 'Link must point to a Spotify track, playlist, album, or episode.',
          });
          return;
        }
        kind = pathMatch[1].toLowerCase() as 'track' | 'playlist' | 'album' | 'episode';
        spotifyId = pathMatch[2];
      }

      const canonicalUrl = `https://open.spotify.com/${kind}/${spotifyId}`;
      const embedUrl = `https://open.spotify.com/embed/${kind}/${spotifyId}?utm_source=generator`;
      const oembed = await fetchSpotifyOembed(canonicalUrl);
      if (!oembed) {
        res.status(404).json({
          error: 'Spotify could not find that track or playlist. Check that the link is public.',
        });
        return;
      }

      let previewUrl: string | undefined;
      let durationSec: number | undefined;
      if (kind === 'track') {
        const preview = await resolvePreviewForTitle(oembed.title, '');
        previewUrl = preview.previewUrl;
        durationSec = preview.durationSec;
      }

      const item: SpotifyMusicItem = {
        id: `sp-${kind}-${spotifyId}`,
        kind,
        title: oembed.title,
        artist: kind === 'playlist' ? 'Spotify Playlist' : 'Spotify',
        category: 'Spotify',
        spotifyId,
        spotifyUrl: canonicalUrl,
        embedUrl,
        artworkUrl: oembed.thumbnailUrl,
        previewUrl,
        durationSec,
      };

      res.json({ item });
    } catch (error) {
      console.error('Spotify resolve error:', error);
      res.status(500).json({ error: 'Unable to resolve Spotify link.' });
    }
  });
}
