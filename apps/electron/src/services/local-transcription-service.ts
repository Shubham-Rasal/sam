/**
 * Local Whisper transcription service.
 *
 * Uses @kutalia/whisper-node-addon (whisper.cpp with prebuilt binaries).
 * On macOS Apple Silicon the Metal backend is used automatically via use_gpu: true.
 * Falls back to CPU if the GPU path throws at runtime.
 *
 * Model management:
 *   - Models are stored at <userData>/models/whisper/<name>.bin
 *   - Call ensureWhisperModel() once before transcribing; it downloads if absent.
 *   - Call getWhisperModelStatus() to check presence without downloading.
 */

import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import https from 'node:https';
import http from 'node:http';
import { app } from 'electron';
import os from 'node:os';

// Lazily resolved from the addon so we can import this module in tests
// without requiring Electron to be running.
let _transcribe: ((opts: WhisperOptions) => Promise<WhisperRawResult>) | null = null;

interface WhisperOptions {
  fname_inp: string;
  model: string;
  language?: string;
  use_gpu?: boolean;
  flash_attn?: boolean;
  no_prints?: boolean;
  no_timestamps?: boolean;
  translate?: boolean;
  n_threads?: number;
  [key: string]: unknown;
}

interface WhisperRawResult {
  transcription: string[][] | string[];
}

/**
 * The published v1.1.0 of @kutalia/whisper-node-addon has a platform-mapping
 * bug: it resolves 'darwin' → 'darwin-arm64' but the actual prebuilt folder is
 * 'mac-arm64'. We bypass the broken loader and load the .node file directly.
 *
 * Mapping: darwin/mac → 'mac', linux → 'linux', win32 → 'win32'
 */
function resolveAddonPath(): string {
  const platformFolder: Record<string, string> = {
    darwin: 'mac',
    linux: 'linux',
    win32: 'win32',
  };
  const plat = platformFolder[process.platform];
  if (!plat) throw new Error(`whisper addon: unsupported platform ${process.platform}`);
  const arch = process.arch; // 'arm64' | 'x64'
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const addonRoot = path.dirname(require.resolve('@kutalia/whisper-node-addon/package.json'));
  return path.join(addonRoot, 'dist', `${plat}-${arch}`, 'whisper.node');
}

function getAddon(): (opts: WhisperOptions) => Promise<WhisperRawResult> {
  if (!_transcribe) {
    const { promisify } = require('util') as typeof import('util');
    const addonPath = resolveAddonPath();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { whisper } = require(addonPath) as {
      whisper: (opts: WhisperOptions, cb: (err: Error | null, res: WhisperRawResult) => void) => void;
    };
    _transcribe = promisify(whisper) as unknown as (opts: WhisperOptions) => Promise<WhisperRawResult>;
  }
  return _transcribe!;
}

// ---------------------------------------------------------------------------
// Model management
// ---------------------------------------------------------------------------

/** Name of the bundled-default model (English-only, fastest for en content). */
export const DEFAULT_MODEL_NAME = 'ggml-base.en';

/** Available GGML model names and their HuggingFace download paths. */
const MODEL_REGISTRY: Record<string, string> = {
  'ggml-tiny.en': 'ggml-tiny.en.bin',
  'ggml-tiny': 'ggml-tiny.bin',
  'ggml-base.en': 'ggml-base.en.bin',
  'ggml-base': 'ggml-base.bin',
  'ggml-small.en': 'ggml-small.en.bin',
  'ggml-small': 'ggml-small.bin',
  'ggml-medium.en': 'ggml-medium.en.bin',
  'ggml-medium': 'ggml-medium.bin',
  'ggml-large-v3-turbo': 'ggml-large-v3-turbo.bin',
};

const HF_BASE_URL =
  'https://huggingface.co/ggerganov/whisper.cpp/resolve/main';

function getModelsDir(): string {
  return path.join(app.getPath('userData'), 'models', 'whisper');
}

export function getModelPath(modelName = DEFAULT_MODEL_NAME): string {
  const filename = MODEL_REGISTRY[modelName] ?? `${modelName}.bin`;
  return path.join(getModelsDir(), filename);
}

export interface WhisperModelStatus {
  modelName: string;
  modelPath: string;
  present: boolean;
  sizeBytes: number | null;
}

export function getWhisperModelStatus(
  modelName = DEFAULT_MODEL_NAME
): WhisperModelStatus {
  const modelPath = getModelPath(modelName);
  try {
    const stat = fs.statSync(modelPath);
    return { modelName, modelPath, present: true, sizeBytes: stat.size };
  } catch {
    return { modelName, modelPath, present: false, sizeBytes: null };
  }
}

/**
 * Download a GGML whisper model file from HuggingFace to the local models dir.
 * Follows up to one redirect (HF returns 302 to an S3 URL).
 */
export async function downloadWhisperModel(
  modelName = DEFAULT_MODEL_NAME,
  onProgress?: (downloaded: number, total: number | null) => void
): Promise<string> {
  const filename = MODEL_REGISTRY[modelName];
  if (!filename) {
    throw new Error(
      `Unknown model "${modelName}". Known models: ${Object.keys(MODEL_REGISTRY).join(', ')}`
    );
  }

  const modelsDir = getModelsDir();
  await fsp.mkdir(modelsDir, { recursive: true });
  const destPath = path.join(modelsDir, filename);

  const tmpPath = `${destPath}.tmp`;

  await new Promise<void>((resolve, reject) => {
    const url = `${HF_BASE_URL}/${filename}`;

    function fetchUrl(targetUrl: string): void {
      const proto = targetUrl.startsWith('https://') ? https : http;
      proto
        .get(targetUrl, (res) => {
          if (
            (res.statusCode === 301 || res.statusCode === 302) &&
            res.headers.location
          ) {
            fetchUrl(res.headers.location);
            return;
          }
          if (res.statusCode !== 200) {
            reject(new Error(`HTTP ${res.statusCode} downloading ${filename}`));
            return;
          }

          const total = res.headers['content-length']
            ? parseInt(res.headers['content-length'] as string, 10)
            : null;
          let downloaded = 0;
          const out = fs.createWriteStream(tmpPath);

          res.on('data', (chunk: Buffer) => {
            downloaded += chunk.length;
            onProgress?.(downloaded, total);
          });
          res.pipe(out);
          out.on('finish', () => {
            out.close();
            resolve();
          });
          out.on('error', reject);
          res.on('error', reject);
        })
        .on('error', reject);
    }

    fetchUrl(url);
  });

  // Rename temp → final only on success to avoid partial files.
  await fsp.rename(tmpPath, destPath);
  console.log(`[Whisper] Model downloaded to ${destPath}`);
  return destPath;
}

/**
 * Ensure the requested model is present on disk, downloading if necessary.
 */
export async function ensureWhisperModel(
  modelName = DEFAULT_MODEL_NAME,
  onProgress?: (downloaded: number, total: number | null) => void
): Promise<string> {
  const status = getWhisperModelStatus(modelName);
  if (status.present) return status.modelPath;

  console.log(`[Whisper] Model "${modelName}" not found. Downloading…`);
  return downloadWhisperModel(modelName, onProgress);
}

// ---------------------------------------------------------------------------
// Transcription
// ---------------------------------------------------------------------------

/** A single transcript segment with timing relative to start of the audio. */
export interface WhisperSegment {
  text: string;
  start: number;
  end: number;
}

export interface WhisperTranscriptResult {
  segments: WhisperSegment[];
  fullText: string;
}

/**
 * Parse an SRT-style or dot-separated timestamp string to seconds.
 * Handles both "HH:MM:SS,mmm" (SRT / whisper.cpp addon output) and
 * "HH:MM:SS.mmm" (alternate dot separator) formats.
 */
function parseHhmmss(ts: string): number {
  // Replace SRT comma separator with dot before splitting.
  const normalised = ts.replace(',', '.');
  const [h, m, s] = normalised.split(':').map(parseFloat);
  return h * 3600 + m * 60 + s;
}

/**
 * Parse the raw transcription array returned by the addon.
 *
 * The addon returns one of three formats depending on options:
 *
 *  1. string[][]  — 3-element arrays [startTime, endTime, text]
 *                   where times are "HH:MM:SS,mmm" (SRT-style, whisper.cpp default).
 *                   Example: [["00:00:00,000", "00:00:05,120", " Hello world."]]
 *
 *  2. string[][]  — 2-element arrays ["[HH:MM:SS.mmm --> HH:MM:SS.mmm]", " text"]
 *                   (older addon versions / different build flags).
 *
 *  3. string[]    — flat array of text chunks when no_timestamps: true.
 *
 * Exported for unit testing.
 */
export function parseRawTranscription(
  raw: string[][] | string[],
  segmentStartSec: number
): WhisperSegment[] {
  if (!raw || raw.length === 0) return [];

  const first = raw[0];

  if (Array.isArray(first)) {
    return (raw as string[][])
      .map((seg) => {
        let startOffset = 0;
        let endOffset = 0;
        let text = '';

        if (seg.length >= 3) {
          // Format 1: [startTime, endTime, text]
          startOffset = parseHhmmss(seg[0]);
          endOffset = parseHhmmss(seg[1]);
          text = seg[2] ?? '';
        } else if (seg.length === 2) {
          // Format 2: [timestampRange, text] — e.g. "[00:00:00.000 --> 00:00:05.000]"
          const tsRange = seg[0];
          const match = tsRange?.match(
            /\[(\d{2}:\d{2}:\d{2}[.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[.,]\d{3})\]/
          );
          if (match) {
            startOffset = parseHhmmss(match[1]);
            endOffset = parseHhmmss(match[2]);
          }
          text = seg[1] ?? '';
        }

        return {
          start: segmentStartSec + startOffset,
          end: segmentStartSec + endOffset,
          text: text.trim(),
        };
      })
      .filter((s) => s.text.length > 0);
  }

  // Flat string array (no_timestamps: true)
  const joined = (raw as string[])
    .map((t) => (t as string).trim())
    .filter(Boolean)
    .join(' ');
  if (!joined) return [];
  return [{ start: segmentStartSec, end: segmentStartSec, text: joined }];
}

/**
 * Whether this process is running on macOS Apple Silicon (Metal-capable).
 */
function isAppleSilicon(): boolean {
  return process.platform === 'darwin' && os.cpus()[0]?.model?.includes('Apple') === true;
}

/**
 * whisper.cpp (native addon) is not safe under concurrent inference. Overlapping
 * `transcribe()` calls from IPC, analysis queue, and editor have caused SIGSEGV on
 * libuv worker threads. Serialize all native transcription work.
 */
let whisperExclusiveChain: Promise<void> = Promise.resolve();

export function runWhisperExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const next = whisperExclusiveChain.then(() => fn());
  whisperExclusiveChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

/**
 * Transcribe an audio file using local Whisper (whisper.cpp).
 *
 * @param audioPath   Path to a WAV file (16 kHz mono is ideal).
 * @param startTimeSec  Absolute start time of this audio clip within the source video.
 *                      Used to offset parsed timestamps to video-absolute positions.
 * @param options     Optional overrides for model, language, threads, GPU.
 */
export async function transcribeAudioLocal(
  audioPath: string,
  startTimeSec = 0,
  options: {
    modelName?: string;
    language?: string;
    threads?: number;
    useGpu?: boolean;
  } = {}
): Promise<WhisperTranscriptResult> {
  return runWhisperExclusive(async () => {
    const {
      modelName = DEFAULT_MODEL_NAME,
      language = 'auto',
      threads = Math.min(os.cpus().length, 8),
      useGpu = isAppleSilicon(), // Default Metal on Apple Silicon, CPU elsewhere
    } = options;

    const modelPath = getModelPath(modelName);
    if (!fs.existsSync(modelPath)) {
      throw new Error(
        `[Whisper] Model file not found at "${modelPath}". ` +
          `Call ensureWhisperModel("${modelName}") first, or set STT_BACKEND=gemini to use the cloud fallback.`
      );
    }

    const transcribe = getAddon();

    const params: WhisperOptions = {
      fname_inp: audioPath,
      model: modelPath,
      // The English-only models cannot detect a language.
      language: modelName.endsWith('.en') ? 'en' : language,
      use_gpu: useGpu,
      no_prints: true,
      translate: false,
      no_timestamps: false,
      n_threads: threads,
    };

    let rawResult: WhisperRawResult;

    // On macOS, try Metal first and automatically fall back to CPU if it fails.
    if (useGpu && process.platform === 'darwin') {
      try {
        rawResult = await transcribe(params);
      } catch (gpuErr) {
        console.warn(
          '[Whisper] Metal inference failed, retrying with CPU:',
          gpuErr instanceof Error ? gpuErr.message : gpuErr
        );
        rawResult = await transcribe({ ...params, use_gpu: false });
      }
    } else {
      rawResult = await transcribe(params);
    }

    const segments = parseRawTranscription(
      rawResult.transcription,
      startTimeSec
    );
    const fullText = segments.map((s) => s.text).join(' ');

    return { segments, fullText };
  });
}

/**
 * Simple convenience wrapper that returns just the full transcript text —
 * compatible with the existing `transcribeAudioFileWithGemini` signature.
 */
export async function transcribeAudioFileLocal(
  audioPath: string,
  startTimeSec = 0,
  options: {
    modelName?: string;
    language?: string;
    threads?: number;
    useGpu?: boolean;
  } = {}
): Promise<string> {
  const result = await transcribeAudioLocal(audioPath, startTimeSec, options);
  return result.fullText;
}
