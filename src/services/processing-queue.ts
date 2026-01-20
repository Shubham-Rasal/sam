/**
 * Processing Queue Service
 * Manages background processing of assets for VLM captioning, transcription, and embedding
 */

import { EventEmitter } from 'node:events';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

import {
  getDatabase,
  upsertAsset,
  updateAssetStatus,
  addTags,
  addCaption,
  addTranscriptSegments,
  storeEmbedding,
  updateFTSIndex,
  getPendingAssets,
  deleteTagsForAsset,
  deleteCaptionsForAsset,
  deleteTranscriptsForAsset,
  getAssetByPath,
  getWorkspaceById,
  resetProcessingStatus,
  type Asset,
} from '../database';
import { generateImageCaption, combineVideoCaptions, initVLMService } from './vlm-service';
import { transcribeVideo, extractTagsFromTranscript, initWhisperService } from './whisper-service';
import { generateCombinedEmbedding, initEmbeddingService } from './embedding-service';

const execAsync = promisify(exec);

// Processing events
export interface ProcessingEvents {
  'queue:updated': { pending: number; processing: number; completed: number };
  'asset:processing': { assetId: number; path: string };
  'asset:completed': { assetId: number; path: string; tags: string[]; caption: string };
  'asset:failed': { assetId: number; path: string; error: string };
  'models:loading': { model: string };
  'models:ready': void;
}

class ProcessingQueue extends EventEmitter {
  private isProcessing = false;
  private shouldStop = false;
  private modelsReady = false;
  private modelsInitializing = false;
  private concurrency = 1; // Process one at a time to avoid memory issues
  private activeJobs = 0;

  constructor() {
    super();
  }

  /**
   * Initialize all ML models
   */
  async initializeModels(): Promise<void> {
    if (this.modelsReady || this.modelsInitializing) {
      return;
    }

    this.modelsInitializing = true;
    console.log('[Processing Queue] Initializing ML models...');

    try {
      this.emit('models:loading', { model: 'VLM (image captioning)' });
      await initVLMService();

      this.emit('models:loading', { model: 'Whisper (transcription)' });
      await initWhisperService();

      this.emit('models:loading', { model: 'Embedding model' });
      await initEmbeddingService();

      this.modelsReady = true;
      this.emit('models:ready');
      console.log('[Processing Queue] All models initialized');
    } catch (error) {
      console.error('[Processing Queue] Failed to initialize models:', error);
      throw error;
    } finally {
      this.modelsInitializing = false;
    }
  }

  /**
   * Queue assets from a folder for processing
   */
  async queueFolder(folderPath: string, workspaceId?: number): Promise<number> {
    console.log('[Processing Queue] Scanning folder:', folderPath);

    const files = await fs.readdir(folderPath);
    let queued = 0;

    for (const fileName of files) {
      const filePath = path.join(folderPath, fileName);
      const stats = await fs.stat(filePath);

      if (stats.isDirectory()) continue;

      const ext = path.extname(fileName).toLowerCase();
      const isImage = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'].includes(ext);
      const isVideo = ['.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv'].includes(ext);

      if (isImage || isVideo) {
        const existing = getAssetByPath(filePath);
        if (!existing || existing.processing_status === 'pending' || existing.processing_status === 'failed') {
          upsertAsset(filePath, isImage ? 'image' : 'video', stats.size, workspaceId);
          queued++;
        }
      }
    }

    console.log('[Processing Queue] Queued', queued, 'assets for processing');
    this.emitQueueStatus();

    // Start processing if not already running
    if (queued > 0 && !this.isProcessing) {
      this.startProcessing();
    }

    return queued;
  }

  /**
   * Queue a single asset for processing (or reprocessing)
   */
  async queueAsset(assetPath: string, forceReprocess = false): Promise<void> {
    const stats = await fs.stat(assetPath);
    const ext = path.extname(assetPath).toLowerCase();
    const isImage = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'].includes(ext);
    const isVideo = ['.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv'].includes(ext);

    if (!isImage && !isVideo) {
      throw new Error('Unsupported file type');
    }

    const existing = getAssetByPath(assetPath);

    if (existing && forceReprocess) {
      // Clear existing data for reprocessing
      deleteTagsForAsset(existing.id);
      deleteCaptionsForAsset(existing.id);
      deleteTranscriptsForAsset(existing.id);
      updateAssetStatus(existing.id, 'pending');
    } else if (!existing) {
      upsertAsset(assetPath, isImage ? 'image' : 'video', stats.size);
    }

    this.emitQueueStatus();

    if (!this.isProcessing) {
      this.startProcessing();
    }
  }

  /**
   * Start the processing loop
   */
  private async startProcessing(): Promise<void> {
    if (this.isProcessing) return;

    this.isProcessing = true;
    this.shouldStop = false;
    console.log('[Processing Queue] Starting processing loop');

    try {
      // Initialize models first
      if (!this.modelsReady) {
        await this.initializeModels();
      }

      // Process pending assets
      while (true) {
        // Check if stop was requested
        if (this.shouldStop) {
          console.log('[Processing Queue] Stop requested, stopping processing');
          break;
        }

        const pendingAssets = getPendingAssets(this.concurrency);

        if (pendingAssets.length === 0) {
          console.log('[Processing Queue] No more pending assets');
          // Reset any stuck 'processing' status items back to pending
          const stuckCount = resetProcessingStatus();
          if (stuckCount > 0) {
            console.log(`[Processing Queue] Reset ${stuckCount} stuck processing items`);
          }
          break;
        }

        for (const asset of pendingAssets) {
          // Check again before processing each asset
          if (this.shouldStop) {
            console.log('[Processing Queue] Stop requested during asset processing');
            break;
          }
          await this.processAsset(asset);
        }
      }
    } catch (error) {
      console.error('[Processing Queue] Processing error:', error);
      // Reset stuck processing status on error
      resetProcessingStatus();
    } finally {
      // Reset any assets that were marked as processing back to pending
      if (this.shouldStop) {
        const resetCount = resetProcessingStatus();
        if (resetCount > 0) {
          console.log(`[Processing Queue] Reset ${resetCount} assets from processing to pending after stop`);
        }
      }
      this.isProcessing = false;
      this.shouldStop = false;
      this.emitQueueStatus();
    }
  }

  /**
   * Stop processing gracefully
   * Will finish current asset but won't start new ones
   */
  stopProcessing(): void {
    if (!this.isProcessing) {
      console.log('[Processing Queue] Not currently processing');
      return;
    }

    console.log('[Processing Queue] Stop requested');
    this.shouldStop = true;
    this.emitQueueStatus();
  }

  /**
   * Process a single asset
   */
  private async processAsset(asset: Asset): Promise<void> {
    console.log('[Processing Queue] Processing asset:', asset.path);
    this.emit('asset:processing', { assetId: asset.id, path: asset.path });
    updateAssetStatus(asset.id, 'processing');

    try {
      let caption = '';
      let tags: string[] = [];
      let transcriptText = '';

      // Get workspace context if available
      const workspace = asset.workspace_id 
        ? getWorkspaceById(asset.workspace_id) 
        : null;
      const contextPrompt = workspace?.context_prompt;

      if (asset.type === 'image') {
        // Process image
        const result = await generateImageCaption(asset.path, contextPrompt);
        caption = result.caption;
        tags = result.tags;

        // Store caption
        addCaption(asset.id, caption);

        // Store tags
        addTags(
          asset.id,
          tags.map((tag) => ({ tag, confidence: 1.0, source: 'vlm' as const }))
        );
      } else {
        // Process video
        // 1. Extract keyframes and caption them
        const keyframeCaptions = await this.processVideoKeyframes(asset.path, contextPrompt);

        if (keyframeCaptions.length > 0) {
          const combined = combineVideoCaptions(keyframeCaptions);
          caption = combined.summary;
          tags = combined.tags;

          // Store combined caption
          addCaption(asset.id, caption);

          // Store individual keyframe captions
          // Note: frameIndex is approximate since we use scene detection, not fixed intervals
          for (const kf of keyframeCaptions) {
            if (kf.caption) {
              // Approximate timestamp: scene-detected frames are roughly distributed over video
              // Using frameIndex * 5 is a reasonable approximation
              addCaption(asset.id, kf.caption, kf.frameIndex * 5);
            }
          }

          // Store VLM tags
          addTags(
            asset.id,
            tags.map((tag) => ({ tag, confidence: 1.0, source: 'vlm' as const }))
          );
        }

        // 2. Transcribe audio
        try {
          const transcription = await transcribeVideo(asset.path);
          transcriptText = transcription.text;

          if (transcription.segments.length > 0) {
            addTranscriptSegments(asset.id, transcription.segments);
          }

          // Extract tags from transcript
          const transcriptTags = extractTagsFromTranscript(transcriptText);
          if (transcriptTags.length > 0) {
            addTags(
              asset.id,
              transcriptTags.map((tag) => ({ tag, confidence: 0.8, source: 'whisper' as const }))
            );
            tags = [...tags, ...transcriptTags];
          }
        } catch (error) {
          console.error('[Processing Queue] Transcription failed:', error);
          // Continue without transcription
        }
      }

      // 3. Generate embedding
      try {
        const embedding = await generateCombinedEmbedding(caption, transcriptText);
        storeEmbedding(asset.id, embedding, 'combined');
      } catch (error) {
        console.error('[Processing Queue] Embedding generation failed:', error);
      }

      // 4. Update FTS index
      updateFTSIndex(asset.id);

      // 5. Mark as completed
      updateAssetStatus(asset.id, 'completed');

      this.emit('asset:completed', {
        assetId: asset.id,
        path: asset.path,
        tags: [...new Set(tags)],
        caption,
      });

      console.log('[Processing Queue] Asset completed:', asset.path);
    } catch (error) {
      console.error('[Processing Queue] Asset processing failed:', asset.path, error);
      updateAssetStatus(asset.id, 'failed');

      this.emit('asset:failed', {
        assetId: asset.id,
        path: asset.path,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    this.emitQueueStatus();
  }

  /**
   * Extract keyframes from video and caption them
   */
  private async processVideoKeyframes(
    videoPath: string,
    contextPrompt?: string | null
  ): Promise<Array<{ frameIndex: number; caption: string; tags: string[] }>> {
    const results: Array<{ frameIndex: number; caption: string; tags: string[] }> = [];

    // Check if ffmpeg is available
    try {
      await execAsync('ffmpeg -version');
    } catch {
      console.warn('[Processing Queue] ffmpeg not available, skipping keyframe extraction');
      return results;
    }

    // Create temp directory for keyframes
    const tempDir = path.join(os.tmpdir(), 'vlm-keyframes', Date.now().toString());
    await fs.mkdir(tempDir, { recursive: true });

    try {
      // Extract keyframes using scene change detection + first frame
      // This captures frames at scene transitions (more meaningful) + first frame
      const outputPattern = path.join(tempDir, 'frame_%04d.jpg');
      // Scene detection: select frames where scene change > 0.3 (significant transitions)
      // Also capture first frame (n=0) and limit to 15 frames total
      await execAsync(
        `ffmpeg -i "${videoPath}" -vf "select='gt(scene,0.3)+eq(n,0)',showinfo" -vsync vfr -frames:v 15 "${outputPattern}"`
      );

      // Get list of extracted frames
      const frames = await fs.readdir(tempDir);
      const framePaths = frames
        .filter((f) => f.endsWith('.jpg'))
        .sort()
        .map((f) => path.join(tempDir, f));

      console.log('[Processing Queue] Extracted', framePaths.length, 'keyframes');

      // Caption each frame
      for (let i = 0; i < framePaths.length; i++) {
        try {
          const { caption, tags } = await generateImageCaption(framePaths[i], contextPrompt);
          results.push({ frameIndex: i, caption, tags });
        } catch (error) {
          console.error('[Processing Queue] Failed to caption frame', i, error);
          results.push({ frameIndex: i, caption: '', tags: [] });
        }
      }
    } catch (error) {
      console.error('[Processing Queue] Keyframe extraction failed:', error);
    } finally {
      // Cleanup temp directory
      try {
        await fs.rm(tempDir, { recursive: true });
      } catch {
        // Ignore cleanup errors
      }
    }

    return results;
  }

  /**
   * Get queue status
   * Only counts processing if actually processing (fixes stuck status issue)
   */
  getQueueStatus(): { pending: number; processing: number; completed: number; failed: number } {
    const database = getDatabase();

    const pending =
      (
        database.prepare("SELECT COUNT(*) as count FROM assets WHERE processing_status = 'pending'").get() as {
          count: number;
        }
      )?.count || 0;
    
    // Only count as processing if queue is actually active
    // This fixes the issue where assets stuck in 'processing' status show up incorrectly
    const processingCount =
      (
        database.prepare("SELECT COUNT(*) as count FROM assets WHERE processing_status = 'processing'").get() as {
          count: number;
        }
      )?.count || 0;
    
    // Only report processing if queue is actually running
    const processing = this.isProcessing ? processingCount : 0;
    
    const completed =
      (
        database.prepare("SELECT COUNT(*) as count FROM assets WHERE processing_status = 'completed'").get() as {
          count: number;
        }
      )?.count || 0;
    const failed =
      (
        database.prepare("SELECT COUNT(*) as count FROM assets WHERE processing_status = 'failed'").get() as {
          count: number;
        }
      )?.count || 0;

    return { pending, processing, completed, failed };
  }

  /**
   * Get queue items (actual assets in queue)
   */
  getQueueItems(): {
    pending: Array<{ id: number; path: string; type: string }>;
    processing: Array<{ id: number; path: string; type: string }>;
    failed: Array<{ id: number; path: string; type: string; error?: string }>;
  } {
    const database = getDatabase();

    const pending = database.prepare(`
      SELECT id, path, type FROM assets 
      WHERE processing_status = 'pending' 
      ORDER BY created_at ASC
      LIMIT 100
    `).all() as Array<{ id: number; path: string; type: string }>;

    const processing = this.isProcessing
      ? (database.prepare(`
          SELECT id, path, type FROM assets 
          WHERE processing_status = 'processing' 
          ORDER BY processed_at ASC
        `).all() as Array<{ id: number; path: string; type: string }>)
      : [];

    const failed = database.prepare(`
      SELECT id, path, type FROM assets 
      WHERE processing_status = 'failed' 
      ORDER BY processed_at DESC
      LIMIT 50
    `).all() as Array<{ id: number; path: string; type: string }>;

    return { pending, processing, failed };
  }

  /**
   * Emit queue status event
   */
  private emitQueueStatus(): void {
    const status = this.getQueueStatus();
    this.emit('queue:updated', status);
  }

  /**
   * Check if processing is active
   */
  isActive(): boolean {
    return this.isProcessing;
  }

  /**
   * Check if stop was requested
   */
  isStopRequested(): boolean {
    return this.shouldStop;
  }

  /**
   * Check if models are ready
   */
  areModelsReady(): boolean {
    return this.modelsReady;
  }

  /**
   * Resume processing if there are pending assets
   * Called on app startup to resume interrupted operations
   */
  async resumeProcessing(): Promise<void> {
    const status = this.getQueueStatus();
    
    if (status.pending > 0 && !this.isProcessing) {
      console.log(`[Processing Queue] Resuming processing: ${status.pending} pending assets`);
      await this.startProcessing();
    } else if (status.pending === 0) {
      console.log('[Processing Queue] No pending assets to resume');
    } else if (this.isProcessing) {
      console.log('[Processing Queue] Already processing, skipping resume');
    }
  }
}

// Singleton instance
export const processingQueue = new ProcessingQueue();
