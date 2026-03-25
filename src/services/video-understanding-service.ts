/**
 * Video Understanding Service
 * Orchestrates the full pipeline: chunk video -> upload to Gemini -> analyze -> store -> embed
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pLimit from 'p-limit';
import ffmpeg from 'fluent-ffmpeg';
import {
  uploadFileToGemini,
  waitForFileActive,
  analyzeVideoSegment,
  deleteGeminiFile,
  transcribeAudioFileWithGemini,
} from './gemini-service';
import {
  transcribeAudioLocal,
  getWhisperModelStatus,
  DEFAULT_MODEL_NAME,
} from './local-transcription-service';
import {
  getAssetByPath,
  upsertAsset,
  updateAssetStatus,
  addCaption,
  addTags,
  deleteCaptionsForAsset,
  deleteTagsForAsset,
  deleteSegmentsForAsset,
  deleteTranscriptsForAsset,
  upsertVideoSegment,
  updateFTSIndex,
  storeKeyframeEmbedding,
  addTranscriptSegments,
} from '../database';
import { generateEmbedding } from './embedding-service';

/**
 * STT backend selection.
 *
 * Resolved once per process from `process.env.STT_BACKEND`:
 *   "local_whisper"  – use local whisper.cpp (default when model is present)
 *   "gemini"         – always use Gemini cloud STT
 *   (unset)          – auto: prefer local_whisper if model file exists, else gemini
 */
type SttBackend = 'local_whisper' | 'gemini';

function resolveSttBackend(): SttBackend {
  const override = process.env.STT_BACKEND?.toLowerCase();
  if (override === 'gemini') return 'gemini';
  if (override === 'local_whisper') return 'local_whisper';
  // Auto: use local Whisper if the default model is already downloaded.
  const status = getWhisperModelStatus(DEFAULT_MODEL_NAME);
  return status.present ? 'local_whisper' : 'gemini';
}

// Resolve once so we log clearly at startup which backend is active.
const STT_BACKEND: SttBackend = resolveSttBackend();
console.log(`[VideoUnderstanding] STT backend: ${STT_BACKEND}`);

const SEGMENT_DURATION_SEC = 60;
const ANALYSIS_CONCURRENCY = 3;

async function detectSceneCutTimes(videoPath: string): Promise<number[]> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', [
      '-hide_banner',
      '-i',
      videoPath,
      '-vf',
      "select='gt(scene,0.4)',showinfo",
      '-f',
      'null',
      '-',
    ]);
    let stderr = '';
    proc.stderr?.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('close', () => {
      const times: number[] = [];
      const re = /pts_time:([0-9.]+)/g;
      let m;
      while ((m = re.exec(stderr)) !== null) {
        times.push(parseFloat(m[1]));
      }
      resolve(times.sort((a, b) => a - b));
    });
    proc.on('error', () => resolve([]));
  });
}

function buildSegmentWindowsFromDuration(
  duration: number,
  cutTimes: number[]
): Array<{ start: number; end: number }> {
  const points = [0, ...cutTimes.filter((t) => t > 0 && t < duration), duration];
  const uniq = points.filter((p, i, a) => i === 0 || p > a[i - 1]! + 0.01);
  const windows: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < uniq.length - 1; i++) {
    const start = uniq[i]!;
    const end = uniq[i + 1]!;
    if (end - start >= 0.25) windows.push({ start, end });
  }
  if (windows.length === 0) return [{ start: 0, end: duration }];
  if (windows.length > 200) {
    const fallback: Array<{ start: number; end: number }> = [];
    for (let t = 0; t < duration; t += SEGMENT_DURATION_SEC) {
      fallback.push({ start: t, end: Math.min(t + SEGMENT_DURATION_SEC, duration) });
    }
    return fallback;
  }
  return windows;
}

async function extractAudioWavSegment(
  inputPath: string,
  start: number,
  duration: number,
  outputPath: string
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    ffmpeg(inputPath)
      .inputOptions(['-ss', String(start)])
      .outputOptions(['-t', String(duration), '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav'])
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run();
  });
}

/** Duration in seconds (ffprobe). Exported for audio indexing and duration cache. */
export function getMediaDurationSec(videoPath: string): Promise<number | null> {
  return new Promise((resolve) => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      videoPath,
    ]);
    let stdout = '';
    proc.stdout?.on('data', (d) => { stdout += d.toString(); });
    proc.on('close', (code) => {
      if (code !== 0) {
        console.warn('[VideoUnderstanding] getDuration failed:', videoPath, 'code', code);
        resolve(null);
        return;
      }
      const duration = parseFloat(stdout.trim());
      resolve(isNaN(duration) ? null : duration);
    });
    proc.on('error', (err) => {
      console.warn('[VideoUnderstanding] getDuration error:', videoPath, err);
      resolve(null);
    });
  });
}

/** @deprecated Use getMediaDurationSec */
const getVideoDuration = getMediaDurationSec;

export type UnderstandingProgressStatus =
  | 'segmenting'
  | 'uploading'
  | 'analyzing'
  | 'embedding'
  | 'completed'
  | 'failed'
  /** Analysis queue: waiting behind other jobs */
  | 'queued';

export interface UnderstandingProgress {
  assetPath: string;
  status: UnderstandingProgressStatus;
  segmentIndex?: number;
  totalSegments?: number;
  segmentStartTime?: number;
  segmentEndTime?: number;
  analysisResult?: {
    description: string;
    tags: string[];
  };
  message?: string;
  error?: string;
}

export type ProgressCallback = (progress: UnderstandingProgress) => void;

let currentAbortController: AbortController | null = null;

/**
 * Chunk a video into 60-second segments using ffmpeg
 */
async function chunkVideoIntoSegments(
  inputPath: string,
  durationSeconds: number,
  tempDir: string,
  onChunkProgress?: (chunkIndex: number, totalChunks: number) => void
): Promise<string[]> {
  const segmentPaths: string[] = [];
  let segmentIndex = 0;
  let startTime = 0;
  const totalChunks = Math.max(1, Math.ceil(durationSeconds / SEGMENT_DURATION_SEC));

  while (startTime < durationSeconds) {
    onChunkProgress?.(segmentIndex, totalChunks);
    const segmentDuration = Math.min(SEGMENT_DURATION_SEC, durationSeconds - startTime);
    const outputPath = path.join(tempDir, `segment_${segmentIndex}.mp4`);

    await new Promise<void>((resolve, reject) => {
      ffmpeg(inputPath)
        .inputOptions(['-ss', String(startTime)])
        .outputOptions(['-t', String(segmentDuration), '-c', 'copy'])
        .output(outputPath)
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run();
    });

    segmentPaths.push(outputPath);
    segmentIndex++;
    startTime += segmentDuration;
  }

  return segmentPaths;
}

async function extractVideoSegmentToPath(
  inputPath: string,
  start: number,
  duration: number,
  outputPath: string
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    ffmpeg(inputPath)
      .inputOptions(['-ss', String(start)])
      .outputOptions(['-t', String(duration), '-c', 'copy'])
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run();
  });
}

/**
 * Run the full video understanding pipeline
 */
export async function runVideoUnderstanding(
  assetPath: string,
  workspaceId?: number | null,
  contextPrompt?: string | null,
  onProgress?: ProgressCallback
): Promise<void> {
  const sendProgress = (p: UnderstandingProgress) => {
    onProgress?.(p);
  };

  currentAbortController = new AbortController();
  const signal = currentAbortController.signal;

  const tempDir = path.join(os.tmpdir(), `sam-segments-${randomUUID()}`);

  try {
    sendProgress({
      assetPath,
      status: 'segmenting',
      message: 'Starting video analysis…',
    });

    await fs.mkdir(tempDir, { recursive: true });

    sendProgress({
      assetPath,
      status: 'segmenting',
      message: 'Registering asset…',
    });

    // Ensure asset exists in DB
    const asset = upsertAsset(assetPath, 'video', undefined, workspaceId ?? undefined);
    updateAssetStatus(asset.id, 'processing');

    sendProgress({
      assetPath,
      status: 'segmenting',
      message: 'Reading video duration…',
    });

    // Get video duration
    const duration = await getVideoDuration(assetPath);
    if (!duration || duration <= 0) {
      throw new Error('Could not get video duration');
    }

    sendProgress({
      assetPath,
      status: 'segmenting',
      message: 'Detecting shot boundaries (scene cuts)…',
      segmentIndex: 0,
      totalSegments: 1,
    });

    const cutTimes = await detectSceneCutTimes(assetPath);
    const windows = buildSegmentWindowsFromDuration(duration, cutTimes);
    const totalSegments = windows.length;

    sendProgress({
      assetPath,
      status: 'segmenting',
      message: `Extracting ${totalSegments} segment(s) to temp files…`,
      totalSegments,
      segmentIndex: 0,
    });

    const segmentPaths: string[] = [];
    for (let i = 0; i < windows.length; i++) {
      if (signal.aborted) throw new Error('Cancelled');
      const { start, end } = windows[i]!;
      const p = path.join(tempDir, `segment_${i}.mp4`);
      await extractVideoSegmentToPath(assetPath, start, end - start, p);
      segmentPaths.push(p);
      sendProgress({
        assetPath,
        status: 'segmenting',
        segmentIndex: i,
        totalSegments,
        segmentStartTime: start,
        segmentEndTime: end,
        message: `Extracted segment ${i + 1}/${totalSegments}…`,
      });
    }

    // Clear existing video understanding data for this asset
    deleteSegmentsForAsset(asset.id);
    deleteCaptionsForAsset(asset.id);
    deleteTagsForAsset(asset.id, 'vlm');
    deleteTranscriptsForAsset(asset.id);

    const allTags = new Set<string>();

    const jobs = windows.map((w, i) => ({
      startTime: w.start,
      endTime: w.end,
      index: i,
      segmentPath: segmentPaths[i]!,
    }));

    const limit = pLimit(ANALYSIS_CONCURRENCY);
    await Promise.all(
      jobs.map((job) =>
        limit(async () => {
      const i = job.index;
      const startTime = job.startTime;
      const endTime = job.endTime;
      const segmentPath = job.segmentPath;

      if (signal.aborted) {
        throw new Error('Cancelled');
      }

      try {
        sendProgress({
          assetPath,
          status: 'uploading',
          segmentIndex: i,
          totalSegments,
          segmentStartTime: startTime,
          segmentEndTime: endTime,
          message: `Uploading segment ${i + 1}/${totalSegments}...`,
        });

        const { fileUri, mimeType, resourceName } = await uploadFileToGemini(segmentPath);

        if (signal.aborted) {
          throw new Error('Cancelled');
        }

        sendProgress({
          assetPath,
          status: 'analyzing',
          segmentIndex: i,
          totalSegments,
          segmentStartTime: startTime,
          segmentEndTime: endTime,
          message: `Waiting for Gemini to process segment ${i + 1}/${totalSegments}…`,
        });

        await waitForFileActive(fileUri);

        if (signal.aborted) {
          throw new Error('Cancelled');
        }

        sendProgress({
          assetPath,
          status: 'analyzing',
          segmentIndex: i,
          totalSegments,
          segmentStartTime: startTime,
          segmentEndTime: endTime,
          message: `Analyzing segment ${i + 1}/${totalSegments}...`,
        });

        const analysis = await analyzeVideoSegment(
          fileUri,
          mimeType,
          startTime,
          contextPrompt ?? undefined
        );

        await deleteGeminiFile(resourceName);

        const structuredJson =
          analysis.structured && typeof analysis.structured === 'object'
            ? JSON.stringify(analysis.structured)
            : null;

        upsertVideoSegment(
          asset.id,
          i,
          startTime,
          endTime,
          analysis.description,
          JSON.stringify(analysis.tags),
          JSON.stringify(analysis.key_moments),
          structuredJson
        );

        const caption = addCaption(asset.id, analysis.description, startTime);

        const wavPath = path.join(tempDir, `seg_${i}_stt.wav`);
        try {
          await extractAudioWavSegment(assetPath, startTime, endTime - startTime, wavPath);
          if (STT_BACKEND === 'local_whisper') {
            const result = await transcribeAudioLocal(wavPath, startTime);
            if (result.segments.length > 0) {
              addTranscriptSegments(
                asset.id,
                result.segments.map((s) => ({
                  text: s.text,
                  start_time: s.start,
                  end_time: s.end,
                })),
                'local_whisper'
              );
            }
          } else {
            const transcriptText = await transcribeAudioFileWithGemini(wavPath);
            if (transcriptText.trim()) {
              addTranscriptSegments(
                asset.id,
                [{ text: transcriptText, start_time: startTime, end_time: endTime }],
                'gemini'
              );
            }
          }
        } catch (sttErr) {
          console.warn('[VideoUnderstanding] STT segment failed:', sttErr);
        } finally {
          await fs.rm(wavPath, { force: true }).catch(() => undefined);
        }

        sendProgress({
          assetPath,
          status: 'embedding',
          segmentIndex: i,
          totalSegments,
          segmentStartTime: startTime,
          segmentEndTime: endTime,
          message: `Indexing segment ${i + 1}/${totalSegments} for search…`,
        });

        const embedding = await generateEmbedding(analysis.description);
        storeKeyframeEmbedding(asset.id, caption.id, embedding);

        for (const tag of analysis.tags) {
          allTags.add(tag.toLowerCase().trim());
        }

        sendProgress({
          assetPath,
          status: 'embedding',
          segmentIndex: i,
          totalSegments,
          segmentStartTime: startTime,
          segmentEndTime: endTime,
          analysisResult: {
            description: analysis.description,
            tags: analysis.tags,
          },
          message: `Segment ${i + 1}/${totalSegments} complete`,
        });
      } catch (segError) {
        const err = segError instanceof Error ? segError : new Error(String(segError));
        if (err.message === 'Cancelled') throw segError;
        sendProgress({
          assetPath,
          status: 'failed',
          segmentIndex: i,
          totalSegments,
          segmentStartTime: startTime,
          segmentEndTime: endTime,
          message: `Segment ${i + 1} failed: ${err.message}`,
          error: err.message,
        });
      }
        })
      )
    );

    // Add all unique tags at asset level
    if (allTags.size > 0) {
      addTags(
        asset.id,
        Array.from(allTags).map((tag) => ({ tag, source: 'vlm' as const }))
      );
    }

    // Update FTS index
    updateFTSIndex(asset.id);

    updateAssetStatus(asset.id, 'completed');

    sendProgress({
      assetPath,
      status: 'completed',
      segmentIndex: totalSegments - 1,
      totalSegments,
      message: 'Analysis complete',
    });
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    const asset = getAssetByPath(assetPath);
    if (asset) {
      updateAssetStatus(asset.id, 'failed');
    }
    sendProgress({
      assetPath,
      status: 'failed',
      message: err.message,
      error: err.message,
    });
    throw error;
  } finally {
    currentAbortController = null;
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Cancel in-progress video understanding
 */
export function cancelVideoUnderstanding(): void {
  if (currentAbortController) {
    currentAbortController.abort();
  }
}

/**
 * Check if video understanding is currently running
 */
export function isVideoUnderstandingRunning(): boolean {
  return currentAbortController != null;
}

/**
 * Extract a single segment from a video
 */
async function extractSingleSegment(
  inputPath: string,
  segmentIndex: number,
  tempDir: string
): Promise<string> {
  const startTime = segmentIndex * SEGMENT_DURATION_SEC;
  const segmentDuration = SEGMENT_DURATION_SEC;
  const outputPath = path.join(tempDir, `segment_${segmentIndex}.mp4`);

  await new Promise<void>((resolve, reject) => {
    ffmpeg(inputPath)
      .inputOptions(['-ss', String(startTime)])
      .outputOptions(['-t', String(segmentDuration), '-c', 'copy'])
      .output(outputPath)
      .on('end', () => resolve())
      .on('error', (err) => reject(err))
      .run();
  });

  return outputPath;
}

/**
 * Retry analysis for a single failed segment
 */
export async function retryVideoSegment(
  assetPath: string,
  segmentIndex: number,
  workspaceId?: number | null,
  contextPrompt?: string | null,
  onProgress?: ProgressCallback
): Promise<void> {
  const sendProgress = (p: UnderstandingProgress) => onProgress?.(p);

  const asset = getAssetByPath(assetPath);
  if (!asset) {
    throw new Error('Asset not found');
  }

  const duration = await getVideoDuration(assetPath);
  if (!duration || duration <= 0) {
    throw new Error('Could not get video duration');
  }

  const totalSegments = Math.max(1, Math.ceil(duration / SEGMENT_DURATION_SEC));
  if (segmentIndex < 0 || segmentIndex >= totalSegments) {
    throw new Error(`Invalid segment index: ${segmentIndex}`);
  }

  const tempDir = path.join(os.tmpdir(), `sam-segments-retry-${randomUUID()}`);

  try {
    await fs.mkdir(tempDir, { recursive: true });

    sendProgress({
      assetPath,
      status: 'segmenting',
      segmentIndex,
      totalSegments,
      segmentStartTime: segmentIndex * SEGMENT_DURATION_SEC,
      segmentEndTime: Math.min((segmentIndex + 1) * SEGMENT_DURATION_SEC, duration),
      message: `Extracting segment ${segmentIndex + 1}…`,
    });

    const segmentPath = await extractSingleSegment(assetPath, segmentIndex, tempDir);

    const startTime = segmentIndex * SEGMENT_DURATION_SEC;
    const endTime = Math.min(startTime + SEGMENT_DURATION_SEC, duration);

    sendProgress({
      assetPath,
      status: 'uploading',
      segmentIndex,
      totalSegments,
      segmentStartTime: startTime,
      segmentEndTime: endTime,
      message: `Uploading segment ${segmentIndex + 1}…`,
    });

    const { fileUri, mimeType, resourceName } = await uploadFileToGemini(segmentPath);

    sendProgress({
      assetPath,
      status: 'analyzing',
      segmentIndex,
      totalSegments,
      segmentStartTime: startTime,
      segmentEndTime: endTime,
      message: `Waiting for Gemini to process segment ${segmentIndex + 1}…`,
    });

    await waitForFileActive(fileUri);

    sendProgress({
      assetPath,
      status: 'analyzing',
      segmentIndex,
      totalSegments,
      segmentStartTime: startTime,
      segmentEndTime: endTime,
      message: `Analyzing segment ${segmentIndex + 1}…`,
    });

    const analysis = await analyzeVideoSegment(
      fileUri,
      mimeType,
      startTime,
      contextPrompt ?? undefined
    );

    await deleteGeminiFile(resourceName);

    const structuredJson =
      analysis.structured && typeof analysis.structured === 'object'
        ? JSON.stringify(analysis.structured)
        : null;

    upsertVideoSegment(
      asset.id,
      segmentIndex,
      startTime,
      endTime,
      analysis.description,
      JSON.stringify(analysis.tags),
      JSON.stringify(analysis.key_moments),
      structuredJson
    );

    const caption = addCaption(asset.id, analysis.description, startTime);

    sendProgress({
      assetPath,
      status: 'embedding',
      segmentIndex,
      totalSegments,
      segmentStartTime: startTime,
      segmentEndTime: endTime,
      message: `Indexing segment ${segmentIndex + 1}…`,
    });

    const embedding = await generateEmbedding(analysis.description);
    storeKeyframeEmbedding(asset.id, caption.id, embedding);

    addTags(
      asset.id,
      analysis.tags.map((tag) => ({ tag: tag.toLowerCase().trim(), source: 'vlm' as const }))
    );

    updateFTSIndex(asset.id);
    updateAssetStatus(asset.id, 'completed');

    sendProgress({
      assetPath,
      status: 'embedding',
      segmentIndex,
      totalSegments,
      segmentStartTime: startTime,
      segmentEndTime: endTime,
      analysisResult: {
        description: analysis.description,
        tags: analysis.tags,
      },
      message: `Segment ${segmentIndex + 1} retried successfully`,
    });
  } finally {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}
