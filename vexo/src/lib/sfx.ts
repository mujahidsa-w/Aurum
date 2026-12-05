// Small interface sounds, made on the fly (no files): a soft tick on taps, a whoosh when a
// message goes, a chime for success and a low note for errors. They follow the sound setting.
import { prefs } from './prefs';

let ctx: AudioContext | null = null;
type Kind = 'tap' | 'send' | 'success' | 'error' | 'open' | 'gift' | 'giftBig';

function tone(c: AudioContext, at: number, freq: number, to: number, dur: number, vol: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

export function sfx(kind: Kind) {
  if (!prefs.get().notifySound) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    if (kind === 'tap') tone(ctx, t, 1800, 1200, 0.05, 0.035, 'triangle');
    else if (kind === 'open') tone(ctx, t, 520, 880, 0.12, 0.05);
    else if (kind === 'send') {
      tone(ctx, t, 420, 1100, 0.16, 0.06);
      tone(ctx, t + 0.05, 900, 1600, 0.1, 0.03, 'triangle');
    } else if (kind === 'gift') {
      [988, 1319, 1568, 2093].forEach((f, i) => tone(ctx!, t + i * 0.07, f, f, 0.28, 0.05));
    } else if (kind === 'giftBig') {
      tone(ctx, t, 110, 45, 0.9, 0.16, 'sine');
      tone(ctx, t, 220, 70, 0.6, 0.06, 'triangle');
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(ctx!, t + 0.25 + i * 0.09, f, f * 1.01, 0.45, 0.045));
    } else if (kind === 'success') {
      tone(ctx, t, 784, 784, 0.14, 0.06);
      tone(ctx, t + 0.09, 1175, 1175, 0.22, 0.06);
    } else tone(ctx, t, 220, 150, 0.22, 0.07, 'triangle');
  } catch {
    /* no sound available */
  }
}

/** A soft tick for every button press anywhere in the app. */
export function installTapSounds() {
  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('button, [role="button"], a, [role="menuitem"], [role="tab"]');
      if (el && !(el as HTMLButtonElement).disabled) sfx('tap');
    },
    true,
  );
}
