import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Camera,
  RotateCcw,
  Send,
  Square,
  Subtitles,
  SwitchCamera,
  Timer,
  Video,
  X,
} from 'lucide-react';

export interface VideoReplyPayload {
  file: File;
  audioFile?: File;
  autoSubtitles?: boolean;
  kind: 'video_reply' | 'video_reaction';
  reactionEmoji: string;
  caption: string;
  durationSec: number;
}

interface VideoReplyModalProps {
  title?: string;
  contextLabel?: string;
  contextPreview?: string;
  defaultKind?: 'video_reply' | 'video_reaction';
  onRecorded?: (payload: VideoReplyPayload) => void;
  onSend: (payload: VideoReplyPayload) => void | Promise<void>;
  onStage?: (payload: VideoReplyPayload) => void;
  onClose: () => void;
}

const REACTION_STAMPS = ['❤️', '🔥', '😂', '👏', '😮', '👍', '🎉', '🙌'];
const DURATION_OPTIONS = [15, 30, 60] as const;

export const VideoReplyModal: React.FC<VideoReplyModalProps> = ({
  title = 'Video Reply',
  contextLabel,
  contextPreview,
  defaultKind = 'video_reply',
  onRecorded,
  onSend,
  onStage,
  onClose,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [kind, setKind] = useState<'video_reply' | 'video_reaction'>(defaultKind);
  const [reactionEmoji, setReactionEmoji] = useState('🔥');
  const [maxSeconds, setMaxSeconds] = useState<number>(defaultKind === 'video_reaction' ? 15 : 30);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(true);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [useCountdown, setUseCountdown] = useState(true);
  const [autoSubtitles, setAutoSubtitles] = useState(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [caption, setCaption] = useState('');

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedFile, setRecordedFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const secondsRef = useRef(0);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopCountdown = () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  };

  const stopStream = useCallback(() => {
    stopTimer();
    stopCountdown();
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (audioRecorderRef.current && audioRecorderRef.current.state === 'recording') {
      try {
        audioRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'user' | 'environment') => {
      stopStream();
      setError(null);
      setCameraNotice(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError('Camera and microphone recording are not supported in this browser.');
          return;
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: mode }, width: { ideal: 640 }, height: { ideal: 640 } },
            audio: true,
          });
        } catch {
          // Graceful fallback if requested lens isn't available on this device
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true,
          });
          setCameraNotice('Using default camera (requested lens unavailable).');
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }

        if (navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          setHasMultipleCameras(videoInputs.length > 1);
        }
      } catch {
        setError('Allow camera & microphone access to record a video reply or reaction.');
      }
    },
    [stopStream],
  );

  useEffect(() => {
    if (!recordedUrl) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [facingMode, recordedUrl, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  const handleSwitchCamera = (targetMode?: 'user' | 'environment') => {
    if (recording || countdown !== null) return;
    const next = targetMode || (facingMode === 'user' ? 'environment' : 'user');
    if (next === facingMode) return;
    if (!hasMultipleCameras) {
      setCameraNotice('Only one camera detected on this device.');
    }
    setFacingMode(next);
  };

  const beginCapture = () => {
    if (!streamRef.current || recording) return;
    stopCountdown();
    chunksRef.current = [];
    audioChunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
      ? 'video/webm;codecs=vp8,opus'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : MediaRecorder.isTypeSupported('video/mp4')
          ? 'video/mp4'
          : '';
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(streamRef.current, { mimeType })
        : new MediaRecorder(streamRef.current);
    } catch {
      setError('Unable to start video recorder on this device.');
      return;
    }

    // Parallel lightweight audio-only recorder for fast Gemini 3.5 Transcribe subtitles
    const audioTracks = streamRef.current.getAudioTracks();
    let audioRecorder: MediaRecorder | null = null;
    if (audioTracks.length > 0 && typeof MediaRecorder !== 'undefined') {
      try {
        const audioOnlyStream = new MediaStream(audioTracks);
        const audioMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : MediaRecorder.isTypeSupported('audio/mp4')
              ? 'audio/mp4'
              : '';
        audioRecorder = audioMime
          ? new MediaRecorder(audioOnlyStream, { mimeType: audioMime })
          : new MediaRecorder(audioOnlyStream);
        audioRecorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        audioRecorder.start(250);
      } catch {
        audioRecorder = null;
      }
    }
    audioRecorderRef.current = audioRecorder;

    const chosenMime = (recorder.mimeType || mimeType || 'video/webm').split(';')[0];
    const ext = chosenMime.includes('mp4') ? 'mp4' : 'webm';
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      stopTimer();
      const finishWithAudio = (audioFile?: File) => {
        const blob = new Blob(chunksRef.current, { type: chosenMime });
        if (blob.size === 0) {
          setRecording(false);
          return;
        }
        const prefix = kind === 'video_reaction' ? 'video-reaction' : 'video-reply';
        const file = new File([blob], `${prefix}-${Date.now()}.${ext}`, { type: chosenMime });
        const recordedDuration = Math.max(1, secondsRef.current);
        setRecording(false);

        if (onRecorded) {
          stopStream();
          onRecorded({
            file,
            audioFile,
            autoSubtitles,
            kind,
            reactionEmoji: kind === 'video_reaction' ? reactionEmoji : '',
            caption: caption.trim().slice(0, 160),
            durationSec: recordedDuration,
          });
          return;
        }

        setRecordedFile(file);
        setRecordedUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      };

      const activeAudioRec = audioRecorderRef.current;
      if (activeAudioRec && activeAudioRec.state === 'recording') {
        activeAudioRec.onstop = () => {
          const cleanAudioMime = (activeAudioRec.mimeType || 'audio/webm').split(';')[0];
          const audioBlob = new Blob(audioChunksRef.current, { type: cleanAudioMime });
          const aExt = cleanAudioMime.includes('mp4') ? 'm4a' : 'webm';
          const aFile =
            audioBlob.size > 0
              ? new File([audioBlob], `reply-audio-${Date.now()}.${aExt}`, { type: cleanAudioMime })
              : undefined;
          finishWithAudio(aFile);
        };
        try {
          activeAudioRec.stop();
          return;
        } catch {
          // fall through
        }
      }
      finishWithAudio(undefined);
    };

    recorderRef.current = recorder;
    recorder.start(250);
    secondsRef.current = 0;
    setSeconds(0);
    setRecording(true);

    timerRef.current = window.setInterval(() => {
      secondsRef.current += 1;
      const next = secondsRef.current;
      if (next >= maxSeconds) {
        setSeconds(maxSeconds);
        stopTimer();
        if (recorder.state === 'recording') recorder.stop();
        return;
      }
      setSeconds(next);
    }, 1000);
  };

  const handleStartWithCountdown = () => {
    if (!streamRef.current || recording || countdown !== null) return;
    if (!useCountdown) {
      beginCapture();
      return;
    }
    let remaining = 3;
    setCountdown(remaining);
    countdownTimerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        stopCountdown();
        beginCapture();
      } else {
        setCountdown(remaining);
      }
    }, 900);
  };

  const stopRecording = () => {
    stopTimer();
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const handleRetake = () => {
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedUrl(null);
    setRecordedFile(null);
    setSeconds(0);
    secondsRef.current = 0;
  };

  const handleSend = async () => {
    if (!recordedFile || sending) return;
    setSending(true);
    try {
      stopStream();
      await onSend({
        file: recordedFile,
        kind,
        reactionEmoji: kind === 'video_reaction' ? reactionEmoji : '',
        caption: caption.trim().slice(0, 160),
        durationSec: Math.max(1, seconds),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send video reply.');
      setSending(false);
    }
  };

  const progressRatio = maxSeconds > 0 ? Math.min(1, seconds / maxSeconds) : 0;
  const remainingSec = Math.max(0, maxSeconds - seconds);
  const isFinalFive = recording && remainingSec <= 5;
  const ringRadius = 114;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget && !sending) {
            stopStream();
            onClose();
          }
        }}
      >
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="bg-white dark:bg-[#111115] rounded-2xl border border-slate-200 dark:border-white/15 max-w-sm w-full overflow-hidden shadow-2xl"
        >
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#0866FF] to-[#6428E8] text-white flex items-center justify-center shrink-0">
                <Video className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#111115] dark:text-white truncate">
                  {kind === 'video_reaction' ? 'Video Reaction' : title}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {contextLabel || `Record up to ${maxSeconds}s with audio`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              aria-label="Close recorder"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 flex flex-col items-center gap-3.5">
            {contextPreview && (
              <div className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border-l-2 border-[#0866FF] text-[11px] text-slate-600 dark:text-slate-300 truncate">
                {contextPreview}
              </div>
            )}

            {/* Mode Toggle: Video Reply vs Video Reaction */}
            <div className="w-full grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-white/5 gap-1">
              <button
                type="button"
                disabled={recording || countdown !== null || Boolean(recordedFile)}
                onClick={() => setKind('video_reply')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                  kind === 'video_reply'
                    ? 'bg-white dark:bg-[#1E1E24] text-[#0866FF] dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Video Reply
              </button>
              <button
                type="button"
                disabled={recording || countdown !== null || Boolean(recordedFile)}
                onClick={() => {
                  setKind('video_reaction');
                  if (maxSeconds > 30) setMaxSeconds(15);
                }}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                  kind === 'video_reaction'
                    ? 'bg-white dark:bg-[#1E1E24] text-[#6428E8] dark:text-purple-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Video Reaction
              </button>
            </div>

            {/* Circular Preview with Animated Countdown Ring */}
            <div className="relative w-[244px] h-[244px] flex items-center justify-center">
              <svg
                className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                viewBox="0 0 244 244"
              >
                <circle
                  cx="122"
                  cy="122"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="5"
                  className="text-slate-200 dark:text-white/10"
                />
                <circle
                  cx="122"
                  cy="122"
                  r={ringRadius}
                  fill="none"
                  stroke={
                    isFinalFive
                      ? '#F59E0B'
                      : recording
                        ? '#F43F5E'
                        : countdown !== null
                          ? '#0866FF'
                          : kind === 'video_reaction'
                            ? '#6428E8'
                            : '#0866FF'
                  }
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-linear"
                />
              </svg>

              <div className="relative w-[212px] h-[212px] rounded-full overflow-hidden bg-slate-950 flex items-center justify-center shadow-xl">
                {recordedUrl ? (
                  <video
                    src={recordedUrl}
                    controls
                    playsInline
                    autoPlay
                    loop
                    className="w-full h-full object-cover"
                  />
                ) : error ? (
                  <div className="p-5 text-center space-y-2">
                    <Camera className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-[11px] text-slate-300 leading-relaxed">{error}</p>
                  </div>
                ) : (
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${
                      facingMode === 'user' ? 'scale-x-[-1]' : ''
                    }`}
                  />
                )}

                {/* 3-2-1 Live Pre-Recording Countdown Overlay */}
                <AnimatePresence mode="wait">
                  {countdown !== null && (
                    <motion.div
                      key={countdown}
                      initial={prefersReducedMotion ? false : { scale: 1.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={prefersReducedMotion ? undefined : { scale: 0.65, opacity: 0 }}
                      transition={{ duration: 0.35 }}
                      className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2"
                    >
                      <span className="font-display text-6xl font-black text-white drop-shadow-lg tabular-nums">
                        {countdown}
                      </span>
                      <button
                        type="button"
                        onClick={beginCapture}
                        className="px-2.5 py-0.5 rounded-full bg-white/20 hover:bg-white/30 text-[10px] font-semibold text-white cursor-pointer"
                      >
                        Start now
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Live REC + Remaining Countdown Badge */}
                {recording && (
                  <span
                    className={`absolute top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-white text-[10px] font-bold tracking-wider uppercase shadow tabular-nums ${
                      isFinalFive ? 'bg-amber-500 animate-pulse' : 'bg-rose-600/95'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    REC · {remainingSec}s left
                  </span>
                )}

                {/* Active Lens Tag */}
                {!recordedUrl && !error && !recording && countdown === null && (
                  <span className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-[10px] font-semibold text-white border border-white/15">
                    {facingMode === 'user' ? 'Front camera' : 'Back camera'}
                  </span>
                )}
              </div>

              {/* Reaction Emoji Stamp Overlay */}
              {kind === 'video_reaction' && (
                <motion.span
                  key={reactionEmoji}
                  initial={prefersReducedMotion ? false : { scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="absolute bottom-3 right-4 w-11 h-11 rounded-full bg-white dark:bg-[#1E1E24] border-2 border-[#6428E8]/50 shadow-lg flex items-center justify-center text-xl pointer-events-none"
                >
                  {reactionEmoji}
                </motion.span>
              )}

              {/* Quick Flip Camera Button */}
              {!recordedUrl && !error && !recording && countdown === null && (
                <button
                  type="button"
                  onClick={() => handleSwitchCamera()}
                  title="Switch front / back camera"
                  aria-label="Switch camera"
                  className="absolute top-3 right-4 w-8 h-8 rounded-full bg-slate-900/80 text-white border border-white/25 flex items-center justify-center hover:bg-slate-800 cursor-pointer shadow"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}
            </div>

            {cameraNotice && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 text-center">
                {cameraNotice}
              </p>
            )}

            {/* Front / Back Camera Selector + Countdown Toggle */}
            {!recordedUrl && !error && !recording && countdown === null && (
              <div className="w-full flex items-center justify-between gap-2 text-[11px]">
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/15 p-0.5 bg-slate-50 dark:bg-white/5">
                  <button
                    type="button"
                    onClick={() => handleSwitchCamera('user')}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                      facingMode === 'user'
                        ? 'bg-white dark:bg-[#1E1E24] text-[#0866FF] shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Front
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchCamera('environment')}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                      facingMode === 'environment'
                        ? 'bg-white dark:bg-[#1E1E24] text-[#0866FF] shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Back
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAutoSubtitles((v) => !v)}
                    title="Auto-generate & burn subtitles using Gemini speech transcription"
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                      autoSubtitles
                        ? 'bg-[#6428E8]/10 border-[#6428E8]/35 text-[#6428E8] dark:text-purple-300'
                        : 'border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Subtitles className="w-3.5 h-3.5" />
                    CC: {autoSubtitles ? 'On' : 'Off'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setUseCountdown((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                      useCountdown
                        ? 'bg-[#0866FF]/10 border-[#0866FF]/35 text-[#0866FF] dark:text-blue-300'
                        : 'border-slate-200 dark:border-white/15 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Timer className="w-3.5 h-3.5" />
                    3s: {useCountdown ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            )}

            {/* Timer + Max Duration Pills */}
            <div className="flex items-center gap-3">
              <span
                className={`font-mono text-xs font-bold tabular-nums ${
                  isFinalFive ? 'text-amber-500' : 'text-[#111115] dark:text-white'
                }`}
              >
                0:{String(seconds).padStart(2, '0')} / {Math.floor(maxSeconds / 60)}:
                {String(maxSeconds % 60).padStart(2, '0')}
                {recording && (
                  <span className="ml-1.5 text-[10px] font-semibold opacity-75">
                    ({remainingSec}s left)
                  </span>
                )}
              </span>
              {!recording && countdown === null && !recordedFile && (
                <div className="flex items-center gap-1">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setMaxSeconds(opt)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer transition-colors ${
                        maxSeconds === opt
                          ? 'bg-[#0866FF] text-white border-[#0866FF]'
                          : 'border-slate-300 dark:border-white/15 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt}s
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Reaction Emoji Selector */}
            {kind === 'video_reaction' && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {REACTION_STAMPS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setReactionEmoji(em)}
                    className={`w-8 h-8 rounded-full text-base flex items-center justify-center border transition-all cursor-pointer ${
                      reactionEmoji === em
                        ? 'bg-[#6428E8]/15 border-[#6428E8] scale-110'
                        : 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 hover:scale-105'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Fallback inline caption when used without external preview modal */}
            {recordedFile && !onRecorded && (
              <input
                type="text"
                maxLength={160}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={
                  kind === 'video_reaction'
                    ? 'Add a quick reaction note (optional)...'
                    : 'Add a caption (optional)...'
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-[#111115] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0866FF]"
              />
            )}

            {/* Actions */}
            <div className="flex items-center gap-2.5 w-full justify-center pt-1">
              {recordedFile ? (
                <>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={handleRetake}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retake
                  </button>
                  {onStage && (
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        if (!recordedFile) return;
                        onStage({
                          file: recordedFile,
                          kind,
                          reactionEmoji,
                          caption: caption.trim(),
                          durationSec: Math.max(1, seconds),
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0866FF]/40 bg-[#0866FF]/10 text-[#0866FF] dark:text-blue-300 text-xs font-semibold hover:bg-[#0866FF]/20 cursor-pointer disabled:opacity-50"
                    >
                      Preview in Chat
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSend()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 text-white text-xs font-semibold shadow-md cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sending
                      ? 'Sending...'
                      : kind === 'video_reaction'
                        ? `Send ${reactionEmoji}`
                        : 'Send Now'}
                  </button>
                </>
              ) : countdown !== null ? (
                <button
                  type="button"
                  onClick={stopCountdown}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-300 dark:border-white/20 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Cancel Countdown
                </button>
              ) : recording ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-md cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop &amp; Preview
                </button>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(error)}
                  onClick={handleStartWithCountdown}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0866FF] to-[#6428E8] hover:brightness-110 text-white text-xs font-semibold shadow-md cursor-pointer disabled:opacity-50"
                >
                  <Video className="w-3.5 h-3.5" />
                  {useCountdown ? 'Start (3s Countdown)' : 'Start Recording'}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
