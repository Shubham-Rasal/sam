/**
 * Background analysis queue — FIFO queue for video understanding.
 * Jobs run one at a time; closing the app or dialog does not cancel.
 */

import { runVideoUnderstanding } from './video-understanding-service';
import type { UnderstandingProgress, ProgressCallback } from './video-understanding-service';

export interface QueueEntry {
  assetPath: string;
  workspaceId: number | null;
  contextPrompt: string | null;
}

export interface QueueProgress extends UnderstandingProgress {
  queuePosition?: number;
  totalQueued?: number;
}

export type QueueProgressCallback = (progress: QueueProgress) => void;

const queue: QueueEntry[] = [];
let isProcessing = false;
let currentAssetPath: string | null = null;
let progressCallback: QueueProgressCallback | null = null;

function sendProgress(p: QueueProgress): void {
  progressCallback?.(p);
}

function processNext(): void {
  if (isProcessing || queue.length === 0) return;

  const entry = queue.shift()!;
  isProcessing = true;
  currentAssetPath = entry.assetPath;

  const totalQueued = queue.length + 1;
  sendProgress({
    assetPath: entry.assetPath,
    status: 'segmenting',
    queuePosition: 0,
    totalQueued,
    message: 'Starting analysis…',
  });

  runVideoUnderstanding(
    entry.assetPath,
    entry.workspaceId,
    entry.contextPrompt,
    (p) => {
      sendProgress({
        ...p,
        queuePosition: 0,
        totalQueued: queue.length + 1,
      });
    }
  )
    .then(() => {
      sendProgress({
        assetPath: entry.assetPath,
        status: 'completed',
        queuePosition: 0,
        totalQueued: queue.length,
        message: 'Analysis complete',
      });
    })
    .catch((err) => {
      sendProgress({
        assetPath: entry.assetPath,
        status: 'failed',
        queuePosition: 0,
        totalQueued: queue.length,
        message: err instanceof Error ? err.message : String(err),
        error: err instanceof Error ? err.message : String(err),
      });
    })
    .finally(() => {
      isProcessing = false;
      currentAssetPath = null;
      queue.forEach((e, i) => {
        sendProgress({
          assetPath: e.assetPath,
          status: 'queued',
          queuePosition: i + 1,
          totalQueued: queue.length,
          message: `Queued (position ${i + 1})`,
        });
      });
      processNext();
    });
}

/**
 * Add a video to the analysis queue.
 */
export function enqueue(
  entry: QueueEntry,
  onProgress?: QueueProgressCallback
): { queuePosition: number } {
  if (onProgress) {
    progressCallback = onProgress;
  }

  const position = queue.length + (isProcessing ? 1 : 0);
  queue.push(entry);

  if (!isProcessing) {
    processNext();
  } else {
    sendProgress({
      assetPath: entry.assetPath,
      status: 'queued',
      queuePosition: queue.length,
      totalQueued: queue.length + 1,
      message: `Queued (position ${queue.length})`,
    });
  }

  return { queuePosition: position };
}

/**
 * Get current queue state (for IPC / polling).
 */
export function getQueue(): Array<{ assetPath: string; queuePosition: number }> {
  const result: Array<{ assetPath: string; queuePosition: number }> = [];
  if (isProcessing && currentAssetPath) {
    result.push({ assetPath: currentAssetPath, queuePosition: 0 });
  }
  queue.forEach((e, i) => {
    result.push({ assetPath: e.assetPath, queuePosition: i + 1 });
  });
  return result;
}
