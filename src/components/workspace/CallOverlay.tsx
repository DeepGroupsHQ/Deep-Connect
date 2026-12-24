import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Camera,
  CameraOff,
  Flag,
  Languages,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  PhoneOff,
  RefreshCw,
  ShieldCheck,
  Subtitles,
  Video,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ActiveCallSession, LiveCaptionLine } from '../../types/deepconnect.ts';
import { Avatar } from '../Avatar.tsx';
import { apiFetch } from '../../lib/api.ts';
import { isSpeechRecognitionSupported, startBrowserSpeechRecognition } from '../../lib/speech.ts';
import { useEcosystem } from '../../contexts/EcosystemContext.tsx';

interface CallOverlayProps {
  session: ActiveCallSession;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micMuted: boolean;
  cameraOff: boolean;
  screenSharing?: boolean;
  callError: string | null;
  connectionState?: string;
  hasTurnRelay?: boolean;
  incomingCaptions?: LiveCaptionLine[];
  currentUserName?: string;
  onEmitCaption?: (text: string, lang: string) => void;
  onAccept: () => void;
  onDecline: () => void;
  onEnd: () => void;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onSwitchCamera?: () => void;
  onToggleScreenShare?: () => void;
  onBlockAndReportCaller?: () => Promise<void> | void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  session,
  localStream,
  remoteStream,
  micMuted,
  cameraOff,
  screenSharing = false,
  callError,
  connectionState = 'new',
  hasTurnRelay = false,
  incomingCaptions = [],
  currentUserName = 'You',
  onEmitCaption,
  onAccept,
  onDecline,
  onEnd,
  onToggleMic,
  onToggleCamera,
  onSwitchCamera,
  onToggleScreenShare,
  onBlockAndReportCaller,
}) => {
  const { liveCaptionsEnabled, preferredTranslateLanguage, uiLanguage } = useEcosystem();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const sttStopRef = useRef<(() => void) | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(liveCaptionsEnabled);
  const [localCaptions, setLocalCaptions] = useState<LiveCaptionLine[]>([]);
  const [translatedMap, setTranslatedMap] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [confirmBlockCaller, setConfirmBlockCaller] = useState(false);
  const [blockingCaller, setBlockingCaller] = useState(false);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.muted = speakerMuted;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.muted = speakerMuted;
    }
  }, [remoteStream, speakerMuted]);

  useEffect(() => {
    if (session.status !== 'active') {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [session.status]);

  // Browser Web Speech API live captions when enabled & call active
  useEffect(() => {
    if (!captionsOn || session.status !== 'active' || micMuted || !isSpeechRecognitionSupported()) {
      sttStopRef.current?.();
      sttStopRef.current = null;
      return;
    }
    const stop = startBrowserSpeechRecognition({
      lang: uiLanguage,
      continuous: true,
      interimResults: false,
      onTranscript: (text, isFinal) => {
        if (!isFinal || !text.trim()) return;
        const line: LiveCaptionLine = {
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: 0,
          speakerName: currentUserName,
          text: text.trim(),
          language: uiLanguage,
          timestamp: new Date().toISOString(),
        };
        setLocalCaptions((prev) => [...prev.slice(-15), line]);
        onEmitCaption?.(text.trim(), uiLanguage);
      },
      onError: () => {
        // non-blocking
      },
    });
    sttStopRef.current = stop;
    return () => {
      stop?.();
      sttStopRef.current = null;
    };
  }, [captionsOn, session.status, micMuted, uiLanguage, currentUserName, onEmitCaption]);

  const mergedCaptions = [...localCaptions, ...incomingCaptions]
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .slice(-3);

  const handleTranslateCaption = async (line: LiveCaptionLine) => {
    setTranslatingId(line.id);
    try {
      const res = await apiFetch<{ translatedText: string }>('/api/ai/translate', {
        method: 'POST',
        body: JSON.stringify({
          text: line.text,
          targetLanguage: preferredTranslateLanguage || 'te',
        }),
      });
      setTranslatedMap((prev) => ({ ...prev, [line.id]: res.translatedText }));
    } catch {
      // ignore
    } finally {
      setTranslatingId(null);
    }
  };

  const formattedTime = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(
    elapsedSec % 60,
  ).padStart(2, '0')}`;

  const isVideo = session.callType === 'video' || session.callType === 'group';

  return (
    <div className="fixed inset-0 z-50 bg-[#09090B]/95 backdrop-blur-md flex items-center justify-center p-4">
      <div className="relative w-full max-w-3xl rounded-2xl overflow-hidden border border-white/15 bg-gradient-to-b from-[#111115] to-[#09090B] text-white shadow-2xl flex flex-col min-h-[460px]">
        {/* Header */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-lg bg-[#4338CA]/20 text-blue-300">
              {isVideo ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
            </span>
            <div>
              <p className="font-display text-sm font-bold">
                {session.callType === 'group'
                  ? 'Deep Connect Group Call'
                  : isVideo
                    ? 'Deep Connect Video Call'
                    : 'Deep Connect Voice Call'}
              </p>
              <p className="text-xs text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                WebRTC DTLS-SRTP Encrypted ·{' '}
                {session.status === 'active'
                  ? formattedTime
                  : session.direction === 'incoming'
                    ? 'Incoming call...'
                    : 'Ringing...'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Live ICE / Network Status Badge */}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                connectionState === 'connected'
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : connectionState === 'failed' || connectionState === 'disconnected'
                    ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                    : 'bg-blue-500/20 border-blue-400/40 text-blue-200'
              }`}
              title={hasTurnRelay ? 'STUN + TURN relay configured' : 'STUN peer-to-peer mode'}
            >
              {connectionState === 'failed' || connectionState === 'disconnected' ? (
                <WifiOff className="w-3 h-3" />
              ) : (
                <Wifi className="w-3 h-3" />
              )}
              {connectionState === 'connected'
                ? hasTurnRelay
                  ? 'Connected · TURN'
                  : 'Connected · P2P'
                : connectionState === 'failed'
                  ? 'Network Failed'
                  : connectionState === 'disconnected'
                    ? 'Reconnecting...'
                    : 'Connecting'}
            </span>
            {captionsOn && (
              <span className="px-2.5 py-1 rounded-md bg-blue-500/20 border border-blue-400/40 text-blue-200 text-[11px] font-semibold">
                CC Live
              </span>
            )}
            {screenSharing && (
              <span className="px-2.5 py-1 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-semibold">
                Sharing Screen
              </span>
            )}
            {onBlockAndReportCaller && session.peerUserId > 0 && (
              <button
                type="button"
                onClick={() => setConfirmBlockCaller((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[11px] font-semibold cursor-pointer"
                title="Block and report this caller"
              >
                <Flag className="w-3 h-3" />
                Report / Block
              </button>
            )}
          </div>
        </div>

        {/* Inline Block & Report Confirmation Banner */}
        {confirmBlockCaller && onBlockAndReportCaller && (
          <div className="px-6 py-3 bg-rose-950/80 border-b border-rose-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
            <p className="text-rose-100">
              End this call, block <strong>{session.peerDisplayName}</strong>, and submit a safety report?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmBlockCaller(false)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={blockingCaller}
                onClick={async () => {
                  setBlockingCaller(true);
                  try {
                    await onBlockAndReportCaller();
                  } finally {
                    setBlockingCaller(false);
                    setConfirmBlockCaller(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                {blockingCaller ? 'Blocking...' : 'Confirm Block & Report'}
              </button>
            </div>
          </div>
        )}

        {/* Media Stage */}
        <div className="flex-1 relative flex items-center justify-center p-6 min-h-[300px]">
          <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

          {isVideo && remoteStream ? (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-[360px] object-cover rounded-xl bg-black border border-white/10"
            />
          ) : (
            <div className="text-center space-y-4">
              <Avatar
                name={session.peerDisplayName}
                avatarUrl={session.peerAvatarUrl}
                size="xl"
                ring="unseen"
                className="mx-auto"
              />
              <div>
                <h2 className="font-display text-2xl font-bold">
                  {session.peerDisplayName}
                </h2>
                <p className="text-sm text-slate-400">@{session.peerUsername}</p>
              </div>
              <p className="text-xs font-medium text-blue-300">
                {session.status === 'active'
                  ? `Connected · ${formattedTime}`
                  : session.direction === 'incoming'
                    ? `Incoming ${session.callType} call`
                    : 'Calling peer via WebRTC...'}
              </p>
            </div>
          )}

          {/* Local PiP Video */}
          {isVideo && localStream && !cameraOff && (
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="absolute bottom-4 right-4 w-36 sm:w-44 aspect-video rounded-xl object-cover bg-black border-2 border-white/25 shadow-lg"
            />
          )}

          {/* Live Captions Overlay Strip */}
          {captionsOn && (
            <div className="absolute bottom-3 left-4 right-4 sm:right-52 rounded-xl bg-black/75 border border-white/15 px-3.5 py-2.5 space-y-1.5 text-xs">
              {mergedCaptions.length === 0 ? (
                <p className="text-slate-300 text-[11px]">
                  Live Captions active — speak clearly to generate real-time transcripts.
                </p>
              ) : (
                mergedCaptions.map((line) => (
                  <div key={line.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-cyan-300">{line.speakerName}: </span>
                      <span className="text-white">{line.text}</span>
                      {translatedMap[line.id] && (
                        <p className="text-blue-200 text-[11px] mt-0.5">
                          ↳ {translatedMap[line.id]}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={translatingId === line.id}
                      onClick={() => void handleTranslateCaption(line)}
                      className="shrink-0 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Languages className="w-3 h-3" />
                      {translatingId === line.id ? '...' : preferredTranslateLanguage.toUpperCase()}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {callError && (
            <div className="absolute top-4 left-4 right-4 px-4 py-2.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs text-center">
              {callError}
            </div>
          )}
        </div>

        {/* Controls Footer */}
        <div className="px-6 py-5 border-t border-white/10 bg-black/30 flex flex-wrap items-center justify-center gap-3">
          {session.direction === 'incoming' && session.status === 'ringing' ? (
            <>
              <button
                type="button"
                onClick={onDecline}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                Decline
              </button>
              <button
                type="button"
                onClick={onAccept}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                Accept
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleMic}
                className={`p-3.5 rounded-full transition-colors cursor-pointer ${
                  micMuted
                    ? 'bg-rose-600/90 text-white'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                title={micMuted ? 'Unmute Microphone' : 'Mute Microphone'}
              >
                {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={() => setSpeakerMuted((v) => !v)}
                className={`p-3.5 rounded-full transition-colors cursor-pointer ${
                  speakerMuted
                    ? 'bg-amber-600/90 text-white'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                title={speakerMuted ? 'Unmute Speaker' : 'Mute Speaker'}
              >
                {speakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              {isVideo && (
                <>
                  <button
                    type="button"
                    onClick={onToggleCamera}
                    className={`p-3.5 rounded-full transition-colors cursor-pointer ${
                      cameraOff
                        ? 'bg-rose-600/90 text-white'
                        : 'bg-white/15 hover:bg-white/25 text-white'
                    }`}
                    title={cameraOff ? 'Turn Camera On' : 'Turn Camera Off'}
                  >
                    {cameraOff ? (
                      <CameraOff className="w-5 h-5" />
                    ) : (
                      <Camera className="w-5 h-5" />
                    )}
                  </button>

                  {onSwitchCamera && (
                    <button
                      type="button"
                      onClick={onSwitchCamera}
                      className="p-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
                      title="Switch Camera"
                    >
                      <RefreshCw className="w-5 h-5" />
                    </button>
                  )}

                  {onToggleScreenShare && (
                    <button
                      type="button"
                      onClick={onToggleScreenShare}
                      className={`p-3.5 rounded-full transition-colors cursor-pointer ${
                        screenSharing
                          ? 'bg-cyan-600 text-white'
                          : 'bg-white/15 hover:bg-white/25 text-white'
                      }`}
                      title={screenSharing ? 'Stop Screen Share' : 'Share Screen'}
                    >
                      {screenSharing ? (
                        <MonitorOff className="w-5 h-5" />
                      ) : (
                        <Monitor className="w-5 h-5" />
                      )}
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setCaptionsOn((v) => !v)}
                className={`p-3.5 rounded-full transition-colors cursor-pointer ${
                  captionsOn
                    ? 'bg-[#4338CA] text-white'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                title={captionsOn ? 'Turn Off Live Captions' : 'Turn On Live Captions'}
              >
                <Subtitles className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onEnd}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                End Call
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
