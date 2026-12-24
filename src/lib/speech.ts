import { apiFetch } from './api.ts';
import { TRANSLATE_LANGUAGES } from './i18n.ts';

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w['SpeechRecognition'] || w['webkitSpeechRecognition']);
}

export function getSpeechLocale(langCode?: string): string {
  const found = TRANSLATE_LANGUAGES.find((l) => l.code === langCode);
  return found?.speechLocale || 'en-US';
}

export function startBrowserSpeechRecognition(options: {
  lang?: string;
  continuous?: boolean;
  interimResults?: boolean;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    options.onError?.('Browser speech recognition is not supported in this browser.');
    return null;
  }

  const recognition = new Ctor();
  recognition.continuous = Boolean(options.continuous);
  recognition.interimResults = options.interimResults ?? true;
  recognition.lang = getSpeechLocale(options.lang);

  recognition.onresult = (event) => {
    let finalText = '';
    let interimText = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const res = event.results[i];
      const chunk = res?.[0]?.transcript || '';
      if (res?.isFinal) finalText += chunk;
      else interimText += chunk;
    }
    if (finalText.trim()) {
      options.onTranscript(finalText.trim(), true);
    } else if (interimText.trim()) {
      options.onTranscript(interimText.trim(), false);
    }
  };

  recognition.onerror = (event) => {
    if (event.error === 'not-allowed') {
      options.onError?.('Microphone access was denied. Enable microphone permission in your browser.');
    } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
      options.onError?.(`Speech recognition error: ${event.error}`);
    }
  };

  recognition.onend = () => {
    options.onEnd?.();
  };

  try {
    recognition.start();
  } catch (err) {
    options.onError?.(err instanceof Error ? err.message : 'Unable to start speech recognition.');
    return null;
  }

  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}

let activeAudioEl: HTMLAudioElement | null = null;

export function stopAllSpeechPlayback() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl = null;
  }
}

export async function speakTextHybrid(params: {
  text: string;
  lang?: string;
  engine?: 'browser' | 'gemini';
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<{ usedEngine: 'browser' | 'gemini'; error?: string }> {
  const clean = params.text.trim();
  if (!clean) return { usedEngine: 'browser' };

  stopAllSpeechPlayback();

  if (params.engine === 'gemini') {
    try {
      params.onStart?.();
      const res = await apiFetch<{ audioDataUrl?: string }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text: clean.slice(0, 1200) }),
      });
      const url = typeof res.audioDataUrl === 'string' ? res.audioDataUrl.trim() : '';
      if (!url || !url.startsWith('data:audio/')) {
        throw new Error('Unsupported Gemini TTS audio format.');
      }
      const audio = new Audio();
      audio.src = url;
      activeAudioEl = audio;
      audio.onended = () => {
        activeAudioEl = null;
        params.onEnd?.();
      };
      audio.onerror = () => {
        activeAudioEl = null;
        params.onEnd?.();
      };
      await audio.play();
      return { usedEngine: 'gemini' };
    } catch {
      activeAudioEl = null;
      // Gracefully fall back to browser Web Speech synthesis if Gemini audio fails to decode or play
    }
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const utter = new SpeechSynthesisUtterance(clean.slice(0, 1500));
    utter.lang = getSpeechLocale(params.lang);
    utter.onstart = () => params.onStart?.();
    utter.onend = () => params.onEnd?.();
    utter.onerror = () => params.onEnd?.();
    window.speechSynthesis.speak(utter);
    return { usedEngine: 'browser' };
  }

  params.onEnd?.();
  return { usedEngine: 'browser', error: 'Text-to-speech is not supported in this browser.' };
}
