/** Cut a talking clip: keep ranges, punch in on alternate cuts, grade, even out loudness, one ffmpeg pass. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { need, probe, run } from './media.js';
import { captionGroups, round, type Word } from './transcript.js';
import { faceFocus } from './analyze.js';
import { findOffset, lumaTrack, steadyCommands } from './sync.js';

export interface Range {
  from: number;
  to: number;
  /** Zoom for this range (1 = none). Overrides the alternating punch-in. */
  zoom?: number;
}

export interface CutOptions {
  source: string;
  ranges: Range[];
  out: string;
  /** Source-clock words (from transcribe) to carry onto the export clock. */
  words?: Word[];
  aspect?: '16:9' | '9:16' | '1:1' | '4:5' | 'source';
  /** Long side of the output, px. Default 1920. */
  size?: number;
  /** Alternate cuts between 1.0 and this zoom (0 or 1 turns it off). Default 1.15. */
  punchIn?: number;
  /** Horizontal focus 0..1 for crops and zooms (0.5 = centre). */
  focusX?: number;
  /** Vertical focus 0..1 (0.35 keeps a face in the upper third). */
  focusY?: number;
  /** An ffmpeg filter chain for colour, e.g. "eq=gamma=1.2:contrast=1.05:saturation=1.08". */
  grade?: string;
  /** A separate, better audio track (phone or lav). `offset` = its time minus the source time; found from the speech when left out. */
  audio?: { path: string; offset?: number };
  /** Hold the picture at one brightness when the camera's auto exposure pumps. */
  steadyExposure?: boolean;
  /** Snap each range out to whole words using `words`: start just before its first word, end just after its last,
   *  never into the neighbouring words. Default true when words are given. */
  snapToWords?: boolean;
  /** Pauses inside a range longer than this (s) are cut down to it: jump cuts. Default 0.5; 0 or null keeps every pause. */
  maxPause?: number | null;
  /** Longest stretch on one framing, s: longer shots get an extra punch-in change at a word gap. Default 8; 0 off. */
  maxShot?: number;
  /** Output frame rate. Default: the source's. */
  fps?: number;
  /** Reduce steady background noise (hiss, hum, room tone). 0 = off, 1 = light, 2 = strong. Default 1. */
  denoise?: 0 | 1 | 2;
  /** Even out the voice (quiet words up, loud words down) so it sits at one level, like a broadcast voice. Default true. */
  compress?: boolean;
  /** Integrated loudness target, LUFS. Default -14 (YouTube/Instagram). null to skip. */
  lufs?: number | null;
  signal?: AbortSignal;
  progress?: (m: string) => void;
}

/** The words a range keeps: those that start in it. */
export const wordsIn = (words: Word[], from: number, to: number) => words.filter((w) => w.s >= from - 0.06 && w.s <= to + 0.06 && w.e <= to + 1.5);

/** Expand ranges to whole words: ~0.1 s of air before the first word and ~0.15 s after the last, but never into
 *  the word before or after, so nothing is clipped and no neighbouring syllable leaks in. */
export function snapRanges(ranges: Range[], words: Word[], tail = 0.6): Range[] {
  return ranges.map((r, ri) => {
    const inside = wordsIn(words, r.from, r.to);
    if (!inside.length) return r;
    const first = inside[0], last = inside[inside.length - 1];
    const prev = words[words.indexOf(first) - 1], next = words[words.indexOf(last) + 1];
    const from = Math.max(prev ? prev.e + 0.02 : 0, first.s - 0.1);
    // The last range lets the final word ring out (an ending needs a beat of quiet).
    const after = ri === ranges.length - 1 ? tail : 0.15;
    const to = Math.min(next ? next.s - 0.03 : last.e + after, last.e + after);
    return { ...r, from: round(Math.min(from, first.s)), to: round(Math.max(to, last.e)) };
  });
}

/** Constant-quality H.264 on the video hardware: Apple silicon only (Intel Macs take a bitrate, not a quality). */
async function hasVideoToolbox(ff: string, signal?: AbortSignal) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return false;
  const { stdout } = await run(ff, ['-hide_banner', '-encoders'], { signal, allowFail: true });
  return stdout.includes('h264_videotoolbox');
}

const even = (x: number) => Math.max(2, Math.round(x / 2) * 2);

function outSize(aspect: CutOptions['aspect'], size: number, srcW: number, srcH: number) {
  const r = aspect === 'source' || !aspect ? srcW / srcH : ({ '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 } as const)[aspect];
  return r >= 1 ? { w: even(size), h: even(size / r) } : { w: even(size * r), h: even(size) };
}

/** Split ranges at pauses longer than `maxPause` so dead air inside a thought goes too (jump cuts). */
export function tightenRanges(ranges: Range[], words: Word[], maxPause: number): Range[] {
  const out: Range[] = [];
  for (const r of ranges) {
    const inside = words.filter((w) => w.s >= r.from - 0.01 && w.e <= r.to + 0.01);
    let from = r.from;
    for (let i = 0; i + 1 < inside.length; i++) {
      const gap = inside[i + 1].s - inside[i].e;
      if (gap > maxPause + 0.12) {
        const half = maxPause / 2;
        out.push({ ...r, from, to: round(inside[i].e + half) });
        from = round(inside[i + 1].s - half);
      }
    }
    out.push({ ...r, from, to: r.to });
  }
  return out.filter((r) => r.to - r.from > 0.08);
}

/** Split shots longer than `maxShot` at the word gap nearest their middle, removing nothing: the alternating
 *  punch-in then changes framing every few seconds, so a long stretch of talking never sits on one frame. */
export function splitLongShots(ranges: Range[], words: Word[], maxShot: number): Range[] {
  const out: Range[] = [];
  const split = (r: Range) => {
    if (r.to - r.from <= maxShot) return out.push(r);
    const inside = words.filter((w) => w.s > r.from + 1.5 && w.s < r.to - 1.5);
    if (!inside.length) return out.push(r);
    const mid = (r.from + r.to) / 2;
    // Prefer a real gap between words, then nearness to the middle.
    let best = inside[0], score = -Infinity;
    for (const w of inside) {
      const i = words.indexOf(w);
      const gap = i > 0 ? w.s - words[i - 1].e : 0;
      const s = Math.min(gap, 0.3) * 10 - Math.abs(w.s - mid);
      if (s > score) { score = s; best = w; }
    }
    const i = words.indexOf(best);
    const at = round(i > 0 ? (words[i - 1].e + best.s) / 2 : best.s - 0.02);
    split({ ...r, to: at });
    split({ ...r, from: at });
  };
  ranges.forEach(split);
  return out;
}

export async function cut(o: CutOptions) {
  if (!o.ranges.length) throw new Error('No ranges to keep.');
  let ranges = o.ranges;
  if (o.words?.length && o.snapToWords !== false) ranges = snapRanges(ranges, o.words);
  if (o.words?.length && o.maxPause !== null && o.maxPause !== 0) ranges = tightenRanges(ranges, o.words, o.maxPause ?? 0.5);
  if (o.words?.length && o.maxShot !== 0) ranges = splitLongShots(ranges, o.words, o.maxShot ?? 8);
  for (const r of ranges) if (!(r.to > r.from)) throw new Error(`Bad range ${r.from}-${r.to}`);
  const p = await probe(o.source, o.signal);
  if (!p.width || !p.height) throw new Error('Source has no video stream.');
  const rotated = p.rotation && Math.abs(p.rotation) % 180 === 90;
  const srcW = rotated ? p.height : p.width;
  const srcH = rotated ? p.width : p.height;
  const { w: W, h: H } = outSize(o.aspect, o.size ?? 1920, srcW, srcH);
  // No focus given: find the face in the kept ranges and aim crops and zooms at it.
  const face = o.focusX === undefined || o.focusY === undefined ? await faceFocus(o.source, o.ranges, o.signal).catch(() => undefined) : undefined;
  if (face) o.progress?.(`face at ${(face.cx * 100).toFixed(0)}% x, ${(face.cy * 100).toFixed(0)}% y`);
  const punch = o.punchIn === undefined ? 1.15 : o.punchIn;
  const fps = o.fps ?? (p.fps && p.fps > 0 && p.fps < 121 ? p.fps : 30);

  // The largest window of the output's shape inside the source, then a zoom inside that.
  const baseCrop = (z: number) => {
    const target = W / H;
    let cw = srcW, ch = srcW / target;
    if (ch > srcH) { ch = srcH; cw = srcH * target; }
    cw /= z; ch /= z;
    // With a face: centre it across, and put it 40 % down the frame (a little lower when it is large).
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const fx = o.focusX ?? (face && srcW - cw > 1 ? clamp((face.cx * srcW - cw / 2) / (srcW - cw)) : 0.5);
    const fy = o.focusY ?? (face && srcH - ch > 1 ? clamp((face.cy * srcH - ch * 0.4) / (srcH - ch)) : 0.4);
    const x = (srcW - cw) * fx, y = (srcH - ch) * fy;
    return `crop=${even(cw)}:${even(ch)}:${Math.round(x)}:${Math.round(y)},scale=${W}:${H}:flags=lanczos,setsar=1`;
  };

  const ff = need('ffmpeg');
  const parts = `${o.out.replace(/\.[^.]+$/, '')}.parts`;
  rmSync(parts, { recursive: true, force: true });
  mkdirSync(parts, { recursive: true });
  mkdirSync(dirname(o.out), { recursive: true });

  // 1. The voice, cleaned once over the whole take (a noise estimate needs more than one short piece).
  o.progress?.('cleaning audio');
  const voice = join(parts, 'voice.wav');
  const comp = o.compress === false ? '' : ',acompressor=threshold=-26dB:ratio=4:attack=8:release=120:knee=4:makeup=6,alimiter=limit=0.89:level=false';
  const dn = ({ 0: '', 1: ',afftdn=nr=10:nf=-40:tn=1', 2: ',afftdn=nr=20:nf=-35:tn=1' } as const)[o.denoise ?? 1];
  // A clip with no sound (stock b-roll, a screen recording) is cut with a silent track.
  const silent = !o.audio && !p.acodec;
  const input = silent ? ['-f', 'lavfi', '-t', String(p.duration), '-i', 'anullsrc=r=48000:cl=stereo'] : ['-i', o.audio?.path ?? o.source];
  await run(ff, ['-hide_banner', '-y', ...input, '-map', '0:a:0', '-vn', '-af', `aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=75:p=2${dn}${comp}`, '-c:a', 'pcm_s16le', voice], { signal: o.signal });
  let sync: { offset: number; match: number; drift: number } | undefined;
  if (o.audio && o.audio.offset === undefined) {
    if (!p.acodec) throw new Error('The source has no sound to line the audio up with: give audio.offset.');
    o.progress?.('lining up the audio');
    sync = await findOffset(o.source, o.audio.path, o.signal);
  }
  const off = o.audio?.offset ?? sync?.offset ?? 0;

  // 2. Every piece rendered on its own (in parallel), a whole number of frames long so audio never drifts.
  const XF = 0.012; // a tiny fade at every join stops clicks
  const pieces = ranges.map((r, i) => {
    const frames = Math.max(1, Math.round((r.to - r.from) * fps));
    return { ...r, i, d: frames / fps, z: r.zoom ?? (punch && punch > 1 && i % 2 === 1 ? punch : 1), file: join(parts, `p${String(i).padStart(4, '0')}.mov`) };
  });
  // The pieces are only read once, by the join below. The Mac's video hardware writes them for a fraction of the
  // CPU; elsewhere (or if it refuses) x264 does, with settings that spend disk space instead of time.
  const software = ['-c:v', 'libx264', '-preset', 'superfast', '-crf', '13', '-threads', '4'];
  const hardware = ['-c:v', 'h264_videotoolbox', '-q:v', '80'];
  const total = pieces.reduce((s, x) => s + x.d, 0);
  let exposure: { before: number; level: number } | undefined;
  if (o.steadyExposure) {
    o.progress?.('measuring exposure');
    const track = await lumaTrack(o.source, fps, o.signal);
    const kept = pieces.flatMap((x) => Array.from(track.subarray(Math.round(x.from * fps), Math.round((x.from + x.d) * fps))));
    const level = [...kept].sort((a, b) => a - b)[Math.floor(kept.length / 2)];
    const mean = kept.reduce((s, v) => s + v, 0) / kept.length;
    exposure = { before: round(Math.sqrt(kept.reduce((s, v) => s + (v - mean) ** 2, 0) / kept.length), 1), level: round(level, 1) };
    for (const x of pieces) writeFileSync(x.file.replace(/\.mov$/, '.cmd'), steadyCommands(track, level, fps, x.from, Math.round(x.d * fps)));
  }
  let done = 0;
  const one = async (x: (typeof pieces)[number], codec: string[], signal: AbortSignal) => {
    const grade = o.grade ? `,${o.grade}` : '';
    const steady = exposure ? `sendcmd=f=${basename(x.file, '.mov')}.cmd,eq@steady=eval=frame,` : '';
    await run(ff, [
      '-hide_banner', '-y',
      '-ss', x.from.toFixed(3), '-i', o.source,
      '-ss', Math.max(0, x.from + off).toFixed(3), '-i', voice,
      '-map', '0:v:0', '-map', '1:a:0', '-t', x.d.toFixed(4),
      '-vf', `fps=${fps},${steady}${baseCrop(x.z)}${grade}`,
      '-af', `apad,atrim=end=${x.d.toFixed(4)},afade=t=in:d=${XF},afade=t=out:st=${Math.max(0, x.d - XF).toFixed(4)}:d=${XF}`,
      ...codec, '-pix_fmt', 'yuv420p', '-r', String(fps),
      '-c:a', 'pcm_s16le', '-ar', '48000', x.file,
    ], { signal, cwd: parts });
    done++;
    o.progress?.(`${done}/${pieces.length} pieces`);
  };
  const all = async (codec: string[]) => {
    done = 0;
    const queue = [...pieces];
    const failed = new AbortController(); // one bad piece stops the others
    const signal = o.signal ? AbortSignal.any([o.signal, failed.signal]) : failed.signal;
    const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let x; (x = queue.shift()); ) await one(x, codec, signal);
    });
    try {
      await Promise.all(workers);
    } catch (e) {
      failed.abort();
      await Promise.allSettled(workers);
      throw e;
    }
  };
  if (await hasVideoToolbox(ff, o.signal)) {
    try {
      await all(hardware);
    } catch (e) {
      if (o.signal?.aborted) throw e;
      await all(software); // every piece again, so one cut never mixes two encoders
    }
  } else await all(software);

  // 3. Join, even out loudness, encode once.
  o.progress?.('joining');
  const list = join(parts, 'list.txt'); // names in it are relative to the list
  writeFileSync(list, pieces.map((x) => `file '${basename(x.file)}'`).join('\n') + '\n');
  const loud = o.lufs === null || silent ? [] : ['-af', `loudnorm=I=${o.lufs ?? -14}:TP=-1.5:LRA=${o.compress === false ? 11 : 5},aresample=48000`];
  await run(ff, ['-hide_banner', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-map', '0:v:0', '-map', '0:a:0',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(fps),
    ...loud, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', o.out], {
    signal: o.signal,
    onStderr: (s) => {
      const m = s.match(/time=(\d+):(\d+):([\d.]+)/);
      if (m) o.progress?.(`joining ${Math.min(99, Math.round(((+m[1] * 3600 + +m[2] * 60 + +m[3]) / total) * 100))}%`);
    },
  });
  rmSync(parts, { recursive: true, force: true });

  // Carry words onto the export clock: a word is kept when its middle falls inside a kept piece.
  const segments: Array<{ from: number; to: number; start: number; end: number; zoom: number }> = [];
  const words: Word[] = [];
  let t = 0;
  for (const x of pieces) {
    segments.push({ from: round(x.from), to: round(x.from + x.d), start: round(t), end: round(t + x.d), zoom: x.z });
    for (const w of o.words ?? []) {
      const mid = (w.s + w.e) / 2;
      if (mid >= x.from && mid < x.from + x.d) words.push({ w: w.w, s: round(t + Math.max(0, w.s - x.from)), e: round(t + Math.min(x.d, w.e - x.from)) });
    }
    t += x.d;
  }
  const edit = { faceFocus: face ? { x: round(face.cx), y: round(face.cy) } : undefined, source: o.source, out: o.out, total: round(t), width: W, height: H, fps, segments, words, captions: captionGroups(words) };
  const editJson = o.out.replace(/\.[^.]+$/, '.edit.json');
  writeFileSync(editJson, JSON.stringify(edit, null, 1));
  return { ...edit, editJson, sync, exposure };
}
