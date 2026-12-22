/** A short tick under the thumb. */
export const haptic = (ms = 12) => { try { navigator.vibrate?.(ms); } catch { /* not every phone */ } };
let ctx: AudioContext | null = null;
/** Two soft notes for a sale (Settings, "Sound on sale"; off by default). */
export function ding() {
  try {
    ctx ??= new AudioContext();
    const t = ctx.currentTime;
    for (const [f, at] of [[660, 0], [990, 0.09]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.18, t + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(t + at);
      o.stop(t + at + 0.25);
    }
  } catch { /* sound is optional */ }
}
