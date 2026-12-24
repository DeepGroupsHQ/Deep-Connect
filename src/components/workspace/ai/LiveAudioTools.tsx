import React, { useEffect, useRef, useState } from 'react';
import {
  FileAudio,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Send,
  Square,
  Upload,
  Volume2,
} from 'lucide-react';
import { getActiveBearerToken, getLiveWebSocketUrl } from '../../../lib/api.ts';
import { float32ToPcm16Base64, Pcm24kPlayer } from '../../../lib/pcmAudio.ts';

type AudioToolTab = 'voice' | 'translate' | 'transcribe';

const VOICES = ['Zephyr', 'Puck', 'Kore', 'Fenrir', 'Charon', 'Aoede', 'Leda', 'Orus'];

const TARGET_LANGUAGES = [
  { code: 'es', label: 'Spanish (es)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'de', label: 'German (de)' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'te', label: 'Telugu (te)' },
  { code: 'ta', label: 'Tamil (ta)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'ko', label: 'Korean (ko)' },
  { code: 'zh', label: 'Chinese (zh)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'it', label: 'Italian (it)' },
  { code: 'ar', label: 'Arabic (ar)' },
  { code: 'en', label: 'English (en)' },
];

export const LiveAudioTools: React.FC = () => {
  const [subTab, setSubTab] = useState<AudioToolTab>('voice');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);

  // Voice chat settings
  const [voiceName, setVoiceName] = useState('Zephyr');
  const [voicePrompt, setVoicePrompt] = useState(
    'You are Deep Connect Live Voice, a helpful, natural, concise voice partner.',
  );
  const [textNudge, setTextNudge] = useState('');

  // Translate settings
  const [targetLang, setTargetLang] = useState('es');
  const [translateVoice, setTranslateVoice] = useState('');

  // Transcripts
  const [entries, setEntries] = useState<
    Array<{ id: string; role: 'input' | 'output' | 'transcript'; text: string }>
  >([]);
  const [interimText, setInterimText] = useState('');

  // File transcription state (gemini-3.5-transcribe)
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [transcribingFile, setTranscribingFile] = useState(false);
  const [fileTranscript, setFileTranscript] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<Pcm24kPlayer | null>(null);
  const statusRef = useRef<'idle' | 'connecting' | 'live'>('idle');
  statusRef.current = status;

  const stopSession = () => {
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }
    setStatus('idle');
    setMicLevel(0);
    setInterimText('');
  };

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, []);

  const switchMode = (next: AudioToolTab) => {
    if (status !== 'idle') stopSession();
    setError(null);
    setEntries([]);
    setInterimText('');
    setSubTab(next);
  };

  const startLiveSession = async () => {
    stopSession();
    setError(null);
    setStatus('connecting');

    try {
      const token = await getActiveBearerToken();
      if (!token) {
        throw new Error('Please sign in to start a live audio session.');
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone capture is not available in this browser context.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;

      const endpoint =
        subTab === 'voice'
          ? '/ws/live-voice'
          : subTab === 'translate'
            ? '/ws/live-translate'
            : '/ws/live-transcribe';

      const ws = new WebSocket(getLiveWebSocketUrl(endpoint));
      wsRef.current = ws;

      if (subTab !== 'transcribe') {
        playerRef.current = new Pcm24kPlayer();
      }

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            token,
            voiceName: subTab === 'voice' ? voiceName : translateVoice || undefined,
            systemInstruction: subTab === 'voice' ? voicePrompt : undefined,
            targetLanguageCode: subTab === 'translate' ? targetLang : undefined,
            echoTargetLanguage: false,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            audio?: string;
            text?: string;
            error?: string;
          };

          if (msg.type === 'ready') {
            setStatus('live');
            // Begin streaming 16kHz PCM from mic
            const inputCtx = new AudioContext({ sampleRate: 16000 });
            inputCtxRef.current = inputCtx;
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              if (ws.readyState !== WebSocket.OPEN || statusRef.current !== 'live') return;
              const samples = e.inputBuffer.getChannelData(0);
              let sumSq = 0;
              for (let i = 0; i < samples.length; i++) {
                sumSq += samples[i] * samples[i];
              }
              const rms = Math.sqrt(sumSq / samples.length);
              setMicLevel(Math.min(100, Math.round(rms * 420)));
              const base64 = float32ToPcm16Base64(samples);
              ws.send(JSON.stringify({ type: 'audio', audio: base64 }));
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
          } else if (msg.type === 'audio' && msg.audio) {
            playerRef.current?.enqueueBase64(msg.audio);
          } else if (msg.type === 'interrupted') {
            playerRef.current?.interrupt();
          } else if (msg.type === 'inputTranscript' && msg.text) {
            setEntries((prev) => [
              ...prev.slice(-40),
              { id: `${Date.now()}-${Math.random()}`, role: 'input', text: msg.text! },
            ]);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            setEntries((prev) => [
              ...prev.slice(-40),
              { id: `${Date.now()}-${Math.random()}`, role: 'output', text: msg.text! },
            ]);
          } else if (msg.type === 'interimTranscript' && msg.text) {
            setInterimText(msg.text);
          } else if (msg.type === 'transcript' && msg.text) {
            setInterimText('');
            setEntries((prev) => [
              ...prev.slice(-60),
              { id: `${Date.now()}-${Math.random()}`, role: 'transcript', text: msg.text! },
            ]);
          } else if (msg.type === 'error') {
            setError(msg.error || 'Live audio session failed.');
            stopSession();
          } else if (msg.type === 'closed') {
            stopSession();
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onerror = () => {
        setError('Unable to connect to the live audio bridge.');
        stopSession();
      };

      ws.onclose = () => {
        if (statusRef.current !== 'idle') {
          stopSession();
        }
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start microphone session.');
      stopSession();
    }
  };

  const sendTextNudge = () => {
    const trimmed = textNudge.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
    setEntries((prev) => [
      ...prev.slice(-40),
      { id: `${Date.now()}-tx`, role: 'input', text: trimmed },
    ]);
    setTextNudge('');
  };

  const handleTranscribeFile = async () => {
    if (!audioFile) return;
    setTranscribingFile(true);
    setError(null);
    try {
      const token = await getActiveBearerToken();
      if (!token) throw new Error('Authentication required.');
      const form = new FormData();
      form.append('audio', audioFile);
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Firebase-Id-Token': token,
        },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Audio transcription failed.');
      setFileTranscript(data.transcript || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transcription failed.');
    } finally {
      setTranscribingFile(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-mode switcher */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
        {[
          { id: 'voice' as const, label: 'Live Voice Chat', icon: Volume2, badge: 'gemini-4-live' },
          { id: 'translate' as const, label: 'Live Translator', icon: Languages, badge: 'gemini-4-live-translate' },
          { id: 'transcribe' as const, label: 'Live & File Transcribe', icon: FileAudio, badge: 'gemini-3.5-transcribe' },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchMode(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#4338CA] text-white'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              <span className="font-mono text-[10px] opacity-75 hidden sm:inline">
                {tab.badge}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Configuration Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-1 space-y-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {subTab === 'voice'
                ? 'Real-Time Voice Session'
                : subTab === 'translate'
                  ? 'Real-Time Interpreter'
                  : 'Streaming Speech-to-Text'}
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-mono ${
                status === 'live'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${status === 'live' ? 'animate-pulse' : ''}`} />
              {status.toUpperCase()}
            </span>
          </div>

          {subTab === 'voice' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Preset Voice
                </label>
                <select
                  value={voiceName}
                  disabled={status !== 'idle'}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  {VOICES.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Assistant Persona
                </label>
                <textarea
                  rows={3}
                  disabled={status !== 'idle'}
                  value={voicePrompt}
                  onChange={(e) => setVoicePrompt(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </>
          )}

          {subTab === 'translate' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Target Output Language
                </label>
                <select
                  value={targetLang}
                  disabled={status !== 'idle'}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Output Voice
                </label>
                <select
                  value={translateVoice}
                  disabled={status !== 'idle'}
                  onChange={(e) => setTranslateVoice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="">Mirror speaker voice (recommended)</option>
                  {VOICES.map((v) => (
                    <option key={v} value={v}>
                      Preset: {v}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Speak naturally in any language — audio streams at 16 kHz PCM and plays back translated at 24 kHz PCM.
              </p>
            </>
          )}

          {subTab === 'transcribe' && (
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Stream live microphone audio to <code className="font-mono">gemini-3.5-transcribe-live</code> for real-time captions, or upload an audio clip below for full verbatim transcription.
            </p>
          )}

          {/* Mic Meter */}
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>Microphone Level</span>
              <span className="font-mono">{micLevel}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#4338CA] transition-all duration-75"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          </div>

          {/* Start / Stop Button */}
          {status === 'idle' ? (
            <button
              type="button"
              onClick={() => void startLiveSession()}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#4338CA] hover:bg-blue-700 text-white py-2.5 text-xs font-semibold cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              {subTab === 'voice'
                ? 'Start Live Voice Chat'
                : subTab === 'translate'
                  ? 'Start Live Translation'
                  : 'Start Live Transcription'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopSession}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white py-2.5 text-xs font-semibold cursor-pointer"
            >
              {status === 'connecting' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Square className="w-3.5 h-3.5 fill-current" />
              )}
              {status === 'connecting' ? 'Connecting...' : 'Stop Live Session'}
            </button>
          )}
        </div>

        {/* Live Transcript Feed */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#111115] flex flex-col min-h-[340px]">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-white">
              Live Transcript & Stream Monitor
            </span>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => setEntries([])}
                className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[320px]">
            {entries.length === 0 && !interimText ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-10 text-slate-400">
                <MicOff className="w-7 h-7 mb-2 opacity-60" />
                <p className="text-xs">
                  Start the session and speak into your microphone. Live transcripts and audio responses will appear here.
                </p>
              </div>
            ) : (
              <>
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                      entry.role === 'output'
                        ? 'bg-blue-50 dark:bg-blue-500/15 text-slate-900 dark:text-blue-100 border border-blue-200/70 dark:border-blue-400/20'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <span className="block text-[10px] font-semibold uppercase tracking-wide opacity-60 mb-0.5">
                      {entry.role === 'output'
                        ? subTab === 'translate'
                          ? `Translated (${targetLang.toUpperCase()})`
                          : 'Gemini Live'
                        : entry.role === 'transcript'
                          ? 'Transcript'
                          : 'You'}
                    </span>
                    {entry.text}
                  </div>
                ))}
                {interimText && (
                  <div className="rounded-lg px-3.5 py-2 text-xs italic text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-white/15">
                    {interimText}
                  </div>
                )}
              </>
            )}
          </div>

          {subTab === 'voice' && status === 'live' && (
            <div className="p-3 border-t border-slate-200 dark:border-white/10 flex gap-2">
              <input
                type="text"
                value={textNudge}
                onChange={(e) => setTextNudge(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') sendTextNudge();
                }}
                placeholder="Type an optional message into the live voice session..."
                className="flex-1 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#09090B] px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={sendTextNudge}
                className="px-3 py-2 rounded-lg bg-[#4338CA] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </div>
          )}
        </div>
      </div>

      {/* File Upload Audio Transcription (gemini-3.5-transcribe) */}
      {subTab === 'transcribe' && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#18181D] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Transcribe Audio File (gemini-3.5-transcribe)
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload MP3, WAV, M4A, OGG, or WebM voice notes for verbatim transcription.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#09090B] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4" />
                <span>{audioFile ? audioFile.name : 'Choose audio file'}</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <button
                type="button"
                disabled={!audioFile || transcribingFile}
                onClick={() => void handleTranscribeFile()}
                className="px-4 py-2 rounded-lg bg-[#4338CA] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                {transcribingFile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Transcribe
              </button>
            </div>
          </div>

          {fileTranscript && (
            <div className="rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              {fileTranscript}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
