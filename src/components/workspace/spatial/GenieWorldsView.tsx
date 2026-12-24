import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleGenAI } from '@google/genai';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Gamepad2,
  Loader2,
  Play,
  Send,
  Square,
  Timer,
} from 'lucide-react';
import { apiFetch } from '../../../lib/api.ts';

type MovementKey =
  | 'key_w'
  | 'key_a'
  | 'key_s'
  | 'key_d'
  | 'arrow_up'
  | 'arrow_down'
  | 'arrow_left'
  | 'arrow_right';

const KEY_MAP: Record<string, MovementKey> = {
  w: 'key_w',
  W: 'key_w',
  a: 'key_a',
  A: 'key_a',
  s: 'key_s',
  S: 'key_s',
  d: 'key_d',
  D: 'key_d',
  ArrowUp: 'arrow_up',
  ArrowDown: 'arrow_down',
  ArrowLeft: 'arrow_left',
  ArrowRight: 'arrow_right',
};

const WORLD_PRESETS = [
  {
    label: 'Coastal Hoverboard Glide',
    prompt:
      'Continuous first-person POV gliding forward on a sleek electric hoverboard along a sunlit Mediterranean coastal boardwalk at golden hour, crisp footsteps and ocean waves splashing against stone piers.',
  },
  {
    label: 'Alpine Snowmobile Ridge',
    prompt:
      'Continuous first-person POV riding a quiet alpine snow glider moving smoothly up a crisp snow-dusted mountain trail surrounded by sunlit pine trees, crunching snow and mountain wind.',
  },
  {
    label: 'Rainy Neon Botanical Atrium',
    prompt:
      'Continuous first-person POV walking steadily forward through a lush glass botanical conservatory during a light rain, droplets tapping overhead glass and glowing blue pathway lanterns.',
  },
];

export const GenieWorldsView: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [worldPrompt, setWorldPrompt] = useState(WORLD_PRESETS[0].prompt);
  const [steerPrompt, setSteerPrompt] = useState('');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [secondsLeft, setSecondsLeft] = useState(120);
  const [error, setError] = useState<string | null>(null);
  const [steeringBusy, setSteeringBusy] = useState(false);

  const sessionRef = useRef<{
    send: (payload: unknown) => Promise<void>;
    complete: () => Promise<void>;
    detach: () => void;
  } | null>(null);
  const activeKeysRef = useRef<Set<MovementKey>>(new Set());
  const steerCooldownRef = useRef(0);

  const stopWorld = useCallback(async () => {
    const sess = sessionRef.current;
    sessionRef.current = null;
    activeKeysRef.current.clear();
    setStatus('idle');
    if (sess) {
      try {
        // Always call complete() explicitly to terminate server-side generation
        await sess.complete();
      } catch {
        try {
          sess.detach();
        } catch {
          // ignore
        }
      }
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Mandatory cleanup on unmount
  useEffect(() => {
    return () => {
      void stopWorld();
    };
  }, [stopWorld]);

  // 120s session countdown timer
  useEffect(() => {
    if (status !== 'live') return;
    setSecondsLeft(120);
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void stopWorld();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status, stopWorld]);

  const sendMovement = useCallback((action: 'key_down' | 'key_up', input: MovementKey) => {
    const sess = sessionRef.current;
    if (!sess) return;
    void sess
      .send({ event_type: 'user_action', action, input })
      .catch(() => {});
  }, []);

  // Keyboard listener for WASD + Arrows
  useEffect(() => {
    if (status !== 'live') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const mapped = KEY_MAP[e.key];
      if (!mapped || e.repeat) return;
      e.preventDefault();
      if (!activeKeysRef.current.has(mapped)) {
        activeKeysRef.current.add(mapped);
        sendMovement('key_down', mapped);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = KEY_MAP[e.key];
      if (!mapped) return;
      if (activeKeysRef.current.has(mapped)) {
        activeKeysRef.current.delete(mapped);
        sendMovement('key_up', mapped);
      }
    };

    const onBlur = () => {
      for (const k of activeKeysRef.current) {
        sendMovement('key_up', k);
      }
      activeKeysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      onBlur();
    };
  }, [status, sendMovement]);

  const launchWorld = async () => {
    if (!worldPrompt.trim() || !videoRef.current) return;
    await stopWorld();
    setError(null);
    setStatus('connecting');

    try {
      // Step 1: Mint short-lived ephemeral auth token on the server (never expose GEMINI_API_KEY)
      const { interactionId, authToken } = await apiFetch<{
        interactionId: string;
        authToken: string;
      }>('/api/ai/genie/session', { method: 'POST' });

      if (!interactionId || !authToken) {
        throw new Error('Server did not return a valid Genie 4 session token.');
      }

      // Step 2: Connect over WebRTC directly using ONLY the ephemeral token
      const clientAi = new GoogleGenAI({
        apiKey: authToken,
        apiVersion: 'v1beta',
      });

      const session = await (
        clientAi.interactions as unknown as {
          connect: (
            id: string,
            opts: { transport: 'webrtc' },
          ) => Promise<{
            transport: { setVideoElement: (el: HTMLVideoElement) => void };
            receive: () => AsyncIterable<{ event_type?: string; error?: { message?: string } }>;
            send: (payload: unknown) => Promise<void>;
            complete: () => Promise<void>;
            detach: () => void;
          }>;
        }
      ).connect(interactionId, { transport: 'webrtc' });

      sessionRef.current = session;
      session.transport.setVideoElement(videoRef.current);

      // Drain server events
      void (async () => {
        try {
          for await (const event of session.receive()) {
            if (event.event_type === 'error') {
              setError(event.error?.message ?? 'Genie 4 session error.');
              await stopWorld();
            } else if (event.event_type === 'interaction.completed') {
              await stopWorld();
            }
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'World stream disconnected.');
          await stopWorld();
        }
      })();

      // Mandatory first event: world_setup (no "type" inside world_prompt)
      await session.send({
        event_type: 'world_setup',
        world_prompt: { text: worldPrompt.trim() },
      });

      setStatus('live');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to start Genie 4 playable world (requires paid Gemini API key).',
      );
      await stopWorld();
    }
  };

  const handleSteerWorld = async () => {
    const text = steerPrompt.trim();
    const sess = sessionRef.current;
    if (!text || !sess || Date.now() < steerCooldownRef.current) return;
    steerCooldownRef.current = Date.now() + 2000;
    setSteeringBusy(true);
    setSteerPrompt('');
    try {
      for (let i = 0; i < 10; i++) {
        if (!sessionRef.current) break;
        await sess.send(text);
        await new Promise((r) => setTimeout(r, 150));
      }
    } catch {
      // ignore if stopped mid-steer
    } finally {
      setSteeringBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#09090B] text-white overflow-y-auto p-5">
      <div className="max-w-5xl w-full mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-[#3B82F6]" />
              Playable Interactive Worlds (Genie 4)
            </h2>
            <p className="text-xs text-slate-400">
              Real-time steerable 720p @ 24 fps world simulation over WebRTC (`models/genie-4`). Use WASD or Arrow keys to explore.
            </p>
          </div>
          {status === 'live' && (
            <div className="inline-flex items-center gap-1.5 font-mono text-xs px-3 py-1.5 rounded-lg bg-blue-500/20 text-blue-200 border border-blue-400/30">
              <Timer className="w-3.5 h-3.5" />
              {secondsLeft}s remaining
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {/* World Stage Video */}
        <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />

          {status !== 'live' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#09090B]/85 p-6 text-center space-y-3">
              {status === 'connecting' ? (
                <>
                  <Loader2 className="w-8 h-8 animate-spin text-[#3B82F6]" />
                  <p className="text-sm font-semibold">Connecting to Genie 4 WebRTC World...</p>
                </>
              ) : (
                <>
                  <Gamepad2 className="w-10 h-10 text-[#3B82F6] opacity-80" />
                  <p className="text-sm font-semibold">Ready to Generate a Live Playable World</p>
                  <p className="text-xs text-slate-400 max-w-md">
                    Pick a preset or describe a continuous first-person environment below, then launch to drive around in real time.
                  </p>
                </>
              )}
            </div>
          )}

          {/* On-Screen Movement Controls while live */}
          {status === 'live' && (
            <div className="absolute bottom-4 right-4 grid grid-cols-3 gap-1.5 w-28">
              <div />
              <button
                type="button"
                onPointerDown={() => sendMovement('key_down', 'key_w')}
                onPointerUp={() => sendMovement('key_up', 'key_w')}
                onPointerLeave={() => sendMovement('key_up', 'key_w')}
                className="h-9 rounded-lg bg-[#111115]/90 border border-white/20 flex items-center justify-center active:bg-[#4338CA] cursor-pointer"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
              <div />
              <button
                type="button"
                onPointerDown={() => sendMovement('key_down', 'key_a')}
                onPointerUp={() => sendMovement('key_up', 'key_a')}
                onPointerLeave={() => sendMovement('key_up', 'key_a')}
                className="h-9 rounded-lg bg-[#111115]/90 border border-white/20 flex items-center justify-center active:bg-[#4338CA] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onPointerDown={() => sendMovement('key_down', 'key_s')}
                onPointerUp={() => sendMovement('key_up', 'key_s')}
                onPointerLeave={() => sendMovement('key_up', 'key_s')}
                className="h-9 rounded-lg bg-[#111115]/90 border border-white/20 flex items-center justify-center active:bg-[#4338CA] cursor-pointer"
              >
                <ArrowDown className="w-4 h-4" />
              </button>
              <button
                type="button"
                onPointerDown={() => sendMovement('key_down', 'key_d')}
                onPointerUp={() => sendMovement('key_up', 'key_d')}
                onPointerLeave={() => sendMovement('key_up', 'key_d')}
                className="h-9 rounded-lg bg-[#111115]/90 border border-white/20 flex items-center justify-center active:bg-[#4338CA] cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* World Setup / Steering Controls */}
        {status === 'live' ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={steerPrompt}
              onChange={(e) => setSteerPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSteerWorld();
              }}
              placeholder="Steer the live world (e.g., Sunset clouds turn pink and gentle lanterns light up)..."
              className="flex-1 rounded-lg border border-white/15 bg-[#111115] px-3.5 py-2.5 text-xs text-white"
            />
            <button
              type="button"
              disabled={!steerPrompt.trim() || steeringBusy}
              onClick={() => void handleSteerWorld()}
              className="px-4 py-2.5 rounded-lg bg-[#4338CA] disabled:opacity-50 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {steeringBusy ? 'Steering...' : 'Steer World'}
            </button>
            <button
              type="button"
              onClick={() => void stopWorld()}
              className="px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              End World
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-white/10 bg-[#111115] p-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {WORLD_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setWorldPrompt(preset.prompt)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={worldPrompt}
              onChange={(e) => setWorldPrompt(e.target.value)}
              placeholder="Describe a continuous first-person world with visible forward motion..."
              className="w-full rounded-lg border border-white/15 bg-[#09090B] p-3 text-xs text-white"
            />
            <button
              type="button"
              disabled={!worldPrompt.trim() || status === 'connecting'}
              onClick={() => void launchWorld()}
              className="px-5 py-2.5 rounded-lg bg-[#4338CA] hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Launch Playable World
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
