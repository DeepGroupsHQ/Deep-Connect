import React, { useEffect, useState } from 'react';
import {
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Sparkles,
} from 'lucide-react';
import {
  fetchAuthorizedArrayBuffer,
  fetchAuthorizedBlobUrl,
  formatFileSize,
  getActiveBearerToken,
} from '../../lib/api.ts';
import { decryptFileForChannel } from '../../lib/e2ee.ts';
import { AnimatedAudioWaveform } from './chat/AnimatedAudioWaveform.tsx';
import { CircularVideoPlayer } from './chat/CircularVideoPlayer.tsx';

interface AttachmentViewProps {
  url: string;
  name: string;
  mime: string | null;
  size: number | null;
  isOwn: boolean;
  conversationId: number;
  keyVersion?: number | null;
  encrypted?: boolean;
  iv?: string | null;
  channelKey?: CryptoKey | null;
}

export const AttachmentView: React.FC<AttachmentViewProps> = ({
  url,
  name,
  mime,
  size,
  isOwn,
  conversationId,
  keyVersion,
  encrypted = false,
  iv = null,
  channelKey = null,
}) => {
  const isImage = Boolean(mime && mime.startsWith('image/'));
  const isAudio = Boolean(mime && mime.startsWith('audio/'));
  const isVideo = Boolean(mime && mime.startsWith('video/'));
  const isInlineMedia = isImage || isAudio || isVideo;
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(isInlineMedia);
  const [error, setError] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);

  const loadDecryptedBlob = async (): Promise<Blob> => {
    if (encrypted) {
      if (!channelKey || !iv) {
        throw new Error('Channel decryption key unavailable');
      }
      const encBuf = await fetchAuthorizedArrayBuffer(url);
      return decryptFileForChannel(
        channelKey,
        conversationId,
        keyVersion || 1,
        encBuf,
        iv,
        mime || 'application/octet-stream',
      );
    }
    const objUrl = await fetchAuthorizedBlobUrl(url);
    const resp = await fetch(objUrl);
    const b = await resp.blob();
    URL.revokeObjectURL(objUrl);
    return b;
  };

  const loadDecryptedBlobUrl = async (): Promise<string> => {
    if (encrypted) {
      const decryptedBlob = await loadDecryptedBlob();
      return URL.createObjectURL(decryptedBlob);
    }
    return fetchAuthorizedBlobUrl(url);
  };

  useEffect(() => {
    if (!isInlineMedia) return;
    if (encrypted && (!channelKey || !iv)) {
      setLoading(false);
      setError(true);
      return;
    }

    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(false);

    loadDecryptedBlobUrl()
      .then((objUrl) => {
        if (!active) {
          URL.revokeObjectURL(objUrl);
          return;
        }
        createdUrl = objUrl;
        setBlobUrl(objUrl);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [url, isInlineMedia, encrypted, iv, channelKey, conversationId, keyVersion, mime]);

  const handleDownload = async () => {
    try {
      const objUrl = blobUrl || (await loadDecryptedBlobUrl());
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = name || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (!blobUrl) {
        setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
      }
    } catch {
      setError(true);
    }
  };

  const handleTranscribeVoice = async () => {
    if (transcribing) return;
    setTranscribing(true);
    setTranscribeError(null);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Sign in required.');
      const audioBlob = blobUrl
        ? await fetch(blobUrl).then((r) => r.blob())
        : await loadDecryptedBlob();
      const form = new FormData();
      const cleanMime = (mime || audioBlob.type || 'audio/webm').split(';')[0];
      form.append('audio', new File([audioBlob], name || 'voice-note.webm', { type: cleanMime }));
      const res = await fetch('/api/ai/messaging/transcribe', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Firebase-Id-Token': token,
        },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Transcription failed.');
      setTranscript(data.transcript || '');
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Unable to transcribe voice message.');
    } finally {
      setTranscribing(false);
    }
  };

  if (isAudio) {
    return (
      <div className="space-y-1.5 min-w-[240px]">
        {loading ? (
          <div className="h-12 rounded-xl bg-black/10 animate-pulse" />
        ) : error || !blobUrl ? (
          <p className="text-xs opacity-80">Voice note unavailable</p>
        ) : (
          <AnimatedAudioWaveform
            src={blobUrl}
            seedKey={`${conversationId}-${url}-${name}`}
            variant={isOwn ? 'own' : 'peer'}
            queueGroup={`chat-${conversationId}`}
            onError={() => setError(true)}
          />
        )}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className={`inline-flex items-center gap-1 text-[10px] ${isOwn ? 'text-blue-100' : 'text-slate-500'}`}>
            {encrypted && <Lock className="w-2.5 h-2.5" />}
            Voice message {size ? `· ${formatFileSize(size)}` : ''}
          </span>
          {!error && blobUrl && (
            <button
              type="button"
              disabled={transcribing}
              onClick={() => void handleTranscribeVoice()}
              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border cursor-pointer disabled:opacity-60 ${
                isOwn
                  ? 'border-white/30 bg-white/10 text-white hover:bg-white/20'
                  : 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-[#4338CA] dark:text-blue-300'
              }`}
            >
              {transcribing ? (
                <Loader2 className="w-2.5 h-2.5 animate-spin" />
              ) : (
                <Sparkles className="w-2.5 h-2.5" />
              )}
              {transcribing ? 'Transcribing...' : transcript ? 'Re-transcribe' : 'Transcribe'}
            </button>
          )}
        </div>
        {transcript && (
          <div
            className={`text-xs rounded-lg px-2.5 py-2 border ${
              isOwn
                ? 'bg-white/10 border-white/20 text-blue-50'
                : 'bg-slate-50 dark:bg-slate-900 border-[#DFDDD5] dark:border-[#27272A] text-slate-700 dark:text-slate-200'
            }`}
          >
            <p className="text-[10px] font-semibold opacity-75 mb-0.5">Deep AI Transcript</p>
            <p className="whitespace-pre-wrap">{transcript}</p>
          </div>
        )}
        {transcribeError && (
          <p className={`text-[11px] ${isOwn ? 'text-amber-200' : 'text-rose-600'}`}>
            {transcribeError}
          </p>
        )}
      </div>
    );
  }

  if (isVideo) {
    const isCircularVideo = /^(video-note|video-reply|video-reaction)-/i.test(name || '');
    const isReactionVideo = /^video-reaction-/i.test(name || '');
    const isReplyVideo = /^video-reply-/i.test(name || '');

    if (isCircularVideo) {
      const badgeLabel = isReactionVideo
        ? 'Video reaction'
        : isReplyVideo
          ? 'Video reply'
          : 'Video note';
      return (
        <div className="space-y-1.5 flex flex-col items-center">
          {loading ? (
            <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-full bg-black/20 animate-pulse" />
          ) : error || !blobUrl ? (
            <p className="text-xs opacity-80">Unable to load video ({name})</p>
          ) : (
            <CircularVideoPlayer
              src={blobUrl}
              size="md"
              badgeLabel={badgeLabel}
              onError={() => setError(true)}
            />
          )}
          <button
            type="button"
            onClick={handleDownload}
            className={`inline-flex items-center gap-1.5 text-[11px] hover:underline cursor-pointer ${
              isOwn ? 'text-blue-100' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {encrypted && <Lock className="w-3 h-3 shrink-0" />}
            <Download className="w-3 h-3 shrink-0" />
            <span className="truncate max-w-[180px]">{name}</span>
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-1.5">
        {loading ? (
          <div className="w-60 h-36 rounded-lg bg-black/20 animate-pulse" />
        ) : error || !blobUrl ? (
          <p className="text-xs opacity-80">Unable to load video ({name})</p>
        ) : (
          <video
            src={blobUrl}
            controls
            playsInline
            onError={() => setError(true)}
            className="max-w-[280px] sm:max-w-[340px] max-h-64 rounded-lg bg-black border border-black/10"
          />
        )}
        <button
          type="button"
          onClick={handleDownload}
          className={`inline-flex items-center gap-1.5 text-[11px] hover:underline cursor-pointer ${
            isOwn ? 'text-blue-100' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {encrypted && <Lock className="w-3 h-3 shrink-0" />}
          <Download className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[200px]">{name}</span>
        </button>
      </div>
    );
  }

  if (isImage) {
    return (
      <div className="space-y-1.5">
        {loading ? (
          <div className="w-56 h-36 rounded-lg bg-slate-200/60 dark:bg-slate-800 animate-pulse flex items-center justify-center">
            <ImageIcon className="w-5 h-5 text-slate-400" />
          </div>
        ) : error || !blobUrl ? (
          <div className="w-56 p-3 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300">
            {encrypted && !channelKey
              ? 'Encrypted image — waiting for channel key'
              : `Unable to preview image (${name})`}
          </div>
        ) : (
          <img
            src={blobUrl}
            alt={name}
            className="max-w-[280px] sm:max-w-[340px] max-h-64 rounded-lg object-cover border border-black/10"
          />
        )}
        <button
          type="button"
          onClick={handleDownload}
          className={`inline-flex items-center gap-1.5 text-[11px] hover:underline cursor-pointer ${
            isOwn ? 'text-blue-100' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {encrypted && <Lock className="w-3 h-3 shrink-0" />}
          <Download className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[200px]">{name}</span>
          {size ? <span className="tabular-nums">({formatFileSize(size)})</span> : null}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      className={`w-full max-w-xs flex items-center gap-3 p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
        isOwn
          ? 'bg-white/10 border-white/20 hover:bg-white/15 text-white'
          : 'bg-[#F4F3EF] dark:bg-[#09090B] border-[#DFDDD5] dark:border-[#27272A] hover:bg-[#EAE8E1] dark:hover:bg-[#111115] text-[#111318] dark:text-[#F4F4F5]'
      }`}
    >
      <div
        className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
          isOwn
            ? 'bg-white/15 text-white'
            : 'bg-[#0866FF]/10 dark:bg-[#0866FF]/20 text-[#0866FF] dark:text-[#60A5FA]'
        }`}
      >
        <FileText className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium truncate flex items-center gap-1">
          {encrypted && <Lock className="w-3 h-3 shrink-0" />}
          <span className="truncate">{name}</span>
        </p>
        <p
          className={`text-[11px] tabular-nums ${
            isOwn ? 'text-blue-100/90' : 'text-[#525763] dark:text-[#A1A1AA]'
          }`}
        >
          {formatFileSize(size) || 'Document'} · {encrypted ? 'E2EE · Decrypt & download' : 'Click to download'}
        </p>
      </div>
      <Download className="w-4 h-4 shrink-0 opacity-75" />
    </button>
  );
};
