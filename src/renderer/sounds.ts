import { S } from './state';
/** Typewriter sounds, synthesised so there is nothing to load: a noise click plus a short body thump. */
let ctx: AudioContext | null = null; let noise: AudioBuffer;
function burst(t: number, freq: number, q: number, len: number, vol: number) { const c = ctx!; const s = c.createBufferSource(); s.buffer = noise; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(c.destination); s.start(t, Math.random() * 0.5, len + 0.02); }
function tone(t: number, f: number, len: number, vol: number) { const c = ctx!; const o = c.createOscillator(); o.frequency.setValueAtTime(f, t); const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(c.destination); o.start(t); o.stop(t + len); }
export let played = 0;
export function click(k: 'key' | 'enter' | 'space' | 'back') {
  if (!S.settings.sounds) return; if (!ctx) { ctx = new AudioContext(); noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + 0.002, v = S.settings.soundVolume, j = 0.9 + Math.random() * 0.2; played++;
  if (k === 'enter') { burst(t, 900, 0.8, 0.09, v); tone(t + 0.05, 2100, 0.5, v * 0.12); tone(t + 0.05, 3150, 0.35, v * 0.05); return; }
  burst(t, (k === 'space' ? 1100 : 2600) * j, 1.1, 0.035, v * 0.9); tone(t, (k === 'space' ? 95 : 150) * j, 0.05, v * 0.35); burst(t + 0.045, 4200 * j, 2, 0.015, v * 0.25);
}
