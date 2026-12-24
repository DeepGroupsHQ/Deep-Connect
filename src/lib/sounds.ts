// Synthesizes crisp, lightweight notification tones using the browser Web Audio API.
export type NotificationSoundKey = 'chime' | 'pulse' | 'crystal' | 'pop' | 'silent';

export const NOTIFICATION_SOUNDS: Array<{ id: NotificationSoundKey; label: string }> = [
  { id: 'chime', label: 'Deep Chime (Default)' },
  { id: 'pulse', label: 'Electric Pulse' },
  { id: 'crystal', label: 'Crystal Bell' },
  { id: 'pop', label: 'Soft Pop' },
  { id: 'silent', label: 'Silent (Off)' },
];

export function playNotificationSound(sound: string = 'chime') {
  if (sound === 'silent' || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainVal, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (sound === 'pulse') {
      playTone(523.25, 0, 0.14, 'triangle', 0.09);
      playTone(659.25, 0.12, 0.18, 'triangle', 0.09);
    } else if (sound === 'crystal') {
      playTone(880, 0, 0.22, 'sine', 0.07);
      playTone(1318.5, 0.08, 0.28, 'sine', 0.05);
    } else if (sound === 'pop') {
      playTone(440, 0, 0.09, 'sine', 0.1);
      playTone(740, 0.05, 0.11, 'sine', 0.08);
    } else {
      // default 'chime'
      playTone(587.33, 0, 0.16, 'sine', 0.08);
      playTone(880, 0.11, 0.24, 'sine', 0.07);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Browser autoplay policy may require user interaction first
  }
}

export const CHAT_WALLPAPERS: Array<{ id: string; label: string; className: string }> = [
  { id: 'default', label: 'Default Clean', className: 'bg-slate-50/40 dark:bg-[#060D1A]' },
  {
    id: 'electric-navy',
    label: 'Electric Navy',
    className:
      'bg-gradient-to-br from-[#0B1528] via-[#0F2142] to-[#122D59] text-white',
  },
  {
    id: 'cyan-mist',
    label: 'Cyan Mist',
    className:
      'bg-gradient-to-br from-cyan-50 via-blue-50 to-indigo-50 dark:from-[#071929] dark:via-[#0B1E38] dark:to-[#13183A]',
  },
  {
    id: 'aurora-purple',
    label: 'Aurora Purple',
    className:
      'bg-gradient-to-br from-indigo-50 via-purple-50 to-cyan-50 dark:from-[#120D2A] dark:via-[#16153A] dark:to-[#0A1F38]',
  },
  {
    id: 'midnight-grid',
    label: 'Midnight Slate',
    className:
      'bg-gradient-to-b from-slate-900 to-[#050A14] text-slate-100',
  },
];

export function getWallpaperClass(wallpaperId?: string): string {
  return CHAT_WALLPAPERS.find((w) => w.id === wallpaperId)?.className || CHAT_WALLPAPERS[0].className;
}
