/**
 * A beat-locked soundtrack for a film made from scratch: an original music bed whose energy follows the
 * film's sections, plus effects placed on its cues. Everything is computed here, so there is nothing to
 * download, licence or credit. Same input, same samples.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loudness, need, run } from './media.js';

const SR = 48000;
const TAU = Math.PI * 2;

export interface ScoreSection {
  /** Beats from the start of the film. */
  from: number;
  to: number;
  /** 0 silence, 1 plucks only, 2 adds drums and bass, 3 adds chords, 4 adds the lead tune. */
  level: number;
}
export interface ScoreCue {
  /** Seconds. */
  t: number;
  name: string;
  /** 0-1 */
  gain?: number;
  /** Raises a tonal effect by scale steps, for climbing runs. */
  step?: number;
}
export interface ScoreSpec {
  bpm: number;
  duration: number;
  sections: ScoreSection[];
  cues: ScoreCue[];
  /** Beat where the music resolves on the home chord and rings out. */
  end?: number;
  /** Home key as a MIDI note, 60 = C. */
  key?: number;
  lufs?: number;
  /** Effects level against the music, dB. */
  sfxDb?: number;
}

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const PENTA = [0, 2, 4, 7, 9];
const penta = (k: number) => PENTA[((k % 5) + 5) % 5] + 12 * Math.floor(k / 5);

/** Repeatable noise, -1..1. */
function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return s / 2147483648;
  };
}
/** Band-limited saw step correction (polyBLEP). */
const blep = (p: number, d: number) => (p < d ? ((p /= d), p + p - p * p - 1) : p > 1 - d ? ((p = (p - 1) / d), p * p + p + p + 1) : 0);
const saw = (p: number, d: number) => 2 * p - 1 - blep(p, d);
const pulse = (p: number, d: number, w: number) => (p < w ? 1 : -1) + blep(p, d) - blep((p + 1 - w) % 1, d);

/** State-variable filter; returns [low, band, high]. */
function svf() {
  let a = 0;
  let b = 0;
  return (x: number, f: number, q = 0.8): [number, number, number] => {
    const g = Math.tan((Math.PI * Math.min(f, SR * 0.45)) / SR);
    const k = 1 / q;
    const v1 = (a + g * (x - b)) / (1 + g * (g + k));
    const v2 = b + g * v1;
    a = 2 * v1 - a;
    b = 2 * v2 - b;
    return [v2, v1, x - k * v1 - v2];
  };
}

class Bus {
  L: Float32Array;
  R: Float32Array;
  constructor(public n: number) {
    this.L = new Float32Array(n);
    this.R = new Float32Array(n);
  }
  /** Render `f(x, i)` (x = seconds since t) and mix it in; `sends` get a share for reverb and echo. */
  add(t: number, len: number, gain: number, pan: number, f: (x: number, i: number) => number, sends: Array<[Bus, number]> = []) {
    const a = Math.round(t * SR);
    const l = gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const r = gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const n = Math.round(len * SR);
    for (let i = 0; i < n; i++) {
      const j = a + i;
      const tail = Math.min(1, (n - i) / 240); // 5 ms release, so nothing ends in a click
      const v = f(i / SR, i) * tail;
      if (j < 0 || j >= this.n) continue;
      this.L[j] += v * l;
      this.R[j] += v * r;
      for (const [b, s] of sends) {
        b.L[j] += v * l * s;
        b.R[j] += v * r * s;
      }
    }
  }
  mix(o: Bus, g: number | Float32Array) {
    for (let i = 0; i < this.n; i++) {
      const k = typeof g === 'number' ? g : g[i];
      this.L[i] += o.L[i] * k;
      this.R[i] += o.R[i] * k;
    }
  }
}

function reverb(input: Bus, room = 0.8, damp = 0.35): Bus {
  const out = new Bus(input.n);
  const comb = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116];
  const all = [225, 556, 441, 341];
  for (const [src, dst, off] of [[input.L, out.L, 0], [input.R, out.R, 23]] as Array<[Float32Array, Float32Array, number]>) {
    const cb = comb.map((c) => ({ b: new Float32Array(Math.round((c + off) * 1.088)), i: 0, s: 0 }));
    const ab = all.map((c) => ({ b: new Float32Array(Math.round((c + off) * 1.088)), i: 0 }));
    for (let n = 0; n < input.n; n++) {
      let v = 0;
      for (const c of cb) {
        const y = c.b[c.i];
        c.s = y * (1 - damp) + c.s * damp;
        c.b[c.i] = src[n] * 0.12 + c.s * room;
        c.i = (c.i + 1) % c.b.length;
        v += y;
      }
      for (const a of ab) {
        const y = a.b[a.i];
        a.b[a.i] = v + y * 0.5;
        a.i = (a.i + 1) % a.b.length;
        v = y - v;
      }
      dst[n] = v * 0.5;
    }
  }
  return out;
}

/** Echo that alternates sides. */
function pingPong(input: Bus, seconds: number, fb = 0.38): Bus {
  const out = new Bus(input.n);
  const d = Math.round(seconds * SR);
  for (let i = d; i < input.n; i++) {
    out.L[i] = (input.L[i - d] + input.R[i - d]) * 0.5 + out.R[i - d] * fb;
    out.R[i] = out.L[i - d] * fb * 1.6;
  }
  return out;
}

// ------------------------------------------------------------------ effects

type Fx = (b: Bus, rv: Bus, t: number, g: number, k: number, key: number) => void;
const noiseHit = (b: Bus, t: number, len: number, g: number, f0: number, f1: number, decay: number, q = 1, band = 1, sends: Array<[Bus, number]> = [], pan = 0) => {
  const n = rng(Math.round(t * 1000) + f0);
  const f = svf();
  b.add(t, len, g, pan, (x) => f(n(), f1 + (f0 - f1) * Math.exp(-x * decay), q)[band] * Math.exp(-x * decay) * Math.min(1, x * 900), sends);
};
const tone = (b: Bus, t: number, len: number, g: number, f0: number, f1: number, bend: number, decay: number, sends: Array<[Bus, number]> = [], harm = 0) => {
  let p = 0;
  b.add(t, len, g, 0, (x) => {
    p += (f1 + (f0 - f1) * Math.exp(-x * bend)) / SR;
    return (Math.sin(TAU * p) + harm * Math.sin(TAU * p * 2.01)) * Math.exp(-x * decay) * Math.min(1, x * 700);
  }, sends);
};
const sweep = (b: Bus, rv: Bus, t: number, len: number, g: number, lo: number, hi: number, peak: number) => {
  const n = rng(Math.round(t * 997));
  const f = svf();
  const pan = 0;
  b.add(t - len * peak, len, g, pan, (x) => {
    const u = x / len;
    const e = u < peak ? (u / peak) ** 2.2 : ((1 - u) / (1 - peak)) ** 1.6;
    return f(n(), lo + (hi - lo) * e, 1.1)[1] * e;
  }, [[rv, 0.25]]);
};

export const EFFECTS: Record<string, Fx> = {
  tick: (b, _r, t, g) => { noiseHit(b, t, 0.05, 0.5 * g, 5200, 3000, 120, 2); tone(b, t, 0.05, 0.22 * g, 1900, 1500, 60, 90); },
  click: (b, _r, t, g) => noiseHit(b, t, 0.03, 0.6 * g, 6500, 4500, 220, 2.5),
  type: (b, _r, t, g) => { const v = 0.8 + 0.2 * Math.sin(t * 91); noiseHit(b, t, 0.04, 0.55 * g * v, 3800 + 900 * Math.sin(t * 57), 2200, 150, 2); tone(b, t, 0.03, 0.14 * g, 420, 260, 80, 110); },
  pop: (b, r, t, g, k, key) => tone(b, t, 0.16, 0.42 * g, hz(key + 24 + penta(k)) * 0.55, hz(key + 24 + penta(k)), 55, 26, [[r, 0.15]]),
  pock: (b, r, t, g) => { tone(b, t, 0.14, 0.55 * g, 760, 340, 45, 30, [[r, 0.15]]); noiseHit(b, t, 0.03, 0.4 * g, 3200, 1600, 160); },
  ping: (b, r, t, g) => { tone(b, t, 0.1, 0.5 * g, 1250, 1050, 60, 42, [[r, 0.3]], 0.3); noiseHit(b, t, 0.02, 0.4 * g, 5200, 3600, 260); },
  pong: (b, r, t, g) => { tone(b, t, 0.11, 0.5 * g, 980, 800, 60, 38, [[r, 0.3]], 0.3); noiseHit(b, t, 0.02, 0.4 * g, 4200, 3000, 260); },
  step: (b, _r, t, g) => { tone(b, t, 0.1, 0.5 * g, 190, 85, 40, 34); noiseHit(b, t, 0.04, 0.3 * g, 1800, 700, 110); },
  thud: (b, r, t, g) => { tone(b, t, 0.42, 0.95 * g, 150, 46, 26, 9); noiseHit(b, t, 0.12, 0.55 * g, 1500, 250, 45, 0.8, 0, [[r, 0.3]]); },
  slam: (b, r, t, g) => { tone(b, t, 0.6, 0.95 * g, 170, 44, 22, 6.5); noiseHit(b, t, 0.35, 0.5 * g, 5200, 500, 18, 0.7, 0, [[r, 0.6]]); noiseHit(b, t, 0.03, 0.5 * g, 6000, 3000, 180); },
  stamp: (b, r, t, g) => { tone(b, t, 0.2, 0.85 * g, 240, 70, 36, 18); noiseHit(b, t, 0.09, 0.6 * g, 2600, 500, 60, 0.9, 0, [[r, 0.35]]); },
  whoosh: (b, r, t, g) => sweep(b, r, t + 0.07, 0.42, 0.6 * g, 260, 2600, 0.42),
  swish: (b, r, t, g) => sweep(b, r, t + 0.04, 0.24, 0.55 * g, 900, 5200, 0.45),
  splash: (b, r, t, g) => { sweep(b, r, t + 0.08, 0.7, 0.55 * g, 350, 2100, 0.25); for (let i = 0; i < 7; i++) tone(b, t + 0.12 + i * 0.055 + 0.02 * Math.sin(i * 7), 0.07, 0.13 * g, 500 + 170 * ((i * 5) % 7), 1100 + 170 * ((i * 5) % 7), 30, 40, [[r, 0.5]]); },
  coin: (b, r, t, g, _k, key) => { for (const [d, m, l] of [[0, 28, 0.09], [0.075, 36, 0.5]]) { const f = hz(key + m) / SR; let p = 0; b.add(t + d, l, 0.17 * g, 0, (x) => { p = (p + f) % 1; return pulse(p, f, 0.5) * Math.exp(-x * (m > 30 ? 8 : 4)); }, [[r, 0.35]]); } },
  fail: (b, r, t, g, _k, key) => { for (const [d, m] of [[0, 3], [0.11, -3]]) { const f = hz(key + m) / SR; let p = 0; b.add(t + d, d ? 0.26 : 0.1, 0.2 * g, 0, (x) => { p = (p + f * (1 - x * 0.5)) % 1; return pulse(p, f, 0.35) * Math.exp(-x * 7); }, [[r, 0.15]]); } },
  select: (b, r, t, g, _k, key) => { noiseHit(b, t, 0.03, 0.6 * g, 5200, 3000, 200); [24, 28, 31].forEach((m, i) => tone(b, t + 0.03 + i * 0.045, 0.3, 0.24 * g, hz(key + m), hz(key + m), 1, 11, [[r, 0.35]], 0.2)); },
  ripple: (b, r, t, g, _k, key) => { for (let i = 0; i < 8; i++) tone(b, t + i * 0.045, 0.2, 0.15 * g, hz(key + 24 + penta(i)), hz(key + 24 + penta(i)), 1, 16, [[r, 0.45]], 0.25); },
  glass: (b, r, t, g, k, key) => { const f = hz(key + 24 + penta(k)); tone(b, t, 0.35, 0.22 * g, f, f, 1, 13, [[r, 0.35]], 0.35); tone(b, t, 0.12, 0.12 * g, f * 2.76, f * 2.76, 1, 35); noiseHit(b, t, 0.02, 0.25 * g, 6000, 4000, 240); },
  boing: (b, r, t, g) => { let p = 0; b.add(t, 0.55, 0.3 * g, 0, (x) => { p += (250 + 70 * Math.sin(TAU * 9 * x) * Math.exp(-x * 3) + 140 * x) / SR; return Math.sin(TAU * p) * Math.exp(-x * 5.5); }, [[r, 0.2]]); },
  freeze: (b, r, t, g) => { noiseHit(b, t, 0.025, 0.7 * g, 5000, 3000, 200); noiseHit(b, t + 0.07, 0.03, 0.6 * g, 3200, 1800, 170); tone(b, t, 0.3, 0.12 * g, 2100, 2100, 1, 12, [[r, 0.6]]); },
  riser: (b, r, t, g) => { const n = rng(5); const f = svf(); let p = 0; b.add(t, 0.75, 0.42 * g, 0, (x) => { const u = x / 0.75; p += (170 + 520 * u * u) / SR; return (f(n(), 500 + 6500 * u * u, 1.4)[1] * 0.8 + Math.sin(TAU * p) * 0.25) * u ** 1.7; }, [[r, 0.3]]); },
  skid: (b, r, t, g) => { const n = rng(77); const f = svf(); b.add(t, 0.62, 0.5 * g, 0, (x) => f(n(), 1900 - 1300 * x + 160 * Math.sin(TAU * 31 * x), 7)[1] * 0.34 * Math.exp(-x * 2.6) * Math.min(1, x * 60), [[r, 0.2]]); },
  fall: (b, r, t, g) => { let p = 0; b.add(t, 0.75, 0.2 * g, 0, (x) => { p += (900 * Math.exp(-x * 2.6)) / SR; return Math.sin(TAU * p) * Math.exp(-x * 2.4); }, [[r, 0.35]]); sweep(b, r, t + 0.3, 0.8, 0.35 * g, 250, 1700, 0.4); },
  crash: (b, r, t, g) => {
    tone(b, t, 1.1, 1.15 * g, 190, 38, 20, 4.2);
    noiseHit(b, t, 0.9, 0.95 * g, 7000, 350, 8, 0.6, 0, [[r, 0.6]]);
    noiseHit(b, t + 0.045, 0.3, 0.6 * g, 3200, 700, 20, 1.2, 1, [[r, 0.4]]);
    const n = rng(13);
    for (let i = 0; i < 16; i++) { const f = 700 + 2400 * Math.abs(n()); tone(b, t + 0.12 + 0.75 * Math.abs(n()) ** 1.3, 0.09, 0.16 * g * (1 - i / 22), f * 1.3, f, 40, 42, [[r, 0.35]]); }
  },
};

// ------------------------------------------------------------------ music

/** IV - V - iii - vi, a bar each; the film's `end` lands on I. */
const CHORDS = [[5, 9, 12, 16], [7, 11, 14, 16], [4, 7, 11, 14], [9, 12, 16, 19]];
const BASS = [5, 7, 4, 9];
/** [beat, length, semitones above the key an octave up] per bar of the tune. */
const TUNE: Array<Array<[number, number, number]>> = [
  [[0, 0.5, 4], [0.5, 0.25, 7], [0.75, 0.75, 9], [1.5, 0.5, 7], [2, 0.5, 4], [2.5, 0.5, 2], [3, 0.75, 0]],
  [[0, 0.5, 2], [0.5, 0.25, 4], [0.75, 0.75, 7], [1.5, 0.75, 2], [2.5, 0.5, -1], [3, 0.9, 2]],
  [[0, 0.5, 4], [0.5, 0.25, 7], [0.75, 0.75, 11], [1.5, 0.5, 9], [2, 0.5, 7], [2.5, 0.5, 4], [3, 0.75, 2]],
  [[0, 0.75, 4], [0.75, 0.75, 0], [1.5, 0.75, -3], [2.5, 0.25, 0], [2.75, 0.25, 2], [3, 0.9, 4]],
];

function music(s: ScoreSpec, n: number): Bus {
  const B = 60 / s.bpm;
  const key = s.key ?? 60;
  const drums = new Bus(n), ducked = new Bus(n), plucks = new Bus(n), rv = new Bus(n), ec = new Bus(n);
  const duck = new Float32Array(n).fill(1);
  const last = Math.ceil(Math.min(s.end ?? Infinity, s.duration / B));
  const level = (b: number) => s.sections.find((q) => b >= q.from - 1e-6 && b < q.to - 1e-6)?.level ?? 0;
  const kick = (t: number, g = 1) => {
    let p = 0;
    drums.add(t, 0.34, 0.6 * g, 0, (x) => ((p += (47 + 150 * Math.exp(-x * 34)) / SR), Math.sin(TAU * p) * Math.exp(-x * 8.5) * Math.min(1, x * 1500)));
    noiseHit(drums, t, 0.015, 0.25 * g, 4200, 2500, 300);
    const a = Math.round(t * SR);
    for (let i = 0; i < 0.36 * SR && a + i < n; i++) if (a + i >= 0) duck[a + i] = Math.min(duck[a + i], 1 - 0.72 * g * Math.exp(-i / SR / 0.1) * Math.min(1, i / 200));
  };
  const clap = (t: number, g = 1) => { for (const d of [0, 0.011, 0.023]) noiseHit(drums, t + d, 0.03, 0.4 * g, 1900, 1500, 90, 1.1); noiseHit(drums, t + 0.03, 0.22, 0.5 * g, 2100, 1300, 20, 0.9, 1, [[rv, 0.35]]); };
  const hat = (t: number, g: number, open = false) => noiseHit(drums, t, open ? 0.2 : 0.06, 0.3 * g, 9500, 8000, open ? 18 : 75, 0.8, 2, [], 0.18);
  const bass = (t: number, len: number, m: number, g: number) => { const f = hz(m) / SR; let p = 0; const lp = svf(); ducked.add(t, len, 0.33 * g, 0, (x) => { p = (p + f) % 1; return (lp(pulse(p, f, 0.42) * 0.6, 190 + 1100 * Math.exp(-x * 13), 1.4)[0] + 0.42 * Math.sin(TAU * p)) * Math.min(1, x * 300) * Math.exp(-x * 1.8); }); };
  const stab = (t: number, len: number, ch: number[], g: number, open: number, atk = 400) => ch.forEach((m, i) => [-0.11, 0.1].forEach((det, d) => {
    const f = hz(key + m + det) / SR; let p = (i * 0.37 + d * 0.51) % 1; const lp = svf();
    ducked.add(t, len, 0.17 * g, (d ? 0.95 : -0.95) * (0.7 + i * 0.1), (x) => { p = (p + f) % 1; return lp(saw(p, f), 380 + open * Math.exp(-x * 5), 1)[0] * Math.min(1, x * atk) * Math.exp(-x * (atk < 100 ? 0.5 : 4.5)); }, [[rv, 0.3]]);
  }));
  const pluck = (t: number, m: number, g: number, pan: number) => { const f = hz(m) / SR; let p = 0; const lp = svf(); plucks.add(t, 0.34, 0.2 * g, pan, (x) => { p = (p + f) % 1; return lp(pulse(p, f, 0.5), 700 + 4200 * Math.exp(-x * 24), 1.2)[0] * Math.exp(-x * 12) * Math.min(1, x * 900); }, [[ec, 0.5], [rv, 0.2]]); };
  const lead = (t: number, len: number, m: number, g: number) => { const f = hz(m) / SR; let p = 0; const lp = svf(); plucks.add(t, len, 0.19 * g, 0, (x) => { p = (p + f * (1 + 0.004 * Math.sin(TAU * 5.5 * x) * Math.min(1, x * 4))) % 1; return lp(pulse(p, f, 0.28), 3800, 0.9)[0] * Math.min(1, x * 250) * Math.exp(-x * 2.2); }, [[ec, 0.32], [rv, 0.18]]); };

  for (let b = 0; b < last; b++) {
    const t = b * B, l = level(b), bar = Math.floor(b / 4) % 4, q = b % 4, ch = CHORDS[bar];
    for (let i = 0; i < 4; i++) { // plucks in sixteenths, resting on some
      const u = b + i / 4;
      if (level(u) < 1 || u >= last) continue;
      const k = (q * 4 + i) % 16;
      if ([0, 3, 6, 8, 10, 11, 14].includes(k) || (l >= 3 && k % 2 === 0)) pluck(u * B, key + 12 + ch[[0, 2, 1, 3, 2, 1, 3, 0][k % 8]], (k % 4 === 0 ? 1 : 0.75) * (l >= 4 ? 0.7 : 1), k % 2 ? 0.75 : -0.65);
      if (l >= 3) hat(u * B, i % 2 ? 0.28 : 0.45);
    }
    if (l < 1) continue;
    if (l === 1) { if (q === 0) { bass(t, B * 1.6, key - 24 + BASS[bar], 0.55); stab(t, B * 3.9, ch, 0.5, 500, 6); } if (level(b + 0.5) >= 1) hat(t + B / 2, 0.35); continue; }
    kick(t);
    if (q % 2) clap(t, l >= 3 ? 1 : 0.75);
    if (level(b + 0.5) >= 2) { hat(t + B / 2, 0.85, true); bass(t + B * 0.5, B * 0.24, key - 24 + BASS[bar], 1); bass(t + B * 0.75, B * 0.22, key - (q === 3 ? 12 : 24) + BASS[bar], 0.8); }
    if (q === 0) bass(t, B * 0.4, key - 24 + BASS[bar], 0.7);
    if (l === 2 && q === 0) stab(t, B * 3.9, ch, 0.42, 700, 8);
    if (l >= 3 && q === 0) stab(t, B * 3.95, ch, 0.5, 900, 12);
    if (l >= 3) for (const [a, len] of [[0, 0.6], [0.75, 0.4], [1.5, 0.6], [2.5, 0.35], [3.25, 0.5]]) if (Math.floor(a) === q && level(Math.floor(b / 4) * 4 + a) >= 3) stab((Math.floor(b / 4) * 4 + a) * B, len * B * 1.5, ch, 1, l >= 4 ? 4200 : 2600);
    if (l >= 4) for (const [a, len, m] of TUNE[bar]) if (Math.floor(a) === q) lead((b - q + a) * B, len * B, key + 12 + m, 1);
    // a short roll into a stronger section
    if (level(b + 1) > l || (l >= 3 && b % 16 === 15)) for (let i = 1; i < 4; i++) clap(t + (i * B) / 4, 0.25 + i * 0.16);
    if (b > 0 && l >= 3 && level(b - 1) < l) noiseHit(drums, t, 1.6, 0.34, 9000, 6500, 2.6, 0.7, 2, [[rv, 0.3]]);
  }
  const m = new Bus(n);
  m.mix(drums, 0.95);
  m.mix(ducked, duck);
  const soft = duck.map((d) => 0.55 + 0.45 * d);
  m.mix(plucks, soft);
  m.mix(pingPong(ec, B * 0.75), soft);
  m.mix(reverb(rv), 1.1);
  // silence means silence: close the bus (echo and reverb too) through level-0 sections
  const gate = new Float32Array(n).fill(1);
  for (const q of s.sections) if (q.level <= 0) for (let i = Math.round(q.from * B * SR), e = Math.min(n, Math.round(q.to * B * SR)), a = i; i < e; i++) if (i >= 0) gate[i] = Math.max(0, 1 - (i - a) / (0.012 * SR));
  const out = new Bus(n);
  out.mix(m, gate);
  if (s.end !== undefined) {
    const e = new Bus(n), er = new Bus(n), t = s.end * B;
    [0, 4, 7, 12, 14, 19].forEach((k, i) => { const f = hz(key + 12 + k) / SR; let p = 0; const lp = svf(); e.add(t + i * 0.035, 3.2, 0.13, (i % 2 ? 1 : -1) * 0.15 * i, (x) => { p = (p + f) % 1; return lp(pulse(p, f, 0.5) * 0.5 + Math.sin(TAU * p) * 0.6, 600 + 3600 * Math.exp(-x * 5), 0.9)[0] * Math.exp(-x * 1.7) * Math.min(1, x * 500); }, [[er, 0.55]]); });
    [-24, -12].forEach((k) => { const f = hz(key + k) / SR; let p = 0; e.add(t, 2.8, 0.26, 0, (x) => ((p += f), Math.sin(TAU * p) * Math.exp(-x * 1.5) * Math.min(1, x * 200))); });
    out.mix(e, 1);
    out.mix(reverb(er, 0.86), 0.8);
  }
  return out;
}

function wav(b: Bus, gain = 1): Buffer {
  const o = Buffer.alloc(44 + b.n * 4);
  o.write('RIFF', 0); o.writeUInt32LE(36 + b.n * 4, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(2, 22);
  o.writeUInt32LE(SR, 24); o.writeUInt32LE(SR * 4, 28); o.writeUInt16LE(4, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(b.n * 4, 40);
  const q = (v: number) => Math.round(Math.max(-1, Math.min(1, v * gain)) * 32767);
  for (let i = 0; i < b.n; i++) { o.writeInt16LE(q(b.L[i]), 44 + i * 4); o.writeInt16LE(q(b.R[i]), 46 + i * 4); }
  return o;
}

/** Write music.wav, sfx.wav and the mastered score.wav into `dir`. */
export async function makeScore(dir: string, s: ScoreSpec, signal?: AbortSignal) {
  const unknown = [...new Set(s.cues.map((c) => c.name).filter((c) => !EFFECTS[c]))];
  if (unknown.length) throw new Error(`Unknown effect(s): ${unknown.join(', ')}. Available: ${Object.keys(EFFECTS).join(', ')}`);
  mkdirSync(dir, { recursive: true });
  const n = Math.round(s.duration * SR);
  const mus = music(s, n);
  const fx = new Bus(n), rv = new Bus(n);
  for (const c of s.cues) EFFECTS[c.name](fx, rv, c.t, c.gain ?? 0.7, c.step ?? 0, s.key ?? 60);
  fx.mix(reverb(rv, 0.74), 0.7);
  const k = 10 ** ((3 + (s.sfxDb ?? 0)) / 20);
  const mix = new Bus(n);
  mix.mix(mus, 1);
  mix.mix(fx, k);
  let peak = 0;
  for (let i = 0; i < n; i++) { // gentle saturation glues the mix; last 30 ms fade so the file ends clean
    const f = Math.min(1, (n - i) / (0.03 * SR));
    mix.L[i] = Math.tanh(mix.L[i] * 0.8) * f;
    mix.R[i] = Math.tanh(mix.R[i] * 0.8) * f;
    peak = Math.max(peak, Math.abs(mix.L[i]), Math.abs(mix.R[i]));
  }
  const files = { music: join(dir, 'music.wav'), sfx: join(dir, 'sfx.wav'), score: join(dir, 'score.wav') };
  writeFileSync(files.music, wav(mus, 0.7));
  writeFileSync(files.sfx, wav(fx, 0.7 * k));
  const raw = join(dir, 'premaster.wav');
  writeFileSync(raw, wav(mix, 0.9 / Math.max(peak, 1e-6)));
  const target = s.lufs ?? -14;
  let gain = target - ((await loudness(raw, signal)).lufs ?? target);
  let l = {} as Awaited<ReturnType<typeof loudness>>;
  for (let pass = 0; pass < 3; pass++) {
    // limit at 4x the sample rate so peaks between samples are caught too
    // -3 dB leaves room for AAC overshoot: with higher peaks the renderer turns the whole score down
    await run(need('ffmpeg'), ['-hide_banner', '-y', '-i', raw, '-af', `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=0.7:attack=2:release=60:level=false,aresample=48000`, '-c:a', 'pcm_s16le', files.score], { signal });
    l = await loudness(files.score, signal);
    const off = target - (l.lufs ?? target);
    if (Math.abs(off) < 0.3) break;
    gain += off;
  }
  return { files, loudness: l, effects: s.cues.length };
}
