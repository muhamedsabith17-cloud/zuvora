export type FunSoundKind = 'pop' | 'correct' | 'oops' | 'flip' | 'win' | 'laugh';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  peakGain = 0.14
) {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + durationSec);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

export function playFunSound(kind: FunSoundKind, enabled = true): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (kind === 'pop') {
      playTone(ctx, 280, 760, 0, 0.09, 'sine', 0.16);
      return;
    }

    if (kind === 'flip') {
      playTone(ctx, 420, 580, 0, 0.07, 'triangle', 0.09);
      return;
    }

    if (kind === 'correct') {
      playTone(ctx, 523.25, 523.25, 0, 0.1, 'triangle', 0.14);
      playTone(ctx, 783.99, 783.99, 0.09, 0.18, 'triangle', 0.16);
      return;
    }

    if (kind === 'oops') {
      playTone(ctx, 340, 155, 0, 0.22, 'sawtooth', 0.08);
      playTone(ctx, 240, 130, 0.14, 0.2, 'triangle', 0.08);
      return;
    }

    if (kind === 'laugh') {
      playTone(ctx, 440, 580, 0, 0.08, 'sine', 0.11);
      playTone(ctx, 490, 650, 0.09, 0.08, 'sine', 0.11);
      playTone(ctx, 540, 720, 0.18, 0.1, 'sine', 0.12);
      return;
    }

    if (kind === 'win') {
      playTone(ctx, 523.25, 523.25, 0, 0.11, 'triangle', 0.14);
      playTone(ctx, 659.25, 659.25, 0.1, 0.11, 'triangle', 0.14);
      playTone(ctx, 783.99, 783.99, 0.2, 0.12, 'triangle', 0.15);
      playTone(ctx, 1046.5, 1046.5, 0.31, 0.28, 'triangle', 0.17);
    }
  } catch {
    // Ignore audio context restrictions cleanly
  }
}
