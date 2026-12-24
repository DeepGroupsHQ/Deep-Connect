import React from 'react';
import { ExternalLink, Music2, Play } from 'lucide-react';
import { extractSpotifyLinksFromText, type ParsedSpotifyLink } from '../../lib/spotify.ts';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext.tsx';

interface SpotifyEmbedCardProps {
  text?: string | null;
  links?: ParsedSpotifyLink[];
  compact?: boolean;
  onDarkBubble?: boolean;
}

export const SpotifyEmbedCard: React.FC<SpotifyEmbedCardProps> = ({
  text,
  links,
  compact = false,
  onDarkBubble = false,
}) => {
  const { playTrack } = useMusicPlayer();
  const resolvedLinks = links ?? extractSpotifyLinksFromText(text || '');

  if (resolvedLinks.length === 0) return null;

  return (
    <div className="space-y-2 mt-2">
      {resolvedLinks.slice(0, 2).map((link) => {
        const isPlaylistOrAlbum = link.kind === 'playlist' || link.kind === 'album';
        const frameHeight = compact
          ? isPlaylistOrAlbum
            ? 232
            : 80
          : isPlaylistOrAlbum
            ? 352
            : 152;

        return (
          <div
            key={`${link.kind}-${link.spotifyId}`}
            className={`rounded-xl overflow-hidden border ${
              onDarkBubble
                ? 'border-white/20 bg-black/25'
                : 'border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115]'
            }`}
          >
            <iframe
              title={`Embedded Spotify ${link.kind}`}
              src={link.embedUrl}
              width="100%"
              height={frameHeight}
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              className="block w-full border-0 bg-[#121212]"
            />
            <div
              className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                onDarkBubble
                  ? 'text-white/90 bg-black/30'
                  : 'text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#09090B]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 font-medium capitalize truncate">
                <Music2 className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
                Spotify {link.kind}
              </span>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    playTrack({
                      id: `sp-${link.kind}-${link.spotifyId}`,
                      kind: link.kind,
                      title: `Spotify ${link.kind === 'playlist' ? 'Playlist' : 'Track'}`,
                      artist: 'Streaming via Spotify',
                      category: 'Spotify',
                      spotifyId: link.spotifyId,
                      spotifyUrl: link.spotifyUrl,
                      embedUrl: link.embedUrl,
                    })
                  }
                  className={`inline-flex items-center gap-1 font-semibold cursor-pointer hover:underline ${
                    onDarkBubble ? 'text-white' : 'text-[#4338CA] dark:text-cyan-400'
                  }`}
                >
                  <Play className="w-3 h-3" />
                  Play in Bar
                </button>
                <a
                  href={link.spotifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                    onDarkBubble ? 'text-emerald-300' : 'text-[#1DB954]'
                  }`}
                >
                  Open Spotify
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
