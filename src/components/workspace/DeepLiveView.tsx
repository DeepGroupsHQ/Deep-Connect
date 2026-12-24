import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Hand,
  Languages,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Plus,
  Radio,
  Subtitles,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { TRANSLATE_LANGUAGES } from '../../lib/i18n.ts';
import { startBrowserSpeechRecognition } from '../../lib/speech.ts';
import { useEcosystem } from '../../contexts/EcosystemContext.tsx';
import { UserAvatar } from '../BrandLogo.tsx';
import type {
  LiveCaptionLine,
  LiveRoomItem,
  LiveRoomParticipantItem,
  UserProfile,
} from '../../types/deepconnect.ts';

interface DeepLiveViewProps {
  currentUser: UserProfile;
  wsRef: React.MutableRefObject<WebSocket | null>;
  incomingCaptions: LiveCaptionLine[];
  roomRefreshTick: number;
  onClearCaptions: () => void;
  createActionIntent?: { kind: 'live' | 'event'; token: number } | null;
}

export const DeepLiveView: React.FC<DeepLiveViewProps> = ({
  currentUser,
  wsRef,
  incomingCaptions,
  roomRefreshTick,
  onClearCaptions,
  createActionIntent,
}) => {
  const { preferredTranslateLanguage, liveCaptionsEnabled } = useEcosystem();
  const [rooms, setRooms] = useState<LiveRoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'live' | 'scheduled'>('all');

  // Active room state
  const [activeRoom, setActiveRoom] = useState<LiveRoomItem | null>(null);
  const [participants, setParticipants] = useState<LiveRoomParticipantItem[]>([]);
  const [micMuted, setMicMuted] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [captionsActive, setCaptionsActive] = useState(liveCaptionsEnabled);
  const [captionLang, setCaptionLang] = useState(preferredTranslateLanguage || 'en');
  const [translatingCaptionId, setTranslatingCaptionId] = useState<string | null>(null);
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});
  const [handRaised, setHandRaised] = useState(false);

  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const stopSttRef = useRef<(() => void) | null>(null);

  // Create room modal
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [roomType, setRoomType] = useState<'audio' | 'video'>('audio');
  const [category, setCategory] = useState('Technology');
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!createActionIntent) return;
    setIsScheduled(createActionIntent.kind === 'event');
    setRoomType(createActionIntent.kind === 'event' ? 'video' : 'audio');
    setShowCreate(true);
  }, [createActionIntent?.token]);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ rooms: LiveRoomItem[] }>('/api/live/rooms');
      setRooms(res.rooms || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Deep Live rooms.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms, roomRefreshTick]);

  const stopMedia = useCallback(() => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    stopSttRef.current?.();
    stopSttRef.current = null;
    setCamOn(false);
    setScreenSharing(false);
  }, []);

  useEffect(() => {
    return () => {
      stopMedia();
    };
  }, [stopMedia]);

  const loadRoomDetail = useCallback(async (roomId: number) => {
    try {
      const res = await apiFetch<{
        room: LiveRoomItem;
        participants: LiveRoomParticipantItem[];
      }>(`/api/live/rooms/${roomId}`);
      setActiveRoom(res.room);
      setParticipants(res.participants || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to refresh room.');
    }
  }, []);

  useEffect(() => {
    if (activeRoom) {
      void loadRoomDetail(activeRoom.id);
    }
  }, [roomRefreshTick]);

  // Live Captions STT -> WS broadcast
  useEffect(() => {
    if (!activeRoom || !captionsActive) {
      stopSttRef.current?.();
      stopSttRef.current = null;
      return;
    }
    const stop = startBrowserSpeechRecognition({
      lang: captionLang,
      continuous: true,
      interimResults: false,
      onTranscript: (text, isFinal) => {
        if (!isFinal || !text.trim()) return;
        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'live:caption',
              roomId: activeRoom.id,
              captionText: text,
              language: captionLang,
            }),
          );
        }
      },
      onError: (msg) => setError(msg),
    });
    stopSttRef.current = stop;
    return () => {
      stop?.();
    };
  }, [activeRoom, captionsActive, captionLang, wsRef]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) return;
    setCreating(true);
    setError(null);
    try {
      const res = await apiFetch<{ room: LiveRoomItem }>('/api/live/rooms', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          roomType,
          category,
          captionsEnabled: true,
          scheduledAt: isScheduled && scheduledAt ? new Date(scheduledAt).toISOString() : null,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setScheduledAt('');
      setIsScheduled(false);
      await loadRooms();
      if (res.room.status === 'live') {
        await handleJoinRoom(res.room);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = async (room: LiveRoomItem) => {
    setError(null);
    try {
      const res = await apiFetch<{ participants: LiveRoomParticipantItem[] }>(
        `/api/live/rooms/${room.id}/join`,
        { method: 'POST' },
      );
      setActiveRoom(room);
      setParticipants(res.participants || []);
      onClearCaptions();

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'live:join-room', roomId: room.id }));
      }

      if (room.roomType === 'video' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          localStreamRef.current = stream;
          setCamOn(true);
          setMicMuted(false);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
        } catch {
          setCamOn(false);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join room.');
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    const roomId = activeRoom.id;
    stopMedia();
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'live:leave-room', roomId }));
    }
    try {
      await apiFetch(`/api/live/rooms/${roomId}/leave`, { method: 'POST' });
    } catch {
      // ignore
    }
    setActiveRoom(null);
    setParticipants([]);
    await loadRooms();
  };

  const handleEndRoom = async () => {
    if (!activeRoom) return;
    try {
      await apiFetch(`/api/live/rooms/${activeRoom.id}/state`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ended' }),
      });
      await handleLeaveRoom();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to end room.');
    }
  };

  const handleStartScheduled = async (room: LiveRoomItem) => {
    try {
      await apiFetch(`/api/live/rooms/${room.id}/state`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'live' }),
      });
      await loadRooms();
      await handleJoinRoom({ ...room, status: 'live' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start scheduled event.');
    }
  };

  const handleRsvp = async (roomId: number) => {
    try {
      await apiFetch(`/api/live/rooms/${roomId}/rsvp`, { method: 'POST' });
      await loadRooms();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update RSVP.');
    }
  };

  const handleToggleMic = async () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    if (activeRoom) {
      await apiFetch(`/api/live/rooms/${activeRoom.id}/participant`, {
        method: 'PATCH',
        body: JSON.stringify({ isMuted: next }),
      }).catch(() => undefined);
    }
  };

  const handleToggleCam = async () => {
    if (camOn) {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = false;
      });
      setCamOn(false);
      return;
    }
    try {
      if (!localStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        localStreamRef.current = stream;
      } else {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.enabled = true;
        });
      }
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setCamOn(true);
    } catch {
      setError('Camera permission was denied or no camera was detected.');
    }
  };

  const handleToggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenSharing(false);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = display;
      setScreenSharing(true);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = display;
      }
      display.getVideoTracks()[0].onended = () => {
        setScreenSharing(false);
        if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      };
    } catch {
      setError('Screen sharing was cancelled or is unsupported on this device.');
    }
  };

  const handleRaiseHand = async () => {
    if (!activeRoom) return;
    const next = !handRaised;
    setHandRaised(next);
    await apiFetch(`/api/live/rooms/${activeRoom.id}/participant`, {
      method: 'PATCH',
      body: JSON.stringify({ handRaised: next }),
    }).catch(() => undefined);
  };

  const handlePromote = async (targetUserId: number, role: 'speaker' | 'listener') => {
    if (!activeRoom) return;
    const res = await apiFetch<{ participants: LiveRoomParticipantItem[] }>(
      `/api/live/rooms/${activeRoom.id}/participant`,
      {
        method: 'PATCH',
        body: JSON.stringify({ targetUserId, role }),
      },
    );
    setParticipants(res.participants || []);
  };

  const handleTranslateCaption = async (line: LiveCaptionLine) => {
    setTranslatingCaptionId(line.id);
    try {
      const res = await apiFetch<{ translatedText: string }>('/api/ai/translate', {
        method: 'POST',
        body: JSON.stringify({
          text: line.text,
          targetLanguage: preferredTranslateLanguage || 'te',
        }),
      });
      setTranslatedMap((prev) => ({ ...prev, [line.id]: res.translatedText }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to translate caption.');
    } finally {
      setTranslatingCaptionId(null);
    }
  };

  const visibleRooms = rooms.filter((r) => {
    if (filter === 'live') return r.status === 'live';
    if (filter === 'scheduled') return r.status === 'scheduled';
    return r.status !== 'ended';
  });

  // ACTIVE LIVE STAGE VIEW
  if (activeRoom) {
    const isHost = activeRoom.hostId === currentUser.id;
    const speakers = participants.filter((p) => p.role === 'host' || p.role === 'speaker');
    const listeners = participants.filter((p) => p.role === 'listener');

    return (
      <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-red-600 dark:text-red-400">LIVE</span>
              <span>·</span>
              <span>{activeRoom.roomType === 'video' ? 'Video Meeting' : 'Audio Room'}</span>
              <span>·</span>
              <span>{activeRoom.category}</span>
              <span>·</span>
              <span className="tabular-nums">{participants.length} in room</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white mt-1">{activeRoom.title}</h1>
            {activeRoom.description && (
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">{activeRoom.description}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isHost && (
              <button
                type="button"
                onClick={() => void handleEndRoom()}
                className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-medium whitespace-nowrap"
              >
                End Room
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="min-h-[42px] px-4 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-slate-700 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap"
            >
              <PhoneOff className="w-4 h-4" />
              Leave
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-sm text-red-700 dark:text-red-300 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)}><X className="w-4 h-4" /></button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Stage & Video */}
          <div className="lg:col-span-2 space-y-5">
            {(activeRoom.roomType === 'video' || camOn || screenSharing) && (
              <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-[#09090B] overflow-hidden aspect-video relative flex items-center justify-center">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {!camOn && !screenSharing && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 gap-2">
                    <VideoOff className="w-8 h-8 text-slate-500" />
                    <span className="text-sm">Camera is off. Turn on Video or Screen Share below.</span>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Speakers ({speakers.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {speakers.map((p) => (
                  <div
                    key={p.userId}
                    className="rounded-xl border border-[#DFDDD5] dark:border-[#27272A] p-3 flex flex-col items-center text-center gap-2"
                  >
                    <UserAvatar name={p.displayName} avatarUrl={p.avatarUrl} size="md" />
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {p.displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {p.role === 'host' ? 'Host' : 'Speaker'} · {p.isMuted ? 'Muted' : 'Speaking'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {listeners.length > 0 && (
                <div className="pt-4 border-t border-[#DFDDD5]/70 dark:border-[#27272A] space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Audience ({listeners.length})
                  </h3>
                  <div className="divide-y divide-[#DFDDD5]/70 dark:divide-[#27272A]">
                    {listeners.map((p) => (
                      <div key={p.userId} className="py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar name={p.displayName} avatarUrl={p.avatarUrl} size="sm" />
                          <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                            {p.displayName}
                          </span>
                          {p.handRaised && (
                            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                              Hand raised
                            </span>
                          )}
                        </div>
                        {isHost && (
                          <button
                            type="button"
                            onClick={() => void handlePromote(p.userId, 'speaker')}
                            className="text-xs font-medium text-[#4338CA] hover:underline"
                          >
                            Invite to speak
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Room Control Bar */}
            <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleMic()}
                  className={`min-h-[44px] px-4 rounded-xl text-sm font-medium inline-flex items-center gap-2 ${
                    micMuted
                      ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900'
                      : 'bg-[#4338CA] text-white'
                  }`}
                >
                  {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {micMuted ? 'Unmute' : 'Mic On'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleCam()}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2"
                >
                  {camOn ? <Video className="w-4 h-4 text-[#4338CA]" /> : <VideoOff className="w-4 h-4" />}
                  {camOn ? 'Stop Video' : 'Camera'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleScreenShare()}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2"
                >
                  <MonitorUp className="w-4 h-4" />
                  {screenSharing ? 'Stop Share' : 'Share Screen'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleRaiseHand()}
                  className={`min-h-[44px] px-3.5 rounded-xl border text-sm font-medium inline-flex items-center gap-2 ${
                    handRaised
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                      : 'border-[#DFDDD5] dark:border-[#27272A] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Hand className="w-4 h-4" />
                  {handRaised ? 'Hand Raised' : 'Raise Hand'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCaptionsActive((v) => !v)}
                className={`min-h-[44px] px-3.5 rounded-xl text-sm font-medium inline-flex items-center gap-2 ${
                  captionsActive
                    ? 'bg-[#111115] dark:bg-cyan-600 text-white'
                    : 'border border-[#DFDDD5] dark:border-[#27272A] text-slate-700 dark:text-slate-200'
                }`}
              >
                <Subtitles className="w-4 h-4" />
                {captionsActive ? 'Captions On' : 'Captions Off'}
              </button>
            </div>
          </div>

          {/* Live Captions & Hybrid Translation Panel */}
          <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-4 flex flex-col h-[460px]">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#DFDDD5]/70 dark:border-[#27272A]">
              <div className="flex items-center gap-2">
                <Subtitles className="w-4 h-4 text-[#4338CA]" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Live Captions</h2>
              </div>
              <select
                value={captionLang}
                onChange={(e) => setCaptionLang(e.target.value)}
                aria-label="Spoken language"
                className="text-xs px-2 py-1 rounded-lg border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-slate-800 dark:text-slate-200"
              >
                {TRANSLATE_LANGUAGES.slice(0, 8).map((l) => (
                  <option key={l.code} value={l.code}>{l.label}</option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-3">
              {incomingCaptions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {captionsActive
                    ? 'Listening via browser speech recognition… Speak aloud to stream live captions to everyone in this room.'
                    : 'Turn on Live Captions below to stream real-time captions using zero-cost browser speech recognition.'}
                </p>
              ) : (
                incomingCaptions.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[#DFDDD5]/70 dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-800 dark:text-slate-200">{c.speakerName}</span>
                      <button
                        type="button"
                        disabled={translatingCaptionId === c.id}
                        onClick={() => void handleTranslateCaption(c)}
                        className="inline-flex items-center gap-1 text-[#4338CA] hover:underline"
                      >
                        <Languages className="w-3.5 h-3.5" />
                        {translatingCaptionId === c.id ? 'Translating…' : 'Translate'}
                      </button>
                    </div>
                    <p className="text-sm text-slate-900 dark:text-slate-100">{c.text}</p>
                    {translatedMap[c.id] && (
                      <p className="text-xs text-[#4338CA] dark:text-cyan-400 pt-1 border-t border-[#DFDDD5] dark:border-[#27272A]">
                        {translatedMap[c.id]}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // LOBBY & EVENT SCHEDULER VIEW
  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#DFDDD5] dark:border-[#27272A] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111115] dark:text-white tracking-tight flex items-center gap-2.5">
            <Radio className="w-6 h-6 text-[#4338CA]" />
            Deep Live
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Host live audio rooms, group video meetings with screen sharing, live captions, and scheduled community events.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Start or Schedule Room
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111115] border border-[#DFDDD5] dark:border-[#27272A] rounded-xl w-fit">
        {(
          [
            { id: 'all', label: 'All Rooms' },
            { id: 'live', label: 'Live Now' },
            { id: 'scheduled', label: 'Scheduled Events' },
          ] as const
        ).map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setFilter(tItem.id)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap ${
              filter === tItem.id
                ? 'bg-white dark:bg-[#18181D] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#111115] animate-pulse" />
          ))}
        </div>
      ) : visibleRooms.length === 0 ? (
        <div className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-10 text-center space-y-3">
          <Radio className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">No live rooms right now</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Launch an instant audio room, start a video meeting with screen sharing, or schedule an upcoming live event.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#4338CA] text-white text-sm font-medium"
          >
            Create First Live Room
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleRooms.map((room) => (
            <div
              key={room.id}
              className="rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className={room.status === 'live' ? 'font-semibold text-red-600 dark:text-red-400' : 'font-medium text-[#4338CA]'}>
                    {room.status === 'live' ? 'LIVE NOW' : 'SCHEDULED'}
                  </span>
                  <span>
                    {room.roomType === 'video' ? 'Video Meeting' : 'Audio Room'} · {room.category}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{room.title}</h3>
                {room.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2">{room.description}</p>
                )}
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 pt-1">
                  <span>Host: {room.host?.displayName || 'Member'}</span>
                  <span>·</span>
                  <span className="tabular-nums inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    {room.status === 'live' ? `${room.participantsCount} live` : `${room.rsvpCount} going`}
                  </span>
                </div>
                {room.scheduledAt && room.status === 'scheduled' && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-[#4338CA]" />
                    {new Date(room.scheduledAt).toLocaleString()}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                {room.status === 'live' ? (
                  <button
                    type="button"
                    onClick={() => void handleJoinRoom(room)}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-medium"
                  >
                    Join Live Room
                  </button>
                ) : room.hostId === currentUser.id ? (
                  <button
                    type="button"
                    onClick={() => void handleStartScheduled(room)}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-medium"
                  >
                    Go Live Now
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRsvp(room.id)}
                    className={`w-full min-h-[42px] px-4 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-1.5 ${
                      room.isRsvped
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'border border-[#DFDDD5] dark:border-[#27272A] text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {room.isRsvped && <Check className="w-4 h-4" />}
                    {room.isRsvped ? 'RSVP Confirmed' : 'Remind Me (RSVP)'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Schedule Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateRoom}
            className="w-full max-w-lg rounded-2xl border border-[#DFDDD5] dark:border-[#27272A] bg-white dark:bg-[#111115] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Create Deep Live Room</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1.5 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRoomType('audio')}
                className={`min-h-[44px] rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-2 ${
                  roomType === 'audio'
                    ? 'border-[#4338CA] bg-blue-50 dark:bg-blue-950/40 text-[#4338CA]'
                    : 'border-[#DFDDD5] dark:border-[#27272A] text-slate-700 dark:text-slate-300'
                }`}
              >
                <Mic className="w-4 h-4" />
                Audio Room
              </button>
              <button
                type="button"
                onClick={() => setRoomType('video')}
                className={`min-h-[44px] rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-2 ${
                  roomType === 'video'
                    ? 'border-[#4338CA] bg-blue-50 dark:bg-blue-950/40 text-[#4338CA]'
                    : 'border-[#DFDDD5] dark:border-[#27272A] text-slate-700 dark:text-slate-300'
                }`}
              >
                <Video className="w-4 h-4" />
                Video Meeting
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Room Title</label>
              <input
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Deep Tech Founders Townhall"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Topic / Agenda</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What will participants discuss?"
                className="w-full p-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
                >
                  {['Technology', 'Creators', 'Family', 'Business', 'Education', 'Music'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <label className="min-h-[42px] px-3 w-full rounded-xl border border-[#DFDDD5] dark:border-[#27272A] flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isScheduled}
                    onChange={(e) => setIsScheduled(e.target.checked)}
                  />
                  Schedule for later
                </label>
              </div>
            </div>
            {isScheduled && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Event Date & Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] bg-slate-50 dark:bg-[#18181D] text-sm text-slate-900 dark:text-white"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#DFDDD5] dark:border-[#27272A] text-sm text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[42px] px-5 rounded-xl bg-[#4338CA] text-white text-sm font-medium disabled:opacity-50"
              >
                {creating ? 'Creating…' : isScheduled ? 'Schedule Event' : 'Start Live Room'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
