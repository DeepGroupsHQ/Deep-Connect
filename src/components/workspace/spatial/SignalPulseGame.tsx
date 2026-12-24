import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import {
  listUserArcadeScores,
  saveArcadeScoreToFirestore,
  type ArcadeScoreRecord,
} from '../../../lib/firebase.ts';

type GameState = 'title' | 'playing' | 'paused' | 'gameover';

interface Packet {
  angle: number;
  dist: number;
  speed: number;
  kind: 'data' | 'gold' | 'hazard';
  radius: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

function normalizeAngleDiff(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

class RetroSynth {
  private ctx: AudioContext | null = null;
  muted = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  playTone(freq: number, duration: number, type: OscillatorType = 'triangle', gainPeak = 0.14) {
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainPeak, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  catchPacket(combo: number, isGold: boolean) {
    const base = isGold ? 660 : 440 + Math.min(combo, 12) * 28;
    this.playTone(base, 0.12, 'triangle', 0.13);
    if (isGold) {
      setTimeout(() => this.playTone(880, 0.18, 'sine', 0.14), 70);
    }
  }

  deflectHazard() {
    this.playTone(280, 0.09, 'square', 0.08);
  }

  coreHit() {
    this.playTone(130, 0.28, 'sawtooth', 0.16);
  }

  close() {
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
  }
}

export const SignalPulseGame: React.FC<{ playerName: string }> = ({ playerName }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const synthRef = useRef<RetroSynth | null>(null);

  const [gameState, setGameState] = useState<GameState>('title');
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      return Number(window.localStorage.getItem('deepconnect_signal_best') || 0);
    } catch {
      return 0;
    }
  });
  const [combo, setCombo] = useState(0);
  const [wave, setWave] = useState(1);
  const [lives, setLives] = useState(3);
  const [muted, setMuted] = useState(false);
  const [cloudScores, setCloudScores] = useState<ArcadeScoreRecord[]>([]);

  const stateRef = useRef<GameState>('title');
  const scoreRef = useRef(0);
  const comboRef = useRef(0);
  const waveRef = useRef(1);
  const livesRef = useRef(3);
  const shieldAngleRef = useRef(0);
  const keysRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });
  const packetsRef = useRef<Packet[]>([]);
  const sparksRef = useRef<Spark[]>([]);
  const spawnTimerRef = useRef(0);
  const shakeRef = useRef(0);

  stateRef.current = gameState;

  useEffect(() => {
    synthRef.current = new RetroSynth();
    void listUserArcadeScores()
      .then((rows) => setCloudScores(rows))
      .catch(() => {});
    return () => {
      synthRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (synthRef.current) synthRef.current.muted = muted;
  }, [muted]);

  const finishGame = useCallback(
    (finalScore: number, finalWave: number) => {
      setGameState('gameover');
      stateRef.current = 'gameover';
      setBestScore((prev) => {
        const next = Math.max(prev, finalScore);
        try {
          window.localStorage.setItem('deepconnect_signal_best', String(next));
        } catch {
          // ignore
        }
        return next;
      });
      if (finalScore > 0) {
        void saveArcadeScoreToFirestore({
          playerName,
          gameId: 'signal-defense',
          score: finalScore,
          wave: finalWave,
        })
          .then(() => listUserArcadeScores())
          .then((rows) => setCloudScores(rows))
          .catch(() => {});
      }
    },
    [playerName],
  );

  const startGame = useCallback(() => {
    scoreRef.current = 0;
    comboRef.current = 0;
    waveRef.current = 1;
    livesRef.current = 3;
    packetsRef.current = [];
    sparksRef.current = [];
    spawnTimerRef.current = 0.4;
    shakeRef.current = 0;
    setScore(0);
    setCombo(0);
    setWave(1);
    setLives(3);
    setGameState('playing');
    stateRef.current = 'playing';
    synthRef.current?.playTone(520, 0.14, 'triangle', 0.12);
  }, []);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysRef.current.right = true;
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (stateRef.current === 'playing') setGameState('paused');
        else if (stateRef.current === 'paused') setGameState('playing');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Main 60fps Canvas Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = parent.clientWidth * dpr;
      canvas.height = parent.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const addSparks = (x: number, y: number, color: string, count = 12) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 170;
        sparksRef.current.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.45 + Math.random() * 0.25,
          color,
        });
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const w = canvas.parentElement?.clientWidth || 800;
      const h = canvas.parentElement?.clientHeight || 500;
      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);
      const shieldRadius = Math.max(58, minDim * 0.16);
      const coreRadius = Math.max(26, minDim * 0.07);
      const shieldHalfArc = 0.56;

      if (stateRef.current === 'playing') {
        if (keysRef.current.left) shieldAngleRef.current -= dt * 4.4;
        if (keysRef.current.right) shieldAngleRef.current += dt * 4.4;

        spawnTimerRef.current -= dt;
        const spawnInterval = Math.max(0.38, 1.12 - waveRef.current * 0.08);
        if (spawnTimerRef.current <= 0) {
          spawnTimerRef.current = spawnInterval;
          const r = Math.random();
          const kind: Packet['kind'] =
            r < 0.36 ? 'hazard' : r > 0.88 ? 'gold' : 'data';
          packetsRef.current.push({
            angle: Math.random() * Math.PI * 2,
            dist: Math.max(w, h) * 0.58,
            speed: 115 + waveRef.current * 20 + Math.random() * 40,
            kind,
            radius: kind === 'gold' ? 9 : kind === 'hazard' ? 10 : 8,
          });
        }

        const remaining: Packet[] = [];
        for (const p of packetsRef.current) {
          p.dist -= p.speed * dt;
          const px = cx + Math.cos(p.angle) * p.dist;
          const py = cy + Math.sin(p.angle) * p.dist;

          // Check Shield Arc intercept
          if (
            p.dist <= shieldRadius + p.radius &&
            p.dist >= shieldRadius - p.radius - 10 &&
            normalizeAngleDiff(p.angle, shieldAngleRef.current) <= shieldHalfArc
          ) {
            if (p.kind === 'hazard') {
              // Deflected red hazard with shield!
              scoreRef.current += 50;
              setScore(scoreRef.current);
              synthRef.current?.deflectHazard();
              addSparks(px, py, '#f43f5e', 14);
            } else {
              // Caught data / gold packet!
              comboRef.current += 1;
              const pts = (p.kind === 'gold' ? 250 : 100) * Math.min(5, 1 + Math.floor(comboRef.current / 4));
              scoreRef.current += pts;
              setScore(scoreRef.current);
              setCombo(comboRef.current);
              const nextWave = 1 + Math.floor(scoreRef.current / 1200);
              if (nextWave !== waveRef.current) {
                waveRef.current = nextWave;
                setWave(nextWave);
              }
              synthRef.current?.catchPacket(comboRef.current, p.kind === 'gold');
              addSparks(px, py, p.kind === 'gold' ? '#facc15' : '#38bdf8', 16);
            }
            continue;
          }

          // Check Core collision
          if (p.dist <= coreRadius + p.radius) {
            if (p.kind === 'hazard') {
              livesRef.current -= 1;
              comboRef.current = 0;
              shakeRef.current = 0.28;
              setLives(livesRef.current);
              setCombo(0);
              synthRef.current?.coreHit();
              addSparks(px, py, '#ef4444', 22);
              if (livesRef.current <= 0) {
                finishGame(scoreRef.current, waveRef.current);
              }
            } else {
              // Missed friendly packet resets combo
              comboRef.current = 0;
              setCombo(0);
              addSparks(px, py, '#64748b', 6);
            }
            continue;
          }

          remaining.push(p);
        }
        packetsRef.current = remaining;
      }

      // Update sparks
      sparksRef.current = sparksRef.current.filter((s) => {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        return s.life > 0;
      });
      if (shakeRef.current > 0) shakeRef.current = Math.max(0, shakeRef.current - dt);

      // Render Playfield
      ctx.save();
      if (shakeRef.current > 0) {
        const mag = shakeRef.current * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const bgGrad = ctx.createRadialGradient(cx, cy, 30, cx, cy, Math.max(w, h) * 0.75);
      bgGrad.addColorStop(0, '#0f2040');
      bgGrad.addColorStop(1, '#050b18');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Orbital radar rings
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.14)';
      ctx.lineWidth = 1;
      [shieldRadius, shieldRadius * 1.9, shieldRadius * 2.9].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Central Core
      const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, coreRadius);
      coreGrad.addColorStop(0, '#60a5fa');
      coreGrad.addColorStop(1, '#3730A3');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#bfdbfe';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Player Shield Arc
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        shieldRadius,
        shieldAngleRef.current - shieldHalfArc,
        shieldAngleRef.current + shieldHalfArc,
      );
      ctx.stroke();

      // Incoming Packets
      for (const p of packetsRef.current) {
        const px = cx + Math.cos(p.angle) * p.dist;
        const py = cy + Math.sin(p.angle) * p.dist;
        ctx.fillStyle =
          p.kind === 'hazard' ? '#f43f5e' : p.kind === 'gold' ? '#facc15' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(px, py, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sparks
      for (const s of sparksRef.current) {
        ctx.globalAlpha = Math.max(0, s.life * 1.6);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [finishGame]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stateRef.current !== 'playing') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    shieldAngleRef.current = Math.atan2(y, x);
  };

  return (
    <div className="relative w-full h-full min-h-[480px] bg-[#050b18] overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerMove}
        className="w-full h-full block touch-none cursor-crosshair"
      />

      {/* Minimal Top HUD (unobtrusive, >= 85% clear playfield) */}
      <div className="absolute top-3 left-4 right-4 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-4 text-white font-mono text-xs bg-[#111115]/90 border border-white/10 rounded-lg px-3.5 py-2">
          <span>
            SCORE <strong className="text-sky-400">{score}</strong>
          </span>
          <span>
            WAVE <strong className="text-white">{wave}</strong>
          </span>
          {combo > 1 && (
            <span className="text-amber-400 font-bold">{combo}x COMBO</span>
          )}
          <span className="flex items-center gap-1">
            {Array.from({ length: 3 }).map((_, i) => (
              <span
                key={i}
                className={`inline-block w-2.5 h-2.5 rounded-full ${
                  i < lives ? 'bg-emerald-400' : 'bg-white/15'
                }`}
              />
            ))}
          </span>
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="p-2 rounded-lg bg-[#111115]/90 border border-white/10 text-white hover:bg-white/10 cursor-pointer"
            title={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          {(gameState === 'playing' || gameState === 'paused') && (
            <button
              type="button"
              onClick={() =>
                setGameState((s) => (s === 'playing' ? 'paused' : 'playing'))
              }
              className="p-2 rounded-lg bg-[#111115]/90 border border-white/10 text-white hover:bg-white/10 cursor-pointer"
              title="Pause"
            >
              {gameState === 'paused' ? (
                <Play className="w-4 h-4" />
              ) : (
                <Pause className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Title Screen Overlay */}
      {gameState === 'title' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#050b18]/75 p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#111115] border border-white/15 p-7 text-center text-white space-y-5 shadow-2xl">
            <div className="space-y-1.5">
              <p className="font-mono text-[11px] uppercase tracking-widest text-sky-400">
                Deep Connect Arcade
              </p>
              <h2 className="text-2xl font-extrabold tracking-tight">
                Signal Defense
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Sweep your orbital shield with your mouse, touch, or A/D keys. Catch cyan & gold data packets for combos and deflect red corruption pulses away from the core.
              </p>
            </div>

            {bestScore > 0 && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 text-xs font-mono text-amber-300">
                <Trophy className="w-3.5 h-3.5" />
                Personal Best: {bestScore}
              </div>
            )}

            <button
              type="button"
              onClick={startGame}
              className="w-full py-3 rounded-xl bg-[#4338CA] hover:bg-blue-600 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Launch Mission
            </button>
          </div>
        </div>
      )}

      {/* Paused Overlay */}
      {gameState === 'paused' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#050b18]/70 p-6">
          <div className="rounded-2xl bg-[#111115] border border-white/15 p-6 text-center text-white space-y-4 w-72">
            <h3 className="text-lg font-bold">Paused</h3>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setGameState('playing')}
                className="w-full py-2.5 rounded-lg bg-[#4338CA] text-xs font-semibold cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={startGame}
                className="w-full py-2.5 rounded-lg bg-white/10 text-xs font-semibold cursor-pointer"
              >
                Restart
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {gameState === 'gameover' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#050b18]/80 p-6">
          <div className="max-w-sm w-full rounded-2xl bg-[#111115] border border-white/15 p-6 text-center text-white space-y-4 shadow-2xl">
            <h3 className="text-xl font-extrabold text-rose-400">Core Breached</h3>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/5 p-3 font-mono text-xs">
              <div>
                <p className="text-[10px] text-slate-400">SCORE</p>
                <p className="text-sm font-bold text-sky-400">{score}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">BEST</p>
                <p className="text-sm font-bold text-amber-300">{bestScore}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">WAVE</p>
                <p className="text-sm font-bold text-white">{wave}</p>
              </div>
            </div>

            {cloudScores.length > 0 && (
              <div className="text-left space-y-1 pt-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Cloud Firestore Top Runs
                </p>
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {cloudScores.slice(0, 4).map((row) => (
                    <div
                      key={row.id}
                      className="flex justify-between text-[11px] font-mono text-slate-300"
                    >
                      <span>Wave {row.wave}</span>
                      <span className="text-sky-400">{row.score} pts</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={startGame}
              className="w-full py-2.5 rounded-xl bg-[#4338CA] hover:bg-blue-600 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
