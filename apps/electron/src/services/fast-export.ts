/**
 * Export without drawing every frame in a browser.
 *
 * ffmpeg cuts, scales, grades, fades and stacks the footage in several pieces at once; the browser only draws each
 * distinct look of the text (and each picture clip) once. A timeline with anything ffmpeg would not reproduce faithfully
 * returns a reason instead, and the caller renders it with Remotion as before.
 *
 * Two ffmpegs take part. The one that ships with the Mac app is an LGPL build without x264, so it puts the frames
 * together and hands them to the x264 in Remotion's own ffmpeg, which every install has.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RenderInternals } from '@remotion/renderer';
import type { AudioClip, Clip, EditSpec, Track } from '../editor/types';
import { TIMELINE_FPS as FPS, getClipTimelineEndSec, isImageClip } from '../editor/media-utils';
import { getCaptionStyleProps } from '../editor/caption-styles';
import { textStates, type Still, type TextState } from '../editor/export-stills';
import { getClipsForTrack, getTextTracks, getVideoTracksCompositionOrder, toFrameRange } from '../editor/spec-utils';

const SAMPLE_RATE = 48000;
const SAMPLES_PER_FRAME = SAMPLE_RATE / FPS;
/** Same rule as MainComposition: this close together, two clips touch. */
const ADJ_EPS = 1 / (FPS * 2);
/** These all draw as the next clip fading in over this one. The other transitions move or mask the picture. */
const FADES = new Set(['crossfade', 'fade', 'dissolve']);
/** Decoders both the bundled ffmpeg and the browser route have. */
const CODECS = new Set(['h264', 'hevc', 'prores', 'vp9', 'vp8', 'mpeg4', 'mjpeg']);
/** Beyond this, scaling the whole picture to show a corner of it costs more than it saves. */
const MAX_SCALE = 4;
/** Sound clips mixed by one ffmpeg. */
const AUDIO_BATCH = 24;

/** A stretch of the timeline showing one clip. */
export interface Layer {
  clip: Clip;
  image: boolean;
  from: number;
  frames: number;
  /** Frames over which it fades in over what is below it, and out at its end. */
  fadeIn: number;
  fadeOut: number;
}

export interface FastPlan {
  totalFrames: number;
  /** Bottom to top. */
  layers: Layer[];
  text: TextState[];
  audio: AudioClip[];
}

const speedOf = (c: { speed?: number }) => (c.speed != null && c.speed > 0 ? c.speed : 1);

/** Decides from the timeline alone. `spec` must be normalized. */
export function planFastExport(spec: EditSpec, totalFrames: number): FastPlan | { reason: string } {
  const layers: Layer[] = [];
  for (const track of getVideoTracksCompositionOrder(spec)) {
    if (track.hidden) continue;
    const clips = getClipsForTrack(spec, track.id);
    let fadeIn = 0;
    for (const [i, clip] of clips.entries()) {
      if (clip.rotation) return { reason: 'a clip is rotated' };
      if ((clip.previewScale ?? 1) > MAX_SCALE) return { reason: 'a clip is enlarged a lot' };
      if ((clip.colorGrade?.saturation ?? 1) > 2) return { reason: 'a clip has very strong colour' };
      const range = toFrameRange(clip.timelineStart, getClipTimelineEndSec(clip));
      const next = clips[i + 1];
      const touches = next !== undefined && Math.abs(next.timelineStart - getClipTimelineEndSec(clip)) < ADJ_EPS;
      const t = clip.outTransition && clip.outTransition.type !== 'none' ? clip.outTransition : undefined;
      const wanted = t ? Math.round((t.durationSeconds ?? 0.5) * FPS) : 0;
      const layer: Layer = { clip, image: isImageClip(clip), from: range.from, frames: range.duration, fadeIn, fadeOut: 0 };
      fadeIn = 0;
      if (t && touches) {
        const nextRange = toFrameRange(next.timelineStart, getClipTimelineEndSec(next));
        const visible = nextRange.from - range.from;
        const over = Math.max(0, Math.min(wanted, visible, nextRange.duration));
        if (over > 0) {
          if (!FADES.has(t.type)) return { reason: `a ${t.type} transition` };
          // This clip keeps running under the next one while that fades in.
          layer.frames = visible + over;
          fadeIn = over;
        }
      } else if (t?.type === 'fade' && Math.min(wanted, range.duration) > 1) {
        layer.fadeOut = Math.min(wanted, range.duration);
      }
      if (layer.fadeIn + layer.fadeOut > layer.frames) return { reason: 'fades that overlap' };
      layers.push(layer);
    }
  }

  const textTracks = new Set(getTextTracks(spec).filter((t) => !t.hidden).map((t) => t.id));
  for (const tc of spec.textClips ?? []) {
    if (!textTracks.has(tc.trackId)) continue;
    // Frosted glass blurs the video behind the text, so it cannot be drawn apart from it.
    if (getCaptionStyleProps(tc.captionStyle, '0', {}).backdropFilter) return { reason: 'frosted glass text' };
  }

  const trackOf = (id: string): Track | undefined => spec.tracks.find((t) => t.id === id);
  const audio = (spec.audioClips ?? []).filter((a) => !trackOf(a.trackId)?.muted);
  for (const a of audio) {
    if ((a.fadeInDuration ?? 0) + (a.fadeOutDuration ?? 0) > a.end - a.start) return { reason: 'sound fades that overlap' };
  }
  return { totalFrames, layers, text: textStates(spec, totalFrames), audio };
}

/** What ffprobe says about a file, as far as this export cares. */
export interface Probe {
  start: number;
  /** Width and height as shown: turned upright, and with square pixels. */
  video?: { codec: string; pixFmt: string; width: number; height: number; fps: number; full: boolean; matrix: string; transfer: string };
  audio?: { channels: number };
}

/** "30000/1001" or "1:1" as a number; 0 when unknown. */
function ratio(text: unknown): number {
  const [a, b] = String(text ?? '').split(/[/:]/).map(Number);
  return a && b ? a / b : 0;
}

/** Footage that does not say how its colours are stored: the same guess as Remotion makes. */
function colourMatrix(tag: unknown, full: boolean, height: number): string {
  if (tag != null && tag !== 'unknown') return String(tag);
  return full || height <= 576 ? 'smpte170m' : 'bt709';
}

export function probeFile(ffprobe: string, file: string): Promise<Probe | null> {
  return new Promise((resolve) => {
    execFile(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { maxBuffer: 1 << 26, timeout: 30_000 }, (err, out) => {
      if (err) return resolve(null);
      try {
        const j = JSON.parse(out) as { streams?: Array<Record<string, unknown>>; format?: Record<string, unknown> };
        const v = j.streams?.find((s) => s.codec_type === 'video' && (s.disposition as Record<string, number> | undefined)?.attached_pic !== 1);
        const a = j.streams?.find((s) => s.codec_type === 'audio');
        const sides = (v?.side_data_list ?? []) as Array<{ rotation?: number }>;
        const turned = Math.abs(Number(sides.find((d) => d.rotation != null)?.rotation ?? (v?.tags as Record<string, unknown> | undefined)?.rotate ?? 0)) % 180 === 90;
        const tags = Object.entries((v?.tags ?? {}) as Record<string, unknown>);
        // WebM keeps transparency beside the picture: ffprobe calls it plain yuv420p and only a tag tells.
        const alpha = tags.some(([k, value]) => k.toLowerCase() === 'alpha_mode' && String(value) === '1');
        const pixFmt = alpha ? 'yuva420p' : String(v?.pix_fmt ?? '');
        const wide = Number(v?.width) * (ratio(v?.sample_aspect_ratio) || 1);
        resolve({
          start: Number(j.format?.start_time) || 0,
          video: v && {
            codec: String(v.codec_name),
            pixFmt,
            width: turned ? Number(v.height) : wide,
            height: turned ? wide : Number(v.height),
            fps: ratio(v.avg_frame_rate) || FPS,
            full: v.color_range === 'pc' || pixFmt.startsWith('yuvj'),
            matrix: colourMatrix(v.color_space, v.color_range === 'pc' || pixFmt.startsWith('yuvj'), Number(v.height)),
            transfer: String(v.color_transfer ?? 'unknown'),
          },
          audio: a && { channels: Number(a.channels) },
        });
      } catch {
        resolve(null);
      }
    });
  });
}

const MATRIX: Record<string, string> = { bt709: 'bt709', smpte170m: 'bt601', bt470bg: 'bt601' };

/** Why a file cannot take this route, or null. */
export function checkFootage(p: Probe | null | undefined): string | null {
  if (!p?.video) return 'a file could not be read';
  const v = p.video;
  if (!CODECS.has(v.codec)) return `${v.codec} footage`;
  if (/^(yuva|rgba|argb|bgra|abgr|gbrap|ya)/.test(v.pixFmt)) return 'footage with transparency';
  if (!(v.matrix in MATRIX) || ['smpte2084', 'arib-std-b67'].includes(v.transfer)) return 'HDR or wide-colour footage';
  return null;
}

/** Splits the timeline into pieces that are rendered at the same time: at cuts where possible, never inside a fade. */
export function splitPieces(plan: Pick<FastPlan, 'layers' | 'totalFrames'>, size: number): Array<[number, number]> {
  const cuts = new Set(plan.layers.flatMap((l) => [l.from, l.from + l.frames]));
  const fades = plan.layers.flatMap((l) => [
    ...(l.fadeIn ? [[l.from, l.from + l.fadeIn] as const] : []),
    ...(l.fadeOut ? [[l.from + l.frames - l.fadeOut, l.from + l.frames] as const] : []),
  ]);
  const pieces: Array<[number, number]> = [];
  for (let at = 0; at < plan.totalFrames; ) {
    let end = at + size;
    if (plan.totalFrames - end < size / 2) end = plan.totalFrames;
    else {
      for (let d = 0; d < size * 0.4; d++) {
        const near = [end - d, end + d].find((f) => cuts.has(f));
        if (near !== undefined) {
          end = near;
          break;
        }
      }
      for (let moved = true; moved; ) {
        moved = false;
        for (const [a, b] of fades) {
          if (end > a && end < b) {
            end = b;
            moved = true;
          }
        }
      }
    }
    end = Math.min(end, plan.totalFrames);
    pieces.push([at, end]);
    at = end;
  }
  return pieces;
}

const num = (n: number) => String(+n.toFixed(6));
/** Ordinary HD video. Most footage already is, and then its colours are not touched. */
const HD = 'out_range=limited:out_color_matrix=bt709';

/** CSS brightness() contrast() saturate(), on RGB like the browser does it. */
function gradeFilters(clip: Clip): string[] {
  const g = clip.colorGrade;
  if (!g) return [];
  const b = Math.max(0, 1 + (g.brightness ?? 0));
  const c = g.contrast ?? 1;
  const s = g.saturation ?? 1;
  const out: string[] = [];
  if (b !== 1 || c !== 1) {
    const e = `'clip((clip(val*${num(b)},0,255)-127.5)*${num(c)}+127.5,0,255)'`;
    out.push(`lutrgb=r=${e}:g=${e}:b=${e}`);
  }
  if (s !== 1) {
    const m = (own: number, luma: number) => num(luma + (own ? 1 - luma : -luma) * s);
    const [r, gr, bl] = [0.213, 0.715, 0.072];
    out.push(
      `colorchannelmixer=rr=${m(1, r)}:rg=${m(0, gr)}:rb=${m(0, bl)}:gr=${m(0, r)}:gg=${m(1, gr)}:gb=${m(0, bl)}:br=${m(0, r)}:bg=${m(0, gr)}:bb=${m(1, bl)}`
    );
  }
  return out.length ? ['format=gbrp', ...out] : [];
}

/** Where a clip lands in the frame (as PreviewFrame places it) and how much of it shows; null when none does. */
export function placeClip(clip: Clip, src: { width: number; height: number }, W: number, H: number) {
  const scale = clip.previewScale != null && clip.previewScale > 0 ? clip.previewScale : 1;
  const fit = Math.min(W / src.width, H / src.height) * scale;
  const w = Math.max(1, Math.round(src.width * fit));
  const h = Math.max(1, Math.round(src.height * fit));
  const cx = ((clip.previewX ?? 50) / 100) * W;
  const cy = ((clip.previewY ?? 50) / 100) * H;
  const left = Math.round(cx - w / 2);
  const top = Math.round(cy - h / 2);
  // Crop is a share of the clip's box, which has the shape of the frame, not of the footage.
  const crop = clip.crop ?? {};
  const box = { x: cx - (W * scale) / 2, y: cy - (H * scale) / 2 };
  const x0 = Math.max(0, left, Math.round(box.x + ((crop.left ?? 0) / 100) * W * scale));
  const y0 = Math.max(0, top, Math.round(box.y + ((crop.top ?? 0) / 100) * H * scale));
  const x1 = Math.min(W, left + w, Math.round(box.x + (1 - (crop.right ?? 0) / 100) * W * scale));
  const y1 = Math.min(H, top + h, Math.round(box.y + (1 - (crop.bottom ?? 0) / 100) * H * scale));
  if (x1 <= x0 || y1 <= y0) return null;
  return { w, h, x: x0, y: y0, vw: x1 - x0, vh: y1 - y0, sx: x0 - left, sy: y0 - top };
}

export interface StillFiles {
  /** Picture clips by clip id. */
  images: Map<string, string>;
  /** Text by look; '' is an empty page. */
  text: Map<string, string>;
}

type Placement = NonNullable<ReturnType<typeof placeClip>>;

/** Part of a layer that can be seen. `solid` parts hide everything below them. */
export interface Segment {
  layer: Layer;
  /** Null for picture clips: the browser has placed them. */
  at: Placement | null;
  from: number;
  to: number;
  solid: boolean;
}

/** What of each layer is seen, bottom to top. Footage under a clip that fills the frame is never decoded. */
export function visibleSegments(plan: Pick<FastPlan, 'layers'>, probes: Map<string, Probe>, W: number, H: number): Segment[] {
  const out: Segment[] = [];
  let covered: Array<[number, number]> = [];
  for (const layer of [...plan.layers].reverse()) {
    const at = layer.image ? null : placeClip(layer.clip, probes.get(layer.clip.videoPath)!.video!, W, H);
    if (!layer.image && !at) continue;
    const end = layer.from + layer.frames;
    const fills = at !== null && at.vw === W && at.vh === H && (layer.clip.opacity ?? 1) >= 1;
    const solid: [number, number] = fills ? [layer.from + layer.fadeIn, end - layer.fadeOut] : [end, end];
    const parts: Array<[number, number, boolean]> = [[layer.from, solid[0], false], [...solid, true], [solid[1], end, false]];
    const mine: Segment[] = [];
    for (const [from, to, isSolid] of parts) {
      let open: Array<[number, number]> = [[from, to]];
      for (const [a, b] of covered) open = open.flatMap(([x, y]): Array<[number, number]> => (b <= x || a >= y ? [[x, y]] : [[x, a], [b, y]]));
      for (const [x, y] of open) if (y > x) mine.push({ layer, at, from: x, to: y, solid: isSolid });
    }
    out.unshift(...mine);
    if (solid[1] > solid[0]) covered = [...covered, solid];
  }
  return out;
}

/** ffmpeg inputs and filter graph for frames [start, end) of the timeline. `textList` is the text's own input file. */
export function buildPiece(
  segments: Segment[],
  text: TextState[],
  probes: Map<string, Probe>,
  stills: StillFiles,
  [start, end]: [number, number],
  W: number,
  H: number,
  textList: string
): { inputs: string[]; graph: string; textFiles: string[] } {
  const inputs: string[] = [];
  const graph: string[] = [];
  let count = 0;

  /** Adds frames [a, b) of a segment's layer; the label counts them from 0. */
  const add = ({ layer: l, at, solid }: Segment, a: number, b: number): string => {
    const local = a - l.from;
    const chain: string[] = [];
    if (!at) {
      // Already placed, cropped, graded and faded to its opacity by the browser.
      inputs.push('-loop', '1', '-framerate', String(FPS), '-i', stills.images.get(l.clip.id)!);
      chain.push(`trim=end_frame=${b - a}`, `scale=${HD}`, 'format=yuva420p');
    } else {
      const p = probes.get(l.clip.videoPath)!;
      const v = p.video!;
      const speed = speedOf(l.clip);
      const from = Math.round(l.clip.start * FPS) / FPS + (local * speed) / FPS;
      // Land on the key frame before, then take the source frame nearest to each moment, as Remotion does: moved half a
      // frame earlier, that is the last one that has started.
      const half = Math.min(1 / 48, 0.5 / v.fps);
      if (from > 0) inputs.push('-noaccurate_seek', '-ss', num(from));
      // The Mac's video decoder gives the same pixels for a fraction of the work; ffmpeg falls back by itself without it.
      if (process.platform === 'darwin') inputs.push('-hwaccel', 'videotoolbox');
      inputs.push('-threads', '4', '-i', l.clip.videoPath);
      const shift = num((p.start - half) * 90000); // ffmpeg counts from the file's first moment, the timeline from 0
      chain.push(
        'settb=1/90000',
        `setpts='(PTS+${shift})/${num(speed)}'`,
        `fps=${FPS}:round=up:start_time=0`,
        'tpad=stop=-1:stop_mode=clone',
        `trim=end_frame=${b - a}`
      );
      const cut = at.vw !== at.w || at.vh !== at.h;
      const grade = gradeFilters(l.clip);
      const ready = at.w === v.width && at.h === v.height && !v.full && MATRIX[v.matrix] === 'bt709' && !grade.length;
      if (!ready) chain.push(`scale=${at.w}:${at.h}:flags=bicubic:in_range=${v.full ? 'full' : 'limited'}:in_color_matrix=${MATRIX[v.matrix]}:${HD}`);
      if (cut && !grade.length && (at.sx % 2 || at.sy % 2)) chain.push('format=yuv444p'); // colour is stored in pairs of pixels
      chain.push(...grade);
      if (cut) chain.push(`crop=${at.vw}:${at.vh}:${at.sx}:${at.sy}:exact=1`);
      if (grade.length) chain.push(`scale=${HD}`);
      chain.push(solid ? 'format=yuv420p' : 'format=yuva420p');
      const opacity = l.clip.opacity ?? 1;
      if (opacity < 1) chain.push(`lutyuv=a='val*${num(Math.max(0, opacity))}'`);
    }
    if (!solid) {
      if (l.fadeIn > local) chain.push(`fade=t=in:s=0:n=${l.fadeIn}:alpha=1`);
      if (l.fadeOut && b > l.from + l.frames - l.fadeOut) chain.push(`fade=t=out:s=${l.frames - l.fadeOut - local}:n=${l.fadeOut - 1}:alpha=1`);
    }
    graph.push(`[${count}:v:0]${chain.join(',')},setsar=1,setpts=PTS-STARTPTS[s${count}]`);
    return `s${count++}`;
  };

  const inPiece = (s: Segment): [number, number] => [Math.max(s.from, start), Math.min(s.to, end)];
  const present = segments.filter((s) => s.from < end && s.to > start);

  // The bottom: clips that fill the frame, one after the other, with black between them.
  const row: string[] = [];
  let at = start;
  const black = (frames: number) => {
    graph.push(`color=black:s=${W}x${H}:r=${FPS},trim=end_frame=${frames},scale=${HD},format=yuv420p,setsar=1[k${row.length}]`);
    row.push(`k${row.length}`);
  };
  for (const s of present.filter((x) => x.solid).sort((x, y) => x.from - y.from)) {
    const [a, b] = inPiece(s);
    if (a > at) black(a - at);
    row.push(add(s, a, b));
    at = b;
  }
  if (at < end) black(end - at);
  graph.push(`${row.map((l) => `[${l}]`).join('')}${row.length > 1 ? `concat=n=${row.length}:v=1:a=0` : 'null'},settb=1/${FPS},setpts=N[b0]`); // concat counts in microseconds, which would put the text a frame late

  let base = 0;
  for (const s of present) {
    if (s.solid) continue;
    const [a, b] = inPiece(s);
    const label = add(s, a, b);
    graph.push(
      `[${label}]setpts=PTS+${a - start}[o${base}]`, // both kinds of input count in frames by now
      `[b${base}][o${base}]overlay=${s.at?.x ?? 0}:${s.at?.y ?? 0}:format=yuv420:eof_action=pass[b${base + 1}]`
    );
    base++;
  }

  // Text: one picture per look, each shown from its own frame until the next.
  const textFiles: string[] = [];
  const first = text.reduce((k, s, i) => (s.from <= start ? i : k), 0);
  const shown = text.slice(first).filter((s) => s.from < end);
  if (shown.some((s) => s.look !== '')) {
    let when = '0';
    shown.forEach((s, i) => {
      textFiles.push(stills.text.get(s.look)!);
      if (i > 0) when += `+gte(N,${i})*${s.from - Math.max(start, shown[i - 1]!.from)}`;
    });
    inputs.push('-f', 'concat', '-safe', '0', '-i', textList);
    graph.push(
      `[${count}:v:0]scale=${HD},format=yuva420p,settb=1/${FPS},setpts='${when}'[t]`,
      `[b${base}][t]overlay=0:0:format=yuv420:eof_action=repeat[b${base + 1}]`
    );
    base++;
  }
  graph.push(`[b${base}]trim=end_frame=${end - start},format=yuv420p[v]`);
  return { inputs, graph: graph.join(';\n'), textFiles };
}

/** atempo only takes 0.5–2 without skipping samples, so larger changes go in steps. */
export function tempoFilters(speed: number): string[] {
  const out: string[] = [];
  let left = speed;
  for (; left > 2; left /= 2) out.push('atempo=2');
  for (; left < 0.5; left *= 2) out.push('atempo=0.5');
  if (Math.abs(left - 1) > 1e-6) out.push(`atempo=${num(left)}`);
  return out;
}

const mix = (n: number) => (n > 1 ? `amix=inputs=${n}:duration=longest:dropout_transition=0:normalize=0` : 'anull');

/** Mixes some sound clips. Sample 0 is frame `start` of the timeline. */
export function buildAudioMix(clips: AudioClip[], spec: EditSpec, gain: number, start: number) {
  const inputs: string[] = [];
  const graph: string[] = [];
  clips.forEach((a, i) => {
    const { from, duration } = toFrameRange(a.start, a.end);
    const track = spec.tracks.find((t) => t.id === a.trackId);
    const volume = (a.volume ?? 1) * (track?.type === 'audio' ? (track.volume ?? 1) : 1) * gain;
    const speed = speedOf(a);
    const begin = Math.round((a.trimBefore ?? 0) * FPS) / FPS;
    // Start a little early: the first moment a compressed sound decodes after a jump is not clean.
    const early = Math.min(0.5, begin);
    if (begin > early) inputs.push('-ss', num(begin - early));
    inputs.push('-vn', '-i', a.audioPath);
    const samples = duration * SAMPLES_PER_FRAME;
    const skip = Math.round(early * SAMPLE_RATE);
    const fade = (sec: number | undefined) => Math.min(duration, Math.round((sec ?? 0) * FPS)) * SAMPLES_PER_FRAME;
    const [fadeIn, fadeOut] = [fade(a.fadeInDuration), fade(a.fadeOutDuration)];
    const chain = [
      `aresample=${SAMPLE_RATE}:first_pts=0`,
      'aformat=sample_fmts=fltp:channel_layouts=stereo',
      `atrim=start_sample=${skip}:end_sample=${skip + Math.ceil(samples * speed)}`,
      'asetpts=N/SR/TB',
      ...tempoFilters(speed),
      `atrim=end_sample=${samples}`,
      ...(volume !== 1 ? [`volume=${num(volume)}`] : []),
      ...(fadeIn ? [`afade=t=in:ss=0:ns=${fadeIn}:curve=tri`] : []),
      ...(fadeOut ? [`afade=t=out:ss=${samples - fadeOut}:ns=${fadeOut}:curve=tri`] : []),
      `adelay=${(from - start) * SAMPLES_PER_FRAME}S:all=1`,
    ];
    graph.push(`[${i}:a:0]${chain.join(',')}[a${i}]`);
  });
  graph.push(`${clips.map((_, i) => `[a${i}]`).join('')}${mix(clips.length)}[a]`);
  return { inputs, graph: graph.join(';\n') };
}

export class ExportCancelled extends Error {
  constructor() {
    super('Export cancelled');
    this.name = 'ExportCancelled';
  }
}

interface Command {
  bin: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
}

/** Runs programs, each reading what the one before writes, and waits for all of them. */
async function run(commands: Command[], signal: AbortSignal, onFrames?: (n: number) => void): Promise<void> {
  if (signal.aborted) throw new ExportCancelled();
  const children: ChildProcess[] = [];
  let problem = '';
  const stop = () => children.forEach((c) => c.kill('SIGKILL'));
  signal.addEventListener('abort', stop, { once: true });
  try {
    await Promise.all(
      commands.map(({ bin, args, env }, i) => {
        const child = spawn(bin, args, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
        const before = children[i - 1];
        children.push(child);
        child.stdin.on('error', () => undefined); // the reader ended; its exit code says why
        if (before) before.stdout!.pipe(child.stdin);
        else child.stdin.end();
        if (i === commands.length - 1) {
          child.stdout.on('data', (d: Buffer) => {
            const frame = [...d.toString().matchAll(/^frame=\s*(\d+)/gm)].pop();
            if (frame) onFrames?.(Number(frame[1]));
          });
        }
        let text = '';
        child.stderr.on('data', (d: Buffer) => {
          text = (text + d.toString()).slice(-600);
        });
        return new Promise<void>((resolve, reject) => {
          const fail = (why: string) => {
            problem ||= `${path.basename(bin)}: ${why}`;
            reject(new Error(problem));
          };
          child.once('error', (e) => fail(e.message));
          child.once('close', (code) => (code === 0 ? resolve() : fail(text.trim() || `exited with ${code}`)));
        });
      })
    );
  } catch (e) {
    stop();
    if (signal.aborted) throw new ExportCancelled();
    throw e;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function eachAtOnce<T>(items: T[], workers: number, job: (item: T, i: number) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      await job(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, worker));
}

const concatList = (files: string[]) => files.map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n');

function countFrames(ffprobe: string, file: string): Promise<number> {
  return new Promise((resolve) => {
    execFile(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames', '-of', 'csv=p=0', file], (err, out) =>
      resolve(err ? NaN : parseInt(out, 10))
    );
  });
}

const QUIET = ['-hide_banner', '-v', 'error', '-nostats', '-y'];

export interface FastExportOptions {
  spec: EditSpec;
  width: number;
  height: number;
  totalFrames: number;
  gain: number;
  outputPath: string;
  ffmpegPath: string;
  ffprobePath: string;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
  /** Draws stills with the browser and writes them as PNGs with transparency, in order. */
  drawStills: (stills: Still[], dir: string, onDrawn: (n: number) => void) => Promise<string[]>;
}

/**
 * Null when the file was written; otherwise why this timeline needs the other route. Throws ExportCancelled when
 * cancelled, and any other error when something went wrong on the way.
 */
export async function tryFastExport(o: FastExportOptions): Promise<string | null> {
  const plan = planFastExport(o.spec, o.totalFrames);
  if ('reason' in plan) return plan.reason;
  if (o.width % 2 || o.height % 2) return 'an odd frame size';

  const videos = plan.layers.filter((l) => !l.image).map((l) => l.clip.videoPath);
  const probes = new Map<string, Probe>();
  await eachAtOnce([...new Set([...videos, ...plan.audio.map((a) => a.audioPath)])], 8, async (file) => {
    const probe = await probeFile(o.ffprobePath, file);
    if (probe) probes.set(file, probe);
  });
  if (o.signal.aborted) throw new ExportCancelled();
  for (const file of videos) {
    const why = checkFootage(probes.get(file));
    if (why) return why;
  }
  if (plan.audio.some((a) => !probes.has(a.audioPath))) return 'a sound file could not be read';
  const audio = plan.audio.filter((a) => probes.get(a.audioPath)!.audio);
  if (audio.some((a) => probes.get(a.audioPath)!.audio!.channels > 2)) return 'surround sound';

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sam-export-'));
  const partial = `${o.outputPath}.sam-part`;
  // One failing piece stops the others, without counting as the user cancelling.
  const abort = new AbortController();
  const stop = () => abort.abort();
  o.signal.addEventListener('abort', stop, { once: true });
  const { signal } = abort;
  try {
    const looks = new Map<string, Still>();
    for (const s of plan.text) if (!looks.has(s.look)) looks.set(s.look, s.look ? { kind: 'text', frame: s.from } : { kind: 'blank' });
    if (looks.size === 1 && looks.has('')) looks.clear();
    const images = plan.layers.filter((l) => l.image).map((l) => l.clip.id);
    const wanted: Still[] = [...looks.values(), ...images.map((clipId): Still => ({ kind: 'image', clipId }))];

    const drawShare = wanted.length ? 0.35 : 0;
    const stills: StillFiles = { images: new Map(), text: new Map() };
    if (wanted.length) {
      const drawn = await o.drawStills(wanted, dir, (n) => o.onProgress((n / wanted.length) * drawShare));
      if (signal.aborted) throw new ExportCancelled();
      [...looks.keys()].forEach((look, i) => stills.text.set(look, drawn[i]!));
      images.forEach((id, i) => stills.images.set(id, drawn[looks.size + i]!));
    }

    const workers = Math.max(1, Math.floor(os.cpus().length / 3));
    const pieces = splitPieces(plan, Math.min(900, Math.max(150, Math.ceil(plan.totalFrames / (workers * 2)))));
    const segments = visibleSegments(plan, probes, o.width, o.height);
    const x264 = RenderInternals.getExecutablePath({ type: 'ffmpeg', indent: false, logLevel: 'error', binariesDirectory: null });
    const x264Env = process.platform === 'darwin' ? { DYLD_LIBRARY_PATH: path.dirname(x264) } : undefined;
    const done = pieces.map(() => 0);
    const picture = eachAtOnce(pieces, workers, async (piece, i) => {
      const textList = path.join(dir, `text-${i}.txt`);
      const { inputs, graph, textFiles } = buildPiece(segments, plan.text, probes, stills, piece, o.width, o.height, textList);
      if (textFiles.length) await fs.writeFile(textList, concatList(textFiles));
      const compose = {
        bin: o.ffmpegPath,
        args: [...QUIET, ...inputs, '-filter_complex', graph, '-map', '[v]', '-c:v', 'rawvideo', '-f', 'matroska', '-allow_raw_vfw', '1', 'pipe:1'],
      };
      const encode = {
        bin: x264,
        env: x264Env,
        args: [
          ...QUIET, '-progress', 'pipe:1', '-f', 'matroska', '-i', 'pipe:0',
          // Same quality target and preset as the Remotion export.
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
          '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
          '-threads', '4', '-r', String(FPS), '-video_track_timescale', '90000', path.join(dir, `piece-${i}.mp4`),
        ],
      };
      await run([compose, encode], signal, (n) => {
        done[i] = n;
        o.onProgress(drawShare + (done.reduce((x, y) => x + y, 0) / plan.totalFrames) * (0.98 - drawShare));
      });
    });

    const inOrder = [...audio].sort((a, b) => a.start - b.start);
    const batches: AudioClip[][] = [];
    while (inOrder.length) batches.push(inOrder.splice(0, AUDIO_BATCH));
    const starts = batches.map((b) => toFrameRange(b[0]!.start, b[0]!.end).from);
    const soundFile = (i: number) => path.join(dir, `sound-${i}.wav`);
    const sound = eachAtOnce(batches, 2, async (batch, i) => {
      const { inputs, graph } = buildAudioMix(batch, o.spec, o.gain, starts[i]!);
      await run([{ bin: o.ffmpegPath, args: [...QUIET, ...inputs, '-filter_complex', graph, '-map', '[a]', '-c:a', 'pcm_f32le', '-rf64', 'auto', soundFile(i)] }], signal);
    });
    try {
      await Promise.all([picture, sound]);
    } catch (e) {
      stop();
      await Promise.allSettled([picture, sound]); // nothing may still write to the folder when it goes
      throw e;
    }

    const pieceList = path.join(dir, 'pieces.txt');
    await fs.writeFile(pieceList, concatList(pieces.map((_, i) => path.join(dir, `piece-${i}.mp4`))));
    const joinSound = [
      ...starts.map((s, i) => `[${i + 1}:a]adelay=${s * SAMPLES_PER_FRAME}S:all=1[s${i}]`),
      `${starts.map((_, i) => `[s${i}]`).join('')}${mix(starts.length)},apad,atrim=end_sample=${plan.totalFrames * SAMPLES_PER_FRAME}[a]`,
    ].join(';');
    await run(
      [
        {
          bin: o.ffmpegPath,
          args: [
            ...QUIET, '-f', 'concat', '-safe', '0', '-i', pieceList, ...batches.flatMap((_, i) => ['-i', soundFile(i)]),
            '-map', '0:v:0', '-c:v', 'copy', '-video_track_timescale', '90000',
            ...(batches.length ? ['-filter_complex', joinSound, '-map', '[a]', '-c:a', 'aac', '-b:a', '320k'] : []),
            '-movflags', '+faststart', '-f', 'mp4', partial,
          ],
        },
      ],
      signal
    );
    const frames = await countFrames(o.ffprobePath, partial);
    if (frames !== plan.totalFrames) throw new Error(`the result had ${frames} frames instead of ${plan.totalFrames}`);
    await fs.rename(partial, o.outputPath);
    o.onProgress(1);
    return null;
  } finally {
    o.signal.removeEventListener('abort', stop);
    await fs.rm(partial, { force: true }).catch(() => undefined);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
