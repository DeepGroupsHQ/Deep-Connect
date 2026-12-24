export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export type SubtitleStyle = 'pill' | 'accent' | 'minimal';

/**
 * Splits raw transcript text into readable timed subtitle cues
 * scaled proportionally across the clip duration.
 */
export function buildSubtitleCues(transcript: string, durationSec: number): SubtitleCue[] {
  const cleaned = transcript.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const totalDur = Math.max(1, Number.isFinite(durationSec) ? durationSec : 5);
  const words = cleaned.split(' ').filter(Boolean);
  const maxWordsPerCue = 6;
  const maxCharsPerCue = 34;

  const chunks: string[] = [];
  let current: string[] = [];

  for (const word of words) {
    const candidate = [...current, word].join(' ');
    const endsSentence = /[.!?]$/.test(current[current.length - 1] || '');
    if (
      current.length > 0 &&
      (current.length >= maxWordsPerCue || candidate.length > maxCharsPerCue || endsSentence)
    ) {
      chunks.push(current.join(' '));
      current = [word];
    } else {
      current.push(word);
    }
  }
  if (current.length > 0) chunks.push(current.join(' '));

  const totalChars = chunks.reduce((sum, c) => sum + Math.max(1, c.length), 0);
  let cursor = 0;

  return chunks.map((text, idx) => {
    const share = (Math.max(1, text.length) / totalChars) * totalDur;
    const startSec = Number(cursor.toFixed(2));
    const endSec =
      idx === chunks.length - 1 ? Number(totalDur.toFixed(2)) : Number((cursor + share).toFixed(2));
    cursor += share;
    return {
      startSec,
      endSec: Math.max(startSec + 0.35, endSec),
      text,
    };
  });
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        // Keep remainder on final line
        continue;
      }
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function pickSupportedVideoMime(preferred?: string): string {
  const candidates = [
    preferred,
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
    'video/mp4',
  ].filter((x): x is string => Boolean(x));

  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function getActiveCueText(cues: SubtitleCue[], timeSec: number): string {
  if (!cues.length) return '';
  const match = cues.find((c) => timeSec >= c.startSec && timeSec <= c.endSec);
  if (match) return match.text;
  if (timeSec < cues[0].startSec) return cues[0].text;
  return '';
}

/**
 * Burns subtitle cues directly into the recorded video frames on a square offscreen canvas,
 * preserving the original audio track via Web Audio MediaStreamDestination.
 */
export async function burnSubtitlesIntoVideo(options: {
  sourceFile: File;
  cues: SubtitleCue[];
  style?: SubtitleStyle;
  reactionEmoji?: string;
  onProgress?: (pct: number) => void;
}): Promise<File> {
  const { sourceFile, cues, style = 'pill', reactionEmoji, onProgress } = options;
  if (!cues.length) return sourceFile;

  const mimeType = pickSupportedVideoMime(sourceFile.type);
  if (typeof MediaRecorder === 'undefined' || !mimeType) {
    return sourceFile;
  }

  const sourceUrl = URL.createObjectURL(sourceFile);
  const video = document.createElement('video');
  video.src = sourceUrl;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.muted = false;

  let audioCtx: AudioContext | null = null;
  let canvasStream: MediaStream | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video load timed out')), 8000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Unable to read recorded video for subtitle burning.'));
      };
    });

    const natW = video.videoWidth || 480;
    const natH = video.videoHeight || 480;
    const side = Math.min(640, Math.max(360, Math.min(natW, natH)));
    const canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext('2d');
    if (!ctx) return sourceFile;

    // Route real audio from the hidden video element to MediaStreamDestination (silent on speakers)
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const tracks: MediaStreamTrack[] = [];

    canvasStream = canvas.captureStream(30);
    tracks.push(...canvasStream.getVideoTracks());

    if (AudioCtx) {
      try {
        audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        const mediaSource = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        mediaSource.connect(dest);
        tracks.push(...dest.stream.getAudioTracks());
      } catch {
        // Proceed with video-only burn if Web Audio capture isn't supported
      }
    }

    const combinedStream = new MediaStream(tracks);
    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: 1_800_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : cues[cues.length - 1]?.endSec || 5;

    // Center-crop source video geometry onto square canvas
    const srcMin = Math.min(natW, natH);
    const sx = (natW - srcMin) / 2;
    const sy = (natH - srcMin) / 2;

    const renderFrame = () => {
      ctx.drawImage(video, sx, sy, srcMin, srcMin, 0, 0, side, side);

      // Subtle bottom gradient vignette so burned captions stay legible in circular bubbles
      const activeText = getActiveCueText(cues, video.currentTime);
      if (activeText) {
        const vig = ctx.createLinearGradient(0, side * 0.56, 0, side);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, 'rgba(0,0,0,0.58)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, side * 0.56, side, side * 0.44);

        const fontSize = Math.round(side * 0.056);
        ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const maxTextWidth = side * 0.72;
        const lines = wrapCanvasLines(ctx, activeText, maxTextWidth, 2);
        const lineHeight = fontSize * 1.28;
        const totalTextH = lines.length * lineHeight;
        // Positioned in safe lower-third so circular mask never clips the edges
        const centerY = side * 0.74 - totalTextH / 2 + lineHeight / 2;

        if (style === 'pill' || style === 'accent') {
          const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 40);
          const padX = Math.round(side * 0.036);
          const padY = Math.round(side * 0.018);
          const boxW = Math.min(side * 0.82, widest + padX * 2);
          const boxH = totalTextH + padY * 2;
          const boxX = (side - boxW) / 2;
          const boxY = side * 0.74 - totalTextH / 2 - padY;

          ctx.fillStyle =
            style === 'accent' ? 'rgba(8, 102, 255, 0.86)' : 'rgba(9, 9, 11, 0.82)';
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(side * 0.03));
          ctx.fill();

          if (style === 'accent') {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }

        ctx.save();
        if (style === 'minimal') {
          ctx.shadowColor = 'rgba(0,0,0,0.92)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 2;
        }
        ctx.fillStyle = '#FFFFFF';
        lines.forEach((line, idx) => {
          ctx.fillText(line, side / 2, centerY + idx * lineHeight);
        });
        ctx.restore();
      }

      if (reactionEmoji) {
        ctx.font = `${Math.round(side * 0.11)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(reactionEmoji, side * 0.8, side * 0.22);
      }

      if (onProgress && duration > 0) {
        onProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
      }
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const cleanMime = (recorder.mimeType || mimeType).split(';')[0];
        resolve(new Blob(chunks, { type: cleanMime }));
      };
      recorder.onerror = () => reject(new Error('Failed to encode subtitled video.'));
    });

    recorder.start(200);
    video.currentTime = 0;
    await video.play();

    let rafId = 0;
    await new Promise<void>((resolve) => {
      const step = () => {
        renderFrame();
        if (video.ended || video.paused) {
          resolve();
          return;
        }
        rafId = requestAnimationFrame(step);
      };
      video.onended = () => {
        renderFrame();
        cancelAnimationFrame(rafId);
        resolve();
      };
      rafId = requestAnimationFrame(step);
    });

    if (recorder.state === 'recording') {
      recorder.stop();
    }
    const outputBlob = await donePromise;
    onProgress?.(100);

    if (outputBlob.size === 0) return sourceFile;
    const ext = outputBlob.type.includes('mp4') ? 'mp4' : 'webm';
    const baseName = sourceFile.name.replace(/\.(webm|mp4|mov)$/i, '');
    return new File([outputBlob], `${baseName}.${ext}`, { type: outputBlob.type });
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(sourceUrl);
    if (canvasStream) {
      canvasStream.getTracks().forEach((t) => t.stop());
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
    }
  }
}
