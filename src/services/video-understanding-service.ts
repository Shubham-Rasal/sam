/**
 * Video Understanding Service
 * Orchestrates the full pipeline: chunk video -> upload to Gemini -> analyze -> store -> embed
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import ffmpeg from 'fluent-ffmpeg';
import {
  uploadFileToGemini,
  waitForFileActive,
  analyzeVideoSegment,
} from './gemini-service';
import {
  getAssetByPath,
  upsertAsset,
  updateAssetStatus,
  addCaption,
  addTags,
  deleteCaptionsForAsset,
  deleteTagsForAsset,
  deleteSegmentsForAsset,
  upsertVideoSegment,
  updateFTSIndex,
  storeKeyframeEmbedding,
} from '../database';
import { generateEmbedding } from './embedding-service';

const SEGMENT_DURATION_SEC = 60;

function getVideoDuration(videoPath: string): Promise<number | null> {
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

export type UnderstandingProgressStatus =
  | 'segmenting'
  | 'uploading'
  | 'analyzing'
  | 'embedding'
  | 'completed'
  | 'failed';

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

    const totalChunksHint = Math.ceil(duration / SEGMENT_DURATION_SEC);
    sendProgress({
      assetPath,
      status: 'segmenting',
      message: `Splitting into ~${totalChunksHint} segment(s) with FFmpeg (can take a minute)…`,
      totalSegments: totalChunksHint,
      segmentIndex: 0,
    });

    const segmentPaths = await chunkVideoIntoSegments(
      assetPath,
      duration,
      tempDir,
      (chunkIndex, totalChunks) => {
        const st = chunkIndex * SEGMENT_DURATION_SEC;
        const et = Math.min(st + SEGMENT_DURATION_SEC, duration);
        sendProgress({
          assetPath,
          status: 'segmenting',
          segmentIndex: chunkIndex,
          totalSegments: totalChunks,
          segmentStartTime: st,
          segmentEndTime: et,
          message: `Splitting segment ${chunkIndex + 1}/${totalChunks}…`,
        });
      }
    );
    const totalSegments = segmentPaths.length;

    // Clear existing video understanding data for this asset
    deleteSegmentsForAsset(asset.id);
    deleteCaptionsForAsset(asset.id);
    deleteTagsForAsset(asset.id, 'vlm');

    const allTags = new Set<string>();

    for (let i = 0; i < segmentPaths.length; i++) {
      if (signal.aborted) {
        throw new Error('Cancelled');
      }

      const segmentPath = segmentPaths[i];
      const startTime = i * SEGMENT_DURATION_SEC;
      const endTime = Math.min(startTime + SEGMENT_DURATION_SEC, duration);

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

        const { fileUri, mimeType } = await uploadFileToGemini(segmentPath);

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

        // Store in video_segments
        upsertVideoSegment(
          asset.id,
          i,
          startTime,
          endTime,
          analysis.description,
          JSON.stringify(analysis.tags),
          JSON.stringify(analysis.key_moments)
        );

        // Store caption for FTS/keyframe search
        const caption = addCaption(asset.id, analysis.description, startTime);

        sendProgress({
          assetPath,
          status: 'embedding',
          segmentIndex: i,
          totalSegments,
          segmentStartTime: startTime,
          segmentEndTime: endTime,
          message: `Indexing segment ${i + 1}/${totalSegments} for search…`,
        });

        // Store keyframe embedding
        const embedding = await generateEmbedding(analysis.description);
        storeKeyframeEmbedding(asset.id, caption.id, embedding);

        // Collect tags for asset-level tagging
        for (const tag of analysis.tags) {
          allTags.add(tag.toLowerCase().trim());
        }

        // Emit done state with analysis result for the dialog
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
        // Continue with next segment
      }
    }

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

    const { fileUri, mimeType } = await uploadFileToGemini(segmentPath);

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

    upsertVideoSegment(
      asset.id,
      segmentIndex,
      startTime,
      endTime,
      analysis.description,
      JSON.stringify(analysis.tags),
      JSON.stringify(analysis.key_moments)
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
