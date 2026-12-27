/** Read a talking clip before planning effects on it: where the head is, where shots change, what numbers are
 *  said, how fast the speech is. All local (ffmpeg + HyperFrames' face measure). */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { need, probe, run, TO_JPEG } from './media.js';
import { round, type Word } from './transcript.js';

export type Box = [number, number, number, number];

export interface Analysis {
  video: string;
  duration: number;
  width: number;
  height: number;
  /** Head boxes about once a second, as fractions of the frame: [x, y, w, h]. */
  heads: Array<{ t: number; box: Box }>;
  /** The typical head box and the share of the frame free on each side of it. */
  head?: { box: Box; free: { left: number; right: number; above: number; below: number } };
  /** Seconds where the picture cuts. */
  shots: number[];
  /** Numbers that are said, with the second they are said at. */
  numbers: Array<{ t: number; text: string }>;
  wordsPerSecond?: number;
  /** About how many effects this clip wants (one every 4 s or so, more for fast speech). */
  target_effects: number;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/** Head boxes from `hyperframes measure face` (OpenCV face detector, local). */
export async function faces(video: string, opts: { start?: number; end?: number; samples?: number; signal?: AbortSignal } = {}): Promise<Array<{ t: number; box: Box }>> {
  const args = ['measure', 'face', video, '--samples', String(opts.samples ?? 8)];
  if (opts.start !== undefined) args.push('--start', String(opts.start));
  if (opts.end !== undefined) args.push('--end', String(opts.end));
  const r = await run(need('hyperframes'), args, { signal: opts.signal, allowFail: true });
  try {
    const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
    return (j.boxes ?? []).filter((b: any) => Array.isArray(b.box)).map((b: any) => ({ t: round(b.t, 2), box: b.box.map((x: number) => round(x, 4)) as Box }));
  } catch {
    return [];
  }
}

const UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const SCALES = ['hundred', 'thousand', 'million', 'billion', 'trillion', 'lakh', 'crore', 'percent', 'x', 'k'];

/** Numbers as said: digits ("145", "$2.4m", "10x") and spelled runs ("twenty two thousand"). "one" alone is not a figure. */
export function spokenNumbers(words: Word[]): Array<{ t: number; text: string }> {
  const out: Array<{ t: number; text: string }> = [];
  const clean = (w: string) => w.toLowerCase().replace(/[^a-z0-9$%.,]/g, '').replace(/[.,]+$/, '');
  for (let i = 0; i < words.length; i++) {
    const w = clean(words[i].w);
    if (/\d/.test(w)) {
      const t = words[i].s;
      let text = words[i].w.replace(/[.,;:!?]+$/, '');
      const next = words[i + 1] ? clean(words[i + 1].w) : '';
      if (SCALES.includes(next) || next === 'percent') text += ' ' + words[++i].w.replace(/[.,;:!?]+$/, '');
      out.push({ t, text });
      continue;
    }
    if (UNITS.includes(w) || TENS.includes(w)) {
      const start = i;
      const run_: string[] = [];
      while (i < words.length && (UNITS.includes(clean(words[i].w)) || TENS.includes(clean(words[i].w)) || (run_.length > 0 && [...SCALES, 'and', 'point'].includes(clean(words[i].w))))) {
        run_.push(clean(words[i].w));
        i++;
      }
      i--;
      while (run_.length && ['and', 'point'].includes(run_[run_.length - 1])) run_.pop();
      if (run_.length === 1 && ['zero', 'one'].includes(run_[0])) continue;
      if (run_.length) out.push({ t: words[start].s, text: run_.join(' ') });
    }
  }
  return out;
}

export async function analyze(video: string, o: { words?: Word[]; shots?: number[]; out?: string; signal?: AbortSignal; progress?: (m: string) => void } = {}) {
  const p = await probe(video, o.signal);
  if (!p.width || !p.height) throw new Error('No video stream.');
  o.progress?.('finding the head');
  const samples = Math.max(8, Math.min(240, Math.ceil(p.duration)));
  const heads = await faces(video, { samples, signal: o.signal });

  let shots = o.shots;
  if (!shots) {
    o.progress?.('finding shot changes');
    const r = await run(need('ffmpeg'), ['-hide_banner', '-nostats', '-i', video, '-an', '-vf', "scale=-2:360,fps=10,select='gt(scene,0.3)',showinfo", '-f', 'null', '-'], { signal: o.signal, allowFail: true });
    shots = [...r.stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => round(Number(m[1]), 2));
  }

  let head: Analysis['head'];
  if (heads.length) {
    const box = [0, 1, 2, 3].map((k) => round(median(heads.map((h) => h.box[k])), 4)) as Box;
    head = { box, free: { left: round(box[0], 3), right: round(1 - box[0] - box[2], 3), above: round(box[1], 3), below: round(1 - box[1] - box[3], 3) } };
  }

  const words = o.words ?? [];
  const spoken = words.length ? words[words.length - 1].e - words[0].s : 0;
  const wps = spoken > 0 ? round(words.length / spoken, 2) : undefined;
  // About 15 a minute, more for fast speech and many cuts; never under 12 or over 20 a minute.
  let perMin = 15 + (wps && wps > 2.5 ? 2 : 0) + (wps && wps < 1.8 ? -2 : 0) + (shots.length / (p.duration / 60) > 12 ? 1 : 0);
  perMin = Math.max(12, Math.min(20, perMin));

  const a: Analysis = {
    video, duration: round(p.duration, 2), width: p.width, height: p.height,
    heads, head, shots, numbers: spokenNumbers(words), wordsPerSecond: wps,
    target_effects: Math.max(2, Math.round((p.duration / 60) * perMin)),
  };
  const out = o.out ?? video.replace(/\.[^.]+$/, '.analysis.json');
  writeFileSync(out, JSON.stringify(a, null, 1));
  return { ...a, out };
}

/** One picture of the whole clip: a still about every 10 s (at least 5), five to a row. */
export async function stillsSheet(video: string, duration: number, signal?: AbortSignal): Promise<Buffer> {
  const n = Math.max(5, Math.min(30, Math.round(duration / 10)));
  const tmp = mkdtempSync(join(tmpdir(), 'sam-sheet-'));
  try {
    const img = join(tmp, 'sheet.jpg');
    await run(need('ffmpeg'), ['-hide_banner', '-y', '-i', video, '-an', '-vf', `fps=${n}/${duration.toFixed(2)},scale=384:-2${TO_JPEG},tile=5x${Math.ceil(n / 5)}`, '-frames:v', '1', '-q:v', '4', img], { signal });
    return readFileSync(img);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Where to aim a crop so the face sits well: focus values for cut_video from the faces found in the kept ranges. */
export async function faceFocus(video: string, ranges: Array<{ from: number; to: number }>, signal?: AbortSignal) {
  const start = Math.min(...ranges.map((r) => r.from)), end = Math.max(...ranges.map((r) => r.to));
  const fs = (await faces(video, { start, end, samples: 12, signal })).filter((f) => ranges.some((r) => f.t >= r.from - 1 && f.t <= r.to + 1));
  if (fs.length < 3) return undefined;
  return { cx: median(fs.map((f) => f.box[0] + f.box[2] / 2)), cy: median(fs.map((f) => f.box[1] + f.box[3] / 2)), h: median(fs.map((f) => f.box[3])) };
}
