/**
 * Processing Queue Service
 * Manages background processing of assets for VLM captioning, transcription, and embedding
 */

import { EventEmitter } from 'node:events';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { exec, spawn } from 'node:child_process';
import { promisify } from 'node:util';

import {
  getDatabase,
  upsertAsset,
  updateAssetStatus,
  addTags,
  addCaption,
  addTranscriptSegments,
  storeEmbedding,
  storeKeyframeEmbedding,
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
import { generateEmbedding, generateCombinedEmbedding, initEmbeddingService } from './embedding-service';

const execAsync = promisify(exec);

// Processing events
export interface ProcessingEvents {
  'queue:updated': { pending: number; processing: number; completed: number };
  'asset:processing': { assetId: number; path: string };
  'asset:completed': { assetId: number; path: string; tags: string[]; caption: string };
  'asset:failed': { assetId: number; path: string; error: string };
  'models:loading': { model: string };
  'models:ready': void;
  'models:failed': { error: string };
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
      const msg = error instanceof Error ? error.message : String(error);
      const friendly =
        msg.includes('torch') || msg.includes('PyTorch') || msg.includes('Python')
          ? 'AI tagging unavailable. Install Python deps: pip install -r requirements.txt'
          : msg;
      this.emit('models:failed', { error: friendly });
      console.warn('[Processing Queue]', friendly);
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
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('torch') || msg.includes('PyTorch') || msg.includes('Python')) {
        this.emit('models:failed', { error: 'AI tagging unavailable' });
        console.warn('[Processing Queue] AI tagging unavailable - skipping');
      } else {
        console.error('[Processing Queue] Processing error:', error);
      }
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
        // Process video: transcribe first so we can use audio to guide keyframe captioning
        let transcriptSegments: Array<{ text: string; start_time: number; end_time: number }> = [];
        try {
          const transcription = await transcribeVideo(asset.path);
          transcriptText = transcription.text;
          transcriptSegments = transcription.segments;
          if (transcription.segments.length > 0) {
            addTranscriptSegments(asset.id, transcription.segments);
          }
          const transcriptTags = extractTagsFromTranscript(transcriptText);
          if (transcriptTags.length > 0) {
            addTags(
              asset.id,
              transcriptTags.map((tag) => ({ tag, confidence: 0.8, source: 'whisper' as const }))
            );
            tags = [...transcriptTags];
          }
        } catch (error) {
          console.error('[Processing Queue] Transcription failed:', error);
        }

        // Extract keyframes and caption them using transcript to guide the prompt per timestamp
        const keyframeCaptions = await this.processVideoKeyframes(
          asset.path,
          contextPrompt,
          transcriptSegments
        );

        if (keyframeCaptions.length > 0) {
          const combined = combineVideoCaptions(keyframeCaptions);
          caption = combined.summary;
          tags = [...tags, ...combined.tags];

          addCaption(asset.id, caption, 0);
          for (const kf of keyframeCaptions) {
            if (kf.caption) {
              const captionRecord = addCaption(asset.id, kf.caption, kf.timestampSeconds);
              try {
                const keyframeEmbedding = await generateEmbedding(kf.caption);
                storeKeyframeEmbedding(asset.id, captionRecord.id, keyframeEmbedding);
              } catch (error) {
                console.error('[Processing Queue] Failed to generate keyframe embedding:', error);
              }
            }
          }
          addTags(
            asset.id,
            combined.tags.map((tag) => ({ tag, confidence: 1.0, source: 'vlm' as const }))
          );
        }
      }

      // 3. Generate asset-level combined embedding
      try {
        const embedding = await generateCombinedEmbedding(caption, transcriptText);
        storeEmbedding(asset.id, null, embedding, 'combined');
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
   * Get video duration using ffprobe
   */
  private async getVideoDuration(videoPath: string): Promise<number | null> {
    try {
      const { stdout } = await execAsync(
        `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${videoPath}"`
      );
      const duration = parseFloat(stdout.trim());
      return isNaN(duration) ? null : duration;
    } catch (error) {
      console.warn('[Processing Queue] Failed to get video duration:', error);
      return null;
    }
  }

  /**
   * Extract keyframes from video using ffmpeg with spawn to capture stderr
   * Returns array of { framePath, timestamp } pairs
   */
  private async extractKeyframesWithTimestamps(
    videoPath: string,
    tempDir: string,
    filter: string,
    maxFrames: number
  ): Promise<Array<{ framePath: string; timestamp: number }>> {
    return new Promise((resolve, reject) => {
      const outputPattern = path.join(tempDir, 'frame_%04d.jpg');
      const timestamps: number[] = [];
      let stderrBuffer = '';

      const ffmpeg = spawn('ffmpeg', [
        '-i', videoPath,
        '-vf', `${filter},showinfo`,
        '-vsync', 'vfr',
        '-frames:v', maxFrames.toString(),
        outputPattern
      ], {
        stdio: ['ignore', 'pipe', 'pipe']
      });

      // Parse stderr for pts_time
      ffmpeg.stderr?.on('data', (data: Buffer) => {
        stderrBuffer += data.toString();
        const lines = stderrBuffer.split('\n');
        stderrBuffer = lines.pop() || ''; // Keep incomplete line

        for (const line of lines) {
          // Look for pts_time in showinfo output
          // Format: "pts_time:12.345" or "n:123 pts_time:12.345"
          const match = line.match(/pts_time:([\d.]+)/);
          if (match) {
            const timestamp = parseFloat(match[1]);
            if (!isNaN(timestamp)) {
              timestamps.push(timestamp);
            }
          }
        }
      });

      ffmpeg.on('close', (code) => {
        // Get list of extracted frames (even if exit code is non-zero, frames might have been extracted)
        fs.readdir(tempDir)
          .then(frames => {
            const framePaths = frames
              .filter((f) => f.endsWith('.jpg'))
              .sort()
              .map((f) => path.join(tempDir, f));

            // If no frames extracted and exit code indicates error, reject
            if (framePaths.length === 0 && code !== 0 && code !== null) {
              reject(new Error(`ffmpeg exited with code ${code} and no frames were extracted`));
              return;
            }

            // Match frames with timestamps (order should match)
            const results: Array<{ framePath: string; timestamp: number }> = [];
            for (let i = 0; i < framePaths.length; i++) {
              const timestamp = i < timestamps.length ? timestamps[i] : 0;
              results.push({ framePath: framePaths[i], timestamp });
            }

            resolve(results);
          })
          .catch(reject);
      });

      ffmpeg.on('error', reject);
    });
  }

  /**
   * Extract keyframes from video and caption them
   * Returns keyframes with real timestamps from ffmpeg
   */
  /**
   * Get transcript text overlapping a given timestamp (for prompt context)
   */
  private getTranscriptAtTimestamp(
    timestampSeconds: number,
    segments: Array<{ text: string; start_time: number; end_time: number }>
  ): string {
    const overlapping = segments.filter(
      (s) => s.start_time <= timestampSeconds && timestampSeconds <= s.end_time
    );
    if (overlapping.length === 0) return '';
    return overlapping
      .map((s) => s.text.trim())
      .filter(Boolean)
      .join(' ');
  }

  private async processVideoKeyframes(
    videoPath: string,
    contextPrompt?: string | null,
    transcriptSegments: Array<{ text: string; start_time: number; end_time: number }> = []
  ): Promise<Array<{ frameIndex: number; caption: string; tags: string[]; timestampSeconds: number }>> {
    const results: Array<{ frameIndex: number; caption: string; tags: string[]; timestampSeconds: number }> = [];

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
      // Get video duration for periodic sampling
      const duration = await this.getVideoDuration(videoPath);
      const allKeyframes: Array<{ framePath: string; timestamp: number }> = [];

      // Phase 1: Scene detection (up to 40 frames, threshold 0.25 for more frames)
      const sceneFrames = await this.extractKeyframesWithTimestamps(
        videoPath,
        tempDir,
        "select='gt(scene,0.25)+eq(n,0)'",
        40
      );
      allKeyframes.push(...sceneFrames);

      // Phase 2: Periodic sampling (one frame every 30 seconds) if video is long enough
      if (duration && duration > 60) {
        const periodicDir = path.join(tempDir, 'periodic');
        await fs.mkdir(periodicDir, { recursive: true });

        // Extract periodic frames: one every 30 seconds
        const periodicFrames = await this.extractKeyframesWithTimestamps(
          videoPath,
          periodicDir,
          "select='not(mod(t,30))'",
          Math.ceil(duration / 30)
        );

        // Merge and dedupe: remove periodic frames that are within 2 seconds of scene frames
        for (const periodic of periodicFrames) {
          const tooClose = allKeyframes.some(
            scene => Math.abs(scene.timestamp - periodic.timestamp) < 2
          );
          if (!tooClose) {
            allKeyframes.push(periodic);
          }
        }
      }

      // Sort by timestamp and cap at 80 frames total
      allKeyframes.sort((a, b) => a.timestamp - b.timestamp);
      const finalKeyframes = allKeyframes.slice(0, 80);

      console.log('[Processing Queue] Extracted', finalKeyframes.length, 'keyframes (transcript-guided prompts:', transcriptSegments.length > 0, ')');

      // Caption each frame with a prompt guided by what is being said at that timestamp
      for (let i = 0; i < finalKeyframes.length; i++) {
        const frameTime = finalKeyframes[i].timestamp;
        const transcriptAtTime = this.getTranscriptAtTimestamp(frameTime, transcriptSegments);
        let framePrompt: string | undefined;
        if (transcriptAtTime) {
          framePrompt = `At this moment the speaker says: "${transcriptAtTime}". Describe the visual scene and how it relates to what is being said.`;
          if (contextPrompt) {
            framePrompt += ` Also consider: ${contextPrompt}.`;
          }
        } else {
          framePrompt = contextPrompt ?? undefined;
        }
        try {
          const { caption, tags } = await generateImageCaption(
            finalKeyframes[i].framePath,
            framePrompt
          );
          results.push({
            frameIndex: i,
            caption,
            tags,
            timestampSeconds: frameTime
          });
        } catch (error) {
          console.error('[Processing Queue] Failed to caption frame', i, error);
          results.push({
            frameIndex: i,
            caption: '',
            tags: [],
            timestampSeconds: frameTime
          });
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
