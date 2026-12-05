/** Cut a talking clip: keep ranges, punch in on alternate cuts, grade, even out loudness, one ffmpeg pass. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { need, probe, run } from './media.js';
import { captionGroups, round, type Word } from './transcript.js';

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
  /** Write the export-clock word list and captions here (default: next to `out`, .edit.json). */
  editJson?: string;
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
  /** A separate, better audio track (phone or lav). `offset` = its time minus the source time. */
  audio?: { path: string; offset: number };
  /** Integrated loudness target, LUFS. Default -14 (YouTube/Instagram). null to skip. */
  lufs?: number | null;
  crf?: number;
  signal?: AbortSignal;
  progress?: (m: string) => void;
}

const even = (x: number) => Math.max(2, Math.round(x / 2) * 2);

function outSize(aspect: CutOptions['aspect'], size: number, srcW: number, srcH: number) {
  const r = aspect === 'source' || !aspect ? srcW / srcH : ({ '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 } as const)[aspect];
  return r >= 1 ? { w: even(size), h: even(size / r) } : { w: even(size * r), h: even(size) };
}

export async function cut(o: CutOptions) {
  if (!o.ranges.length) throw new Error('No ranges to keep.');
  for (const r of o.ranges) if (!(r.to > r.from)) throw new Error(`Bad range ${r.from}-${r.to}`);
  const p = await probe(o.source, o.signal);
  if (!p.width || !p.height) throw new Error('Source has no video stream.');
  const rotated = p.rotation && Math.abs(p.rotation) % 180 === 90;
  const srcW = rotated ? p.height : p.width;
  const srcH = rotated ? p.width : p.height;
  const { w: W, h: H } = outSize(o.aspect, o.size ?? 1920, srcW, srcH);
  const fx = o.focusX ?? 0.5;
  const fy = o.focusY ?? 0.4;
  const punch = o.punchIn === undefined ? 1.15 : o.punchIn;
  const fps = p.fps && p.fps > 0 && p.fps < 121 ? p.fps : 30;

  // The largest window of the output's shape inside the source, then a zoom inside that.
  const baseCrop = (z: number) => {
    const target = W / H;
    let cw = srcW, ch = srcW / target;
    if (ch > srcH) { ch = srcH; cw = srcH * target; }
    cw /= z; ch /= z;
    const x = (srcW - cw) * fx, y = (srcH - ch) * fy;
    return `crop=${even(cw)}:${even(ch)}:${Math.round(x)}:${Math.round(y)},scale=${W}:${H}:flags=lanczos,setsar=1`;
  };

  const inputs = ['-i', o.source];
  if (o.audio) inputs.push('-i', o.audio.path);
  const aIn = o.audio ? '1:a:0' : '0:a:0';
  const off = o.audio?.offset ?? 0;
  const XF = 0.012; // a tiny fade at every join stops clicks
  const parts: string[] = [];
  const labels: string[] = [];
  o.ranges.forEach((r, i) => {
    const z = r.zoom ?? (punch && punch > 1 && i % 2 === 1 ? punch : 1);
    const d = r.to - r.from;
    const grade = o.grade ? `,${o.grade}` : '';
    parts.push(`[0:v:0]trim=start=${r.from}:end=${r.to},setpts=PTS-STARTPTS,fps=${fps},${baseCrop(z)}${grade}[v${i}]`);
    parts.push(
      `[${aIn}]atrim=start=${Math.max(0, r.from + off)}:end=${r.to + off},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,highpass=f=75:p=2,` +
        `afade=t=in:d=${XF},afade=t=out:st=${Math.max(0, d - XF).toFixed(3)}:d=${XF}[a${i}]`,
    );
    labels.push(`[v${i}][a${i}]`);
  });
  const loud = o.lufs === null ? '' : `,loudnorm=I=${o.lufs ?? -14}:TP=-1.5:LRA=11`;
  parts.push(`${labels.join('')}concat=n=${o.ranges.length}:v=1:a=1[vc][ac0]`);
  parts.push(`[ac0]aresample=48000${loud},aresample=48000[ac]`);

  mkdirSync(dirname(o.out), { recursive: true });
  const total = o.ranges.reduce((s, r) => s + (r.to - r.from), 0);
  o.progress?.(`rendering ${o.ranges.length} cuts, ${total.toFixed(1)} s`);
  await run(
    need('ffmpeg'),
    [
      '-hide_banner', '-y', ...inputs,
      '-filter_complex', parts.join(';'),
      '-map', '[vc]', '-map', '[ac]',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', String(o.crf ?? 18), '-pix_fmt', 'yuv420p', '-r', String(fps),
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', o.out,
    ],
    {
      signal: o.signal,
      onStderr: (s) => {
        const m = s.match(/time=(\d+):(\d+):([\d.]+)/);
        if (m) o.progress?.(`${Math.min(99, Math.round(((+m[1] * 3600 + +m[2] * 60 + +m[3]) / total) * 100))}%`);
      },
    },
  );

  // Carry words onto the export clock: a word is kept when its middle falls inside a kept range.
  const segments: Array<{ from: number; to: number; start: number; end: number }> = [];
  const words: Word[] = [];
  let t = 0;
  for (const r of o.ranges) {
    segments.push({ from: r.from, to: r.to, start: round(t), end: round(t + r.to - r.from) });
    for (const w of o.words ?? []) {
      const mid = (w.s + w.e) / 2;
      if (mid >= r.from && mid < r.to) words.push({ w: w.w, s: round(t + Math.max(0, w.s - r.from)), e: round(t + Math.min(r.to, w.e) - r.from) });
    }
    t += r.to - r.from;
  }
  const edit = { source: o.source, out: o.out, total: round(t), width: W, height: H, fps, segments, words, captions: captionGroups(words) };
  const editJson = o.editJson ?? o.out.replace(/\.[^.]+$/, '.edit.json');
  writeFileSync(editJson, JSON.stringify(edit, null, 1));
  return { ...edit, editJson };
}
