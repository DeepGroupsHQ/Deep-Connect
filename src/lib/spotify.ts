import type { SpotifyMusicItem } from '../types/deepconnect.ts';

export type SpotifyEntityKind = 'track' | 'playlist' | 'album' | 'episode';

export interface ParsedSpotifyLink {
  kind: SpotifyEntityKind;
  spotifyId: string;
  spotifyUrl: string;
  embedUrl: string;
}

const SPOTIFY_URL_REGEX =
  /https?:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|playlist|album|episode)\/([A-Za-z0-9]{10,32})(?:\?[^\s)]*)?/gi;

const SPOTIFY_URI_REGEX = /^spotify:(track|playlist|album|episode):([A-Za-z0-9]{10,32})$/i;

export function parseSpotifyInput(input: string): ParsedSpotifyLink | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const uriMatch = trimmed.match(SPOTIFY_URI_REGEX);
  if (uriMatch) {
    const kind = uriMatch[1].toLowerCase() as SpotifyEntityKind;
    const spotifyId = uriMatch[2];
    return {
      kind,
      spotifyId,
      spotifyUrl: `https://open.spotify.com/${kind}/${spotifyId}`,
      embedUrl: `https://open.spotify.com/embed/${kind}/${spotifyId}?utm_source=generator`,
    };
  }

  SPOTIFY_URL_REGEX.lastIndex = 0;
  const match = SPOTIFY_URL_REGEX.exec(trimmed);
  if (!match) return null;

  const kind = match[1].toLowerCase() as SpotifyEntityKind;
  const spotifyId = match[2];
  return {
    kind,
    spotifyId,
    spotifyUrl: `https://open.spotify.com/${kind}/${spotifyId}`,
    embedUrl: `https://open.spotify.com/embed/${kind}/${spotifyId}?utm_source=generator`,
  };
}

export function extractSpotifyLinksFromText(text: string): ParsedSpotifyLink[] {
  if (!text) return [];
  const found: ParsedSpotifyLink[] = [];
  const seen = new Set<string>();
  SPOTIFY_URL_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SPOTIFY_URL_REGEX.exec(text)) !== null) {
    const kind = match[1].toLowerCase() as SpotifyEntityKind;
    const spotifyId = match[2];
    const key = `${kind}:${spotifyId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      kind,
      spotifyId,
      spotifyUrl: `https://open.spotify.com/${kind}/${spotifyId}`,
      embedUrl: `https://open.spotify.com/embed/${kind}/${spotifyId}?utm_source=generator`,
    });
  }
  return found;
}

export function buildSpotifySearchUrl(title: string, artist?: string): string {
  const query = [title, artist].filter(Boolean).join(' ').trim();
  return `https://open.spotify.com/search/${encodeURIComponent(query || 'music')}`;
}

export function formatSpotifyAttachmentMessage(item: SpotifyMusicItem, note?: string): string {
  const icon = item.kind === 'playlist' ? '🎧' : '🎵';
  const label = item.artist ? `${item.title} — ${item.artist}` : item.title;
  const prefix = note?.trim() ? `${note.trim()}\n` : '';
  return `${prefix}${icon} ${label}\n${item.spotifyUrl}`;
}

export function stripSpotifyUrlsForDisplay(text: string): string {
  if (!text) return '';
  return text
    .replace(SPOTIFY_URL_REGEX, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
