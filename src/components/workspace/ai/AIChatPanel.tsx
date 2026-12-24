import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Eraser,
  ExternalLink,
  History,
  Languages,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Route,
  Send,
  Settings2,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, getActiveBearerToken } from '../../../lib/api.ts';
import type { MapFocusPayload, MapPlaceItem, MapRouteItem } from '../../../types/maps.ts';

interface ChatSessionItem {
  id: number;
  title: string;
  model: string;
  languageMode: 'auto' | 'en' | 'te';
  updatedAt: string;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
  places?: MapPlaceItem[];
  route?: MapRouteItem | null;
  streaming?: boolean;
}

interface AIChatPanelProps {
  onOpenOnMap?: (payload: MapFocusPayload) => void;
}

const STARTER_PROMPTS = [
  {
    label: 'Find places in Hyderabad',
    text: 'Find top places to visit in Hyderabad with addresses and ratings.',
    lang: 'auto' as const,
  },
  {
    label: 'Hospitals near me',
    text: 'Show hospitals near my location.',
    lang: 'auto' as const,
  },
  {
    label: 'Nearby educational institutions',
    text: 'Find nearby educational institutions and universities.',
    lang: 'auto' as const,
  },
  {
    label: 'Directions in Hyderabad',
    text: 'Show driving directions from Charminar to HITEC City, Hyderabad.',
    lang: 'auto' as const,
  },
  {
    label: 'తెలుగులో రెస్టారెంట్లు',
    text: 'హైదరాబాద్‌లో మంచి రెస్టారెంట్లు చూపించు.',
    lang: 'te' as const,
  },
  {
    label: 'Explain in Telugu',
    text: 'డిజిటల్ కమ్యూనికేషన్‌లో ఎండ్-టు-ఎండ్ ఎన్‌క్రిప్షన్ ఎలా పనిచేస్తుంది? సరళంగా తెలుగులో వివరించు.',
    lang: 'te' as const,
  },
];

export const AIChatPanel: React.FC<AIChatPanelProps> = ({ onOpenOnMap }) => {
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);

  const [chatModel, setChatModel] = useState('gemini-4-hydrogen');
  const [languageMode, setLanguageMode] = useState<'auto' | 'en' | 'te'>('auto');
  const [enableMapsTools, setEnableMapsTools] = useState(true);
  const [systemInstruction, setSystemInstruction] = useState(
    'You are Deep Connect AI, a helpful assistant built by Deep Technologies.',
  );
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);

  const [userCoords, setUserCoords] = useState<{ latitude: number; longitude: number } | null>(
    null,
  );
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'ready' | 'denied'>('idle');
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);

  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const data = await apiFetch<{ sessions: ChatSessionItem[] }>('/api/ai/chat/sessions');
      setSessions(data.sessions ?? []);
    } catch {
      // Non-fatal on initial load
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadSessions]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, sending, liveStatus]);

  const handleSelectSession = async (session: ChatSessionItem) => {
    abortRef.current?.abort();
    setSending(false);
    setErrorText(null);
    setLastFailedMessage(null);
    setLiveStatus(null);
    setActiveSessionId(session.id);
    setChatModel(session.model || 'gemini-4-hydrogen');
    setLanguageMode(session.languageMode || 'auto');
    setShowHistoryDrawer(false);
    setLoadingMessages(true);
    try {
      const data = await apiFetch<{ messages: ChatTurn[] }>(
        `/api/ai/chat/sessions/${session.id}/messages`,
      );
      setTurns(data.messages ?? []);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to load conversation history.');
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setSending(false);
    setActiveSessionId(null);
    setTurns([]);
    setErrorText(null);
    setLastFailedMessage(null);
    setLiveStatus(null);
    setShowHistoryDrawer(false);
  };

  const handleClearChat = async () => {
    abortRef.current?.abort();
    setSending(false);
    setErrorText(null);
    setLastFailedMessage(null);
    setLiveStatus(null);
    if (activeSessionId) {
      try {
        await apiFetch(`/api/ai/chat/sessions/${activeSessionId}/messages`, {
          method: 'DELETE',
        });
        void loadSessions();
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : 'Unable to clear chat messages.');
        return;
      }
    }
    setTurns([]);
  };

  const handleDeleteSession = async (sessionId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiFetch(`/api/ai/chat/sessions/${sessionId}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
        setTurns([]);
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to delete chat session.');
    }
  };

  const requestGpsLocation = useCallback(async (): Promise<{
    latitude: number;
    longitude: number;
  } | null> => {
    if (!navigator.geolocation) {
      setGpsStatus('denied');
      setGpsMessage('Location services are not supported by this browser.');
      return null;
    }
    setGpsStatus('locating');
    setGpsMessage(null);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          };
          setUserCoords(coords);
          setGpsStatus('ready');
          setGpsMessage(null);
          resolve(coords);
        },
        (geoErr) => {
          setGpsStatus('denied');
          if (geoErr.code === geoErr.PERMISSION_DENIED) {
            setGpsMessage(
              'Location permission denied. Enable browser location or specify a city name (e.g., Hyderabad).',
            );
          } else {
            setGpsMessage(
              'Current location is currently unavailable. You can still search any city or address.',
            );
          }
          resolve(null);
        },
        { enableHighAccuracy: false, timeout: 6500, maximumAge: 120000 },
      );
    });
  }, []);

  const sendMessage = async (rawText: string, isRetry = false) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    setErrorText(null);
    setLastFailedMessage(null);
    setLiveStatus('Connecting to Deep Connect AI...');
    setSending(true);

    // If user asks for "near me" / "nearby" / "my location" and GPS isn't fetched yet, try silently
    let coordsToSend = userCoords;
    const mentionsNearby =
      /\b(near me|nearby|my location|around me|closest|nearest)\b|దగ్గరలో|నా దగ్గర/i.test(trimmed);
    if (enableMapsTools && mentionsNearby && !coordsToSend && gpsStatus === 'idle') {
      setLiveStatus('Checking location for nearby search...');
      coordsToSend = await requestGpsLocation();
    }

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `m-${Date.now() + 1}`;

    const historyBefore = isRetry
      ? turns.filter((t) => !t.streaming)
      : turns;

    if (!isRetry) {
      setInput('');
      setTurns((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', text: trimmed },
        { id: assistantMsgId, role: 'model', text: '', streaming: true },
      ]);
    } else {
      setTurns((prev) => [
        ...prev.filter((t) => !t.streaming),
        { id: assistantMsgId, role: 'model', text: '', streaming: true },
      ]);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = await getActiveBearerToken();
      if (!token) {
        throw new Error('Please sign in to chat with Deep Connect AI.');
      }

      const res = await fetch('/api/ai/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Firebase-Id-Token': token,
        },
        body: JSON.stringify({
          sessionId: activeSessionId,
          model: chatModel,
          languageMode,
          systemInstruction,
          enableMapsTools,
          userLocation: coordsToSend ?? undefined,
          message: trimmed,
          history: historyBefore.slice(-20).map((t) => ({ role: t.role, text: t.text })),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let errMsg = `AI service returned HTTP ${res.status}.`;
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) errMsg = data.error;
        } catch {
          // ignore
        }
        throw new Error(errMsg);
      }

      if (!res.body) {
        throw new Error('Streaming response body is unavailable in this browser.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamErrored = false;

      const processEventBlock = (block: string) => {
        const lines = block.split('\n');
        let eventName = 'message';
        const dataLines: string[] = [];
        for (const line of lines) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length === 0) return;
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
        } catch {
          return;
        }

        if (eventName === 'session') {
          const sid = Number(payload['sessionId']);
          if (Number.isInteger(sid) && sid > 0) {
            setActiveSessionId(sid);
          }
        } else if (eventName === 'status') {
          if (typeof payload['label'] === 'string') {
            setLiveStatus(payload['label']);
          }
        } else if (eventName === 'map_data') {
          const places = Array.isArray(payload['places'])
            ? (payload['places'] as MapPlaceItem[])
            : [];
          const route = (payload['route'] as MapRouteItem | null) ?? null;
          setTurns((prev) =>
            prev.map((t) =>
              t.id === assistantMsgId ? { ...t, places, route } : t,
            ),
          );
        } else if (eventName === 'delta') {
          const deltaText = typeof payload['text'] === 'string' ? payload['text'] : '';
          if (deltaText) {
            setLiveStatus(null);
            setTurns((prev) =>
              prev.map((t) =>
                t.id === assistantMsgId ? { ...t, text: t.text + deltaText } : t,
              ),
            );
          }
        } else if (eventName === 'done') {
          const finalPlaces = Array.isArray(payload['places'])
            ? (payload['places'] as MapPlaceItem[])
            : undefined;
          const finalRoute = (payload['route'] as MapRouteItem | null | undefined) ?? undefined;
          const finalModel =
            typeof payload['model'] === 'string' ? payload['model'] : chatModel;
          const dbMsgId =
            typeof payload['messageId'] === 'string' ? payload['messageId'] : assistantMsgId;
          setTurns((prev) =>
            prev.map((t) =>
              t.id === assistantMsgId
                ? {
                    ...t,
                    id: dbMsgId,
                    model: finalModel,
                    places: finalPlaces ?? t.places,
                    route: finalRoute ?? t.route,
                    streaming: false,
                  }
                : t,
            ),
          );
          setLiveStatus(null);
          void loadSessions();
        } else if (eventName === 'error') {
          streamErrored = true;
          const msg =
            typeof payload['message'] === 'string'
              ? payload['message']
              : 'Unable to complete AI response.';
          setErrorText(msg);
          setLastFailedMessage(trimmed);
          setLiveStatus(null);
          setTurns((prev) => prev.filter((t) => t.id !== assistantMsgId || t.text.trim().length > 0));
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          if (part.trim()) processEventBlock(part);
        }
      }
      if (buffer.trim()) {
        processEventBlock(buffer);
      }

      if (!streamErrored) {
        setTurns((prev) =>
          prev.map((t) => (t.id === assistantMsgId ? { ...t, streaming: false } : t)),
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setTurns((prev) => prev.filter((t) => t.id !== assistantMsgId || t.text.trim().length > 0));
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : 'Network error while contacting Deep Connect AI.';
        setErrorText(msg);
        setLastFailedMessage(trimmed);
        setTurns((prev) => prev.filter((t) => t.id !== assistantMsgId));
      }
    } finally {
      setSending(false);
      setLiveStatus(null);
      abortRef.current = null;
    }
  };

  return (
    <div className="flex h-[calc(100vh-220px)] min-h-[500px] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] overflow-hidden relative">
      {/* Desktop Saved Chat History Sidebar */}
      <aside className="hidden md:flex w-64 border-r border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#09090B] flex-col shrink-0">
        <div className="p-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#4338CA]" />
            Chat History
          </span>
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4338CA] hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            New
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingSessions && (
            <p className="text-[11px] text-slate-400 px-2 py-2 flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" />
              Loading conversations...
            </p>
          )}
          {!loadingSessions && sessions.length === 0 && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 px-2 py-4 text-center">
              Your saved AI conversations appear here automatically.
            </p>
          )}
          {sessions.map((s) => (
            <div
              key={s.id}
              onClick={() => void handleSelectSession(s)}
              className={`group flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                activeSessionId === s.id
                  ? 'bg-[#4338CA]/15 text-[#4338CA] dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/5'
              }`}
            >
              <span className="truncate flex-1">{s.title}</span>
              <button
                type="button"
                title="Delete conversation"
                onClick={(e) => void handleDeleteSession(s.id, e)}
                className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* Mobile History Overlay Drawer */}
      {showHistoryDrawer && (
        <div className="md:hidden absolute inset-0 z-30 flex">
          <div className="w-64 bg-white dark:bg-[#09090B] border-r border-slate-200 dark:border-white/10 flex flex-col shadow-xl">
            <div className="p-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Saved Conversations
              </span>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-2 border-b border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={handleNewChat}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#4338CA] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Chat
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => void handleSelectSession(s)}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs cursor-pointer ${
                    activeSessionId === s.id
                      ? 'bg-[#4338CA]/15 text-[#4338CA] dark:text-blue-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="truncate">{s.title}</span>
                  <button
                    type="button"
                    onClick={(e) => void handleDeleteSession(s.id, e)}
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          <div
            className="flex-1 bg-black/40"
            onClick={() => setShowHistoryDrawer(false)}
          />
        </div>
      )}

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Toolbar */}
        <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowHistoryDrawer(true)}
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              History
            </button>

            <select
              value={chatModel}
              onChange={(e) => setChatModel(e.target.value)}
              aria-label="Select AI Model"
              className="rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Recommended)</option>
              <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Fast)</option>
              <option value="gemini-4-neon">Gemini 4 Neon (Paid Key)</option>
              <option value="gemini-4-carbon">Gemini 4 Carbon (Paid Key)</option>
            </select>

            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-2 py-1 text-xs">
              <Languages className="w-3.5 h-3.5 text-[#4338CA]" />
              <select
                value={languageMode}
                onChange={(e) => setLanguageMode(e.target.value as 'auto' | 'en' | 'te')}
                aria-label="Response Language"
                className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                <option value="auto">Auto (EN / తెలుగు)</option>
                <option value="en">English</option>
                <option value="te">తెలుగు (Telugu)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setEnableMapsTools((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                enableMapsTools
                  ? 'bg-[#4338CA] text-white border-[#4338CA]'
                  : 'bg-white dark:bg-[#09090B] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-white/15'
              }`}
              title="Use live Google Maps Places & Routes when answering location questions"
            >
              <MapPin className="w-3.5 h-3.5" />
              Maps Live {enableMapsTools ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={() => void requestGpsLocation()}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                gpsStatus === 'ready'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] text-slate-600 dark:text-slate-300 hover:border-[#4338CA]'
              }`}
              title="Share your GPS coordinates for accurate nearby place recommendations"
            >
              {gpsStatus === 'locating' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Navigation className="w-3.5 h-3.5" />
              )}
              {gpsStatus === 'ready' ? 'GPS Active' : 'Use GPS'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSystemPrompt((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 hover:text-[#4338CA] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Persona</span>
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#4338CA] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Chat
            </button>
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearChat()}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-600 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {showSystemPrompt && (
          <div className="px-4 py-2 border-b border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#09090B]">
            <input
              type="text"
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              placeholder="Optional assistant persona or instructions..."
              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#18181D] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
            />
          </div>
        )}

        {gpsMessage && (
          <div className="px-4 py-2 border-b border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>{gpsMessage}</span>
            <button
              type="button"
              onClick={() => setGpsMessage(null)}
              className="text-amber-700 dark:text-amber-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loadingMessages && (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#4338CA]" />
              Loading saved conversation...
            </div>
          )}

          {!loadingMessages && turns.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto space-y-3 py-8">
              <div className="w-12 h-12 rounded-2xl bg-[#4338CA]/10 flex items-center justify-center">
                <Bot className="w-6 h-6 text-[#4338CA]" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Deep Connect AI Studio Assistant
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Ask anything in <strong>English</strong> or <strong>తెలుగు (Telugu)</strong>. Location queries automatically use live Google Maps Places &amp; Routes data so places, addresses, and distances are always verified.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full pt-2">
                {STARTER_PROMPTS.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setLanguageMode(sample.lang);
                      void sendMessage(sample.text);
                    }}
                    className="text-left rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#4338CA] bg-slate-50/70 dark:bg-[#18181D] p-3 transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {sample.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {sample.text}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${
                turn.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                  turn.role === 'user'
                    ? 'bg-[#4338CA] text-white'
                    : 'bg-slate-100 dark:bg-[#18181D] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/10'
                }`}
              >
                {turn.text ? (
                  <>
                    {turn.text}
                    {turn.streaming && (
                      <span className="inline-block w-1.5 h-3.5 ml-1 bg-[#4338CA] align-middle animate-pulse rounded-xs" />
                    )}
                  </>
                ) : (
                  turn.streaming && (
                    <span className="inline-flex items-center gap-2 text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4338CA]" />
                      {liveStatus || 'Generating response...'}
                    </span>
                  )
                )}

                {/* Verified Google Maps Route Card */}
                {turn.route && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-white/10">
                    <div className="rounded-xl bg-white dark:bg-[#09090B] border border-blue-200 dark:border-blue-500/30 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <Route className="w-3.5 h-3.5 text-[#4338CA]" />
                          {turn.route.originLabel} → {turn.route.destinationLabel}
                        </div>
                        <span className="text-[11px] font-semibold text-[#4338CA] dark:text-blue-300">
                          {turn.route.distanceText} · {turn.route.durationText}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onOpenOnMap && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenOnMap({
                                route: turn.route,
                                places: turn.places,
                                timestamp: Date.now(),
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4338CA] hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <MapPin className="w-3 h-3" />
                            View Route on 3D Map
                          </button>
                        )}
                        <a
                          href={turn.route.googleMapsDirectionsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#4338CA] dark:text-blue-300 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Open in Google Maps
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                {/* Verified Google Places Cards */}
                {turn.places && turn.places.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-white/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Verified Google Maps Places ({turn.places.length})
                      </p>
                      {onOpenOnMap && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenOnMap({
                              places: turn.places,
                              selectedPlaceId: turn.places?.[0]?.id,
                              timestamp: Date.now(),
                            })
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4338CA] dark:text-blue-300 hover:underline cursor-pointer"
                        >
                          <MapPin className="w-3 h-3" />
                          Show All on 3D Map
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {turn.places.map((place) => (
                        <div
                          key={place.id}
                          className="rounded-xl bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/15 p-2.5 space-y-1"
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <p className="text-[11px] font-bold text-slate-900 dark:text-white leading-snug">
                              {place.name}
                            </p>
                            {typeof place.rating === 'number' && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                                <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                                {place.rating.toFixed(1)}
                              </span>
                            )}
                          </div>
                          {place.address && (
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2">
                              {place.address}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px]">
                            {place.distanceKm !== null && place.distanceKm !== undefined && (
                              <span className="font-semibold text-slate-600 dark:text-slate-300">
                                {place.distanceKm} km away
                              </span>
                            )}
                            {place.openNow !== null && place.openNow !== undefined && (
                              <span
                                className={
                                  place.openNow
                                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                    : 'text-rose-600 dark:text-rose-400 font-semibold'
                                }
                              >
                                {place.openNow ? 'Open now' : 'Closed'}
                              </span>
                            )}
                            {onOpenOnMap && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenOnMap({
                                    places: turn.places,
                                    selectedPlaceId: place.id,
                                    timestamp: Date.now(),
                                  })
                                }
                                className="text-[#4338CA] dark:text-blue-300 font-semibold hover:underline cursor-pointer"
                              >
                                View on 3D Map
                              </button>
                            )}
                            {place.googleMapsUri && (
                              <a
                                href={place.googleMapsUri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-slate-500 hover:text-[#4338CA] underline"
                              >
                                Maps
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && liveStatus && (
            <div className="flex items-center gap-2 text-xs text-[#4338CA] dark:text-blue-300 font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {liveStatus}
            </div>
          )}

          {errorText && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorText}</span>
              </div>
              {lastFailedMessage && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedMessage, true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Input Composer */}
        <div className="p-3 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            placeholder={
              languageMode === 'te'
                ? 'తెలుగులో లేదా ఇంగ్లీష్‌లో అడగండి (ఉదా: హైదరాబాద్‌లో ఆసుపత్రులు)...'
                : 'Ask Deep Connect AI in English or Telugu, or search places & directions...'
            }
            className="flex-1 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#4338CA]"
          />
          {sending ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              disabled={!input.trim()}
              onClick={() => void sendMessage(input)}
              className="px-4 py-2.5 rounded-xl bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
