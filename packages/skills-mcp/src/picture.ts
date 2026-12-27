/**
 * Re-rendering a film because one volume changed draws every frame again. When only the sound of a composition
 * differs from an earlier render, HyperFrames mixes it during a 1 fps render and the earlier picture is kept as is.
 *
 * What counts as the picture: every file of the project except <audio> tags and the files only those tags use.
 * Anything this cannot be sure about gets no key, and so a full render.
 */
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { AUDIO_EXT, need, probe, run, SAM_HOME } from './media.js';

const AUDIO_TAG = /<audio\b[^>]*>(?:\s*<\/audio>)?/gi;
const CODE = /\.(html?|m?js|cjs|css|json|svg)$/i;
/** Written beside a composition, never drawn by it. */
const NOT_DRAWN = /\.(py|pyc|md|sh|log)$/i;
/** Scripts that move volume or read sound: a 1 fps render would sample them too coarsely, or the picture follows the sound. */
const SOUND_IN_CODE = /volume|AudioContext|createAnalyser|fx-chain|(querySelector|getElementsByTagName)\w*\(\s*["'`]audio/i;

/** Between two Windows drives there is no relative path, only the full one. */
const outside = (root: string, path: string) => {
  const r = relative(root, path);
  return r.startsWith('..') || isAbsolute(r);
};

/** A hash of what the film looks like, or undefined when sound and picture cannot be told apart for certain. */
export async function pictureKey(dir: string, out: string, settings: unknown): Promise<string | undefined> {
  const root = realpathSync(dir);
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d).sort()) {
      if (e.startsWith('.') || e === 'node_modules' || e === '__pycache__') continue;
      const f = join(d, e);
      if (statSync(f).isDirectory()) walk(f);
      else if (f !== out && !NOT_DRAWN.test(e)) files.push(f);
    }
  };
  walk(root);
  const code = new Map<string, string>();
  for (const f of files) if (CODE.test(f)) code.set(f, readFileSync(f, 'utf8').replace(AUDIO_TAG, '').replace(/[ \t]*\n\s*/g, '\n'));
  // Notes and generator input left in a subfolder count only when the film loads some JSON.
  const loadsJson = [...code].some(([f, t]) => !/\.json$/i.test(f) && /\.json\b/i.test(t));
  for (const [f, t] of code) {
    const snippet = /\.html?$/i.test(f) && !t.trim();
    if (snippet || (!loadsJson && /\.json$/i.test(f) && dirname(f) !== root)) {
      code.delete(f);
      files.splice(files.indexOf(f), 1);
      continue;
    }
    // Libraries mention volume for their own reasons; only the composition's own code can automate it.
    if (!/gsap|\.min\.js$/i.test(basename(f)) && SOUND_IN_CODE.test(t)) return undefined;
    // Files outside the project are not hashed.
    for (const m of t.matchAll(/["'(](?:file:\/\/\/?)?(\/(?:Users|home|private|tmp|var|Volumes)\/[^"')\n]*|[A-Za-z]:[\\/][^"')\n]*)/g))
      if (outside(root, m[1])) return undefined;
    for (const m of t.matchAll(/["'(]((?:\.\.\/)+[^"')\s]*)/g))
      if ([dirname(f), root].every((from) => outside(root, resolve(from, m[1])))) return undefined;
  }
  const drawnText = [...code.values()].join('\n');
  const h = createHash('sha256').update(JSON.stringify(settings));
  for (const f of files) {
    const t = code.get(f);
    // An audio file the picture's code also names (a waveform, a visualizer) is part of the picture.
    if (t === undefined && AUDIO_EXT.test(f) && !drawnText.includes(basename(f))) continue;
    h.update(`\0${relative(root, f)}\0`);
    if (t !== undefined) h.update(t);
    else for await (const chunk of createReadStream(f)) h.update(chunk);
  }
  return h.digest('hex');
}

const record = (key: string) => join(SAM_HOME, 'pictures', `${key}.json`);

export function rememberPicture(key: string, video: string) {
  mkdirSync(dirname(record(key)), { recursive: true });
  const s = statSync(video);
  writeFileSync(record(key), JSON.stringify({ video, size: s.size, mtimeMs: s.mtimeMs }));
}

/** An earlier render with this picture, if it is still the file that was written. */
export function findPicture(key: string): string | undefined {
  if (!existsSync(record(key))) return undefined;
  const r = JSON.parse(readFileSync(record(key), 'utf8'));
  if (!existsSync(r.video)) return undefined;
  const s = statSync(r.video);
  return s.size === r.size && s.mtimeMs === r.mtimeMs ? r.video : undefined;
}

/** Lowest similarity (SSIM) between two videos at a few whole seconds, where a 1 fps render has a frame. */
async function similarity(a: string, b: string, duration: number, signal?: AbortSignal): Promise<number> {
  const last = Math.max(0, Math.ceil(duration) - 1);
  const times = [...new Set(Array.from({ length: 8 }, (_, i) => Math.round((i * last) / 7)))];
  const scores = await Promise.all(times.map(async (t) => {
    const at = ['-ss', String(t), '-i'];
    const r = await run(need('ffmpeg'), ['-hide_banner', ...at, a, ...at, b, '-filter_complex', '[0:v]trim=end_frame=1,scale=480:-2[x];[1:v]trim=end_frame=1,scale=480:-2[y];[x][y]ssim', '-frames:v', '1', '-f', 'null', '-'], { signal, allowFail: true });
    return Number(r.stderr.match(/All:([\d.]+)/)?.[1] ?? 0);
  }));
  return Math.min(...scores);
}

/** The composition's sound on an earlier render's picture. False when it could not be done: render in full instead. */
export async function renderSoundOnly(dir: string, picture: string, out: string, signal?: AbortSignal): Promise<boolean> {
  const tmp = mkdtempSync(join(tmpdir(), 'sam-sound-'));
  const muxed = `${out}.${process.pid}${extname(out)}`;
  try {
    const slow = join(tmp, 'slow.mp4');
    const r = await run(need('hyperframes'), ['render', dir, '-o', slow, '-q', 'draft', '-f', '1', '--quiet'], { signal, allowFail: true });
    if (r.code !== 0 || !existsSync(slow)) return false;
    const [was, now] = [await probe(picture, signal), await probe(slow, signal)];
    // 1 fps rounds the length up to a whole second.
    if (!now.acodec || now.duration < was.duration - 0.1 || now.duration > was.duration + 1.1) return false;
    if ((await similarity(picture, slow, was.duration, signal)) < 0.95) return false;
    await run(need('ffmpeg'), ['-hide_banner', '-y', '-i', picture, '-i', slow, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-t', String(was.duration), '-movflags', '+faststart', muxed], { signal });
    renameSync(muxed, out);
    return true;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(muxed, { force: true });
  }
}
