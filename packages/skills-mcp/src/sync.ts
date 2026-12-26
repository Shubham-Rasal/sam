/** Line up two recordings of the same take, and steady a picture whose exposure pumps. */
import { spawn } from 'node:child_process';
import { need, run } from './media.js';
import { round } from './transcript.js';

/** Raw output of an ffmpeg command. */
export function pipe(args: string[], signal?: AbortSignal): Promise<Buffer> {
  return new Promise((res, rej) => {
    const p = spawn(need('ffmpeg'), ['-v', 'error', ...args, '-'], { stdio: ['ignore', 'pipe', 'pipe'], signal });
    const out: Buffer[] = [];
    let err = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', rej);
    p.on('close', (code) => (code ? rej(new Error(`ffmpeg exited ${code}: ${err.trim().slice(-600)}`)) : res(Buffer.concat(out))));
  });
}

const RATE = 8000;
const HOP = 40; // 5 ms

/** How loud the voice band is every 5 ms, dB. */
async function envelope(path: string, signal?: AbortSignal): Promise<Float64Array> {
  const b = await pipe(['-i', path, '-map', '0:a:0', '-ac', '1', '-ar', String(RATE), '-af', 'highpass=f=200,lowpass=f=3400', '-f', 's16le'], signal);
  const n = Math.floor(b.length / 2 / HOP);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (let k = i * HOP; k < (i + 1) * HOP; k++) e += (b.readInt16LE(k * 2) / 32768) ** 2;
    out[i] = 10 * Math.log10(e / HOP + 1e-9);
  }
  // Room noise differs between two microphones: flatten each one's own floor so only the speech is compared.
  const floor = Float64Array.from(out).sort()[Math.floor(n * 0.2)] + 6;
  return out.map((x) => Math.max(x, floor));
}

const coarse = (x: Float64Array, by: number) => Float64Array.from({ length: Math.floor(x.length / by) }, (_, i) => { let s = 0; for (let k = 0; k < by; k++) s += x[i * by + k]; return s / by; });

/** Correlation of a[i] with b[i + lag] over their overlap. */
function match(a: Float64Array, b: Float64Array, lag: number, from = 0, to = a.length): number {
  let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  for (let i = Math.max(from, -lag), end = Math.min(to, b.length - lag); i < end; i++) {
    const x = a[i], y = b[i + lag];
    n++; sa += x; sb += y; aa += x * x; bb += y * y; ab += x * y;
  }
  const d = Math.sqrt((aa - (sa * sa) / n) * (bb - (sb * sb) / n));
  return n && d > 0 ? (ab - (sa * sb) / n) / d : 0;
}

function best(a: Float64Array, b: Float64Array, lo: number, hi: number, minOverlap: number, from?: number, to?: number) {
  let r = -1, lag = 0;
  for (let l = lo; l <= hi; l++) {
    if (Math.min(a.length, b.length - l) - Math.max(0, -l) < minOverlap) continue;
    const m = match(a, b, l, from, to);
    if (m > r) { r = m; lag = l; }
  }
  return { lag, r };
}

/** Time in `other` minus time in `source` for the same moment, from the shape of the speech in both. */
export async function findOffset(source: string, other: string, signal?: AbortSignal): Promise<{ offset: number; match: number; drift: number }> {
  const [a, b] = await Promise.all([envelope(source, signal), envelope(other, signal)]);
  const BY = 20; // 0.1 s steps over every possible lag, then 5 ms steps around the best
  const ca = coarse(a, BY), cb = coarse(b, BY);
  const rough = best(ca, cb, -ca.length + 1, cb.length - 1, Math.min(ca.length, cb.length) * 0.3);
  const near = rough.lag * BY;
  const fine = best(a, b, near - 40, near + 40, 200);
  // Same take: 0.8 and up, even with a noisy camera. Two unrelated recordings reach 0.55 by chance.
  if (fine.r < 0.65) throw new Error(`Could not line up the two recordings (best match ${fine.r.toFixed(2)} of 1). Are they the same take? Give the offset yourself: find_phrase the same words in both transcripts, offset = time in the audio file - time in the source.`);
  // Two devices' clocks can run apart over a long take: compare the start with the end.
  const from = Math.max(0, -fine.lag), to = Math.min(a.length, b.length - fine.lag), part = Math.floor((to - from) / 3);
  const head = best(a, b, fine.lag - 60, fine.lag + 60, 200, from, from + part), tail = best(a, b, fine.lag - 60, fine.lag + 60, 200, to - part, to);
  const drift = head.r > 0.5 && tail.r > 0.5 ? round(((tail.lag - head.lag) * HOP) / RATE) : 0;
  return { offset: round((fine.lag * HOP) / RATE), match: round(fine.r, 2), drift };
}

/** Mean picture level (luma, 16-235) of every frame at `fps`. */
export async function lumaTrack(path: string, fps: number, signal?: AbortSignal): Promise<Float64Array> {
  const W = 32, H = 18;
  const b = await pipe(['-i', path, '-map', '0:v:0', '-an', '-vf', `fps=${fps},scale=${W}:${H}:flags=area,format=yuv420p,extractplanes=y`, '-f', 'rawvideo'], signal);
  return Float64Array.from({ length: Math.floor(b.length / (W * H)) }, (_, i) => { let s = 0; for (let k = i * W * H; k < (i + 1) * W * H; k++) s += b[k]; return s / (W * H); });
}

/** ffmpeg sendcmd lines that hold a piece starting at `from` at the level `target`, driving a filter named eq@steady. */
export function steadyCommands(track: Float64Array, target: number, fps: number, from: number, frames: number): string {
  const lines: string[] = [];
  for (let i = 0; i < frames; i++) {
    const y = track[Math.min(track.length - 1, Math.round(from * fps) + i)];
    const g = Math.max(0.6, Math.min(1.7, (target - 16) / Math.max(1, y - 16)));
    lines.push(`${Math.max(0, (i - 0.5) / fps).toFixed(4)} eq@steady contrast ${g.toFixed(4)}, eq@steady brightness ${((g - 1) * 0.4375).toFixed(4)};`);
  }
  return lines.join('\n') + '\n';
}

/** The loudest 3 s of a file, LUFS: what decides whether a music bed gets in the way. */
export async function loudestStretch(path: string, signal?: AbortSignal): Promise<number> {
  const { stdout } = await run(need('ffmpeg'), ['-v', 'error', '-i', path, '-map', '0:a:0', '-af', 'aformat=channel_layouts=stereo,ebur128=metadata=1,ametadata=mode=print:key=lavfi.r128.S:file=-', '-f', 'null', '-'], { signal });
  const all = [...stdout.matchAll(/r128\.S=(-?[\d.]+)/g)].map((m) => Number(m[1]));
  if (!all.length) throw new Error(`Could not measure ${path}`);
  return Math.max(...all);
}
