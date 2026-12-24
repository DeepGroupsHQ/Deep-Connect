import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { Modality, type LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyAnyBearerToken } from '../middleware/auth.ts';
import { assertGeminiApiKey, liveAi } from '../lib/geminiServer.ts';

type LiveMode = 'voice' | 'translate' | 'transcribe';

const ALLOWED_VOICES = new Set([
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Aoede',
  'Leda',
  'Orus',
]);

class GeminiLiveBridge {
  private wss = new WebSocketServer({ noServer: true });

  handleUpgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    mode: LiveMode,
  ) {
    this.wss.handleUpgrade(request, socket, head, (ws) => {
      this.onConnection(ws, mode);
    });
  }

  private onConnection(clientWs: WebSocket, mode: LiveMode) {
    let authenticated = false;
    let sessionPromise: Promise<{
      sendRealtimeInput: (input: Record<string, unknown>) => void;
      close: () => void;
    }> | null = null;
    let closed = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const authTimeout = setTimeout(() => {
      if (!authenticated && clientWs.readyState === WebSocket.OPEN) {
        sendJson({ type: 'error', error: 'Authentication timed out.' });
        clientWs.close(4001, 'Auth timeout');
      }
    }, 15_000);

    clientWs.on('message', async (raw) => {
      try {
        const text = raw.toString('utf8');
        const msg = JSON.parse(text) as {
          type?: string;
          token?: string;
          voiceName?: string;
          systemInstruction?: string;
          targetLanguageCode?: string;
          echoTargetLanguage?: boolean;
          languageCodes?: string[];
          audio?: string;
          text?: string;
        };

        // Step 1: Authenticate & open upstream Gemini Live session
        if (msg.type === 'start' && !authenticated) {
          if (!msg.token) {
            sendJson({ type: 'error', error: 'Authentication token required.' });
            clientWs.close(4003, 'Unauthorized');
            return;
          }

          const user = await verifyAnyBearerToken(msg.token);
          if (!user || user.status === 'suspended') {
            sendJson({ type: 'error', error: 'Unauthorized session.' });
            clientWs.close(4003, 'Unauthorized');
            return;
          }

          try {
            assertGeminiApiKey();
          } catch (keyErr) {
            sendJson({
              type: 'error',
              error: keyErr instanceof Error ? keyErr.message : 'Missing GEMINI_API_KEY.',
            });
            clientWs.close(4004, 'Missing API key');
            return;
          }

          authenticated = true;
          clearTimeout(authTimeout);

          const voiceName =
            msg.voiceName && ALLOWED_VOICES.has(msg.voiceName) ? msg.voiceName : 'Zephyr';

          if (mode === 'voice') {
            sessionPromise = liveAi.live.connect({
              model: 'gemini-4-live',
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName } },
                },
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                systemInstruction:
                  msg.systemInstruction?.trim() ||
                  'You are Deep Connect Live Voice, a warm, concise conversational assistant. Keep replies natural and brief.',
              },
              callbacks: {
                onopen: () => {
                  sendJson({ type: 'ready', mode, model: 'gemini-4-live', voiceName });
                },
                onmessage: (message: LiveServerMessage) => {
                  const content = message.serverContent;
                  if (content?.inputTranscription?.text) {
                    sendJson({ type: 'inputTranscript', text: content.inputTranscription.text });
                  }
                  if (content?.outputTranscription?.text) {
                    sendJson({ type: 'outputTranscript', text: content.outputTranscription.text });
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      sendJson({ type: 'audio', audio: part.inlineData.data });
                    }
                  }
                  if (content?.interrupted) {
                    sendJson({ type: 'interrupted' });
                  }
                  if (content?.turnComplete) {
                    sendJson({ type: 'turnComplete' });
                  }
                },
                onerror: (err) => {
                  sendJson({
                    type: 'error',
                    error: (err as { message?: string })?.message || 'Live voice session error.',
                  });
                },
                onclose: () => {
                  sendJson({ type: 'closed' });
                },
              },
            }) as unknown as typeof sessionPromise;
          } else if (mode === 'translate') {
            const targetLang =
              typeof msg.targetLanguageCode === 'string' && /^[a-zA-Z-]{2,12}$/.test(msg.targetLanguageCode)
                ? msg.targetLanguageCode
                : 'es';

            // gemini-4-live-translate: dedicated interpreter pipeline (NO tools, NO thinkingConfig, NO text/video inputs)
            sessionPromise = liveAi.live.connect({
              model: 'gemini-4-live-translate',
              config: {
                responseModalities: [Modality.AUDIO],
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                translationConfig: {
                  targetLanguageCode: targetLang,
                  echoTargetLanguage: Boolean(msg.echoTargetLanguage),
                },
                ...(msg.voiceName && ALLOWED_VOICES.has(msg.voiceName)
                  ? {
                      speechConfig: {
                        voiceConfig: { prebuiltVoiceConfig: { voiceName: msg.voiceName } },
                      },
                    }
                  : {}),
              } as Parameters<typeof liveAi.live.connect>[0]['config'],
              callbacks: {
                onopen: () => {
                  sendJson({
                    type: 'ready',
                    mode,
                    model: 'gemini-4-live-translate',
                    targetLanguageCode: targetLang,
                  });
                },
                onmessage: (message: LiveServerMessage) => {
                  const content = message.serverContent;
                  if (content?.inputTranscription?.text) {
                    sendJson({ type: 'inputTranscript', text: content.inputTranscription.text });
                  }
                  if (content?.outputTranscription?.text) {
                    sendJson({ type: 'outputTranscript', text: content.outputTranscription.text });
                  }
                  for (const part of content?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      sendJson({ type: 'audio', audio: part.inlineData.data });
                    }
                  }
                  if (content?.interrupted) {
                    sendJson({ type: 'interrupted' });
                  }
                },
                onerror: (err) => {
                  sendJson({
                    type: 'error',
                    error: (err as { message?: string })?.message || 'Live translation error.',
                  });
                },
                onclose: () => {
                  sendJson({ type: 'closed' });
                },
              },
            }) as unknown as typeof sessionPromise;
          } else {
            // Live Audio Transcription (gemini-3.5-transcribe-live, Modality.TEXT)
            const langCodes = Array.isArray(msg.languageCodes)
              ? msg.languageCodes.filter((c): c is string => typeof c === 'string' && c.length <= 12).slice(0, 5)
              : [];

            sessionPromise = liveAi.live.connect({
              model: 'gemini-3.5-transcribe-live',
              config: {
                responseModalities: [Modality.TEXT],
                inputAudioTranscription: {
                  languageCodes: langCodes,
                },
              } as Parameters<typeof liveAi.live.connect>[0]['config'],
              callbacks: {
                onopen: () => {
                  sendJson({ type: 'ready', mode, model: 'gemini-3.5-transcribe-live' });
                },
                onmessage: (message: LiveServerMessage) => {
                  const content = message.serverContent as LiveServerMessage['serverContent'] & {
                    interimInputTranscription?: { text?: string };
                  };
                  if (content?.interimInputTranscription?.text) {
                    sendJson({
                      type: 'interimTranscript',
                      text: content.interimInputTranscription.text,
                    });
                  }
                  if (content?.inputTranscription?.text) {
                    sendJson({
                      type: 'transcript',
                      text: content.inputTranscription.text,
                    });
                  }
                },
                onerror: (err) => {
                  sendJson({
                    type: 'error',
                    error: (err as { message?: string })?.message || 'Live transcription error.',
                  });
                },
                onclose: () => {
                  sendJson({ type: 'closed' });
                },
              },
            }) as unknown as typeof sessionPromise;
          }

          try {
            await sessionPromise;
          } catch (connectErr) {
            sendJson({
              type: 'error',
              error:
                connectErr instanceof Error
                  ? connectErr.message
                  : 'Unable to connect to Gemini Live API.',
            });
            clientWs.close(1011, 'Upstream failed');
          }
          return;
        }

        if (!authenticated || !sessionPromise || closed) return;

        // Forward 16kHz PCM audio chunk via sendRealtimeInput({ audio })
        if (msg.type === 'audio' && typeof msg.audio === 'string' && msg.audio.length > 0) {
          const session = await sessionPromise;
          if (!closed) {
            session.sendRealtimeInput({
              audio: {
                data: msg.audio,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          }
          return;
        }

        // Optional text input for voice chat mode only (never for translate)
        if (mode === 'voice' && msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          const session = await sessionPromise;
          if (!closed) {
            session.sendRealtimeInput({ text: msg.text.trim() });
          }
        }
      } catch (err) {
        sendJson({
          type: 'error',
          error: err instanceof Error ? err.message : 'Live session bridge error.',
        });
      }
    });

    clientWs.on('close', () => {
      closed = true;
      clearTimeout(authTimeout);
      if (sessionPromise) {
        void sessionPromise
          .then((session) => {
            try {
              session.close();
            } catch {
              // ignore
            }
          })
          .catch(() => {});
      }
    });
  }
}

export const geminiLiveBridge = new GeminiLiveBridge();
