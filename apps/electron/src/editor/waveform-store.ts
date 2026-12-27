/**
 * Loudness of source files, shared by every clip cut from them. See services/waveform-peaks.ts.
 */
import { PEAKS_PER_CHUNK, PEAKS_PER_SECOND, WAVEFORM_CHUNK_SECONDS } from '../shared/waveform';

/** 48 KB each: about 40 hours of sound. */
const MAX_CHUNKS = 1200;
/** Without the desktop app the page reads the file itself, so it must not be huge. */
const MAX_FETCH_BYTES = 45 * 1024 * 1024;

export interface WaveformSource {
  src: string;
  /** Absolute path for the main process; without it the page fetches `src`. */
  filePath?: string | null;
}

type ChunkApi = { getWaveformChunk?: (p: { filePath: string; index: number }) => Promise<Float32Array> };

const chunks = new Map<string, Float32Array>();
const loading = new Map<string, Promise<void>>();

const keyOf = (s: WaveformSource, index: number) => `${s.filePath ?? s.src}#${index}`;

function store(key: string, peaks: Float32Array) {
  chunks.set(key, peaks);
  while (chunks.size > MAX_CHUNKS) chunks.delete(chunks.keys().next().value!);
}

/** Drop everything (e.g. when switching workspace) so old projects do not retain RAM. */
export function clearWaveformRendererCache(): void {
  preloadRun += 1;
  chunks.clear();
  loading.clear();
}

function chunkRange(from: number, to: number): [number, number] {
  const first = Math.max(0, Math.floor(from / WAVEFORM_CHUNK_SECONDS));
  return [first, Math.max(first, Math.ceil(to / WAVEFORM_CHUNK_SECONDS) - 1)];
}

/** Peaks for [from, to) seconds of a file, scaled so its loud parts fill the height; null until loaded. */
export function getClipPeaks(source: WaveformSource, from: number, to: number): Float32Array | null {
  const [first, last] = chunkRange(from, to);
  const start = Math.round(from * PEAKS_PER_SECOND);
  const out = new Float32Array(Math.max(1, Math.round((to - from) * PEAKS_PER_SECOND)));
  for (let index = first; index <= last; index++) {
    const chunk = chunks.get(keyOf(source, index));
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

export async function loadClipPeaks(source: WaveformSource, from: number, to: number): Promise<void> {
  const [first, last] = chunkRange(from, to);
  const jobs: Promise<void>[] = [];
  for (let index = first; index <= last; index++) {
    const key = keyOf(source, index);
    if (chunks.has(key)) continue;
    let job = loading.get(key);
    if (!job) {
      job = loadChunk(source, index).finally(() => loading.delete(key));
      loading.set(key, job);
    }
    jobs.push(job);
  }
  await Promise.all(jobs);
}

let preloadRun = 0;

/**
 * Reads what the clips of an edit will need, one part at a time so it never holds up what is on
 * screen. Calling it again replaces the list.
 */
export async function preloadPeaks(clips: { filePath: string; from: number; to: number }[]): Promise<void> {
  const run = ++preloadRun;
  const wanted = new Map<string, [WaveformSource, number]>();
  for (const { filePath, from, to } of clips) {
    const source = { src: filePath, filePath };
    const [first, last] = chunkRange(from, to);
    for (let index = first; index <= last; index++) wanted.set(keyOf(source, index), [source, index]);
  }
  if (wanted.size > MAX_CHUNKS) return;
  for (const [key, [source, index]] of wanted) {
    if (run !== preloadRun) return;
    if (!chunks.has(key)) await loadClipPeaks(source, index * WAVEFORM_CHUNK_SECONDS, (index + 1) * WAVEFORM_CHUNK_SECONDS);
  }
}

async function loadChunk(source: WaveformSource, index: number): Promise<void> {
  if (!source.filePath) return fetchWholeFile(source);
  const api = (window as unknown as { electronAPI?: ChunkApi }).electronAPI;
  const peaks = await api?.getWaveformChunk?.({ filePath: source.filePath, index }).catch(() => null);
  store(keyOf(source, index), peaks ?? new Float32Array(0));
}

const fetching = new Map<string, Promise<void>>();

function fetchWholeFile(source: WaveformSource): Promise<void> {
  let job = fetching.get(source.src);
  if (!job) {
    job = decodeWholeFile(source).finally(() => fetching.delete(source.src));
    fetching.set(source.src, job);
  }
  return job;
}

async function decodeWholeFile(source: WaveformSource): Promise<void> {
  const res = await fetch(source.src);
  if (!res.ok) throw new Error(`Failed to fetch: ${res.status}`);
  const data = await res.arrayBuffer();
  if (data.byteLength > MAX_FETCH_BYTES) throw new Error('Too large to read in the page');
  const ctx = new AudioContext();
  const buffer = await ctx.decodeAudioData(data);
  await ctx.close();
  const channel = buffer.getChannelData(0);
  const step = buffer.sampleRate / PEAKS_PER_SECOND;
  const peaks = new Float32Array(Math.ceil(channel.length / step));
  for (let i = 0; i < peaks.length; i++) {
    const end = Math.min(channel.length, Math.floor((i + 1) * step));
    const begin = Math.floor(i * step);
    let sum = 0;
    for (let j = begin; j < end; j++) sum += channel[j]! * channel[j]!;
    peaks[i] = Math.sqrt(sum / Math.max(1, end - begin));
  }
  for (let index = 0; index * PEAKS_PER_CHUNK < peaks.length; index++) {
    store(keyOf(source, index), peaks.slice(index * PEAKS_PER_CHUNK, (index + 1) * PEAKS_PER_CHUNK));
  }
}
