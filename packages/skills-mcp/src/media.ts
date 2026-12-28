/** Thin wrappers over the local tools Sam edits with: ffmpeg, ffprobe, whisper-cli, hyperframes. */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { childEnv, findProgram, HOST, launch, stop } from './platform.js';

export const SAM_HOME = HOST.samHome;
/** Where the bundled skills live, next to src/ and dist/. */
export const SKILLS_DIR = process.env.SAM_SKILLS ?? join(import.meta.dirname, '..', 'skills');

export function expand(p: string): string {
  return resolve(/^~(?=$|[/\\])/.test(p) ? join(HOST.home, p.slice(1)) : p);
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Give way to the person's own apps; whatever the process starts inherits it. */
export function giveWay(pid: number | undefined) {
  try {
    if (pid) setPriority(pid, constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    /* it already ended */
  }
}

/** Run a program (never through a shell). Rejects on a non-zero exit unless `allowFail`. */
export function run(
  cmd: string,
  args: string[],
  opts: { signal?: AbortSignal; cwd?: string; allowFail?: boolean; onStderr?: (chunk: string) => void; env?: NodeJS.ProcessEnv } = {},
): Promise<RunResult> {
  return new Promise((res, rej) => {
    if (opts.signal?.aborted) return rej(new Error(`${cmd}: cancelled`));
    const how = launch(cmd);
    const p = spawn(how.cmd, [...how.args, ...args], { cwd: opts.cwd, env: opts.env ?? childEnv(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    giveWay(p.pid);
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => {
      const s = String(d);
      stderr += s;
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
      opts.onStderr?.(s);
    });
    // ffmpeg answers SIGTERM by encoding what it has queued, seconds of full CPU for a file nobody wants.
    // Everything else gets the chance to stop its own helpers (HyperFrames closes its Chrome).
    const kill = () => stop(p, /ffmpeg$/.test(cmd) ? 'SIGKILL' : 'SIGTERM');
    opts.signal?.addEventListener('abort', kill, { once: true });
    p.on('error', (e) => rej(new Error(`${cmd}: ${e.message}`)));
    p.on('close', (code) => {
      opts.signal?.removeEventListener('abort', kill);
      if (opts.signal?.aborted) return rej(new Error(`${cmd}: cancelled`));
      if (code !== 0 && !opts.allowFail) return rej(new Error(`${cmd} exited ${code}: ${stderr.trim().split('\n').slice(-8).join('\n')}`));
      res({ code: code ?? -1, stdout, stderr });
    });
  });
}

export const bins = {
  ffmpeg: () => process.env.SAM_FFMPEG ?? findProgram('ffmpeg'),
  ffprobe: () => process.env.SAM_FFPROBE ?? findProgram('ffprobe'),
  whisper: () => process.env.SAM_WHISPER ?? findProgram('whisper-cli'),
  hyperframes: () => process.env.SAM_HYPERFRAMES ?? findProgram('hyperframes'),
};

export function need(name: keyof typeof bins): string {
  const b = bins[name]();
  if (!b) throw new Error(`${name} is not installed. Run the sam_status tool for install commands.`);
  return b;
}

/** The whisper.cpp model: SAM_WHISPER_MODEL, else the largest ggml-*.bin in ~/.sam/models. */
export function whisperModel(): string | undefined {
  if (process.env.SAM_WHISPER_MODEL) return expand(process.env.SAM_WHISPER_MODEL);
  const dir = join(SAM_HOME, 'models');
  if (!existsSync(dir)) return undefined;
  const models = readdirSync(dir)
    .filter((f) => /^ggml-.*\.bin$/.test(f))
    .map((f) => join(dir, f))
    .sort((a, b) => statSync(b).size - statSync(a).size);
  return models[0];
}

/** Python 3, for the graphics kits: python3 on a Mac or Linux, usually python on Windows, where python3 may only open the Store. */
export async function python(): Promise<{ command: string; version: string } | undefined> {
  for (const command of process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']) {
    const f = findProgram(command);
    const r = f && (await run(f, ['--version'], { allowFail: true }).catch(() => undefined));
    const version = r && (r.stdout + r.stderr).match(/Python (3\.\d+\S*)/)?.[1];
    if (version) return { command, version };
  }
  return undefined;
}

export interface Probe {
  path: string;
  duration: number;
  /** Where the picture ends, s. Sound often runs a little longer, and a file is as long as its longest track. */
  pictureEnd: number;
  width?: number;
  height?: number;
  fps?: number;
  vcodec?: string;
  acodec?: string;
  audioChannels?: number;
  sampleRate?: number;
  sizeBytes: number;
  rotation?: number;
}

export async function probe(path: string, signal?: AbortSignal): Promise<Probe> {
  const { stdout } = await run(need('ffprobe'), ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path], { signal });
  const j = JSON.parse(stdout);
  const v = j.streams.find((s: any) => s.codec_type === 'video');
  const a = j.streams.find((s: any) => s.codec_type === 'audio');
  const rate = v?.avg_frame_rate && v.avg_frame_rate !== '0/0' ? v.avg_frame_rate : v?.r_frame_rate;
  const [n, d] = String(rate ?? '0/1').split('/').map(Number);
  const duration = Number(j.format.duration ?? 0);
  // MKV and WebM keep a track's length in a tag, as 00:00:08.016000000.
  const length = Number(v?.duration ?? v?.tags?.DURATION?.split(':').reduce((s: number, x: string) => s * 60 + Number(x), 0));
  const pictureEnd = length + Number(v?.start_time ?? 0) - Number(j.format.start_time ?? 0);
  const rot = v?.side_data_list?.find((x: any) => x.rotation !== undefined)?.rotation ?? (v?.tags?.rotate ? Number(v.tags.rotate) : undefined);
  return {
    path,
    duration,
    pictureEnd: pictureEnd > 0 ? Math.min(pictureEnd, duration) : duration,
    width: v?.width,
    height: v?.height,
    fps: d ? Math.round((n / d) * 1000) / 1000 : undefined,
    vcodec: v?.codec_name,
    acodec: a?.codec_name,
    audioChannels: a?.channels,
    sampleRate: a?.sample_rate ? Number(a.sample_rate) : undefined,
    sizeBytes: Number(j.format.size ?? statSync(path).size),
    rotation: rot,
  };
}

/** Integrated loudness (LUFS), true peak and range, via ffmpeg's ebur128 filter. A mono file is measured as it plays:
 *  from both speakers, 3 LU louder than one channel on its own reads. */
export async function loudness(path: string, signal?: AbortSignal) {
  if (!(await probe(path, signal)).acodec) throw new Error(`${path} has no sound: there is no audio track to measure.`);
  const { stderr } = await run(need('ffmpeg'), ['-hide_banner', '-nostats', '-i', path, '-map', '0:a:0', '-af', 'ebur128=peak=true:dualmono=true', '-f', 'null', '-'], { signal });
  const tail = stderr.slice(stderr.lastIndexOf('Summary:'));
  const num = (re: RegExp) => {
    const m = tail.match(re);
    return m ? Number(m[1]) : undefined;
  };
  return { lufs: num(/I:\s+(-?[\d.]+) LUFS/), lra: num(/LRA:\s+(-?[\d.]+) LU/), truePeak: num(/Peak:\s+(-?[\d.]+) dBFS/) };
}

export const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|webm|avi|mts|mxf)$/i;
export const AUDIO_EXT = /\.(wav|mp3|m4a|aac|flac|ogg)$/i;

/** Append to a scale filter that ends in a JPEG: JPEG is BT.601 full range, HD video is BT.709, and ffmpeg does not convert by itself. */
export const TO_JPEG = ':out_color_matrix=bt601:out_range=pc';

/** The latest time to ask for a frame at: asked for anything later than the start of the last one, ffmpeg writes no picture. */
export const lastFrame = (p: Probe) => Math.max(0, p.pictureEnd - Math.max(0.05, p.fps ? 1.5 / p.fps : 0));

/** One frame at t as a JPEG. Three decoder threads: more gains nothing, and several of these run at once. */
export async function still(p: Probe, t: number, width: number, out: string): Promise<void> {
  await run(need('ffmpeg'), ['-hide_banner', '-y', '-threads', '3', '-ss', Math.min(t, lastFrame(p)).toFixed(3), '-i', p.path, '-frames:v', '1', '-vf', `scale=${width}:-2${TO_JPEG}`, '-q:v', '4', out]);
}

/** Seconds between keyframes around t: how far back a seek has to decode from. At most 5, the length it looks at. */
export async function keyframeGap(video: string, t: number): Promise<number> {
  const { stdout } = await run(need('ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time,flags', '-read_intervals', `${t.toFixed(3)}%+5`, '-of', 'csv=p=0', video]);
  const keys = stdout.split('\n').filter((l) => /,K/.test(l)).map(parseFloat).filter(Number.isFinite);
  return keys.length > 1 ? Math.min(5, (Math.max(...keys) - Math.min(...keys)) / (keys.length - 1)) : 5;
}

/** Map over items with at most `size` running at once. Results keep the order of the items. */
export async function pool<T, R>(items: T[], size: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    for (let i; (i = next++) < items.length; ) results[i] = await fn(items[i], i);
  }));
  return results;
}
