import React, { useCallback, useEffect, useState } from 'react';
import {
  BookmarkCheck,
  Bot,
  CheckCircle2,
  Database,
  FileText,
  Film,
  Globe,
  Loader2,
  Mic,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, getActiveBearerToken } from '../../lib/api.ts';
import {
  deleteUserArtifactFromFirestore,
  listUserArtifactsFromFirestore,
  saveUserArtifactToFirestore,
  type SavedAiArtifact,
} from '../../lib/firebase.ts';
import { AIChatPanel } from './ai/AIChatPanel.tsx';
import { LiveAudioTools } from './ai/LiveAudioTools.tsx';
import { MediaAndLayersStudio } from './ai/MediaAndLayersStudio.tsx';
import type { MapFocusPayload } from '../../types/maps.ts';

type StudioSection =
  | 'chat'
  | 'docs'
  | 'live'
  | 'research'
  | 'search-decide'
  | 'media'
  | 'library';

interface AIStudioViewProps {
  onOpenOnMap?: (payload: MapFocusPayload) => void;
}

export const AIStudioView: React.FC<AIStudioViewProps> = ({ onOpenOnMap }) => {
  const [section, setSection] = useState<StudioSection>('chat');

  // 2. Document Analyzer state
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docTask, setDocTask] = useState<'summary' | 'extract' | 'qa'>('summary');
  const [docQuestion, setDocQuestion] = useState('');
  const [docLoading, setDocLoading] = useState(false);
  const [docResult, setDocResult] = useState('');
  const [docError, setDocError] = useState<string | null>(null);

  // 3. Deep Research state
  const [researchPrompt, setResearchPrompt] = useState('');
  const [researchId, setResearchId] = useState<string | null>(null);
  const [researchStatus, setResearchStatus] = useState<string>('idle');
  const [researchThoughts, setResearchThoughts] = useState<string[]>([]);
  const [researchReport, setResearchReport] = useState('');
  const [researchImages, setResearchImages] = useState<string[]>([]);
  const [researchError, setResearchError] = useState<string | null>(null);

  // 4. Semantic Search state (gemini-embedding-2)
  const [semanticQuery, setSemanticQuery] = useState('');
  const [semanticCorpus, setSemanticCorpus] = useState('');
  const [semanticMedia, setSemanticMedia] = useState<File | null>(null);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [semanticResults, setSemanticResults] = useState<
    Array<{
      id: string;
      source: string;
      title: string;
      snippet: string;
      meta: string;
      similarity: number;
      matchPercent: number;
    }>
  >([]);

  // 5. Decisions API state (gemini-decision-1)
  const [decisionInput, setDecisionInput] = useState('');
  const [decisionMode, setDecisionMode] = useState<'bundle' | 'noul' | 'choice' | 'score'>(
    'bundle',
  );
  const [decisionInstruction, setDecisionInstruction] = useState('');
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionAnswers, setDecisionAnswers] = useState<Record<string, unknown> | null>(null);

  // 6. Firestore Saved Library state
  const [artifacts, setArtifacts] = useState<SavedAiArtifact[]>([]);
  const [loadingArtifacts, setLoadingArtifacts] = useState(false);
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoadingArtifacts(true);
    try {
      const list = await listUserArtifactsFromFirestore();
      setArtifacts(list);
    } catch {
      // User may be signed in via password auth without Firebase session
    } finally {
      setLoadingArtifacts(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'library') {
      void loadLibrary();
    }
  }, [section, loadLibrary]);

  // Poll Deep Research interaction while in_progress
  useEffect(() => {
    if (!researchId || researchStatus === 'completed' || researchStatus === 'failed') return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await apiFetch<{
          status: string;
          report: string;
          thoughts: string[];
          images: string[];
          error: string | null;
        }>(`/api/ai/research/${encodeURIComponent(researchId)}`);
        if (cancelled) return;
        setResearchStatus(res.status);
        if (res.thoughts?.length) setResearchThoughts(res.thoughts);
        if (res.report) setResearchReport(res.report);
        if (res.images?.length) setResearchImages(res.images);
        if (res.error) setResearchError(res.error);
      } catch (err) {
        if (!cancelled) {
          setResearchError(err instanceof Error ? err.message : 'Research polling failed.');
          setResearchStatus('failed');
        }
      }
    };
    const timer = window.setInterval(() => void poll(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [researchId, researchStatus]);


  const handleAnalyzeDoc = async () => {
    if (!docFile || docLoading) return;
    setDocLoading(true);
    setDocError(null);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Authentication required.');
      const form = new FormData();
      form.append('file', docFile);
      form.append('task', docTask);
      if (docQuestion.trim()) form.append('question', docQuestion.trim());

      const res = await fetch('/api/ai/analyze-doc', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Firebase-Id-Token': token,
        },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document analysis failed.');
      setDocResult(data.analysis || '');
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Unable to analyze document.');
    } finally {
      setDocLoading(false);
    }
  };

  const handleStartResearch = async () => {
    if (!researchPrompt.trim()) return;
    setResearchError(null);
    setResearchReport('');
    setResearchThoughts([]);
    setResearchImages([]);
    setResearchStatus('in_progress');
    try {
      const data = await apiFetch<{ interactionId: string; status: string }>(
        '/api/ai/research',
        {
          method: 'POST',
          body: JSON.stringify({ prompt: researchPrompt.trim() }),
        },
      );
      setResearchId(data.interactionId);
      setResearchStatus(data.status || 'in_progress');
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Unable to start deep research.');
      setResearchStatus('failed');
    }
  };

  const handleSemanticSearch = async () => {
    if (!semanticQuery.trim() && !semanticMedia) return;
    setSemanticLoading(true);
    setSemanticError(null);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Authentication required.');
      const form = new FormData();
      if (semanticQuery.trim()) form.append('query', semanticQuery.trim());
      if (semanticCorpus.trim()) form.append('customItems', semanticCorpus.trim());
      if (semanticMedia) form.append('media', semanticMedia);

      const res = await fetch('/api/ai/semantic-search', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Firebase-Id-Token': token,
        },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Semantic search failed.');
      setSemanticResults(data.results || []);
    } catch (err) {
      setSemanticError(err instanceof Error ? err.message : 'Semantic matching failed.');
    } finally {
      setSemanticLoading(false);
    }
  };

  const handleRunDecision = async () => {
    if (!decisionInput.trim()) return;
    setDecisionLoading(true);
    setDecisionError(null);
    setDecisionAnswers(null);
    try {
      const payload: Record<string, unknown> = {
        input: decisionInput.trim(),
        mode: decisionMode,
        preset: decisionMode === 'bundle' ? 'moderation' : 'custom',
        instructions: decisionInstruction.trim() || undefined,
      };
      if (decisionMode === 'choice') {
        payload['choices'] = {
          urgent_action: 'Requires immediate attention or escalation.',
          feature_idea: 'Product feedback, enhancement, or suggestion.',
          general_social: 'Routine social update or community post.',
          spam_or_risk: 'Potential spam, scam, or policy risk.',
        };
      }
      const data = await apiFetch<{ answers: Record<string, unknown> }>('/api/ai/decide', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setDecisionAnswers(data.answers);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Decision scoring failed.');
    } finally {
      setDecisionLoading(false);
    }
  };

  const saveQuickArtifact = async (
    kind: SavedAiArtifact['kind'],
    title: string,
    summary: string,
  ) => {
    try {
      const saved = await saveUserArtifactToFirestore({ kind, title, summary });
      setLibraryNotice(
        saved
          ? 'Saved to your Cloud Firestore library.'
          : 'Sign in with Google (verified email) to sync items to Cloud Firestore.',
      );
      if (saved) void loadLibrary();
    } catch (err) {
      setLibraryNotice(err instanceof Error ? err.message : 'Unable to save to Firestore.');
    }
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#09090B] overflow-hidden">
      {/* Top Studio Header & Sub-Navigation */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] shrink-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#4338CA]" />
              Deep Connect AI Studio
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chat, Grounded Search & Maps, Document Intelligence, Live Voice & Translation, Deep Research, Decisions, and Creative Media.
            </p>
          </div>
          {libraryNotice && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {libraryNotice}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'chat' as const, label: 'Gemini Chat & Grounding', icon: Bot },
            { id: 'docs' as const, label: 'Analyze Docs & Files', icon: FileText },
            { id: 'live' as const, label: 'Voice, Translate & Transcribe', icon: Mic },
            { id: 'research' as const, label: 'Deep Research', icon: Globe },
            { id: 'search-decide' as const, label: 'Smart Match & Decisions', icon: Scale },
            { id: 'media' as const, label: 'Video, Music & SVG Layers', icon: Film },
            { id: 'library' as const, label: 'Cloud Library', icon: Database },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSection(tab.id);
                  setLibraryNotice(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#111115] dark:bg-[#4338CA] text-white'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Scrollable Studio Body */}
      <div className="flex-1 overflow-y-auto p-5">
        <div className="max-w-6xl mx-auto">
          {/* 1. GEMINI AI CHAT + LIVE GOOGLE MAPS INTEGRATION (EN & TELUGU) */}
          {section === 'chat' && <AIChatPanel onOpenOnMap={onOpenOnMap} />}

          {/* 2. ANALYZE DOCS & FILES */}
          {section === 'docs' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Upload Documents & Files
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Analyze PDFs, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, TXT, or images with <code className="font-mono">gemini-4-hydrogen</code>.
                </p>

                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] p-6 text-center cursor-pointer hover:border-[#4338CA]">
                  <Upload className="w-6 h-6 text-[#4338CA]" />
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {docFile ? docFile.name : 'Click to choose PDF, DOCX, XLSX, PPTX, CSV, or Image'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,image/*"
                    className="hidden"
                    onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                  />
                </label>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Analysis Mode
                  </label>
                  <select
                    value={docTask}
                    onChange={(e) => setDocTask(e.target.value as 'summary' | 'extract' | 'qa')}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="summary">Executive Summary & Key Takeaways</option>
                    <option value="extract">Extract Tables, Entities & Action Items</option>
                    <option value="qa">Ask a Specific Question</option>
                  </select>
                </div>

                <textarea
                  rows={3}
                  value={docQuestion}
                  onChange={(e) => setDocQuestion(e.target.value)}
                  placeholder="Optional question or focus area for the document..."
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] p-3 text-xs text-slate-900 dark:text-white"
                />

                {docError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{docError}</p>
                )}

                <button
                  type="button"
                  disabled={!docFile || docLoading}
                  onClick={() => void handleAnalyzeDoc()}
                  className="w-full py-2.5 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {docLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                  {docLoading ? 'Analyzing document...' : 'Analyze Document'}
                </button>
              </div>

              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] p-5 min-h-[380px]">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                  Analysis Output
                </h3>
                {docResult ? (
                  <div className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {docResult}
                  </div>
                ) : (
                  <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                    Upload a document and run analysis to view structured insights here.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. LIVE VOICE, LIVE TRANSLATION & AUDIO TRANSCRIPTION */}
          {section === 'live' && <LiveAudioTools />}

          {/* 4. AUTONOMOUS DEEP RESEARCH */}
          {section === 'research' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Autonomous Deep Research Agent
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Powered by <code className="font-mono">deep-research-preview-04-2026</code> — plans, searches across the web, and synthesizes cited reports in the background.
                    </p>
                  </div>
                  {researchStatus !== 'idle' && (
                    <span className="font-mono text-[11px] px-2.5 py-1 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-200 uppercase">
                      {researchStatus}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={researchPrompt}
                    onChange={(e) => setResearchPrompt(e.target.value)}
                    placeholder="e.g., Compare WebRTC SFU architectures vs mesh topology for enterprise social messaging apps in 2026"
                    className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={!researchPrompt.trim() || researchStatus === 'in_progress'}
                    onClick={() => void handleStartResearch()}
                    className="px-5 py-2.5 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {researchStatus === 'in_progress' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                    {researchStatus === 'in_progress' ? 'Researching...' : 'Start Deep Research'}
                  </button>
                </div>

                {researchError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{researchError}</p>
                )}
              </div>

              {researchThoughts.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Live Research Steps ({researchThoughts.length})
                  </p>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {researchThoughts.map((th, i) => (
                      <div key={i} className="text-xs text-slate-600 dark:text-slate-300 flex gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#4338CA] shrink-0 mt-0.5" />
                        <span>{th}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {researchReport && (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Synthesized Research Report
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        void saveQuickArtifact(
                          'research',
                          researchPrompt.slice(0, 100),
                          researchReport.slice(0, 3800),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      Save Report
                    </button>
                  </div>
                  <div className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {researchReport}
                  </div>
                  {researchImages.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                      {researchImages.map((src, idx) => (
                        <img
                          key={idx}
                          src={src}
                          alt={`Research figure ${idx + 1}`}
                          className="rounded-lg border border-slate-200 dark:border-white/10 w-full"
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. SMART SEMANTIC MATCH (gemini-embedding-2) + SORT, SCORE & DECIDE (gemini-decision-1) */}
          {section === 'search-decide' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Smart Semantic & Multimodal Search */}
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Search className="w-4 h-4 text-[#4338CA]" />
                    Smart Semantic Search & Match
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Embeds text, image, or audio queries with <code className="font-mono">gemini-embedding-2</code> and ranks live Deep Connect posts + custom candidates by cosine similarity.
                  </p>
                </div>

                <input
                  type="text"
                  value={semanticQuery}
                  onChange={(e) => setSemanticQuery(e.target.value)}
                  placeholder="Enter a semantic concept or question to match..."
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                />

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span className="truncate max-w-[200px]">
                      {semanticMedia ? semanticMedia.name : 'Optional: Image/Audio Query'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,audio/*"
                      className="hidden"
                      onChange={(e) => setSemanticMedia(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {semanticMedia && (
                    <button
                      type="button"
                      onClick={() => setSemanticMedia(null)}
                      className="text-xs text-rose-500 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <textarea
                  rows={3}
                  value={semanticCorpus}
                  onChange={(e) => setSemanticCorpus(e.target.value)}
                  placeholder="Optional extra items to rank (one per line) alongside live Deep Connect posts..."
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] p-2.5 text-xs text-slate-900 dark:text-white"
                />

                {semanticError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{semanticError}</p>
                )}

                <button
                  type="button"
                  disabled={(!semanticQuery.trim() && !semanticMedia) || semanticLoading}
                  onClick={() => void handleSemanticSearch()}
                  className="w-full py-2.5 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {semanticLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  Rank Semantic Matches
                </button>

                {semanticResults.length > 0 && (
                  <div className="space-y-2 pt-2">
                    {semanticResults.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {item.title}
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#4338CA]">
                            {item.matchPercent}% match
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {item.snippet}
                        </p>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-[#4338CA]"
                            style={{ width: `${item.matchPercent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sort, Score & Decide (Decisions API: gemini-decision-1) */}
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <Scale className="w-4 h-4 text-[#4338CA]" />
                    Sort, Score & Decide (Decisions API)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Zero-token calibrated probabilities via <code className="font-mono">gemini-decision-1</code> for Yes/No gates, category routing, and rubric scoring.
                  </p>
                </div>

                <select
                  value={decisionMode}
                  onChange={(e) =>
                    setDecisionMode(e.target.value as 'bundle' | 'noul' | 'choice' | 'score')
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="bundle">Full Community Triage (Risk Gate + Category + Quality Rubric)</option>
                  <option value="noul">Binary Yes/No Probability (noul)</option>
                  <option value="choice">Multi-Class Router (choice)</option>
                  <option value="score">Ordered Rubric Scorer (score)</option>
                </select>

                {decisionMode !== 'bundle' && (
                  <input
                    type="text"
                    value={decisionInstruction}
                    onChange={(e) => setDecisionInstruction(e.target.value)}
                    placeholder="Question instruction (e.g., Does this message describe an urgent billing issue?)"
                    className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                )}

                <textarea
                  rows={4}
                  value={decisionInput}
                  onChange={(e) => setDecisionInput(e.target.value)}
                  placeholder="Paste any post, message, support ticket, or submission to evaluate..."
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] p-3 text-xs text-slate-900 dark:text-white"
                />

                {decisionError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{decisionError}</p>
                )}

                <button
                  type="button"
                  disabled={!decisionInput.trim() || decisionLoading}
                  onClick={() => void handleRunDecision()}
                  className="w-full py-2.5 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {decisionLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Scale className="w-4 h-4" />
                  )}
                  Evaluate with gemini-decision-1
                </button>

                {decisionAnswers && (
                  <div className="space-y-3 pt-2">
                    {Object.entries(decisionAnswers).map(([key, val]) => {
                      const ans = val as {
                        type?: string;
                        noul?: number;
                        choice?: string;
                        score?: number;
                        confidence?: number;
                        probabilities?: Record<string, number>;
                        legend?: Record<string, string>;
                      };
                      return (
                        <div
                          key={key}
                          className="rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
                              {key.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {ans.type} · conf {Math.round((ans.confidence ?? 0) * 100)}%
                            </span>
                          </div>

                          {ans.type === 'noul' && typeof ans.noul === 'number' && (
                            <div className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="text-slate-600 dark:text-slate-300">
                                  P(Yes)
                                </span>
                                <span className="font-mono font-bold text-[#4338CA]">
                                  {(ans.noul * 100).toFixed(1)}%
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                                <div
                                  className="h-full bg-[#4338CA]"
                                  style={{ width: `${Math.round(ans.noul * 100)}%` }}
                                />
                              </div>
                            </div>
                          )}

                          {ans.type === 'choice' && (
                            <div className="space-y-1.5">
                              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                Selected: {ans.choice}
                              </p>
                              {ans.probabilities &&
                                Object.entries(ans.probabilities)
                                  .sort(([, a], [, b]) => b - a)
                                  .map(([opt, prob]) => (
                                    <div key={opt} className="flex items-center justify-between text-[11px]">
                                      <span className="text-slate-600 dark:text-slate-300">{opt}</span>
                                      <span className="font-mono">{(prob * 100).toFixed(1)}%</span>
                                    </div>
                                  ))}
                            </div>
                          )}

                          {ans.type === 'score' && typeof ans.score === 'number' && (
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-[#4338CA]">
                                Expected Rubric Score: {ans.score.toFixed(2)} /{' '}
                                {Math.max(1, Object.keys(ans.legend ?? {}).length - 1)}
                              </p>
                              {ans.legend &&
                                Object.entries(ans.legend).map(([idx, label]) => (
                                  <div
                                    key={idx}
                                    className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 gap-2"
                                  >
                                    <span className="truncate">
                                      [{idx}] {label}
                                    </span>
                                    <span className="font-mono shrink-0">
                                      {((ans.probabilities?.[idx] ?? 0) * 100).toFixed(0)}%
                                    </span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() =>
                        void saveQuickArtifact(
                          'decision',
                          `Decision: ${decisionInput.slice(0, 50)}`,
                          JSON.stringify(decisionAnswers, null, 2),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <BookmarkCheck className="w-3.5 h-3.5" />
                      Save Evaluation to Cloud Library
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. MEDIA & EDITABLE SVG LAYERS STUDIO */}
          {section === 'media' && (
            <MediaAndLayersStudio onSavedArtifact={() => void loadLibrary()} />
          )}

          {/* 7. CLOUD FIRESTORE LIBRARY */}
          {section === 'library' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Cloud Firestore Saved AI Library
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Synced across sessions using Cloud Firestore with strict owner-only security rules.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadLibrary()}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Refresh
                </button>
              </div>

              {loadingArtifacts ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-[#4338CA]" />
                </div>
              ) : artifacts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No saved items yet. Save a Deep Research report, Music track, Decision score, or Layered SVG design while signed in with Google to see it synced here.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {artifacts.map((art) => (
                    <div
                      key={art.id}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-[10px] uppercase text-[#4338CA]">
                            {art.kind}
                          </span>
                          <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                            {art.title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteUserArtifactFromFirestore(art.id);
                            setArtifacts((prev) => prev.filter((a) => a.id !== art.id));
                          }}
                          className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          title="Delete saved item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-4 whitespace-pre-wrap">
                        {art.summary}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
