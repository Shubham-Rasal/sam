/**
 * Loudness of source files, shared by every clip cut from them. See services/waveform-peaks.ts.
 */
import { PEAKS_PER_CHUNK, PEAKS_PER_SECOND, WAVEFORM_CHUNK_SECONDS } from '../shared/waveform';

/** 48 KB each: about 40 hours of sound. */
const MAX_CHUNKS = 1200;

const chunks = new Map<string, Float32Array>();
const loading = new Map<string, Promise<void>>();
let preloadRun = 0;

const keyOf = (filePath: string, index: number) => `${filePath}#${index}`;

/** Drop everything (e.g. when switching workspace) so old projects do not retain RAM. */
export function clearWaveformRendererCache(): void {
  preloadRun += 1;
  chunks.clear();
  loading.clear();
}

/** For a file that was written again. */
export function forgetPeaks(filePath: string): void {
  for (const map of [chunks, loading]) {
    for (const key of map.keys()) if (key.startsWith(`${filePath}#`)) map.delete(key);
  }
}

function chunkRange(from: number, to: number): [number, number] {
  const first = Math.max(0, Math.floor(from / WAVEFORM_CHUNK_SECONDS));
  return [first, Math.max(first, Math.ceil(to / WAVEFORM_CHUNK_SECONDS) - 1)];
}

/** Peaks for [from, to) seconds of a file, scaled so its loud parts fill the height; null until loaded. */
export function getClipPeaks(filePath: string, from: number, to: number): Float32Array | null {
  const [first, last] = chunkRange(from, to);
  const start = Math.round(from * PEAKS_PER_SECOND);
  const out = new Float32Array(Math.max(1, Math.round((to - from) * PEAKS_PER_SECOND)));
  for (let index = first; index <= last; index++) {
    const chunk = chunks.get(keyOf(filePath, index));
    if (!chunk) return null;
    const at = index * PEAKS_PER_CHUNK - start;
    const part = chunk.subarray(Math.max(0, -at), Math.max(0, Math.min(chunk.length, out.length - at)));
    if (part.length > 0) out.set(part, Math.max(0, at));
  }
  const sorted = Float32Array.from(out).sort();
  const scale = Math.max(sorted[Math.floor(sorted.length * 0.95)] ?? 0, 0.001);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i]! / scale);
  return out;
}

/** Rejects when the file could not be read; nothing is kept then, so the next call tries again. */
export async function loadClipPeaks(filePath: string, from: number, to: number): Promise<void> {
  const [first, last] = chunkRange(from, to);
  const jobs: Promise<void>[] = [];
  for (let index = first; index <= last; index++) {
    const key = keyOf(filePath, index);
    if (chunks.has(key)) continue;
    let job = loading.get(key);
    if (!job) {
      job = loadChunk(filePath, index);
      loading.set(key, job);
    }
    jobs.push(job);
  }
  await Promise.all(jobs);
}

/**
 * Reads what the clips of an edit will need, one part at a time so it never holds up what is on
 * screen. Calling it again replaces the list.
 */
export async function preloadPeaks(clips: { filePath: string; from: number; to: number }[]): Promise<void> {
  const run = ++preloadRun;
  const wanted = new Map<string, [string, number]>();
  for (const { filePath, from, to } of clips) {
    const [first, last] = chunkRange(from, to);
    for (let index = first; index <= last; index++) wanted.set(keyOf(filePath, index), [filePath, index]);
  }
  if (wanted.size > MAX_CHUNKS) return;
  for (const [filePath, index] of wanted.values()) {
    if (run !== preloadRun) return;
    const from = index * WAVEFORM_CHUNK_SECONDS;
    // A file that cannot be read is tried again when its clip is on screen.
    await loadClipPeaks(filePath, from, from + WAVEFORM_CHUNK_SECONDS).catch((): void => undefined);
  }
}

function loadChunk(filePath: string, index: number): Promise<void> {
  const key = keyOf(filePath, index);
  // A file written again while it was being read has been forgotten, and perhaps asked for again:
  // the old answer must not land on top of the new one.
  const current = () => loading.get(key) === job;
  const job: Promise<void> = window.electronAPI
    .getWaveformChunk({ filePath, index })
    .then((peaks) => {
      if (!current()) return;
      chunks.set(key, peaks);
      while (chunks.size > MAX_CHUNKS) chunks.delete(chunks.keys().next().value!);
    })
    .finally(() => {
      if (current()) loading.delete(key);
    });
  return job;
}
