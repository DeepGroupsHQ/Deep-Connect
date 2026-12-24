import React, { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  Brain,
  Download,
  FileText,
  Folder,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  Pin,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type { MemoryItemRecord } from '../../types/deepconnect.ts';

interface DeepMemoryViewProps {
  onOpenConversation: (conversationId: number) => void;
}

interface SharedFileRow {
  id: number;
  conversationId: number;
  conversationName: string | null;
  attachmentUrl: string;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentSize: number | null;
  attachmentEncrypted: boolean;
  senderName: string | null;
  createdAt: string;
}

interface StarredRow {
  id: number;
  conversationId: number;
  body: string;
  attachmentName?: string | null;
  senderDisplayName?: string | null;
  senderName?: string | null;
  createdAt: string;
}

interface NlSearchResult {
  query: string;
  keywords: string[];
  usedAi: boolean;
  aiSummary: string;
  vaultMatches: MemoryItemRecord[];
  messageMatches: Array<{
    id: number;
    conversationId: number;
    conversationName: string | null;
    body: string;
    attachmentName: string | null;
    attachmentUrl: string | null;
    senderName: string | null;
    createdAt: string;
  }>;
  starredMatches: StarredRow[];
}

const FOLDERS = ['General', 'Work', 'Family', 'Decisions', 'Finance', 'Ideas'];

export const DeepMemoryView: React.FC<DeepMemoryViewProps> = ({ onOpenConversation }) => {
  const [tab, setTab] = useState<'vault' | 'starred' | 'files' | 'search'>('vault');
  const [items, setItems] = useState<MemoryItemRecord[]>([]);
  const [folderFilter, setFolderFilter] = useState('all');
  const [vaultQuery, setVaultQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Starred & shared files
  const [starred, setStarred] = useState<StarredRow[]>([]);
  const [files, setFiles] = useState<SharedFileRow[]>([]);
  const [fileTypeFilter, setFileTypeFilter] = useState<'all' | 'image' | 'video' | 'audio' | 'document'>('all');
  const [fileSearch, setFileSearch] = useState('');

  // Natural Language Search
  const [nlQuery, setNlQuery] = useState('');
  const [useAiSearch, setUseAiSearch] = useState(true);
  const [searchingNl, setSearchingNl] = useState(false);
  const [nlResult, setNlResult] = useState<NlSearchResult | null>(null);

  // New Memory Composer
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newFolder, setNewFolder] = useState('General');
  const [newTags, setNewTags] = useState('');
  const [newType, setNewType] = useState<'note' | 'decision'>('note');
  const [saving, setSaving] = useState(false);

  // Clear all confirmation
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearText, setClearText] = useState('');

  const loadVault = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (folderFilter !== 'all') params.set('folder', folderFilter);
      if (vaultQuery.trim()) params.set('q', vaultQuery.trim());
      const res = await apiFetch<{ items: MemoryItemRecord[] }>(`/api/memory?${params.toString()}`);
      setItems(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Deep Memory.');
    } finally {
      setLoading(false);
    }
  }, [folderFilter, vaultQuery]);

  const loadStarred = useCallback(async () => {
    try {
      const res = await apiFetch<{ messages: StarredRow[] }>('/api/messages/starred');
      setStarred(res.messages || []);
    } catch {
      setStarred([]);
    }
  }, []);

  const loadFiles = useCallback(async () => {
    try {
      const params = new URLSearchParams({ type: fileTypeFilter });
      if (fileSearch.trim()) params.set('q', fileSearch.trim());
      const res = await apiFetch<{ files: SharedFileRow[] }>(
        `/api/memory/shared-files?${params.toString()}`,
      );
      setFiles(res.files || []);
    } catch {
      setFiles([]);
    }
  }, [fileTypeFilter, fileSearch]);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  useEffect(() => {
    if (tab === 'starred') void loadStarred();
    if (tab === 'files') void loadFiles();
  }, [tab, loadStarred, loadFiles]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ item: MemoryItemRecord }>('/api/memory', {
        method: 'POST',
        body: JSON.stringify({
          itemType: newType,
          title: newTitle.trim(),
          content: newContent.trim(),
          folder: newFolder,
          tags: newTags.trim(),
        }),
      });
      setItems((prev) => [res.item, ...prev]);
      setNewTitle('');
      setNewContent('');
      setNewTags('');
      setShowCreate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save memory.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (item: MemoryItemRecord) => {
    try {
      const res = await apiFetch<{ item: MemoryItemRecord }>(`/api/memory/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPinned: !item.isPinned }),
      });
      setItems((prev) => prev.map((it) => (it.id === item.id ? res.item : it)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update pin state.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/memory/${id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((it) => it.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete item.');
    }
  };

  const handleClearAll = async () => {
    if (clearText.trim() !== 'CLEAR') return;
    try {
      await apiFetch('/api/memory', {
        method: 'DELETE',
        body: JSON.stringify({ confirmation: 'CLEAR' }),
      });
      setItems([]);
      setShowClearConfirm(false);
      setClearText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clear memory.');
    }
  };

  const handleNaturalSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nlQuery.trim().length < 2) return;
    setSearchingNl(true);
    setError(null);
    setTab('search');
    try {
      const res = await apiFetch<NlSearchResult>('/api/memory/search', {
        method: 'POST',
        body: JSON.stringify({ query: nlQuery.trim(), useAi: useAiSearch }),
      });
      setNlResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Memory search failed.');
    } finally {
      setSearchingNl(false);
    }
  };

  const handleExportVault = () => {
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deep-connect-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatBytes = (b?: number | null) => {
    if (!b) return '—';
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#DFDDD5] dark:border-[#27272A] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111115] dark:text-white tracking-tight flex items-center gap-2.5">
            <Brain className="w-6 h-6 text-[#4338CA]" />
            Deep Memory
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Search saved messages, shared files, conversation history, and personal notes under your direct control.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Save Note
          </button>
          <button
            type="button"
            onClick={handleExportVault}
            disabled={items.length === 0}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export
          </button>
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            disabled={items.length === 0}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
          >
            <Trash2 className="w-4 h-4" />
            Clear Vault
          </button>
        </div>
      </div>

      {/* Natural Language Search Bar */}
      <form
        onSubmit={handleNaturalSearch}
        className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={nlQuery}
              onChange={(e) => setNlQuery(e.target.value)}
              placeholder='Ask in natural language, e.g. "PDF invoice from last week" or "Hyderabad trip notes"'
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
            />
          </div>
          <button
            type="submit"
            disabled={searchingNl || nlQuery.trim().length < 2}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#111115] dark:bg-[#4338CA] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            {searchingNl ? 'Searching…' : 'Search Memory'}
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={useAiSearch}
              onChange={(e) => setUseAiSearch(e.target.checked)}
              className="rounded border-slate-300 text-[#4338CA]"
            />
            <span>Use Gemini natural-language keyword expansion (2 AI units)</span>
          </label>
          <span>End-to-end encrypted chat payloads are never indexed server-side.</span>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] rounded-xl overflow-x-auto">
        {[
          { id: 'vault', label: `Memory Vault (${items.length})`, icon: Bookmark },
          { id: 'starred', label: 'Starred Messages', icon: Star },
          { id: 'files', label: 'Shared Files', icon: FileText },
          { id: 'search', label: 'Search Results', icon: Search },
        ].map((tItem) => {
          const Icon = tItem.icon;
          const active = tab === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTab(tItem.id as typeof tab)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                active
                  ? 'bg-white dark:bg-[#18181D] text-[#111115] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tItem.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: VAULT */}
      {tab === 'vault' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {['all', ...FOLDERS].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFolderFilter(f)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    folderFilter === f
                      ? 'bg-[#4338CA] text-white'
                      : 'bg-slate-100 dark:bg-[#18181D] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {f === 'all' ? 'All Folders' : f}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={vaultQuery}
              onChange={(e) => setVaultQuery(e.target.value)}
              placeholder="Filter vault notes…"
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-36 rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#111115] animate-pulse"
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-10 text-center space-y-3">
              <Brain className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                Your Deep Memory Vault is empty
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Save key notes, decisions, or bookmark messages directly from any chat to organize and retrieve them anytime.
              </p>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#4338CA] text-white text-sm font-medium"
              >
                Create First Memory
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                        {item.title}
                      </h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(item)}
                          title={item.isPinned ? 'Unpin' : 'Pin'}
                          className={`p-1.5 rounded-lg ${
                            item.isPinned
                              ? 'text-[#4338CA] bg-blue-50 dark:bg-blue-950/40'
                              : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                          }`}
                        >
                          <Pin className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          title="Delete memory"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-4">
                      {item.content || 'No additional notes.'}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#DFDDD5]/70 dark:border-[#27272A] flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Folder className="w-3.5 h-3.5 shrink-0" />
                      {item.folder}
                      {item.tags ? ` · ${item.tags}` : ''}
                    </span>
                    {item.sourceConversationId ? (
                      <button
                        type="button"
                        onClick={() => onOpenConversation(item.sourceConversationId!)}
                        className="text-[#4338CA] hover:underline whitespace-nowrap shrink-0"
                      >
                        Open chat
                      </button>
                    ) : (
                      <span className="tabular-nums shrink-0">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: STARRED MESSAGES */}
      {tab === 'starred' && (
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
          {starred.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No starred messages yet. Star important messages inside any chat to keep them here.
            </div>
          ) : (
            starred.map((m) => (
              <div key={m.id} className="p-4 flex items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {m.senderDisplayName || m.senderName || 'Member'} ·{' '}
                    <span className="tabular-nums">{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="text-sm text-slate-900 dark:text-slate-100 break-words">
                    {m.body || m.attachmentName || '(Attachment)'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenConversation(m.conversationId)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-xs font-medium text-[#4338CA] hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap shrink-0"
                >
                  Open Chat
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: SHARED FILES */}
      {tab === 'files' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Files' },
                  { id: 'image', label: 'Photos' },
                  { id: 'video', label: 'Videos' },
                  { id: 'audio', label: 'Voice & Audio' },
                  { id: 'document', label: 'Documents' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFileTypeFilter(f.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium ${
                    fileTypeFilter === f.id
                      ? 'bg-[#4338CA] text-white'
                      : 'bg-slate-100 dark:bg-[#18181D] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={fileSearch}
              onChange={(e) => setFileSearch(e.target.value)}
              placeholder="Search filename…"
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
            {files.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No shared files match this filter yet.
              </div>
            ) : (
              files.map((f) => {
                const isImg = f.attachmentMime?.startsWith('image/');
                const isVid = f.attachmentMime?.startsWith('video/');
                const isAud = f.attachmentMime?.startsWith('audio/');
                const Icon = isImg ? ImageIcon : isVid ? Video : isAud ? Mic : FileText;
                return (
                  <div key={f.id} className="p-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#18181D] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5 text-[#4338CA]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {f.attachmentName || 'Shared attachment'}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {f.senderName || 'Member'} · {f.conversationName || 'Direct Chat'} ·{' '}
                          <span className="tabular-nums">{formatBytes(f.attachmentSize)}</span> ·{' '}
                          <span className="tabular-nums">
                            {new Date(f.createdAt).toLocaleDateString()}
                          </span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenConversation(f.conversationId)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] text-xs font-medium text-[#4338CA] whitespace-nowrap shrink-0"
                    >
                      View in Chat
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: NATURAL LANGUAGE SEARCH RESULTS */}
      {tab === 'search' && (
        <div className="space-y-4">
          {!nlResult ? (
            <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Use the natural-language search bar above to find notes, starred items, files, and conversation history.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#111115] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Query: <strong>{nlResult.query}</strong> · Keywords: {nlResult.keywords.join(', ')}
                </span>
                {nlResult.aiSummary && <span>{nlResult.aiSummary}</span>}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-[#4338CA]" />
                    Vault Matches ({nlResult.vaultMatches.length})
                  </h3>
                  {nlResult.vaultMatches.length === 0 ? (
                    <p className="text-xs text-slate-500">No matching vault items.</p>
                  ) : (
                    <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                      {nlResult.vaultMatches.map((v) => (
                        <div key={v.id} className="py-2.5">
                          <p className="text-sm font-medium text-slate-900 dark:text-white">{v.title}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                            {v.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#4338CA]" />
                    Conversation & File Matches ({nlResult.messageMatches.length})
                  </h3>
                  {nlResult.messageMatches.length === 0 ? (
                    <p className="text-xs text-slate-500">No matching non-encrypted chat messages.</p>
                  ) : (
                    <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                      {nlResult.messageMatches.map((m) => (
                        <div key={m.id} className="py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {m.senderName || 'Member'} · {m.conversationName || 'Direct Chat'}
                            </p>
                            <p className="text-sm text-slate-900 dark:text-slate-100 break-words">
                              {m.body || m.attachmentName}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenConversation(m.conversationId)}
                            className="text-xs font-medium text-[#4338CA] hover:underline shrink-0"
                          >
                            Open
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Memory Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Save to Deep Memory</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1.5 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Type</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as 'note' | 'decision')}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
                >
                  <option value="note">Personal Note</option>
                  <option value="decision">Important Decision</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Folder</label>
                <select
                  value={newFolder}
                  onChange={(e) => setNewFolder(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
                >
                  {FOLDERS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Hyderabad family meetup checklist"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Details</label>
              <textarea
                rows={4}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Write key facts, reminders, or links to remember…"
                className="w-full p-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tags (comma separated)</label>
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="travel, family, urgent"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 rounded-xl bg-[#4338CA] text-white text-sm font-medium disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Memory'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clear All Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Clear Deep Memory Vault?</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              This permanently deletes all saved notes and bookmarks from your Deep Memory Vault (your original chat messages remain untouched). Type <strong>CLEAR</strong> to confirm.
            </p>
            <input
              type="text"
              value={clearText}
              onChange={(e) => setClearText(e.target.value)}
              placeholder="Type CLEAR"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowClearConfirm(false);
                  setClearText('');
                }}
                className="min-h-[42px] px-4 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-sm text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearText.trim() !== 'CLEAR'}
                onClick={() => void handleClearAll()}
                className="min-h-[42px] px-4 rounded-xl bg-red-600 text-white text-sm font-medium disabled:opacity-40"
              >
                Delete All Memories
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
