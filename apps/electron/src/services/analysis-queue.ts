/**
 * Background analysis queue — FIFO queue for video understanding.
 * Jobs run one at a time; persists across app restarts.
 */

import path from 'node:path';
import fs from 'node:fs';
import { app } from 'electron';
import { runVideoUnderstanding } from './video-understanding-service';
import type { UnderstandingProgress, ProgressCallback } from './video-understanding-service';
import { runImageIndexing, runAudioIndexing, runDocumentIndexing } from './asset-indexing-service';

export type AnalysisJobKind = 'video' | 'image' | 'audio' | 'document';

export interface QueueEntry {
  assetPath: string;
  workspaceId: number | null;
  contextPrompt: string | null;
  /** Defaults to `video` for backward compatibility. */
  kind?: AnalysisJobKind;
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

function getQueueFilePath(): string {
  const userData = typeof app !== 'undefined' ? app.getPath('userData') : process.cwd();
  return path.join(userData, 'analysis-queue.json');
}

function loadPersistedQueue(): void {
  try {
    const fp = getQueueFilePath();
    if (!fs.existsSync(fp)) return;
    const raw = fs.readFileSync(fp, 'utf-8');
    const parsed = JSON.parse(raw) as QueueEntry[];
    if (Array.isArray(parsed)) {
      queue.length = 0;
      for (const e of parsed) {
        if (e && typeof e.assetPath === 'string') {
          queue.push({
            assetPath: e.assetPath,
            workspaceId: e.workspaceId ?? null,
            contextPrompt: e.contextPrompt ?? null,
            kind: (e as QueueEntry).kind ?? 'video',
          });
        }
      }
    }
  } catch (err) {
    console.warn('[AnalysisQueue] Failed to load persisted queue:', err);
  }
}

function savePersistedQueue(): void {
  try {
    const fp = getQueueFilePath();
    const dir = path.dirname(fp);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(fp, JSON.stringify(queue), 'utf-8');
  } catch (err) {
    console.warn('[AnalysisQueue] Failed to save queue:', err);
  }
}

/**
 * Initialize the analysis queue: load persisted state from disk.
 * Call this when app is ready (after app.setPath etc.) so userData path is correct.
 */
export function initAnalysisQueue(): void {
  loadPersistedQueue();
}

/**
 * Start processing the queue if there are items (called by main after progress callback is registered).
 */
export function startProcessingIfNeeded(): void {
  if (queue.length > 0 && !isProcessing) {
    process.nextTick(() => processNext());
  }
}

function sendProgress(p: QueueProgress): void {
  progressCallback?.(p);
}

function processNext(): void {
  if (isProcessing || queue.length === 0) return;

  const entry = queue.shift()!;
  isProcessing = true;
  currentAssetPath = entry.assetPath;

  const totalQueued = queue.length + 1;
  const kind: AnalysisJobKind = entry.kind ?? 'video';

  sendProgress({
    assetPath: entry.assetPath,
    status: 'segmenting',
    queuePosition: 0,
    totalQueued,
    message: kind === 'video' ? 'Starting analysis…' : `Starting ${kind} indexing…`,
  });

  const progressWrap = (p: UnderstandingProgress) => {
    sendProgress({
      ...p,
      queuePosition: 0,
      totalQueued: queue.length + 1,
    });
  };

  const runJob =
    kind === 'video'
      ? () => runVideoUnderstanding(entry.assetPath, entry.workspaceId, entry.contextPrompt, progressWrap)
      : kind === 'image'
        ? () => runImageIndexing(entry.assetPath, entry.workspaceId, entry.contextPrompt, progressWrap)
        : kind === 'audio'
          ? () => runAudioIndexing(entry.assetPath, entry.workspaceId, entry.contextPrompt, progressWrap)
          : () => runDocumentIndexing(entry.assetPath, entry.workspaceId, entry.contextPrompt, progressWrap);

  runJob()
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
      savePersistedQueue();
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

  const normalized: QueueEntry = {
    ...entry,
    kind: entry.kind ?? 'video',
  };

  const position = queue.length + (isProcessing ? 1 : 0);
  queue.push(normalized);
  savePersistedQueue();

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
 * Register the progress callback (called by main process at startup so persisted queue can send progress).
 */
export function setProgressCallback(cb: QueueProgressCallback | null): void {
  progressCallback = cb;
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

/**
 * Remove an item from the queue by asset path. Only affects queued items (not the one currently processing).
 * Returns true if removed, false if not found or currently processing.
 */
export function removeFromQueue(assetPath: string): boolean {
  if (isProcessing && currentAssetPath === assetPath) {
    return false;
  }
  const idx = queue.findIndex((e) => e.assetPath === assetPath);
  if (idx < 0) return false;
  queue.splice(idx, 1);
  savePersistedQueue();
  queue.forEach((e, i) => {
    sendProgress({
      assetPath: e.assetPath,
      status: 'queued',
      queuePosition: i + 1,
      totalQueued: queue.length,
      message: `Queued (position ${i + 1})`,
    });
  });
  return true;
}

/**
 * Remove all queued items. Does not stop the item currently processing.
 * Returns the number of items removed.
 */
export function clearQueue(): number {
  const removed = queue.length;
  queue.length = 0;
  savePersistedQueue();
  return removed;
}
