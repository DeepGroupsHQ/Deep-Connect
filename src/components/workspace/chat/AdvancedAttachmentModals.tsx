import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bell,
  Camera,
  Check,
  CheckSquare,
  Clock,
  Film,
  Loader2,
  Megaphone,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../../../lib/api.ts';
import type { RichCardPayload, ScheduledMessageItem } from '../../../types/deepconnect.ts';

// =========================================================================
// 1. PURE REACT FORMATTED MESSAGE RENDERER (BOLD, ITALIC, UNDERLINE, LISTS, @MENTIONS)
// =========================================================================

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|@[a-zA-Z0-9._-]+|https?:\/\/[^\s<>"{}|\\^`[\]]+)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
      return (
        <span key={idx} className="underline underline-offset-2">
          {part.slice(2, -2)}
        </span>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('@') && part.length > 1) {
      return (
        <span
          key={idx}
          className="font-semibold px-1 py-0.5 rounded bg-black/10 dark:bg-white/15"
        >
          {part}
        </span>
      );
    }
    if (/^https?:\/\//i.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-current/60 hover:opacity-80 break-all"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const FormattedMessageText: React.FC<{ text: string; className?: string }> = ({
  text,
  className = '',
}) => {
  const lines = useMemo(() => text.split('\n'), [text]);

  return (
    <div className={`space-y-0.5 whitespace-pre-wrap break-words ${className}`}>
      {lines.map((line, idx) => {
        const bulletMatch = line.match(/^\s*[-•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="shrink-0 font-bold leading-relaxed">•</span>
              <span className="flex-1">{renderInlineFormatting(bulletMatch[1])}</span>
            </div>
          );
        }
        const numberedMatch = line.match(/^\s*(\d+\.)\s+(.+)$/);
        if (numberedMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="shrink-0 font-semibold opacity-90">{numberedMatch[1]}</span>
              <span className="flex-1">{renderInlineFormatting(numberedMatch[2])}</span>
            </div>
          );
        }
        return (
          <div key={idx} className="min-h-[1em]">
            {renderInlineFormatting(line)}
          </div>
        );
      })}
    </div>
  );
};

// =========================================================================
// 2. GIF PICKER MODAL (SEARCHABLE CURATED GIFS + CUSTOM HTTPS GIF URL)
// =========================================================================

interface CuratedGifItem {
  id: string;
  title: string;
  tags: string[];
  url: string;
}

const CURATED_GIFS: CuratedGifItem[] = [
  {
    id: 'celebrate',
    title: 'Party Celebration',
    tags: ['celebrate', 'party', 'congrats', 'yay', 'happy'],
    url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif',
  },
  {
    id: 'thumbs-up',
    title: 'Awesome Thumbs Up',
    tags: ['ok', 'yes', 'good', 'thumbs', 'agree', 'nice'],
    url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif',
  },
  {
    id: 'mind-blown',
    title: 'Mind Blown',
    tags: ['wow', 'amazing', 'mind', 'blown', 'shocked'],
    url: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif',
  },
  {
    id: 'clapping',
    title: 'Standing Ovation',
    tags: ['clap', 'bravo', 'applause', 'well done', 'great'],
    url: 'https://media.giphy.com/media/nbvFVPiEiJH6JOGIok/giphy.gif',
  },
  {
    id: 'hello-wave',
    title: 'Friendly Hello Wave',
    tags: ['hi', 'hello', 'hey', 'wave', 'welcome'],
    url: 'https://media.giphy.com/media/ASd0Ukj0y3qMM/giphy.gif',
  },
  {
    id: 'laughing',
    title: 'Laugh Out Loud',
    tags: ['lol', 'haha', 'funny', 'laugh', 'rofl'],
    url: 'https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif',
  },
  {
    id: 'thank-you',
    title: 'Thank You',
    tags: ['thanks', 'thank you', 'grateful', 'appreciate'],
    url: 'https://media.giphy.com/media/osjgQPWRx3cac/giphy.gif',
  },
  {
    id: 'coding-fast',
    title: 'Shipping Code Fast',
    tags: ['code', 'work', 'typing', 'dev', 'busy', 'build'],
    url: 'https://media.giphy.com/media/LmNwrBhejkK9EFP504/giphy.gif',
  },
  {
    id: 'fire-hype',
    title: 'Pure Fire',
    tags: ['fire', 'lit', 'hype', 'hot', 'amazing'],
    url: 'https://media.giphy.com/media/3o72FfM5HJydzafgUE/giphy.gif',
  },
  {
    id: 'high-five',
    title: 'Team High Five',
    tags: ['team', 'high five', 'win', 'success', 'done'],
    url: 'https://media.giphy.com/media/l0ErFafpUCQTQFMSk/giphy.gif',
  },
  {
    id: 'coffee-break',
    title: 'Coffee Time',
    tags: ['coffee', 'morning', 'break', 'tea', 'work'],
    url: 'https://media.giphy.com/media/3oriO04qxVReM5rJEA/giphy.gif',
  },
  {
    id: 'heart-love',
    title: 'Sending Love',
    tags: ['love', 'heart', 'sweet', 'care'],
    url: 'https://media.giphy.com/media/26BRv0ThflsHCqDrG/giphy.gif',
  },
];

export const GifPickerModal: React.FC<{
  onSend: (card: Extract<RichCardPayload, { kind: 'gif' }>) => Promise<void>;
  onClose: () => void;
}> = ({ onSend, onClose }) => {
  const [query, setQuery] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CURATED_GIFS;
    return CURATED_GIFS.filter(
      (g) =>
        g.title.toLowerCase().includes(q) || g.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [query]);

  const handleSelectGif = async (item: CuratedGifItem) => {
    setSendingId(item.id);
    setError(null);
    try {
      await onSend({
        kind: 'gif',
        url: item.url,
        title: item.title,
        provider: 'Curated GIF Pack',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send GIF.');
    } finally {
      setSendingId(null);
    }
  };

  const handleSendCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customUrl.trim();
    if (!/^https?:\/\//i.test(cleaned)) {
      setError('Enter a valid https:// GIF image URL.');
      return;
    }
    setSendingId('custom');
    setError(null);
    try {
      await onSend({
        kind: 'gif',
        url: cleaned,
        title: customTitle.trim() || 'Shared GIF',
        provider: 'Direct URL',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send GIF URL.');
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#6428E8] text-white flex items-center justify-center">
              <Film className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">Send a GIF</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Built-in curated library & direct GIF URLs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search GIFs (celebrate, hello, laugh, coding, coffee)..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {filtered.map((gif) => (
              <button
                key={gif.id}
                type="button"
                disabled={sendingId !== null}
                onClick={() => void handleSelectGif(gif)}
                className="group relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 aspect-4/3 text-left cursor-pointer hover:ring-2 hover:ring-[#0866FF]"
              >
                <img
                  src={gif.url}
                  alt={gif.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2 py-1.5">
                  <p className="text-[10px] font-semibold text-white truncate">{gif.title}</p>
                </div>
                {sendingId === gif.id && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-white" />
                  </div>
                )}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleSendCustom}
            className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2"
          >
            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Or paste any HTTPS GIF link
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://example.com/animation.gif"
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
              />
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Caption (optional)"
                className="sm:w-36 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
              />
              <button
                type="submit"
                disabled={!customUrl.trim() || sendingId !== null}
                className="px-3.5 py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
              >
                Send
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 3. STICKER PICKER MODAL
// =========================================================================

const STICKER_PACKS = [
  {
    pack: 'Reactions',
    items: [
      { emoji: '🔥', label: 'On Fire', accent: '#EF4444' },
      { emoji: '🚀', label: 'Launch It', accent: '#0866FF' },
      { emoji: '🙌', label: 'Awesome', accent: '#6428E8' },
      { emoji: '💯', label: '100% Agree', accent: '#10B981' },
      { emoji: '🤯', label: 'Mind Blown', accent: '#F59E0B' },
      { emoji: '❤️‍🔥', label: 'Love This', accent: '#E11D48' },
    ],
  },
  {
    pack: 'Greetings',
    items: [
      { emoji: '👋', label: 'Hey There!', accent: '#0866FF' },
      { emoji: '☀️', label: 'Good Morning', accent: '#F59E0B' },
      { emoji: '🌙', label: 'Good Night', accent: '#6428E8' },
      { emoji: '🙏', label: 'Namaste / Thanks', accent: '#0EA5E9' },
      { emoji: '☕', label: 'Coffee Break', accent: '#B45309' },
      { emoji: '🎉', label: 'Congrats!', accent: '#10B981' },
    ],
  },
  {
    pack: 'Work & Team',
    items: [
      { emoji: '✅', label: 'Task Done', accent: '#10B981' },
      { emoji: '⚡', label: 'On It Now', accent: '#0866FF' },
      { emoji: '🧠', label: 'Great Idea', accent: '#6428E8' },
      { emoji: '📅', label: 'Let’s Sync', accent: '#111115' },
      { emoji: '🛠️', label: 'Building', accent: '#4F46E5' },
      { emoji: '🏆', label: 'Team Win', accent: '#D97706' },
    ],
  },
];

export const StickerPickerModal: React.FC<{
  onSend: (card: Extract<RichCardPayload, { kind: 'sticker' }>) => Promise<void>;
  onClose: () => void;
}> = ({ onSend, onClose }) => {
  const [activePack, setActivePack] = useState(STICKER_PACKS[0].pack);
  const [sending, setSending] = useState(false);

  const packObj = STICKER_PACKS.find((p) => p.pack === activePack) ?? STICKER_PACKS[0];

  const handlePick = async (item: { emoji: string; label: string; accent: string }) => {
    setSending(true);
    try {
      await onSend({
        kind: 'sticker',
        pack: packObj.pack,
        emoji: item.emoji,
        label: item.label,
        accent: item.accent,
      });
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#0866FF] text-white flex items-center justify-center">
              <Smile className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">
                Deep Connect Stickers
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Tap any sticker to send immediately
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-3 flex gap-1.5 border-b border-slate-200 dark:border-white/10">
          {STICKER_PACKS.map((p) => (
            <button
              key={p.pack}
              type="button"
              onClick={() => setActivePack(p.pack)}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                activePack === p.pack
                  ? 'border-[#0866FF] text-[#0866FF] dark:text-blue-300'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              {p.pack}
            </button>
          ))}
        </div>

        <div className="p-4 grid grid-cols-3 gap-2.5">
          {packObj.items.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={sending}
              onClick={() => void handlePick(item)}
              className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/5 hover:border-[#0866FF] hover:scale-[1.03] transition-all cursor-pointer"
            >
              <span className="text-4xl leading-none select-none">{item.emoji}</span>
              <span className="text-[11px] font-bold text-[#111115] dark:text-white text-center">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 4. QR CODE SHARE MODAL (REAL SCANNABLE QR CARD)
// =========================================================================

export const QrShareModal: React.FC<{
  defaultProfilePayload: string;
  defaultProfileLabel: string;
  onSend: (card: Extract<RichCardPayload, { kind: 'qr' }>) => Promise<void>;
  onClose: () => void;
}> = ({ defaultProfilePayload, defaultProfileLabel, onSend, onClose }) => {
  const [label, setLabel] = useState(defaultProfileLabel);
  const [payload, setPayload] = useState(defaultProfilePayload);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const content = payload.trim();
    if (!content) {
      setQrDataUrl('');
      return;
    }
    void QRCode.toDataURL(content, {
      width: 240,
      margin: 2,
      color: { dark: '#111115', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [payload]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payload.trim()) return;
    setSubmitting(true);
    try {
      await onSend({
        kind: 'qr',
        label: label.trim() || 'Shared QR Code',
        payload: payload.trim(),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#111115] dark:bg-[#0866FF] text-white flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">Share QR Code</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Generate a live scannable QR card in chat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div className="flex justify-center">
            <div className="p-3 rounded-2xl bg-white border border-slate-200 shadow-sm">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="QR preview" className="w-44 h-44" />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-400">
                  Enter content below
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Card Label
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g., My Deep Connect Profile, Event Check-in"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              URL or Text to Encode
            </label>
            <input
              type="text"
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              placeholder="https://... or Wi-Fi / contact details"
              className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !payload.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Share QR Code
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 5. DOCUMENT SCANNER MODAL (LIVE CAMERA + HIGH-CONTRAST DOCUMENT ENHANCEMENT)
// =========================================================================

export const DocumentScannerModal: React.FC<{
  onAttach: (file: File) => void;
  onClose: () => void;
}> = ({ onAttach, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [enhanceMode, setEnhanceMode] = useState<'bw' | 'crisp'>('bw');
  const [scannedUrl, setScannedUrl] = useState<string | null>(null);
  const [scannedFile, setScannedFile] = useState<File | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera unavailable on this device. Upload a document image below.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1600 }, height: { ideal: 1200 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        setCameraError('Camera permission denied. You can still upload a document photo to scan & enhance.');
      }
    };
    void init();
    return () => {
      active = false;
      stopCamera();
    };
  }, []);

  const enhanceImageSource = (source: HTMLVideoElement | HTMLImageElement, w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(source, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      if (enhanceMode === 'bw') {
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        // High-contrast document scan threshold curve
        const boosted = Math.min(255, Math.max(0, (gray - 128) * 1.65 + 145));
        data[i] = boosted;
        data[i + 1] = boosted;
        data[i + 2] = boosted;
      } else {
        // Crisp color contrast boost
        data[i] = Math.min(255, Math.max(0, (data[i] - 128) * 1.25 + 135));
        data[i + 1] = Math.min(255, Math.max(0, (data[i + 1] - 128) * 1.25 + 135));
        data[i + 2] = Math.min(255, Math.max(0, (data[i + 2] - 128) * 1.25 + 135));
      }
    }
    ctx.putImageData(imgData, 0, 0);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `deepconnect-scan-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        setScannedFile(file);
        setScannedUrl(URL.createObjectURL(blob));
        stopCamera();
      },
      'image/jpeg',
      0.92,
    );
  };

  const handleCaptureScan = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    enhanceImageSource(video, video.videoWidth, video.videoHeight);
  };

  const handleUploadToScan = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      enhanceImageSource(img, Math.min(img.width, 1600), Math.min(img.height, 1600));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-lg w-full overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#0866FF] text-white flex items-center justify-center">
              <ScanLine className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">
                Document Scanner
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Auto-enhances pages for crisp readability
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEnhanceMode('bw')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  enhanceMode === 'bw'
                    ? 'bg-[#0866FF] text-white'
                    : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                B&W Scan
              </button>
              <button
                type="button"
                onClick={() => setEnhanceMode('crisp')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  enhanceMode === 'crisp'
                    ? 'bg-[#6428E8] text-white'
                    : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                Crisp Color
              </button>
            </div>
            <label className="text-xs font-semibold text-[#0866FF] hover:underline cursor-pointer">
              Upload photo to scan
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadToScan}
                className="hidden"
              />
            </label>
          </div>

          <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-4/3 flex items-center justify-center">
            {scannedUrl ? (
              <img src={scannedUrl} alt="Scanned document" className="w-full h-full object-contain bg-white" />
            ) : cameraError ? (
              <p className="p-6 text-center text-xs text-slate-300">{cameraError}</p>
            ) : (
              <>
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <div className="pointer-events-none absolute inset-6 border-2 border-dashed border-[#0866FF]/80 rounded-lg" />
              </>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            {scannedFile ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (scannedUrl) URL.revokeObjectURL(scannedUrl);
                    setScannedUrl(null);
                    setScannedFile(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Rescan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAttach(scannedFile);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Attach Scanned Doc
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={Boolean(cameraError)}
                onClick={handleCaptureScan}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Scan Document Page
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 6. VIDEO NOTE MODAL (CIRCULAR WEBCAM + MIC VIDEO NOTE RECORDER)
// =========================================================================

export const VideoNoteModal: React.FC<{
  onAttach: (file: File) => void;
  onClose: () => void;
}> = ({ onAttach, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedFile, setRecordedFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cleanup = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    const startPreview = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError('Camera and microphone recording are not supported in this browser.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
          audio: true,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        setError('Allow camera & microphone access to record a video note.');
      }
    };
    void startPreview();
    return () => {
      active = false;
      cleanup();
    };
  }, []);

  const startRecording = () => {
    if (!streamRef.current) return;
    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
      ? 'video/webm;codecs=vp8,opus'
      : 'video/webm';
    const recorder = new MediaRecorder(streamRef.current, { mimeType });
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      const file = new File([blob], `video-note-${Date.now()}.webm`, { type: 'video/webm' });
      setRecordedFile(file);
      setRecordedUrl(URL.createObjectURL(blob));
      setRecording(false);
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
    recorderRef.current = recorder;
    recorder.start(250);
    setSeconds(0);
    setRecording(true);
    timerRef.current = window.setInterval(() => {
      setSeconds((s) => {
        if (s >= 59) {
          recorder.stop();
          return 60;
        }
        return s + 1;
      });
    }, 1000);
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-sm w-full overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#6428E8] text-white flex items-center justify-center">
              <Video className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">Video Note</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Record up to 60 seconds with audio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              cleanup();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4">
          <div
            className={`relative w-56 h-56 rounded-full overflow-hidden bg-slate-950 border-4 ${
              recording ? 'border-rose-500 animate-pulse' : 'border-[#0866FF]'
            } flex items-center justify-center shadow-xl`}
          >
            {recordedUrl ? (
              <video src={recordedUrl} controls className="w-full h-full object-cover" />
            ) : error ? (
              <p className="p-5 text-center text-xs text-slate-300">{error}</p>
            ) : (
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            )}
          </div>

          <span className="font-mono text-xs font-bold text-[#111115] dark:text-white">
            0:{String(seconds).padStart(2, '0')} / 1:00
          </span>

          <div className="flex items-center gap-2">
            {recordedFile ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
                    setRecordedUrl(null);
                    setRecordedFile(null);
                    setSeconds(0);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Retake
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cleanup();
                    onAttach(recordedFile);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Attach Video Note
                </button>
              </>
            ) : recording ? (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop Recording
              </button>
            ) : (
              <button
                type="button"
                disabled={Boolean(error)}
                onClick={startRecording}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                Start Recording
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 7. CHECKLIST / SHARED TASK LIST MODAL
// =========================================================================

export const ChecklistModal: React.FC<{
  onSend: (card: Extract<RichCardPayload, { kind: 'checklist' }>) => Promise<void>;
  onClose: () => void;
}> = ({ onSend, onClose }) => {
  const [title, setTitle] = useState('');
  const [items, setItems] = useState(['', '']);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = items
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text, idx) => ({ id: `task-${Date.now()}-${idx}`, text, checked: false }));
    if (!title.trim() || cleaned.length === 0) return;
    setSubmitting(true);
    try {
      await onSend({ kind: 'checklist', title: title.trim(), items: cleaned });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <CheckSquare className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">
                Shared Checklist
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Everyone in chat can check off tasks in real time
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Checklist Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Launch Day Tasks"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
              required
            />
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={item}
                  onChange={(e) =>
                    setItems((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`Task ${idx + 1}`}
                  className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
                />
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {items.length < 20 && (
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, ''])}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0866FF] hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add task item
            </button>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim() || !items.some((i) => i.trim())}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Post Checklist
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 8. REMINDER MODAL (POSTS CARD + SCHEDULES REAL BACKEND REMINDER)
// =========================================================================

export const ReminderModal: React.FC<{
  conversationId: number;
  onSend: (card: Extract<RichCardPayload, { kind: 'reminder' }>) => Promise<void>;
  onClose: () => void;
}> = ({ conversationId, onSend, onClose }) => {
  const defaultFuture = useMemo(() => {
    const d = new Date(Date.now() + 30 * 60 * 1000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }, []);
  const [title, setTitle] = useState('');
  const [remindAt, setRemindAt] = useState(defaultFuture);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !remindAt) return;
    setSubmitting(true);
    setError(null);
    try {
      const iso = new Date(remindAt).toISOString();
      const card: Extract<RichCardPayload, { kind: 'reminder' }> = {
        kind: 'reminder',
        title: title.trim(),
        remindAt: iso,
        notes: notes.trim() || undefined,
      };
      // Schedule backend reminder notification trigger
      await apiFetch(`/api/conversations/${conversationId}/scheduled`, {
        method: 'POST',
        body: JSON.stringify({
          body: `Reminder: ${title.trim()}${notes.trim() ? ` — ${notes.trim()}` : ''}`,
          richCardJson: JSON.stringify(card),
          isReminder: true,
          scheduledFor: iso,
        }),
      });
      // Also post immediate reminder card in conversation
      await onSend(card);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to schedule reminder.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">
                Set Chat Reminder
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Posts now and triggers a real-time alert at the scheduled time
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Reminder Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Submit sprint demo video"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Remind Date & Time
            </label>
            <input
              type="datetime-local"
              value={remindAt}
              onChange={(e) => setRemindAt(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Extra context or links..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
              Schedule Reminder
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 9. GROUP ANNOUNCEMENT MODAL
// =========================================================================

export const AnnouncementModal: React.FC<{
  onSend: (card: Extract<RichCardPayload, { kind: 'announcement' }>) => Promise<void>;
  onClose: () => void;
}> = ({ onSend, onClose }) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<'normal' | 'important'>('important');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    try {
      await onSend({
        kind: 'announcement',
        title: title.trim(),
        body: body.trim(),
        priority,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#6428E8] text-white flex items-center justify-center">
              <Megaphone className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">
                Group Announcement
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Highlight an important update for all members
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPriority('normal')}
              className={`py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                priority === 'normal'
                  ? 'border-[#0866FF] bg-[#0866FF]/10 text-[#0866FF]'
                  : 'border-slate-200 dark:border-white/10 text-slate-500'
              }`}
            >
              Standard Update
            </button>
            <button
              type="button"
              onClick={() => setPriority('important')}
              className={`py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                priority === 'important'
                  ? 'border-[#6428E8] bg-[#6428E8]/15 text-[#6428E8] dark:text-purple-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-500'
              }`}
            >
              Important Notice
            </button>
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement headline"
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
            required
          />
          <textarea
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write the full announcement..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white resize-none"
            required
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim() || !body.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#6428E8] hover:bg-[#531FD0] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Post Announcement
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 10. SCHEDULED MESSAGES MODAL (CREATE + MANAGE PENDING SCHEDULED MESSAGES)
// =========================================================================

export const ScheduleMessageModal: React.FC<{
  conversationId: number;
  initialText: string;
  onScheduled: () => void;
  onClose: () => void;
}> = ({ conversationId, initialText, onScheduled, onClose }) => {
  const defaultFuture = useMemo(() => {
    const d = new Date(Date.now() + 15 * 60 * 1000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }, []);
  const [body, setBody] = useState(initialText);
  const [scheduledFor, setScheduledFor] = useState(defaultFuture);
  const [pending, setPending] = useState<ScheduledMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPending = async () => {
    try {
      const res = await apiFetch<{ scheduled?: ScheduledMessageItem[] }>(
        `/api/conversations/${conversationId}/scheduled`,
      );
      setPending(Array.isArray(res?.scheduled) ? res.scheduled : []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPending();
  }, [conversationId]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || !scheduledFor) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/conversations/${conversationId}/scheduled`, {
        method: 'POST',
        body: JSON.stringify({
          body: body.trim(),
          scheduledFor: new Date(scheduledFor).toISOString(),
          isReminder: false,
        }),
      });
      setBody('');
      await loadPending();
      onScheduled();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to schedule message.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: number) => {
    try {
      await apiFetch(`/api/scheduled/${id}`, { method: 'DELETE' });
      setPending((prev) => prev.filter((item) => item.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-md w-full max-h-[86vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#0866FF] text-white flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#111115] dark:text-white">
                Schedule Message
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Delivered automatically by Deep Connect at the exact time
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <form onSubmit={handleSchedule} className="space-y-3">
            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-lg">
                {error}
              </p>
            )}
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write the message to send later..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white resize-none"
              required
            />
            <div className="flex items-center gap-2">
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white"
                required
              />
              <button
                type="submit"
                disabled={submitting || !body.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Schedule
              </button>
            </div>
          </form>

          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Pending in this chat ({pending.length})
            </p>
            {loading ? (
              <p className="text-xs text-slate-500">Loading scheduled queue...</p>
            ) : pending.length === 0 ? (
              <p className="text-xs text-slate-500">No pending scheduled messages.</p>
            ) : (
              pending.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#111115] dark:text-white truncate">
                      {item.body || 'Scheduled Reminder'}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {item.isReminder ? 'Reminder · ' : ''}
                      {new Date(item.scheduledFor).toLocaleString()} ({formatRelativeTime(item.scheduledFor)})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCancel(item.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                    title="Cancel scheduled message"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
