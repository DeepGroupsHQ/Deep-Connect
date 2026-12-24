import React, { useState } from 'react';
import {
  BarChart3,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Languages,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Mic,
  Music,
  Play,
  Plus,
  Search,
  Sparkles,
  Star,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import {
  apiFetch,
  fetchAuthorizedArrayBuffer,
  fetchAuthorizedBlobUrl,
  formatFileSize,
  formatRelativeTime,
} from '../../../lib/api.ts';
import { decryptFileForChannel } from '../../../lib/e2ee.ts';
import type { ChatMessage, DirectoryUser } from '../../../types/deepconnect.ts';
import { UserAvatar } from '../../BrandLogo.tsx';
import { AnimatedAudioWaveform } from './AnimatedAudioWaveform.tsx';

// =========================================================================
// 1. POLL CREATOR MODAL
// =========================================================================
export const PollCreatorModal: React.FC<{
  conversationId: number;
  onClose: () => void;
  onCreated: () => Promise<void>;
}> = ({ conversationId, onClose, onCreated }) => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = options.map((o) => o.trim()).filter(Boolean);
    if (question.trim().length < 2 || cleaned.length < 2) {
      setError('Enter a poll question and at least 2 options.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/conversations/${conversationId}/polls`, {
        method: 'POST',
        body: JSON.stringify({
          question: question.trim(),
          options: cleaned,
          allowMultiple,
        }),
      });
      await onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create poll.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#4338CA]" />
            <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white">
              Create Chat Poll
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="p-5 space-y-4">
          <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-lg px-3 py-2">
            Note: Interactive polls are tallied on Deep Connect servers (not end-to-end encrypted) so live vote counts sync across participants.
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Question
            </label>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., Where should our team meet on Friday?"
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
              required
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Options
            </label>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={opt}
                  onChange={(e) =>
                    setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`Option ${idx + 1}`}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
            {options.length < 8 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, ''])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#4338CA] dark:text-cyan-400 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add option
              </button>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={allowMultiple}
              onChange={(e) => setAllowMultiple(e.target.checked)}
              className="rounded border-slate-300 text-[#4338CA]"
            />
            Allow multiple answers
          </label>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Send Poll
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 2. CONTACT SHARE MODAL
// =========================================================================
export const ContactShareModal: React.FC<{
  directoryUsers: DirectoryUser[];
  onClose: () => void;
  onShareContact: (user: DirectoryUser) => Promise<void>;
}> = ({ directoryUsers, onClose, onShareContact }) => {
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<DirectoryUser | null>(null);
  const [sendingId, setSendingId] = useState<number | null>(null);

  const filtered = directoryUsers.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.phoneNumber || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#0866FF]" />
            <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white">
              Share Contact Card
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people by name, @username, or phone..."
            className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3.5 py-2 text-xs text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
          />

          {selectedUser && (
            <div className="p-3.5 rounded-xl bg-[#0866FF]/10 border border-[#0866FF]/30 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#0866FF] dark:text-blue-300">
                  Contact Card Preview
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-300 cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="flex items-center gap-3">
                <UserAvatar
                  name={selectedUser.displayName}
                  avatarUrl={selectedUser.avatarUrl}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#111115] dark:text-white truncate">
                    {selectedUser.displayName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    @{selectedUser.username}
                  </p>
                  {selectedUser.phoneNumber && (
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {selectedUser.phoneNumber}
                    </p>
                  )}
                  {selectedUser.bio && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                      {selectedUser.bio}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={sendingId === selectedUser.id}
                onClick={async () => {
                  setSendingId(selectedUser.id);
                  try {
                    await onShareContact(selectedUser);
                    onClose();
                  } finally {
                    setSendingId(null);
                  }
                }}
                className="w-full py-2 rounded-xl bg-[#0866FF] hover:bg-[#0755D8] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {sendingId === selectedUser.id
                  ? 'Sending Contact Card...'
                  : `Send ${selectedUser.displayName}'s Contact`}
              </button>
            </div>
          )}

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-white/10">
            {filtered.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No contacts found.</p>
            ) : (
              filtered.map((u) => {
                const isSelected = selectedUser?.id === u.id;
                return (
                  <div
                    key={u.id}
                    onClick={() => setSelectedUser(u)}
                    className={`py-2.5 px-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0866FF]/10'
                        : 'hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar name={u.displayName} avatarUrl={u.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                          {u.displayName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          @{u.username}
                          {u.phoneNumber ? ` · ${u.phoneNumber}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedUser(u);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 ${
                        isSelected
                          ? 'bg-[#0866FF] text-white'
                          : 'bg-slate-100 dark:bg-white/10 text-[#111115] dark:text-white hover:bg-[#0866FF] hover:text-white'
                      }`}
                    >
                      {isSelected ? 'Selected' : 'Preview'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 3. CHAT LOCK PIN MODAL
// =========================================================================
export const ChatLockModal: React.FC<{
  conversationId: number;
  mode: 'lock' | 'unlock' | 'remove';
  chatTitle: string;
  onClose: () => void;
  onSuccess: (mode: 'lock' | 'unlock' | 'remove') => void;
}> = ({ conversationId, mode, chatTitle, onClose, onSuccess }) => {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setError('Enter a 4 to 6 digit numeric PIN.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/conversations/${conversationId}/lock`, {
        method: 'POST',
        body: JSON.stringify({ action: mode, pin: pin.trim() }),
      });
      onSuccess(mode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify PIN.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#0866FF] dark:text-[#60A5FA]" />
            <h3 className="font-display text-sm font-bold text-[#111318] dark:text-white">
              {mode === 'lock'
                ? 'Lock Conversation'
                : mode === 'remove'
                  ? 'Remove Chat Lock'
                  : 'Unlock Conversation'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-[#525763] dark:text-slate-300">
            {mode === 'lock'
              ? `Set a 4–6 digit PIN to lock "${chatTitle}". Your PIN is securely hashed on the server.`
              : mode === 'remove'
                ? `Enter your PIN to remove the lock on "${chatTitle}".`
                : `Enter your 4–6 digit PIN to unlock "${chatTitle}".`}
          </p>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            placeholder="4–6 digit PIN"
            className="w-full text-center tracking-[0.4em] font-mono text-base rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2.5 text-slate-900 dark:text-white"
            autoFocus
          />
          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:opacity-95 text-white text-xs font-semibold cursor-pointer"
            >
              {busy ? 'Checking...' : mode === 'lock' ? 'Lock Chat' : mode === 'remove' ? 'Remove Lock' : 'Unlock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 4. STARRED MESSAGES MODAL
// =========================================================================
export const StarredMessagesModal: React.FC<{
  onClose: () => void;
  onJumpToConversation: (convId: number) => void;
}> = ({ onClose, onJumpToConversation }) => {
  const [items, setItems] = useState<
    Array<ChatMessage & { conversationName?: string; starredAt?: string }>
  >([]);
  const [loading, setLoading] = useState(true);

  React.useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch<{
          starred?: Array<ChatMessage & { conversationName?: string; starredAt?: string }>;
        }>('/api/messages/starred');
        setItems(Array.isArray(res?.starred) ? res.starred : []);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
            <h3 className="font-display text-sm font-bold text-[#111318] dark:text-white">
              Starred Messages
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#525763] dark:text-[#A1A1AA] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F3EF] dark:hover:bg-[#18181D] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#0866FF] dark:text-[#60A5FA]" /> Loading starred messages...
            </div>
          ) : items.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No starred messages yet. Click the star icon on any message to save it here.
            </p>
          ) : (
            items.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#09090B] p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {m.senderDisplayName || 'Member'} · {m.conversationName}
                  </span>
                  <span>{formatRelativeTime(m.createdAt)}</span>
                </div>
                <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  {m.isEncrypted
                    ? 'End-to-end encrypted message (open chat to view decrypted text)'
                    : m.body || m.attachmentName || m.locationLabel || 'Message'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onJumpToConversation(m.conversationId);
                    onClose();
                  }}
                  className="text-[11px] font-semibold text-[#4338CA] dark:text-cyan-400 hover:underline cursor-pointer"
                >
                  Open conversation
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 5. SHARED MEDIA DASHBOARD (5 TABS: MEDIA, DOCUMENTS, LINKS, AUDIO, LOCATIONS)
// =========================================================================
const useAuthorizedAttachmentBlob = (
  message: ChatMessage,
  channelKey: CryptoKey | null,
) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(message.attachmentUrl));
  const [error, setError] = useState(false);

  React.useEffect(() => {
    if (!message.attachmentUrl) {
      setLoading(false);
      setError(true);
      return;
    }
    if (message.attachmentEncrypted && (!channelKey || !message.attachmentIv)) {
      setLoading(false);
      setError(true);
      return;
    }

    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(false);

    const load = async () => {
      if (message.attachmentEncrypted && channelKey && message.attachmentIv) {
        const encBuf = await fetchAuthorizedArrayBuffer(message.attachmentUrl!);
        const decryptedBlob = await decryptFileForChannel(
          channelKey,
          message.conversationId,
          message.keyVersion || 1,
          encBuf,
          message.attachmentIv,
          message.attachmentMime || 'application/octet-stream',
        );
        return URL.createObjectURL(decryptedBlob);
      }
      return fetchAuthorizedBlobUrl(message.attachmentUrl!);
    };

    load()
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
  }, [
    message.attachmentUrl,
    message.attachmentEncrypted,
    message.attachmentIv,
    message.attachmentMime,
    message.conversationId,
    message.keyVersion,
    channelKey,
  ]);

  return { blobUrl, loading, error };
};

const GalleryMediaThumbCard: React.FC<{
  message: ChatMessage;
  channelKey: CryptoKey | null;
  onOpen: (item: { message: ChatMessage; url: string; isVideo: boolean }) => void;
}> = ({ message, channelKey, onOpen }) => {
  const isVideo = Boolean(
    message.attachmentMime?.startsWith('video/') ||
      /\.(mp4|webm|mov)$/i.test(message.attachmentName || ''),
  );
  const { blobUrl, loading, error } = useAuthorizedAttachmentBlob(message, channelKey);

  return (
    <button
      type="button"
      disabled={!blobUrl}
      onClick={() => {
        if (blobUrl) onOpen({ message, url: blobUrl, isVideo });
      }}
      className="group relative rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 overflow-hidden text-left transition-all hover:border-[#0866FF] hover:shadow-md cursor-pointer disabled:cursor-default"
    >
      <div className="aspect-square w-full bg-slate-200/70 dark:bg-black/40 relative overflow-hidden flex items-center justify-center">
        {loading ? (
          <div className="w-full h-full animate-pulse bg-slate-200 dark:bg-white/10" />
        ) : error || !blobUrl ? (
          <div className="flex flex-col items-center gap-1 text-slate-400 p-2 text-center">
            {message.attachmentEncrypted && !channelKey ? (
              <Lock className="w-5 h-5" />
            ) : (
              <ImageIcon className="w-5 h-5" />
            )}
            <span className="text-[10px]">
              {message.attachmentEncrypted && !channelKey ? 'Encrypted' : 'Preview N/A'}
            </span>
          </div>
        ) : isVideo ? (
          <>
            <video
              src={blobUrl}
              muted
              playsInline
              preload="metadata"
              className="w-full h-full object-cover"
            />
            <span className="absolute inset-0 bg-black/25 group-hover:bg-black/35 flex items-center justify-center transition-colors">
              <span className="w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center border border-white/25">
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </span>
            </span>
          </>
        ) : (
          <img
            src={blobUrl}
            alt={message.attachmentName || 'Shared media'}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        )}
        {message.attachmentEncrypted && (
          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/55 text-white flex items-center justify-center">
            <Lock className="w-2.5 h-2.5" />
          </span>
        )}
      </div>
      <div className="p-2 space-y-0.5">
        <p className="text-[11px] font-semibold text-[#111115] dark:text-white truncate">
          {message.attachmentName || (isVideo ? 'Video clip' : 'Photo')}
        </p>
        <p className="text-[10px] text-slate-400 truncate">
          {message.senderDisplayName} · {formatRelativeTime(message.createdAt)}
        </p>
      </div>
    </button>
  );
};

const GalleryDocumentRow: React.FC<{
  message: ChatMessage;
  channelKey: CryptoKey | null;
}> = ({ message, channelKey }) => {
  const [downloading, setDownloading] = useState(false);
  const [dlError, setDlError] = useState<string | null>(null);

  const handleDownload = async () => {
    if (!message.attachmentUrl || downloading) return;
    setDownloading(true);
    setDlError(null);
    try {
      let objUrl: string;
      if (message.attachmentEncrypted) {
        if (!channelKey || !message.attachmentIv) {
          throw new Error('Channel key unavailable.');
        }
        const encBuf = await fetchAuthorizedArrayBuffer(message.attachmentUrl);
        const decryptedBlob = await decryptFileForChannel(
          channelKey,
          message.conversationId,
          message.keyVersion || 1,
          encBuf,
          message.attachmentIv,
          message.attachmentMime || 'application/octet-stream',
        );
        objUrl = URL.createObjectURL(decryptedBlob);
      } else {
        objUrl = await fetchAuthorizedBlobUrl(message.attachmentUrl);
      }
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = message.attachmentName || 'document';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 4000);
    } catch (err) {
      setDlError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[#111115] dark:text-white truncate flex items-center gap-1">
          {message.attachmentEncrypted && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
          <span className="truncate">{message.attachmentName || 'Document'}</span>
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {message.attachmentSize ? formatFileSize(message.attachmentSize) : 'File'} ·{' '}
          {message.senderDisplayName} · {formatRelativeTime(message.createdAt)}
        </p>
        {dlError && <p className="text-[10px] text-rose-500 mt-0.5">{dlError}</p>}
      </div>
      <button
        type="button"
        onClick={() => void handleDownload()}
        disabled={downloading || !message.attachmentUrl}
        aria-label={`Download ${message.attachmentName || 'document'}`}
        className="p-2 rounded-lg text-[#0866FF] hover:bg-[#0866FF]/10 cursor-pointer disabled:opacity-50 shrink-0"
      >
        {downloading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Download className="w-4 h-4" />
        )}
      </button>
    </div>
  );
};

const GalleryVoiceNoteCard: React.FC<{
  message: ChatMessage;
  channelKey: CryptoKey | null;
  autoplayNext: boolean;
}> = ({ message, channelKey, autoplayNext }) => {
  const [failed, setFailed] = useState(false);
  const { blobUrl, loading, error } = useAuthorizedAttachmentBlob(message, channelKey);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#0866FF]/12 text-[#0866FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <Music className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#111115] dark:text-white truncate flex items-center gap-1">
              {message.attachmentEncrypted && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
              <span className="truncate">{message.attachmentName || 'Voice Note'}</span>
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {message.attachmentSize ? formatFileSize(message.attachmentSize) : 'Audio'} ·{' '}
              {message.senderDisplayName} · {formatRelativeTime(message.createdAt)}
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="h-10 rounded-xl bg-slate-200/70 dark:bg-white/10 animate-pulse" />
      ) : error || failed || !blobUrl ? (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {message.attachmentEncrypted && !channelKey
            ? 'Encrypted voice note — channel key unavailable.'
            : 'Audio preview unavailable.'}
        </p>
      ) : (
        <AnimatedAudioWaveform
          src={blobUrl}
          seedKey={`${message.id}-${message.attachmentName || 'voice'}`}
          variant="gallery"
          compact
          queueGroup={`gallery-audio-${message.conversationId}`}
          autoplayNext={autoplayNext}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
};

export const MediaGalleryModal: React.FC<{
  conversationId: number;
  chatTitle: string;
  onClose: () => void;
  getChannelKey?: (conversationId: number, keyVersion?: number | null) => CryptoKey | null;
}> = ({ conversationId, chatTitle, onClose, getChannelKey }) => {
  const [tab, setTab] = useState<'media' | 'documents' | 'links' | 'audio' | 'locations'>('media');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [autoplayAudio, setAutoplayAudio] = useState(true);
  const [lightboxItem, setLightboxItem] = useState<{
    message: ChatMessage;
    url: string;
    isVideo: boolean;
  } | null>(null);
  const [mediaItems, setMediaItems] = useState<ChatMessage[]>([]);
  const [documentItems, setDocumentItems] = useState<ChatMessage[]>([]);
  const [audioItems, setAudioItems] = useState<ChatMessage[]>([]);
  const [links, setLinks] = useState<
    Array<{
      messageId: number;
      url: string;
      title?: string;
      description?: string;
      domain?: string;
      createdAt: string;
      senderName: string;
    }>
  >([]);
  const [locations, setLocations] = useState<
    Array<{
      messageId: number;
      label: string;
      lat?: string | null;
      lng?: string | null;
      isLive?: boolean;
      stopped?: boolean;
      createdAt: string;
      senderName: string;
    }>
  >([]);

  React.useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch<{
          media: ChatMessage[];
          documents?: ChatMessage[];
          audio?: ChatMessage[];
          links: Array<{
            messageId: number;
            url: string;
            title?: string;
            description?: string;
            domain?: string;
            createdAt: string;
            senderName: string;
          }>;
          locations?: Array<{
            messageId: number;
            label: string;
            lat?: string | null;
            lng?: string | null;
            isLive?: boolean;
            stopped?: boolean;
            createdAt: string;
            senderName: string;
          }>;
        }>(`/api/conversations/${conversationId}/media`);
        setMediaItems(res.media || []);
        setDocumentItems(res.documents || []);
        setAudioItems(res.audio || []);
        setLinks(res.links || []);
        setLocations(res.locations || []);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    })();
  }, [conversationId]);

  const q = searchQuery.trim().toLowerCase();
  const filteredMedia = q
    ? mediaItems.filter(
        (m) =>
          (m.attachmentName || '').toLowerCase().includes(q) ||
          (m.senderDisplayName || '').toLowerCase().includes(q) ||
          (m.messageType || '').toLowerCase().includes(q),
      )
    : mediaItems;
  const filteredDocs = q
    ? documentItems.filter(
        (m) =>
          (m.attachmentName || '').toLowerCase().includes(q) ||
          (m.senderDisplayName || '').toLowerCase().includes(q),
      )
    : documentItems;
  const filteredAudio = q
    ? audioItems.filter(
        (m) =>
          (m.attachmentName || '').toLowerCase().includes(q) ||
          (m.senderDisplayName || '').toLowerCase().includes(q),
      )
    : audioItems;
  const filteredLinks = q
    ? links.filter(
        (l) =>
          l.url.toLowerCase().includes(q) ||
          (l.title || '').toLowerCase().includes(q) ||
          (l.domain || '').toLowerCase().includes(q) ||
          l.senderName.toLowerCase().includes(q),
      )
    : links;
  const filteredLocations = q
    ? locations.filter(
        (loc) =>
          loc.label.toLowerCase().includes(q) ||
          loc.senderName.toLowerCase().includes(q),
      )
    : locations;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111115] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white">
              Shared Media Dashboard · {chatTitle}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Browse and search shared media, documents, links, audio, and locations
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-[#111115] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-3 pb-2 border-b border-slate-200 dark:border-white/10 space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter shared items by filename, sender, domain, or place..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'media' as const, label: `Media (${filteredMedia.length})`, icon: ImageIcon },
              { id: 'documents' as const, label: `Documents (${filteredDocs.length})`, icon: FileText },
              { id: 'links' as const, label: `Links (${filteredLinks.length})`, icon: Link2 },
              { id: 'audio' as const, label: `Audio (${filteredAudio.length})`, icon: Music },
              { id: 'locations' as const, label: `Locations (${filteredLocations.length})`, icon: MapPin },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    tab === t.id
                      ? 'bg-[#0866FF] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#0866FF]" /> Loading shared content...
            </div>
          ) : tab === 'media' ? (
            filteredMedia.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500">
                No photos, videos, GIFs, or stickers match your filter.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {filteredMedia.map((m) => (
                  <GalleryMediaThumbCard
                    key={m.id}
                    message={m}
                    channelKey={
                      getChannelKey ? getChannelKey(m.conversationId, m.keyVersion) : null
                    }
                    onOpen={setLightboxItem}
                  />
                ))}
              </div>
            )
          ) : tab === 'documents' ? (
            filteredDocs.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500">No documents shared yet.</p>
            ) : (
              <div className="space-y-2">
                {filteredDocs.map((m) => (
                  <GalleryDocumentRow
                    key={m.id}
                    message={m}
                    channelKey={
                      getChannelKey ? getChannelKey(m.conversationId, m.keyVersion) : null
                    }
                  />
                ))}
              </div>
            )
          ) : tab === 'audio' ? (
            filteredAudio.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500">No voice notes or audio files yet.</p>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
                  <span>Playback speed syncs across voice notes</span>
                  <button
                    type="button"
                    onClick={() => setAutoplayAudio((v) => !v)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer transition-colors ${
                      autoplayAudio
                        ? 'bg-[#0866FF]/10 text-[#0866FF] border-[#0866FF]/35'
                        : 'text-slate-500 border-slate-300 dark:border-white/15'
                    }`}
                  >
                    Autoplay next: {autoplayAudio ? 'On' : 'Off'}
                  </button>
                </div>
                {filteredAudio.map((m) => (
                  <GalleryVoiceNoteCard
                    key={m.id}
                    message={m}
                    autoplayNext={autoplayAudio}
                    channelKey={
                      getChannelKey ? getChannelKey(m.conversationId, m.keyVersion) : null
                    }
                  />
                ))}
              </div>
            )
          ) : tab === 'locations' ? (
            filteredLocations.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500">No shared locations yet.</p>
            ) : (
              <div className="space-y-2">
                {filteredLocations.map((loc) => (
                  <div
                    key={loc.messageId}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <p className="text-xs font-semibold text-[#111115] dark:text-white truncate">
                          {loc.label}
                        </p>
                        {loc.isLive && (
                          <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#0866FF]/15 text-[#0866FF]">
                            {loc.stopped ? 'Live Ended' : 'Live'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {loc.senderName} · {formatRelativeTime(loc.createdAt)}
                      </p>
                    </div>
                    {loc.lat && loc.lng && (
                      <a
                        href={`https://www.google.com/maps?q=${encodeURIComponent(`${loc.lat},${loc.lng}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0866FF] text-white text-[11px] font-semibold shrink-0"
                      >
                        <ExternalLink className="w-3 h-3" /> Map
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : filteredLinks.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              No shared links found (links inside E2EE messages stay private on-device).
            </p>
          ) : (
            <div className="space-y-2">
              {filteredLinks.map((l, idx) => (
                <a
                  key={`${l.messageId}-${idx}`}
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 hover:border-[#0866FF]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0866FF] dark:text-blue-300 truncate">
                      {l.title || l.url}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </div>
                  {l.title && (
                    <p className="text-[10px] font-mono text-slate-500 truncate mt-0.5">{l.url}</p>
                  )}
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {l.domain ? `${l.domain} · ` : ''}Shared by {l.senderName} ·{' '}
                    {formatRelativeTime(l.createdAt)}
                  </p>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full rounded-2xl overflow-hidden bg-[#09090B] border border-white/15 shadow-2xl"
          >
            <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-white/10">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {lightboxItem.message.attachmentName || (lightboxItem.isVideo ? 'Video' : 'Photo')}
                </p>
                <p className="text-[10px] text-slate-400">
                  {lightboxItem.message.senderDisplayName} ·{' '}
                  {formatRelativeTime(lightboxItem.message.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightboxItem.url}
                  download={lightboxItem.message.attachmentName || 'media'}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-center bg-black max-h-[75vh] p-2">
              {lightboxItem.isVideo ? (
                <video
                  src={lightboxItem.url}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[72vh] max-w-full rounded-lg"
                />
              ) : (
                <img
                  src={lightboxItem.url}
                  alt={lightboxItem.message.attachmentName || 'Media preview'}
                  className="max-h-[72vh] max-w-full object-contain rounded-lg"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 6. DEEP AI MESSAGING ASSISTANT BAR (REAL GEMINI API)
// =========================================================================
export const AIMessagingHelperBar: React.FC<{
  draft: string;
  recentTranscript: string;
  onApplyDraft: (text: string) => void;
  onClose: () => void;
}> = ({ draft, recentTranscript, onApplyDraft, onClose }) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState<'Telugu' | 'English' | 'Hindi' | 'Spanish'>('Telugu');
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const runAssist = async (
    action: 'summarize' | 'translate' | 'grammar' | 'rewrite' | 'reply_suggestions',
  ) => {
    const sourceText =
      action === 'summarize' || action === 'reply_suggestions'
        ? recentTranscript
        : draft.trim();
    if (!sourceText) {
      setError(
        action === 'summarize' || action === 'reply_suggestions'
          ? 'No recent messages available in this chat yet.'
          : 'Type a draft message in the input box first.',
      );
      return;
    }

    setBusyAction(action);
    setError(null);
    setAiResult(null);
    setSuggestions([]);
    try {
      const res = await apiFetch<{ result: string; suggestions?: string[] }>(
        '/api/ai/messaging/assist',
        {
          method: 'POST',
          body: JSON.stringify({
            action,
            text: sourceText,
            targetLanguage: targetLang,
          }),
        },
      );
      if (action === 'reply_suggestions' && Array.isArray(res.suggestions) && res.suggestions.length > 0) {
        setSuggestions(res.suggestions);
      } else {
        setAiResult(res.result ?? '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deep AI request failed.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="px-4 py-3 border-t border-blue-200 dark:border-blue-500/25 bg-gradient-to-r from-blue-50/90 via-cyan-50/70 to-indigo-50/90 dark:from-[#07152F] dark:via-[#0D1E3B] dark:to-[#13183A] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#0866FF] dark:text-[#60A5FA]" />
          <span className="text-xs font-bold text-[#111115] dark:text-white">
            Deep AI Messaging Assistant
          </span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">
            (Processes only text you explicitly send to AI)
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => void runAssist('reply_suggestions')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-[#4338CA] cursor-pointer"
        >
          {busyAction === 'reply_suggestions' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Sparkles className="w-3 h-3 text-[#4338CA]" />
          )}
          Smart Replies
        </button>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => void runAssist('summarize')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-[#4338CA] cursor-pointer"
        >
          {busyAction === 'summarize' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <FileText className="w-3 h-3 text-cyan-500" />
          )}
          Summarize Chat
        </button>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => void runAssist('grammar')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-[#4338CA] cursor-pointer"
        >
          {busyAction === 'grammar' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Wand2 className="w-3 h-3 text-purple-500" />
          )}
          Fix Grammar
        </button>

        <button
          type="button"
          disabled={Boolean(busyAction)}
          onClick={() => void runAssist('rewrite')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/15 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:border-[#4338CA] cursor-pointer"
        >
          {busyAction === 'rewrite' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Mic className="w-3 h-3 text-indigo-500" />
          )}
          Polish Draft
        </button>

        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#09090B] overflow-hidden">
          <select
            value={targetLang}
            onChange={(e) =>
              setTargetLang(e.target.value as 'Telugu' | 'English' | 'Hindi' | 'Spanish')
            }
            className="bg-transparent px-2 py-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="Telugu">→ Telugu (తెలుగు)</option>
            <option value="English">→ English</option>
            <option value="Hindi">→ Hindi</option>
            <option value="Spanish">→ Spanish</option>
          </select>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => void runAssist('translate')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#4338CA] hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
          >
            {busyAction === 'translate' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Languages className="w-3 h-3" />
            )}
            Translate Draft
          </button>
        </div>
      </div>

      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
      )}

      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onApplyDraft(s)}
              className="text-left text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-[#4338CA]/40 text-slate-900 dark:text-white hover:bg-[#4338CA] hover:text-white transition-colors cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {aiResult && (
        <div className="rounded-xl bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/15 p-3 space-y-2">
          <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
            {aiResult}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onApplyDraft(aiResult)}
              className="px-2.5 py-1 rounded-md bg-[#4338CA] text-white text-[11px] font-semibold cursor-pointer"
            >
              Use in message box
            </button>
            <button
              type="button"
              onClick={() => setAiResult(null)}
              className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
