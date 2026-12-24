import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Radio,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { apiFetch, apiUpload } from '../../lib/api.ts';
import type { CreatorAnalyticsSummary, WorkspaceTab } from '../../types/deepconnect.ts';

interface DeepCreatorViewProps {
  onNavigateTab: (tab: WorkspaceTab) => void;
}

export const DeepCreatorView: React.FC<DeepCreatorViewProps> = ({ onNavigateTab }) => {
  const [tab, setTab] = useState<'photo' | 'video' | 'ai-copy' | 'analytics'>('photo');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // PHOTO EDITOR (HTML5 Canvas)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [warmth, setWarmth] = useState(0);
  const [cropAspect, setCropAspect] = useState<'original' | '1:1' | '4:5' | '16:9'>('original');
  const [overlayText, setOverlayText] = useState('');
  const [overlayColor, setOverlayColor] = useState('#FFFFFF');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoHashtags, setPhotoHashtags] = useState('DeepConnect,Creator');
  const [publishingPhoto, setPublishingPhoto] = useState(false);

  // SHORT VIDEO STUDIO
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [reelCaption, setReelCaption] = useState('');
  const [reelHashtags, setReelHashtags] = useState('DeepReels,DeepConnect');
  const [reelCategory, setReelCategory] = useState('Creators');
  const [publishingReel, setPublishingReel] = useState(false);

  // AI CAPTIONS GENERATOR
  const [aiTopic, setAiTopic] = useState('');
  const [aiFormat, setAiFormat] = useState<'post' | 'reel' | 'channel'>('post');
  const [aiTone, setAiTone] = useState<'engaging' | 'professional' | 'casual' | 'inspirational'>('engaging');
  const [aiLang, setAiLang] = useState<'en' | 'te' | 'hi' | 'bilingual_te_en' | 'bilingual_hi_en'>('en');
  const [generatingCopy, setGeneratingCopy] = useState(false);
  const [aiResult, setAiResult] = useState<{
    hook: string;
    caption: string;
    alternateCaption: string;
    hashtags: string[];
  } | null>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);

  // ANALYTICS
  const [analytics, setAnalytics] = useState<CreatorAnalyticsSummary | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = loadedImageRef.current;
    if (!canvas || !img) return;

    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;

    if (cropAspect !== 'original') {
      const targetRatio =
        cropAspect === '1:1' ? 1 : cropAspect === '4:5' ? 4 / 5 : 16 / 9;
      const currentRatio = sw / sh;
      if (currentRatio > targetRatio) {
        sw = sh * targetRatio;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = sw / targetRatio;
        sy = (img.naturalHeight - sh) / 2;
      }
    }

    const maxDim = 1080;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%) sepia(${warmth}%)`;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';

    if (overlayText.trim()) {
      const fontSize = Math.max(24, Math.round(canvas.width * 0.055));
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(6, 13, 26, 0.55)';
      const yPos = canvas.height - fontSize * 1.4;
      const metrics = ctx.measureText(overlayText.trim());
      const boxW = metrics.width + 36;
      const boxH = fontSize * 1.5;
      ctx.fillRect((canvas.width - boxW) / 2, yPos - fontSize, boxW, boxH);
      ctx.fillStyle = overlayColor;
      ctx.fillText(overlayText.trim(), canvas.width / 2, yPos);
    }
  }, [brightness, contrast, saturation, warmth, cropAspect, overlayText, overlayColor]);

  useEffect(() => {
    if (hasPhoto) renderCanvas();
  }, [hasPhoto, renderCanvas]);

  const handlePhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      loadedImageRef.current = img;
      setHasPhoto(true);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleDownloadEditedPhoto = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `deep-creator-photo-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handlePublishEditedPhoto = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasPhoto) return;
    setPublishingPhoto(true);
    setError(null);
    setStatusMessage(null);
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
      );
      if (!blob) throw new Error('Unable to export edited image.');
      const fd = new FormData();
      fd.append('media', new File([blob], `deep-creator-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      fd.append('caption', photoCaption.trim() || 'Created with Deep Creator Studio');
      fd.append('hashtags', photoHashtags.trim());
      fd.append('category', 'Creators');
      await apiUpload('/api/posts', fd);
      setStatusMessage('Edited photo published directly to your Deep Connect Home Feed.');
      setPhotoCaption('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish photo.');
    } finally {
      setPublishingPhoto(false);
    }
  };

  const handleVideoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoFile(f);
    setVideoPreviewUrl(URL.createObjectURL(f));
  };

  const handlePublishReel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoFile) return;
    setPublishingReel(true);
    setError(null);
    setStatusMessage(null);
    try {
      const fd = new FormData();
      fd.append('video', videoFile);
      fd.append('caption', reelCaption.trim() || 'New Deep Reel');
      fd.append('hashtags', reelHashtags.trim());
      fd.append('category', reelCategory);
      await apiUpload('/api/reels', fd);
      setStatusMessage('Short video published to Deep Reels.');
      setVideoFile(null);
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      setVideoPreviewUrl(null);
      setReelCaption('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish Reel.');
    } finally {
      setPublishingReel(false);
    }
  };

  const handleGenerateAiCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiTopic.trim().length < 2) return;
    setGeneratingCopy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        hook: string;
        caption: string;
        alternateCaption: string;
        hashtags: string[];
      }>('/api/ai/creator/caption', {
        method: 'POST',
        body: JSON.stringify({
          topic: aiTopic.trim(),
          format: aiFormat,
          tone: aiTone,
          language: aiLang,
        }),
      });
      setAiResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI captions.');
    } finally {
      setGeneratingCopy(false);
    }
  };

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    setError(null);
    try {
      const res = await apiFetch<CreatorAnalyticsSummary>('/api/creator/analytics');
      setAnalytics(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load creator analytics.');
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'analytics') void loadAnalytics();
  }, [tab, loadAnalytics]);

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#DFDDD5] dark:border-[#27272A] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111115] dark:text-white tracking-tight flex items-center gap-2.5">
            <Wand2 className="w-6 h-6 text-[#4338CA]" />
            Deep Creator Studio
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Edit photos, publish short videos, draft multilingual AI captions, manage channels, and track real engagement analytics.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('channels')}
          className="min-h-[44px] px-4 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Radio className="w-4 h-4 text-[#4338CA]" />
          Manage Public Channels
        </button>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] rounded-xl overflow-x-auto">
        {(
          [
            { id: 'photo', label: 'Photo Editor', icon: ImageIcon },
            { id: 'video', label: 'Short-Video Studio', icon: Film },
            { id: 'ai-copy', label: 'AI Captions', icon: Sparkles },
            { id: 'analytics', label: 'Content Analytics', icon: BarChart3 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-[#18181D] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: CANVAS PHOTO EDITOR */}
      {tab === 'photo' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#111115] p-5 flex flex-col items-center justify-center min-h-[380px] gap-4">
            {hasPhoto ? (
              <canvas
                ref={canvasRef}
                className="max-w-full max-h-[440px] rounded-xl border border-[#DFDDD5] dark:border-[#27272A]"
              />
            ) : (
              <label className="cursor-pointer flex flex-col items-center gap-3 text-center p-8 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl w-full max-w-md hover:border-[#4338CA] transition-colors">
                <Upload className="w-8 h-8 text-[#4338CA]" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Upload a photo to edit
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Instant client-side Canvas editing — zero server delay
                  </p>
                </div>
                <input type="file" accept="image/*" onChange={handlePhotoFile} className="hidden" />
              </label>
            )}
            {hasPhoto && (
              <label className="text-xs font-medium text-[#4338CA] cursor-pointer hover:underline">
                Replace photo
                <input type="file" accept="image/*" onChange={handlePhotoFile} className="hidden" />
              </label>
            )}
          </div>

          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Adjustments & Crop</h2>
            <div className="grid grid-cols-4 gap-1.5">
              {(['original', '1:1', '4:5', '16:9'] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setCropAspect(ratio)}
                  className={`min-h-[36px] rounded-lg text-xs font-medium ${
                    cropAspect === ratio
                      ? 'bg-[#4338CA] text-white'
                      : 'bg-slate-100 dark:bg-[#18181D] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>

            {[
              { label: 'Brightness', val: brightness, min: 50, max: 160, set: setBrightness },
              { label: 'Contrast', val: contrast, min: 50, max: 160, set: setContrast },
              { label: 'Saturation', val: saturation, min: 0, max: 200, set: setSaturation },
              { label: 'Warmth', val: warmth, min: 0, max: 70, set: setWarmth },
            ].map((s) => (
              <div key={s.label} className="space-y-1">
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>{s.label}</span>
                  <span className="font-mono tabular-nums">{s.val}%</span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  value={s.val}
                  onChange={(e) => s.set(Number(e.target.value))}
                  className="w-full accent-[#4338CA]"
                />
              </div>
            ))}

            <div className="space-y-2 pt-2 border-t border-[#DFDDD5]/70 dark:border-[#27272A]">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Text Overlay
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={overlayText}
                  onChange={(e) => setOverlayText(e.target.value)}
                  placeholder="Optional title on image"
                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
                />
                <input
                  type="color"
                  value={overlayColor}
                  onChange={(e) => setOverlayColor(e.target.value)}
                  className="w-10 h-10 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] cursor-pointer"
                />
              </div>
              <textarea
                rows={2}
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                placeholder="Post caption…"
                className="w-full p-2.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={photoHashtags}
                onChange={(e) => setPhotoHashtags(e.target.value)}
                placeholder="Hashtags (comma separated)"
                className="w-full min-h-[38px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={!hasPhoto}
                onClick={handleDownloadEditedPhoto}
                className="min-h-[42px] px-3.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                PNG
              </button>
              <button
                type="button"
                disabled={!hasPhoto || publishingPhoto}
                onClick={() => void handlePublishEditedPhoto()}
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-medium disabled:opacity-40"
              >
                {publishingPhoto ? 'Publishing…' : 'Publish to Feed'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SHORT-VIDEO STUDIO */}
      {tab === 'video' && (
        <form
          onSubmit={handlePublishReel}
          className="grid grid-cols-1 lg:grid-cols-2 gap-6 rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6"
        >
          <div className="flex flex-col items-center justify-center rounded-2xl bg-slate-50 dark:bg-[#18181D] border border-[#DFDDD5] dark:border-[#27272A] p-4 min-h-[340px]">
            {videoPreviewUrl ? (
              <video
                src={videoPreviewUrl}
                controls
                className="max-h-[360px] rounded-xl"
              />
            ) : (
              <label className="cursor-pointer flex flex-col items-center gap-3 text-center p-6">
                <Film className="w-8 h-8 text-[#4338CA]" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Select a short video (MP4 / WebM)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Up to 25 MB</p>
                <input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={handleVideoSelected} className="hidden" />
              </label>
            )}
          </div>
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Publish Deep Reel</h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Caption</label>
              <textarea
                rows={4}
                required
                value={reelCaption}
                onChange={(e) => setReelCaption(e.target.value)}
                placeholder="Write a hook or paste your AI-generated caption…"
                className="w-full p-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Category</label>
                <select
                  value={reelCategory}
                  onChange={(e) => setReelCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
                >
                  {['Creators', 'Technology', 'Travel', 'Music', 'Education', 'Design'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Hashtags</label>
                <input
                  type="text"
                  value={reelHashtags}
                  onChange={(e) => setReelHashtags(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={!videoFile || publishingReel}
              className="w-full min-h-[44px] rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-medium disabled:opacity-40"
            >
              {publishingReel ? 'Uploading Reel…' : 'Publish to Deep Reels'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: AI CAPTIONS GENERATOR */}
      {tab === 'ai-copy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleGenerateAiCopy}
            className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Deep Creator AI Copywriter
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                What is your post, reel, or announcement about?
              </label>
              <textarea
                rows={4}
                required
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="e.g. Launching our community photography walk around Charminar this Sunday morning"
                className="w-full p-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Format</label>
                <select
                  value={aiFormat}
                  onChange={(e) => setAiFormat(e.target.value as typeof aiFormat)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-xs text-slate-900 dark:text-white"
                >
                  <option value="post">Feed Post</option>
                  <option value="reel">Short Reel</option>
                  <option value="channel">Channel Post</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tone</label>
                <select
                  value={aiTone}
                  onChange={(e) => setAiTone(e.target.value as typeof aiTone)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-xs text-slate-900 dark:text-white"
                >
                  <option value="engaging">Engaging</option>
                  <option value="professional">Professional</option>
                  <option value="casual">Casual</option>
                  <option value="inspirational">Inspirational</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Language</label>
                <select
                  value={aiLang}
                  onChange={(e) => setAiLang(e.target.value as typeof aiLang)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-xs text-slate-900 dark:text-white"
                >
                  <option value="en">English</option>
                  <option value="te">Telugu (తెలుగు)</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                  <option value="bilingual_te_en">Telugu + English</option>
                  <option value="bilingual_hi_en">Hindi + English</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={generatingCopy || aiTopic.trim().length < 2}
              className="w-full min-h-[44px] rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {generatingCopy ? 'Generating with Gemini…' : 'Generate AI Captions (2 AI units)'}
            </button>
          </form>

          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Generated Output</h2>
            {!aiResult ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Your hook, primary caption, alternate draft, and curated hashtags will appear here.
              </p>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Opening Hook</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1">{aiResult.hook}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Primary Caption</p>
                  <p className="text-sm text-slate-800 dark:text-slate-200 mt-1 whitespace-pre-wrap">{aiResult.caption}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Alternate Draft</p>
                  <p className="text-sm text-slate-700 dark:text-slate-300 mt-1 whitespace-pre-wrap">{aiResult.alternateCaption}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Hashtags</p>
                  <p className="text-xs font-mono text-[#4338CA] dark:text-cyan-400 mt-1">
                    {aiResult.hashtags.map((h) => `#${h}`).join(' ')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `${aiResult.caption}\n\n${aiResult.hashtags.map((h) => `#${h}`).join(' ')}`,
                      );
                      setCopiedFlag(true);
                      setTimeout(() => setCopiedFlag(false), 1800);
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-xs font-medium inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
                  >
                    {copiedFlag ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedFlag ? 'Copied' : 'Copy Caption'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoCaption(aiResult.caption);
                      setPhotoHashtags(aiResult.hashtags.join(','));
                      setTab('photo');
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#4338CA] text-white text-xs font-medium"
                  >
                    Use in Photo Editor
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReelCaption(aiResult.caption);
                      setReelHashtags(aiResult.hashtags.join(','));
                      setTab('video');
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#111115] dark:bg-[#18181D] text-white text-xs font-medium"
                  >
                    Use in Short-Video Studio
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: REAL SQL CONTENT ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          {loadingAnalytics || !analytics ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-24 rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#111115] animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Followers', value: analytics.followersCount, sub: `${analytics.channelFollowersCount} channel followers` },
                  { label: 'Total Likes', value: analytics.totalLikes, sub: `${analytics.totalComments} comments · ${analytics.totalShares} shares` },
                  { label: 'Reel Views', value: analytics.totalReelViews, sub: `${analytics.reelsCount} published Reels` },
                  { label: 'Channel Views', value: analytics.totalChannelViews, sub: `${analytics.postsCount} posts · ${analytics.channelsCount} channels` },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4"
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                      {kpi.value.toLocaleString()}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Top Performing Posts</h3>
                  {analytics.topPosts.length === 0 ? (
                    <p className="text-xs text-slate-500">Publish your first post to see live engagement stats.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[#DFDDD5]/70 dark:border-[#27272A] text-slate-500">
                            <th className="text-left py-2 font-medium">Post</th>
                            <th className="text-right py-2 font-medium">Likes</th>
                            <th className="text-right py-2 font-medium">Comments</th>
                            <th className="text-right py-2 font-medium">Shares</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                          {analytics.topPosts.map((p) => (
                            <tr key={p.id}>
                              <td className="py-2.5 pr-3 max-w-[200px] truncate text-slate-800 dark:text-slate-200">
                                {p.caption}
                              </td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{p.likesCount}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{p.commentsCount}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{p.sharesCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Top Performing Reels</h3>
                  {analytics.topReels.length === 0 ? (
                    <p className="text-xs text-slate-500">Publish a short video in Short-Video Studio to track views.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[#DFDDD5]/70 dark:border-[#27272A] text-slate-500">
                            <th className="text-left py-2 font-medium">Reel</th>
                            <th className="text-right py-2 font-medium">Views</th>
                            <th className="text-right py-2 font-medium">Likes</th>
                            <th className="text-right py-2 font-medium">Shares</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                          {analytics.topReels.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2.5 pr-3 max-w-[200px] truncate text-slate-800 dark:text-slate-200">
                                {r.caption}
                              </td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{r.viewsCount}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{r.likesCount}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums">{r.sharesCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
