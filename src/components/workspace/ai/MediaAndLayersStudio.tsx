import React, { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music,
  Palette,
  Play,
  Sparkles,
  Upload,
} from 'lucide-react';
import { apiFetch, getActiveBearerToken } from '../../../lib/api.ts';
import { saveUserArtifactToFirestore } from '../../../lib/firebase.ts';
import { buildSpotifySearchUrl } from '../../../lib/spotify.ts';
import { useMusicPlayer } from '../../../contexts/MusicPlayerContext.tsx';

type MediaTab = 'video' | 'music' | 'layers';

interface SvgLayerItem {
  id: string;
  label: string;
  visible: boolean;
}

interface SvgTextItem {
  index: number;
  value: string;
}

export const MediaAndLayersStudio: React.FC<{ onSavedArtifact?: () => void }> = ({
  onSavedArtifact,
}) => {
  const { playTrack } = useMusicPlayer();
  const [subTab, setSubTab] = useState<MediaTab>('video');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Video state (Text-to-Video & Image-to-Video Animation)
  const [videoPrompt, setVideoPrompt] = useState('');
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoDuration, setVideoDuration] = useState('6s');
  const [videoSourceImage, setVideoSourceImage] = useState<File | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoResultUrl, setVideoResultUrl] = useState<string | null>(null);

  // Music state (Lyria)
  const [musicPrompt, setMusicPrompt] = useState('');
  const [musicMode, setMusicMode] = useState<'clip' | 'pro'>('clip');
  const [musicRefImage, setMusicRefImage] = useState<File | null>(null);
  const [musicLoading, setMusicLoading] = useState(false);
  const [musicResult, setMusicResult] = useState<{
    audioDataUrl: string;
    lyrics: string;
    model: string;
  } | null>(null);

  // Editable SVG Layers & Cutouts state (Nano Banana 3)
  const [layerPrompt, setLayerPrompt] = useState('');
  const [layerMode, setLayerMode] = useState<'svg_layers' | 'transparent_png' | 'standard_image'>(
    'svg_layers',
  );
  const [layerAspect, setLayerAspect] = useState<'1:1' | '16:9' | '9:16' | '4:3' | '3:4'>('1:1');
  const [layerLoading, setLayerLoading] = useState(false);
  const [rawSvg, setRawSvg] = useState('');
  const [layerPreviewUrl, setLayerPreviewUrl] = useState('');
  const [layersList, setLayersList] = useState<SvgLayerItem[]>([]);
  const [textNodes, setTextNodes] = useState<SvgTextItem[]>([]);
  const [accentTint, setAccentTint] = useState('');

  const parseSvgStructure = (svgString: string) => {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgString, 'image/svg+xml');
      const svgEl = doc.querySelector('svg');
      if (!svgEl) return;

      const groups = Array.from(svgEl.children).filter(
        (el) => el.tagName.toLowerCase() === 'g',
      );
      const parsedLayers: SvgLayerItem[] = groups.map((g, idx) => {
        const id = g.getAttribute('id') || `layer_${idx + 1}`;
        if (!g.getAttribute('id')) g.setAttribute('id', id);
        return {
          id,
          label: id.replace(/[_-]+/g, ' '),
          visible: g.getAttribute('display') !== 'none',
        };
      });

      const texts = Array.from(svgEl.querySelectorAll('text')).map((t, idx) => ({
        index: idx,
        value: t.textContent || '',
      }));

      setLayersList(parsedLayers);
      setTextNodes(texts);
    } catch {
      setLayersList([]);
      setTextNodes([]);
    }
  };

  const editedSafeSvg = useMemo(() => {
    if (!rawSvg) return '';
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
      const svgEl = doc.querySelector('svg');
      if (!svgEl) return '';

      // Apply layer ordering & visibility
      const existingGroups = Array.from(svgEl.children).filter(
        (el) => el.tagName.toLowerCase() === 'g',
      );
      const groupById: Record<string, Element> = {};
      existingGroups.forEach((g, idx) => {
        const id = g.getAttribute('id') || `layer_${idx + 1}`;
        groupById[id] = g;
      });

      layersList.forEach((layer) => {
        const el = groupById[layer.id];
        if (!el) return;
        if (layer.visible) {
          el.removeAttribute('display');
        } else {
          el.setAttribute('display', 'none');
        }
        svgEl.appendChild(el);
      });

      // Apply live text edits
      const domTexts = Array.from(svgEl.querySelectorAll('text'));
      textNodes.forEach((item) => {
        const node = domTexts[item.index];
        if (node) {
          node.textContent = item.value;
        }
      });

      // Optional accent fill tint on primary geometric shapes in top visible layer
      if (accentTint) {
        const shapes = svgEl.querySelectorAll('path, circle, rect, polygon');
        for (let i = 0; i < Math.min(shapes.length, 4); i++) {
          const fill = shapes[i].getAttribute('fill');
          if (fill && fill !== 'none' && fill !== '#ffffff' && fill !== '#fff') {
            shapes[i].setAttribute('fill', accentTint);
            break;
          }
        }
      }

      svgEl.setAttribute('width', '100%');
      svgEl.setAttribute('height', '100%');

      const serialized = new XMLSerializer().serializeToString(svgEl);
      return DOMPurify.sanitize(serialized, { USE_PROFILES: { svg: true } });
    } catch {
      return DOMPurify.sanitize(rawSvg, { USE_PROFILES: { svg: true } });
    }
  }, [rawSvg, layersList, textNodes, accentTint]);

  const handleGenerateVideo = async () => {
    if (!videoPrompt.trim()) return;
    setVideoLoading(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Authentication required.');
      const form = new FormData();
      form.append('prompt', videoPrompt.trim());
      form.append('aspectRatio', videoAspect);
      form.append('duration', videoDuration);
      if (videoSourceImage) form.append('image', videoSourceImage);

      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Firebase-Id-Token': token,
        },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Video generation failed.');
      setVideoResultUrl(data.videoDataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate video.');
    } finally {
      setVideoLoading(false);
    }
  };

  const handleGenerateMusic = async () => {
    if (!musicPrompt.trim()) return;
    setMusicLoading(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Authentication required.');
      const form = new FormData();
      form.append('prompt', musicPrompt.trim());
      form.append('mode', musicMode);
      if (musicRefImage) form.append('image', musicRefImage);

      const res = await fetch('/api/ai/music', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Firebase-Id-Token': token,
        },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Music generation failed.');
      setMusicResult({
        audioDataUrl: data.audioDataUrl,
        lyrics: data.lyrics || '',
        model: data.model,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate music.');
    } finally {
      setMusicLoading(false);
    }
  };

  const handleGenerateLayers = async () => {
    if (!layerPrompt.trim()) return;
    setLayerLoading(true);
    setError(null);
    setNotice(null);
    setAccentTint('');
    try {
      const data = await apiFetch<{
        svgCode: string;
        previewDataUrl: string;
      }>('/api/ai/layers', {
        method: 'POST',
        body: JSON.stringify({
          prompt: layerPrompt.trim(),
          mode: layerMode,
          aspectRatio: layerAspect,
        }),
      });
      setRawSvg(data.svgCode || '');
      setLayerPreviewUrl(data.previewDataUrl || '');
      if (data.svgCode) {
        parseSvgStructure(data.svgCode);
      } else {
        setLayersList([]);
        setTextNodes([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate editable graphic.');
    } finally {
      setLayerLoading(false);
    }
  };

  const moveLayer = (index: number, delta: -1 | 1) => {
    setLayersList((prev) => {
      const nextIndex = index + delta;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item);
      return copy;
    });
  };

  const downloadEditedSvg = () => {
    if (!editedSafeSvg) return;
    const blob = new Blob([editedSafeSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deepconnect-layers-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToFirestore = async (
    kind: 'music' | 'layers',
    title: string,
    summary: string,
  ) => {
    try {
      const saved = await saveUserArtifactToFirestore({ kind, title, summary });
      if (saved) {
        setNotice('Saved to your Cloud Firestore library.');
        onSavedArtifact?.();
      } else {
        setNotice('Sign in with Google (verified email) to sync creations to Cloud Firestore.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save to Firestore.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
        {[
          { id: 'video' as const, label: 'Video & Image Animation', icon: Film, model: 'gemini-omni-1.2-flash' },
          { id: 'music' as const, label: 'Music Composer', icon: Music, model: 'lyria-3' },
          { id: 'layers' as const, label: 'Editable SVG Layers', icon: Layers, model: 'gemini-nano-banana-3' },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubTab(tab.id);
                setError(null);
                setNotice(null);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#4338CA] text-white'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              <span className="font-mono text-[10px] opacity-75 hidden sm:inline">
                {tab.model}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* 1. TEXT-TO-VIDEO & ANIMATE IMAGE TO VIDEO */}
      {subTab === 'video' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Generate Video from Text or Animate a Photo
            </h3>
            <textarea
              rows={4}
              value={videoPrompt}
              onChange={(e) => setVideoPrompt(e.target.value)}
              placeholder="Describe your scene or how the uploaded photo should animate (e.g., Cinematic slow pan across a glass tech campus at twilight, gentle reflections in the water)..."
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] p-3 text-xs text-slate-900 dark:text-white"
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Aspect Ratio
                </label>
                <select
                  value={videoAspect}
                  onChange={(e) => setVideoAspect(e.target.value as '16:9' | '9:16')}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Portrait (Reels)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Duration
                </label>
                <select
                  value={videoDuration}
                  onChange={(e) => setVideoDuration(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="5s">5 seconds</option>
                  <option value="6s">6 seconds</option>
                  <option value="8s">8 seconds</option>
                  <option value="10s">10 seconds</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span className="truncate max-w-[180px]">
                  {videoSourceImage ? videoSourceImage.name : 'Optional: Start Image to Animate'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setVideoSourceImage(e.target.files?.[0] ?? null)}
                />
              </label>
              {videoSourceImage && (
                <button
                  type="button"
                  onClick={() => setVideoSourceImage(null)}
                  className="text-xs text-rose-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!videoPrompt.trim() || videoLoading}
              onClick={() => void handleGenerateVideo()}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white py-2.5 text-xs font-semibold cursor-pointer"
            >
              {videoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
              {videoLoading
                ? 'Generating 720p Video (this can take 30-90s)...'
                : videoSourceImage
                  ? 'Animate Image into Video'
                  : 'Generate Video from Text'}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] p-5 flex flex-col items-center justify-center min-h-[300px]">
            {videoResultUrl ? (
              <div className="w-full space-y-3">
                <video
                  src={videoResultUrl}
                  controls
                  autoPlay
                  loop
                  className="w-full rounded-lg bg-black max-h-[360px]"
                />
                <a
                  href={videoResultUrl}
                  download={`deepconnect-video-${Date.now()}.mp4`}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download MP4
                </a>
              </div>
            ) : (
              <div className="text-center text-slate-400 space-y-2">
                <Film className="w-9 h-9 mx-auto opacity-50" />
                <p className="text-xs">Generated videos from gemini-omni-1.2-flash preview here.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. LYRIA MUSIC STUDIO */}
      {subTab === 'music' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              AI Music Composer (Lyria 3)
            </h3>
            <textarea
              rows={4}
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              placeholder="Describe genre, instruments, tempo, and mood (e.g., Warm ambient synthwave track with crisp piano arpeggios and gentle lo-fi drums at 96 BPM)..."
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] p-3 text-xs text-slate-900 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Track Mode
                </label>
                <select
                  value={musicMode}
                  onChange={(e) => setMusicMode(e.target.value as 'clip' | 'pro')}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="clip">Lyria Clip (30s fast)</option>
                  <option value="pro">Lyria Pro (Full track)</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <ImageIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {musicRefImage ? musicRefImage.name : 'Optional Cover Mood'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setMusicRefImage(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>

            <button
              type="button"
              disabled={!musicPrompt.trim() || musicLoading}
              onClick={() => void handleGenerateMusic()}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white py-2.5 text-xs font-semibold cursor-pointer"
            >
              {musicLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
              {musicLoading ? 'Composing track...' : 'Compose Music'}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] p-5 flex flex-col justify-center min-h-[280px]">
            {musicResult ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Generated Track
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">{musicResult.model}</span>
                </div>
                <audio controls src={musicResult.audioDataUrl} className="w-full" />
                {musicResult.lyrics && (
                  <div className="rounded-lg bg-slate-50 dark:bg-white/5 p-3 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-40 overflow-y-auto">
                    {musicResult.lyrics}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      playTrack({
                        id: `ai-song-${Date.now()}`,
                        kind: 'track',
                        title: musicPrompt.slice(0, 50) || 'AI Composed Track',
                        artist: 'Deep Connect AI Studio',
                        category: 'AI Music',
                        spotifyUrl: buildSpotifySearchUrl(musicPrompt.slice(0, 60)),
                        previewUrl: musicResult.audioDataUrl,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1DB954] hover:bg-[#1aa34a] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Play in Floating Bar
                  </button>
                  <a
                    href={buildSpotifySearchUrl(musicPrompt.slice(0, 60))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-[#1DB954] hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open on Spotify
                  </a>
                  <a
                    href={musicResult.audioDataUrl}
                    download={`deepconnect-track-${Date.now()}.mp3`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Audio
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSaveToFirestore(
                        'music',
                        `Track: ${musicPrompt.slice(0, 60)}`,
                        musicResult.lyrics || musicPrompt,
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    Save to Cloud Library
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center text-slate-400 space-y-2">
                <Music className="w-9 h-9 mx-auto opacity-50" />
                <p className="text-xs">Compose original background scores, jingles, or mood tracks.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. EDITABLE SVG LAYERS & CUTOUTS (Nano Banana 3) */}
      {subTab === 'layers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Editable Layers & Graphic Studio
            </h3>
            <textarea
              rows={3}
              value={layerPrompt}
              onChange={(e) => setLayerPrompt(e.target.value)}
              placeholder="e.g., Modern tech conference event poster for 'Deep Connect Summit' with geometric orbital rings, clean typography, and navy/electric blue accents"
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] p-3 text-xs text-slate-900 dark:text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Output Mode
                </label>
                <select
                  value={layerMode}
                  onChange={(e) =>
                    setLayerMode(
                      e.target.value as 'svg_layers' | 'transparent_png' | 'standard_image',
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="svg_layers">Editable Layered SVG</option>
                  <option value="transparent_png">Transparent PNG Cutout</option>
                  <option value="standard_image">Standard Graphic</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Aspect Ratio
                </label>
                <select
                  value={layerAspect}
                  onChange={(e) =>
                    setLayerAspect(e.target.value as '1:1' | '16:9' | '9:16' | '4:3' | '3:4')
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Wide</option>
                  <option value="9:16">9:16 Story</option>
                  <option value="4:3">4:3 Slide</option>
                  <option value="3:4">3:4 Poster</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={!layerPrompt.trim() || layerLoading}
              onClick={() => void handleGenerateLayers()}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white py-2.5 text-xs font-semibold cursor-pointer"
            >
              {layerLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {layerLoading ? 'Generating layers...' : 'Generate Design'}
            </button>

            {/* Layer Inspector */}
            {layersList.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  SVG Layers ({layersList.length})
                </p>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {layersList.map((layer, idx) => (
                    <div
                      key={layer.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLayersList((prev) =>
                            prev.map((l) =>
                              l.id === layer.id ? { ...l, visible: !l.visible } : l,
                            ),
                          )
                        }
                        className="flex items-center gap-2 min-w-0 cursor-pointer text-slate-700 dark:text-slate-200"
                      >
                        {layer.visible ? (
                          <Eye className="w-3.5 h-3.5 text-[#4338CA]" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        <span className="truncate capitalize">{layer.label}</span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveLayer(idx, -1)}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          title="Move back"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveLayer(idx, 1)}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          title="Move forward"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Text Editor */}
            {textNodes.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Live Text Nodes
                </p>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {textNodes.map((tn) => (
                    <input
                      key={tn.index}
                      type="text"
                      value={tn.value}
                      onChange={(e) =>
                        setTextNodes((prev) =>
                          prev.map((item) =>
                            item.index === tn.index
                              ? { ...item, value: e.target.value }
                              : item,
                          ),
                        )
                      }
                      className="w-full rounded-md border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  ))}
                </div>
              </div>
            )}

            {editedSafeSvg && (
              <div className="pt-2 flex items-center gap-2">
                <Palette className="w-4 h-4 text-slate-500" />
                <span className="text-xs text-slate-600 dark:text-slate-300">Accent Tint</span>
                <input
                  type="color"
                  value={accentTint || '#4338CA'}
                  onChange={(e) => setAccentTint(e.target.value)}
                  className="h-6 w-8 rounded cursor-pointer border-0 bg-transparent"
                />
                {accentTint && (
                  <button
                    type="button"
                    onClick={() => setAccentTint('')}
                    className="text-[11px] text-slate-500 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] p-5 flex flex-col justify-between min-h-[380px]">
            {editedSafeSvg ? (
              <>
                <div
                  className="w-full flex-1 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-[#09090B] p-4 overflow-hidden min-h-[300px]"
                  dangerouslySetInnerHTML={{ __html: editedSafeSvg }}
                />
                <div className="pt-4 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Sanitized SVG vector canvas — toggle layers, edit text, or export.
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleSaveToFirestore(
                          'layers',
                          `Design: ${layerPrompt.slice(0, 60)}`,
                          `${layersList.length} layers generated for "${layerPrompt}"`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={downloadEditedSvg}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#4338CA] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export .SVG
                    </button>
                  </div>
                </div>
              </>
            ) : layerPreviewUrl ? (
              <div className="w-full space-y-3 flex flex-col items-center">
                <div className="p-4 rounded-lg bg-[repeating-conic-gradient(#cbd5e1_0%_25%,#F4F3EF_0%_50%)] bg-[length:16px_16px] dark:bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)]">
                  <img
                    src={layerPreviewUrl}
                    alt="Generated graphic"
                    className="max-h-[340px] object-contain rounded"
                  />
                </div>
                <a
                  href={layerPreviewUrl}
                  download={`deepconnect-graphic-${Date.now()}.png`}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4338CA] text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download PNG
                </a>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-400 space-y-2">
                <Layers className="w-9 h-9 opacity-50" />
                <p className="text-xs">
                  Create editable multi-layer SVGs or transparent PNG cutouts powered by Nano Banana 3.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
