import { GoogleGenAI } from '@google/genai';

const DEFAULT_HEADERS = {
  'User-Agent': 'aistudio-build',
};

function resolveApiKey(): string | undefined {
  return process.env['GEMINI_API_KEY'] || undefined;
}

export function assertGeminiApiKey(): void {
  if (!resolveApiKey()) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Secrets to use Gemini AI features.',
    );
  }
}

// Primary v1 client: Gemini 4/3.5 text, multimodal docs, embeddings, transcription, Lyria music, Omni Flash video, Deep Research
export const ai = new GoogleGenAI({
  apiKey: resolveApiKey(),
  httpOptions: {
    headers: DEFAULT_HEADERS,
  },
});

// Dedicated v1beta client for Live API (BidiGenerateContent) — gemini-4-live, gemini-4-live-translate, gemini-3.5-transcribe-live
export const liveAi = new GoogleGenAI({
  apiKey: resolveApiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: DEFAULT_HEADERS,
  },
});

// Dedicated v1beta client for Decisions API — gemini-decision-1
export const decisionsAi = new GoogleGenAI({
  apiKey: resolveApiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: DEFAULT_HEADERS,
  },
});

// Dedicated v1beta client for Genie 4 Live Interactive Worlds — models/genie-4
export const genieAi = new GoogleGenAI({
  apiKey: resolveApiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: DEFAULT_HEADERS,
  },
});

// Dedicated v1beta client with 5-minute timeout for Nano Banana 3 advanced capabilities (layered SVG, transparency, cutouts)
export const imageBetaAi = new GoogleGenAI({
  apiKey: resolveApiKey(),
  httpOptions: {
    apiVersion: 'v1beta',
    timeout: 300_000,
    headers: DEFAULT_HEADERS,
  },
});

// Dedicated v1beta client for Gemini 3.8 Text-to-Speech (gemini-3.8-flash-lite-tts)
export const ttsAi = new GoogleGenAI({
  apiKey: resolveApiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: DEFAULT_HEADERS,
  },
});

