import 'dotenv/config';
import { app, BrowserWindow, dialog, ipcMain, protocol, session, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import started from 'electron-squirrel-startup';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStaticPath from 'ffmpeg-static';

// Database and services imports
import { 
  initDatabase, 
  closeDatabase,
  getAssetsWithTags,
  getAssetByPath,
  getTagsForAsset,
  getCaptionsForAsset,
  getTranscriptsForAsset,
  getCompletedVideoAssets,
  storeKeyframeEmbedding,
  searchAssets,
  hybridSearch,
  hybridKeyframeSearch,
  resetProcessingStatus,
  hasPendingAssets,
  upsertWorkspace,
  getAllWorkspaces,
  getWorkspaceByPath,
  updateWorkspaceName,
  updateWorkspaceContext,
  deleteWorkspace,
  type Workspace,
} from './database';
import { processingQueue } from './services/processing-queue';
import { generateEmbedding } from './services/embedding-service';
import { parsePromptToJson } from './services/gemini-service';
import { startBridge, updateBridgeState, stopBridge } from './services/opencode-bridge';
import {
  runAgent,
  fetchSessionHistory,
  cancelAgent,
  newSession,
  respondToPermission,
  stopOpenCodeServer,
} from './services/opencode-agent';
import { downloadFromPexels, downloadFromYoutube } from './services/download-service';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// Disable sandbox on Linux to avoid SUID sandbox helper issues
// Use custom temp directory for shared memory
if (process.platform === 'linux') {
  // Set custom directories in user's home
  const customDir = path.join(os.homedir(), '.electron-app-data');
  const customTmpDir = path.join(customDir, 'tmp');
  const customCacheDir = path.join(customDir, 'cache');
  
  try {
    fsSync.mkdirSync(customTmpDir, { recursive: true });
    fsSync.mkdirSync(customCacheDir, { recursive: true });
    
    process.env.TMPDIR = customTmpDir;
    process.env.TMP = customTmpDir;
    process.env.TEMP = customTmpDir;
    process.env.XDG_CACHE_HOME = customCacheDir;
    
    console.log('Using custom directories:', { tmp: customTmpDir, cache: customCacheDir });
  } catch (e) {
    console.error('Failed to create custom directories:', e);
  }

  // Use custom user data directory
  app.setPath('userData', path.join(customDir, 'userData'));
  app.setPath('temp', customTmpDir);
  
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('disable-dev-shm-usage');
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  app.commandLine.appendSwitch('disable-setuid-sandbox');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('disable-features', 'VizDisplayCompositor,SharedArrayBuffer');
  app.commandLine.appendSwitch('disable-accelerated-2d-canvas');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disable-breakpad');
  app.commandLine.appendSwitch('disable-component-update');
  app.commandLine.appendSwitch('disable-domain-reliability');
  app.commandLine.appendSwitch('disable-sync');
  // Disable zygote and namespace sandbox (fixes "Failed to move to new namespace" error)
  app.commandLine.appendSwitch('no-zygote');
  app.commandLine.appendSwitch('disable-namespace-sandbox');
}

// Register custom protocol scheme before app is ready
// This must be called before app.whenReady()
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      bypassCSP: true,
      stream: true,
    },
  },
]);

// Register custom protocol handler for local files with Range support for video seeking
function registerAssetProtocol() {
  session.defaultSession.protocol.handle('asset', async (request) => {
    let filePath: string;
    try {
      const url = new URL(request.url);
      const decodedPath = decodeURIComponent(url.pathname);
      const normalizedPath = decodedPath.startsWith('/') ? decodedPath : `/${decodedPath}`;
      // On Windows, pathname may be /C:/foo/bar → C:\foo\bar
      if (process.platform === 'win32' && /^\/[A-Za-z]:\//i.test(normalizedPath)) {
        filePath = path.normalize(normalizedPath.slice(1).replace(/\//g, path.sep));
      } else {
        filePath = path.normalize(normalizedPath);
      }
    } catch (e) {
      console.error('[Asset Protocol] Parse error:', request.url, e);
      return new Response('Bad request', { status: 400 });
    }

    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile()) {
        return new Response('Not found', { status: 404 });
      }
      const fileSize = stat.size;
      const rangeHeader = request.headers.get('Range') || request.headers.get('range');
      const ext = path.extname(filePath).toLowerCase();
      const mime: Record<string, string> = {
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.ogg': 'video/ogg',
        '.mov': 'video/quicktime',
        '.avi': 'video/x-msvideo',
        '.mkv': 'video/x-matroska',
      };
      const contentType = mime[ext] || 'application/octet-stream';

      const headers: Record<string, string> = {
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
        'Content-Type': contentType,
      };

      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          const [, startStr, endStr] = match;
          const start = startStr === '' ? 0 : Math.min(parseInt(startStr, 10), fileSize - 1);
          const end = endStr === '' ? fileSize - 1 : Math.min(parseInt(endStr, 10), fileSize - 1);
          if (start <= end) {
            const contentLength = end - start + 1;
            headers['Content-Range'] = `bytes ${start}-${end}/${fileSize}`;
            headers['Content-Length'] = String(contentLength);
            const stream = fsSync.createReadStream(filePath, { start, end });
            const webStream = Readable.toWeb(stream);
            return new Response(webStream as unknown as ReadableStream<Uint8Array>, {
              status: 206,
              headers: { ...headers },
            });
          }
        }
      }

      // No range or invalid range: return full file so video can load and seek later
      headers['Content-Length'] = String(fileSize);
      const stream = fsSync.createReadStream(filePath);
      const webStream = Readable.toWeb(stream);
      return new Response(webStream as unknown as ReadableStream<Uint8Array>, {
        status: 200,
        headers: { ...headers },
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return new Response('Not found', { status: 404 });
      }
      console.error('[Asset Protocol] Error:', request.url, error);
      return new Response('Internal error', { status: 500 });
    }
  });

  console.log('Custom protocol "asset" registered successfully');
}

// IPC Handlers - Register when app is ready
function registerIpcHandlers() {
  ipcMain.handle('dialog:selectFolder', async () => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory'],
      });
      
      if (!result.canceled && result.filePaths.length > 0) {
        return result.filePaths[0];
      }
      return null;
    } catch (error) {
      console.error('Error in dialog:selectFolder:', error);
      return null;
    }
  });

  ipcMain.handle('fs:readDirectory', async (_event, folderPath: string) => {
    try {
      if (!folderPath || typeof folderPath !== 'string') {
        throw new Error('Invalid folder path');
      }
      const files = await fs.readdir(folderPath);
      const fileDetails = await Promise.all(
        files.map(async (fileName) => {
          const filePath = path.join(folderPath, fileName);
          try {
            const stats = await fs.stat(filePath);
            return {
              name: fileName,
              path: filePath,
              isDirectory: stats.isDirectory(),
              size: stats.size,
              modified: stats.mtime,
            };
          } catch (error) {
            console.error(`Error getting stats for ${filePath}:`, error);
            return null;
          }
        })
      );
      return fileDetails.filter((file) => file !== null);
    } catch (error) {
      console.error('Error reading directory:', error);
      return [];
    }
  });

  ipcMain.handle('fs:readDirectoryRecursive', async (_event, folderPath: string) => {
    try {
      if (!folderPath || typeof folderPath !== 'string') {
        throw new Error('Invalid folder path');
      }
      const results: Array<{ name: string; path: string; isDirectory: boolean; size: number; modified: Date }> = [];
      const walk = async (dir: string) => {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const ent of entries) {
          const filePath = path.join(dir, ent.name);
          try {
            if (ent.isDirectory()) {
              await walk(filePath);
            } else {
              const stats = await fs.stat(filePath);
              results.push({
                name: ent.name,
                path: filePath,
                isDirectory: false,
                size: stats.size,
                modified: stats.mtime,
              });
            }
          } catch {
            /* skip inaccessible files */
          }
        }
      };
      await walk(folderPath);
      return results;
    } catch (error) {
      console.error('Error reading directory recursively:', error);
      return [];
    }
  });

  ipcMain.handle('fs:getFileStats', async (_event, filePath: string) => {
    try {
      if (!filePath || typeof filePath !== 'string') {
        throw new Error('Invalid file path');
      }
      const stats = await fs.stat(filePath);
      return {
        size: stats.size,
        modified: stats.mtime,
        isDirectory: stats.isDirectory(),
      };
    } catch (error) {
      console.error('Error getting file stats:', error);
      return null;
    }
  });

  // ============ Workspace IPC Handlers ============

  // Get all workspaces
  ipcMain.handle('workspace:getAll', () => {
    try {
      return getAllWorkspaces();
    } catch (error) {
      console.error('Error getting workspaces:', error);
      return [];
    }
  });

  // Get workspace by path
  ipcMain.handle('workspace:getByPath', (_event, folderPath: string) => {
    try {
      return getWorkspaceByPath(folderPath) || null;
    } catch (error) {
      console.error('Error getting workspace:', error);
      return null;
    }
  });

  // Create or update workspace
  ipcMain.handle('workspace:upsert', (_event, folderPath: string, name?: string) => {
    try {
      return upsertWorkspace(folderPath, name);
    } catch (error) {
      console.error('Error upserting workspace:', error);
      return null;
    }
  });

  // Update workspace name
  ipcMain.handle('workspace:updateName', (_event, workspaceId: number, name: string) => {
    try {
      updateWorkspaceName(workspaceId, name);
      return { success: true };
    } catch (error) {
      console.error('Error updating workspace name:', error);
      return { success: false, error: String(error) };
    }
  });

  // Update workspace context prompt
  ipcMain.handle('workspace:updateContext', (_event, workspaceId: number, contextPrompt: string | null) => {
    try {
      updateWorkspaceContext(workspaceId, contextPrompt);
      return { success: true };
    } catch (error) {
      console.error('Error updating workspace context:', error);
      return { success: false, error: String(error) };
    }
  });

  // Delete workspace
  ipcMain.handle('workspace:delete', (_event, workspaceId: number) => {
    try {
      deleteWorkspace(workspaceId);
      return { success: true };
    } catch (error) {
      console.error('Error deleting workspace:', error);
      return { success: false, error: String(error) };
    }
  });

  // ============ VLM Auto-Tagging IPC Handlers ============

  // Queue a folder for processing
  ipcMain.handle('vlm:queueFolder', async (_event, folderPath: string) => {
    try {
      // Create or update workspace when queueing folder
      const workspace = upsertWorkspace(folderPath);
      
      const count = await processingQueue.queueFolder(folderPath, workspace.id);
      return { success: true, queued: count, workspace };
    } catch (error) {
      console.error('Error queuing folder:', error);
      return { success: false, error: String(error) };
    }
  });

  // Queue a single asset for processing/reprocessing
  ipcMain.handle('vlm:queueAsset', async (_event, assetPath: string, forceReprocess = false) => {
    try {
      await processingQueue.queueAsset(assetPath, forceReprocess);
      return { success: true };
    } catch (error) {
      console.error('Error queuing asset:', error);
      return { success: false, error: String(error) };
    }
  });

  // Get processing queue status
  ipcMain.handle('vlm:getQueueStatus', () => {
    return processingQueue.getQueueStatus();
  });

  // Get queue items (detailed queue view)
  ipcMain.handle('vlm:getQueueItems', () => {
    console.log('[IPC] vlm:getQueueItems handler called');
    try {
      const items = processingQueue.getQueueItems();
      console.log('[IPC] Returning queue items:', {
        pending: items.pending.length,
        processing: items.processing.length,
        failed: items.failed.length,
      });
      return items;
    } catch (error) {
      console.error('[IPC] Error getting queue items:', error);
      throw error;
    }
  });

  // Stop processing
  ipcMain.handle('vlm:stopProcessing', () => {
    try {
      processingQueue.stopProcessing();
      return { success: true };
    } catch (error) {
      console.error('Error stopping processing:', error);
      return { success: false, error: String(error) };
    }
  });

  // Get tags for a specific asset
  ipcMain.handle('vlm:getAssetTags', (_event, assetPath: string) => {
    try {
      const asset = getAssetByPath(assetPath);
      if (!asset) {
        return { tags: [], caption: null, status: null };
      }
      
      const tags = getTagsForAsset(asset.id);
      const captions = getCaptionsForAsset(asset.id);
      
      return {
        tags: tags.map(t => ({ tag: t.tag, confidence: t.confidence, source: t.source })),
        caption: captions.length > 0 ? captions[0].caption : null,
        status: asset.processing_status,
      };
    } catch (error) {
      console.error('Error getting asset tags:', error);
      return { tags: [], caption: null, status: null };
    }
  });

  // Get tags for multiple assets
  ipcMain.handle('vlm:getAssetsTags', (_event, assetPaths: string[]) => {
    try {
      const results: Record<string, { tags: string[]; caption: string | null; status: string | null }> = {};
      
      for (const assetPath of assetPaths) {
        const asset = getAssetByPath(assetPath);
        if (asset) {
          const tags = getTagsForAsset(asset.id);
          const captions = getCaptionsForAsset(asset.id);
          results[assetPath] = {
            tags: tags.map(t => t.tag),
            caption: captions.length > 0 ? captions[0].caption : null,
            status: asset.processing_status,
          };
        } else {
          results[assetPath] = { tags: [], caption: null, status: null };
        }
      }
      
      return results;
    } catch (error) {
      console.error('Error getting assets tags:', error);
      return {};
    }
  });

  // Get transcript for a video asset
  ipcMain.handle('vlm:getTranscript', (_event, assetPath: string) => {
    try {
      const asset = getAssetByPath(assetPath);
      if (!asset) {
        return { segments: [], fullText: '' };
      }
      
      const transcripts = getTranscriptsForAsset(asset.id);
      return {
        segments: transcripts,
        fullText: transcripts.map(t => t.text).join(' '),
      };
    } catch (error) {
      console.error('Error getting transcript:', error);
      return { segments: [], fullText: '' };
    }
  });

  // Get video timeline (keyframes with timestamps + transcript segments)
  ipcMain.handle('vlm:getVideoTimeline', (_event, assetPath: string) => {
    try {
      const asset = getAssetByPath(assetPath);
      if (!asset || asset.type !== 'video') {
        return { keyframes: [], segments: [] };
      }
      
      const captions = getCaptionsForAsset(asset.id);
      const transcripts = getTranscriptsForAsset(asset.id);
      
      // Filter keyframes: captions with frame_time > 0 (summary caption has frame_time: 0)
      const keyframes = captions
        .filter(c => c.frame_time > 0)
        .map(c => ({
          frame_time: c.frame_time,
          caption: c.caption
        }));
      
      // Get transcript segments
      const segments = transcripts.map(t => ({
        text: t.text,
        start_time: t.start_time,
        end_time: t.end_time
      }));
      
      return { keyframes, segments };
    } catch (error) {
      console.error('Error getting video timeline:', error);
      return { keyframes: [], segments: [] };
    }
  });

  // Search assets by text query
  ipcMain.handle('vlm:search', async (_event, query: string) => {
    try {
      // Always use hybrid search (combines FTS + semantic)
      // Generate embedding for semantic search
      let queryEmbedding: Float32Array | undefined;
      try {
        queryEmbedding = await generateEmbedding(query);
      } catch (embeddingError) {
        console.warn('[Search] Failed to generate embedding, using FTS only:', embeddingError);
        // Continue with FTS-only search if embedding fails
      }
      
      const results = hybridSearch(query, queryEmbedding, 50);
      return results.map(r => ({
        path: r.asset.path,
        tags: r.tags.map(t => t.tag),
        caption: r.captions.length > 0 ? r.captions[0].caption : null,
        score: r.score,
      }));
    } catch (error) {
      console.error('Error searching assets:', error);
      return [];
    }
  });

  // Search with timestamps (keyframe-level, returns matching moments)
  ipcMain.handle('vlm:searchWithTimestamps', async (_event, query: string) => {
    try {
      let queryEmbedding: Float32Array | undefined;
      try {
        queryEmbedding = await generateEmbedding(query);
      } catch (error) {
        console.warn('[Search] Failed to generate embedding, using FTS only:', error);
      }
      const results = hybridKeyframeSearch(query, queryEmbedding, 20);
      return results.map((r) => ({
        path: r.asset.path,
        type: r.asset.type,
        matches: r.matches.map((m) => ({
          timestamp: m.frameTime,
          caption: m.caption,
          score: m.score,
        })),
        totalScore: r.totalScore,
      }));
    } catch (error) {
      console.error('Error searching with timestamps:', error);
      return [];
    }
  });

  // Check if models are ready
  ipcMain.handle('vlm:isReady', () => {
    return {
      modelsReady: processingQueue.areModelsReady(),
      isProcessing: processingQueue.isActive(),
    };
  });

  // Reprocess existing videos to generate keyframe embeddings (one-time)
  ipcMain.handle('vlm:reprocessForKeyframes', async () => {
    try {
      const videos = getCompletedVideoAssets();
      console.log('[Reprocess] Generating keyframe embeddings for', videos.length, 'videos');
      for (const video of videos) {
        const keyframes = getCaptionsForAsset(video.id).filter((c) => c.frame_time > 0);
        for (const kf of keyframes) {
          try {
            const embedding = await generateEmbedding(kf.caption);
            storeKeyframeEmbedding(video.id, kf.id, embedding);
          } catch (err) {
            console.error('[Reprocess] Failed for keyframe', kf.id, err);
          }
        }
      }
      return { success: true, processed: videos.length };
    } catch (error) {
      console.error('[Reprocess] Error:', error);
      return { success: false, error: String(error) };
    }
  });

  // Initialize models proactively
  ipcMain.handle('vlm:initModels', async () => {
    try {
      await processingQueue.initializeModels();
      return { success: true };
    } catch (error) {
      console.error('Error initializing models:', error);
      return { success: false, error: String(error) };
    }
  });

  // Video Editor IPC handlers
  let currentFfmpegProcess: { kill: () => void } | null = null;

  // ffmpeg-static path can be wrong when main process is bundled (__dirname → .vite/build)
  const ffmpegPath =
    ffmpegStaticPath &&
    typeof ffmpegStaticPath === 'string' &&
    fsSync.existsSync(ffmpegStaticPath)
      ? ffmpegStaticPath
      : 'ffmpeg'; // fallback to system PATH
  ffmpeg.setFfmpegPath(ffmpegPath);

  ipcMain.handle('editor:parsePrompt', async (_event, prompt: string) => {
    try {
      return await parsePromptToJson(prompt);
    } catch (error) {
      console.error('Error parsing prompt with Gemini:', error);
      throw error;
    }
  });

  // OpenCode agent IPC handlers (SDK-based)
  ipcMain.handle(
    'agent:send',
    async (
      event,
      params: {
        prompt: string;
        sessionId: string;
        spec: unknown;
        currentTime: number;
        workspaceFolder: string | null;
      }
    ) => {
      const send = (channel: string, data: unknown) => {
        event.sender.send(channel, data);
      };
      try {
        await runAgent({
          send,
          prompt: params.prompt,
          sessionId: params.sessionId,
          workspaceFolder: params.workspaceFolder,
        });
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          send('agent:stream:error', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
  );

  ipcMain.handle('agent:fetch_history', async (_event, workspaceFolder: string | null) => {
    try {
      return await fetchSessionHistory(workspaceFolder);
    } catch (err) {
      console.error('[Agent] fetchSessionHistory failed:', err);
      throw err;
    }
  });

  ipcMain.handle('agent:cancel', async () => {
    await cancelAgent();
  });

  ipcMain.handle('agent:new_session', (_event, sessionId: string) => {
    newSession(sessionId);
  });

  ipcMain.handle(
    'agent:permission_response',
    async (
      _event,
      params: { sessionId: string; permissionId: string; response: 'once' | 'always' | 'reject' }
    ) => {
      await respondToPermission(params.sessionId, params.permissionId, params.response);
    }
  );

  // Editor spec sync for OpenCode bridge
  ipcMain.handle(
    'editor:spec:sync',
    (
      _event,
      payload: {
        spec: { clips: unknown[]; captions: unknown[]; overlays: unknown[] };
        currentTime: number;
        workspaceFolder: string | null;
      }
    ) => {
      updateBridgeState({
        spec: payload.spec as import('./editor/types').EditSpec,
        currentTime: payload.currentTime,
        workspaceFolder: payload.workspaceFolder,
      });
    }
  );

  ipcMain.handle(
    'download:pexels',
    async (_event, { query, destFolder }: { query: string; destFolder: string }) => {
      try {
        return { path: await downloadFromPexels(query, destFolder) };
      } catch (err) {
        console.error('[Download] Pexels error:', err);
        throw err;
      }
    }
  );

  ipcMain.handle(
    'download:youtube',
    async (_event, { url, destFolder }: { url: string; destFolder: string }) => {
      try {
        return { path: await downloadFromYoutube(url, destFolder) };
      } catch (err) {
        console.error('[Download] YouTube error:', err);
        throw err;
      }
    }
  );

  ipcMain.handle('video:getDuration', async (_event, videoPath: string) => {
    return new Promise<number | null>((resolve) => {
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
          console.warn('[Video] getDuration failed:', videoPath, 'code', code);
          resolve(null);
          return;
        }
        const duration = parseFloat(stdout.trim());
        resolve(isNaN(duration) ? null : duration);
      });
      proc.on('error', (err) => {
        console.warn('[Video] getDuration error:', videoPath, err);
        resolve(null);
      });
    });
  });

  ipcMain.handle('editor:selectOutputPath', async () => {
    try {
      const result = await dialog.showSaveDialog({
        title: 'Save Rendered Video',
        defaultPath: path.join(os.homedir(), 'rendered-video.mp4'),
        filters: [{ name: 'Video', extensions: ['mp4'] }],
      });
      if (!result.canceled && result.filePath) {
        return result.filePath;
      }
      return null;
    } catch (error) {
      console.error('Error in editor:selectOutputPath:', error);
      return null;
    }
  });

  ipcMain.handle('editor:selectAudioFile', async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'Add Audio File',
        properties: ['openFile'],
        filters: [
          { name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (!result.canceled && result.filePaths.length > 0) {
        return result.filePaths[0];
      }
      return null;
    } catch (error) {
      console.error('Error in editor:selectAudioFile:', error);
      return null;
    }
  });

  ipcMain.handle(
    'editor:render',
    async (
      event: Electron.IpcMainInvokeEvent,
      spec: {
        clips: Array<{ videoPath: string; start: number; end: number }>;
        captions: Array<{ text: string; start: number; end: number }>;
        overlays: Array<{ text: string; start: number; end: number }>;
      },
      outputPath: string
    ) => {
      const sendProgress = (data: {
        status: string;
        progress: number;
        message?: string;
        outputPath?: string;
        error?: string;
      }) => {
        event.sender.send('editor:renderProgress', data);
      };

      try {
        sendProgress({
          status: 'ffmpeg_processing',
          progress: 0,
          message: 'Starting render...',
        });

        if (!spec.clips || spec.clips.length === 0) {
          throw new Error('No clips in spec');
        }

        const filterParts: string[] = [];
        const clipOutputs: string[] = [];
        const OUTPUT_WIDTH = 1280;
        const OUTPUT_HEIGHT = 720;
        const OUTPUT_FPS = 30;

        // Trim each clip, normalize to same resolution/fps for concat compatibility
        spec.clips.forEach((clip, i) => {
          const outLabel = `v${i}`;
          filterParts.push(
            `[${i}:v]trim=start=${clip.start}:end=${clip.end},setpts=PTS-STARTPTS,` +
            `scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=decrease,` +
            `pad=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:(ow-iw)/2:(oh-ih)/2,` +
            `format=yuv420p,fps=${OUTPUT_FPS}[${outLabel}]`
          );
          clipOutputs.push(`[${outLabel}]`);
        });

        const concatInputs = clipOutputs.join('');
        filterParts.push(
          `${concatInputs}concat=n=${spec.clips.length}:v=1:a=0[vout]`
        );

        const textItems = [...(spec.captions || []), ...(spec.overlays || [])];
        let lastLabel = 'vout';
        textItems.forEach((item, i) => {
          const escaped = (item.text || '')
            .replace(/'/g, "'\\''")
            .replace(/\\/g, '\\\\')
            .replace(/:/g, '\\:');
          const enable = `between(t\\,${item.start}\\,${item.end})`;
          const nextLabel = i < textItems.length - 1 ? `vt${i}` : 'vfinal';
          filterParts.push(
            `[${lastLabel}]drawtext=text='${escaped}':fontsize=24:fontcolor=white:x=(w-text_w)/2:y=h-80:enable='${enable}'[${nextLabel}]`
          );
          lastLabel = nextLabel;
        });

        const mapLabel = textItems.length > 0 ? '[vfinal]' : '[vout]';

        const filterComplex = filterParts.join(';');

        await new Promise<void>((resolve, reject) => {
          let cmd = ffmpeg();
          spec.clips.forEach((clip) => {
            cmd = cmd.input(clip.videoPath);
          });
          cmd = cmd
            .outputOptions([
              '-filter_complex',
              filterComplex,
              '-map',
              mapLabel,
              '-c:v',
              'libx264',
              '-preset',
              'medium',
              '-crf',
              '23',
              '-r',
              String(OUTPUT_FPS),
              '-an',
              '-movflags',
              '+faststart',
            ])
            .output(outputPath)
            .on('start', () => {
              sendProgress({
                status: 'ffmpeg_processing',
                progress: 5,
                message: 'Encoding...',
              });
            })
            .on('progress', (progress) => {
              const pct = progress.percent
                ? Math.min(95, progress.percent)
                : 50;
              sendProgress({
                status: 'ffmpeg_processing',
                progress: pct,
                message: progress.currentFrames
                  ? `Frame ${progress.currentFrames}`
                  : 'Encoding...',
              });
            })
            .on('end', () => {
              sendProgress({
                status: 'completed',
                progress: 100,
                outputPath,
                message: 'Done',
              });
              currentFfmpegProcess = null;
              resolve();
            })
            .on('error', (err) => {
              currentFfmpegProcess = null;
              sendProgress({
                status: 'failed',
                progress: 0,
                error: err.message,
              });
              reject(err);
            });

          currentFfmpegProcess = cmd;
          cmd.run();
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        sendProgress({
          status: 'failed',
          progress: 0,
          error: msg,
        });
        throw error;
      }
    }
  );

  ipcMain.handle('editor:cancelRender', () => {
    if (currentFfmpegProcess && typeof currentFfmpegProcess.kill === 'function') {
      try {
        currentFfmpegProcess.kill('SIGKILL');
      } catch {
        // ignore
      }
      currentFfmpegProcess = null;
    }
  });
}

// Register processing queue event listeners
function setupProcessingEvents(mainWindow: BrowserWindow) {
  processingQueue.on('queue:updated', (status) => {
    mainWindow.webContents.send('vlm:queueUpdated', status);
  });

  processingQueue.on('asset:processing', (data) => {
    mainWindow.webContents.send('vlm:assetProcessing', data);
  });

  processingQueue.on('asset:completed', (data) => {
    mainWindow.webContents.send('vlm:assetCompleted', data);
  });

  processingQueue.on('asset:failed', (data) => {
    mainWindow.webContents.send('vlm:assetFailed', data);
  });

  processingQueue.on('models:loading', (data) => {
    mainWindow.webContents.send('vlm:modelsLoading', data);
  });

  processingQueue.on('models:ready', () => {
    mainWindow.webContents.send('vlm:modelsReady');
  });

  processingQueue.on('models:failed', (data: { error: string }) => {
    mainWindow.webContents.send('vlm:modelsFailed', data);
  });
}

// Helper function to load URL with retry
async function loadUrlWithRetry(window: BrowserWindow, url: string, maxRetries = 10, delay = 1500): Promise<void> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      console.log(`Attempting to load URL (attempt ${i + 1}/${maxRetries}):`, url);
      await window.loadURL(url);
      console.log('Successfully loaded URL:', url);
      return;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.log(`Failed to load URL (attempt ${i + 1}/${maxRetries}): ${errorMessage}`);
      if (i < maxRetries - 1) {
        console.log(`Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        console.error('Max retries reached. Could not load URL:', url);
        // Show error in window
        window.loadURL(`data:text/html,<h1>Failed to connect to dev server</h1><p>URL: ${url}</p><p>Please restart the application.</p>`);
      }
    }
  }
}

/**
 * Create application menu bar
 */
function createMenu() {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New Workspace',
          accelerator: 'CmdOrCtrl+N',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:newWorkspace');
            }
          }
        },
        {
          label: 'Open Workspace',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:openWorkspace');
            }
          }
        },
        {
          label: 'Close Workspace',
          accelerator: 'CmdOrCtrl+W',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:closeWorkspace');
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Import Folder',
          accelerator: 'CmdOrCtrl+I',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:importFolder');
            }
          }
        },
        { type: 'separator' },
        {
          role: 'quit',
          label: 'Exit'
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        {
          role: 'undo',
          label: 'Undo'
        },
        {
          role: 'redo',
          label: 'Redo'
        },
        { type: 'separator' },
        {
          role: 'cut',
          label: 'Cut'
        },
        {
          role: 'copy',
          label: 'Copy'
        },
        {
          role: 'paste',
          label: 'Paste'
        },
        { type: 'separator' },
        {
          role: 'selectAll',
          label: 'Select All'
        },
        { type: 'separator' },
        {
          label: 'Preferences',
          accelerator: 'CmdOrCtrl+,',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:preferences');
            }
          }
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow) {
              mainWindow.reload();
            }
          }
        },
        {
          label: 'Force Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.reloadIgnoringCache();
            }
          }
        },
        {
          role: 'toggleDevTools',
          label: 'Toggle Developer Tools'
        },
        { type: 'separator' },
        {
          role: 'resetZoom',
          label: 'Actual Size'
        },
        {
          role: 'zoomIn',
          label: 'Zoom In'
        },
        {
          role: 'zoomOut',
          label: 'Zoom Out'
        },
        { type: 'separator' },
        {
          role: 'togglefullscreen',
          label: 'Toggle Fullscreen'
        },
        { type: 'separator' },
        {
          label: 'Grid View',
          accelerator: 'CmdOrCtrl+1',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:setViewMode', 'grid');
            }
          }
        },
        {
          label: 'Table View',
          accelerator: 'CmdOrCtrl+2',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:setViewMode', 'table');
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Focus Search',
          accelerator: 'CmdOrCtrl+F',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:toggleSearch');
            }
          }
        }
      ]
    },
    {
      label: 'Assets',
      submenu: [
        {
          label: 'Process All Assets',
          accelerator: 'CmdOrCtrl+P',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:processAll');
            }
          }
        },
        {
          label: 'Stop Processing',
          accelerator: 'CmdOrCtrl+Shift+P',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:stopProcessing');
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Refresh Assets',
          accelerator: 'F5',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:refreshAssets');
            }
          }
        }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About Assets Manager',
          click: async () => {
            if (mainWindow) {
              dialog.showMessageBox(mainWindow, {
                type: 'info',
                title: 'About Assets Manager',
                message: 'Assets Manager',
                detail: 'AI-powered asset management and tagging system\n\nVersion 1.0.0'
              });
            }
          }
        },
        {
          label: 'Keyboard Shortcuts',
          accelerator: 'CmdOrCtrl+?',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:showShortcuts');
            }
          }
        },
        { type: 'separator' },
        {
          label: 'Report Issue',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:reportIssue');
            }
          }
        }
      ]
    }
  ];

  // macOS specific menu adjustments
  if (process.platform === 'darwin') {
    template.unshift({
      label: app.getName(),
      submenu: [
        {
          role: 'about',
          label: `About ${app.getName()}`
        },
        { type: 'separator' },
        {
          role: 'services',
          label: 'Services'
        },
        { type: 'separator' },
        {
          role: 'hide',
          label: `Hide ${app.getName()}`
        },
        {
          role: 'hideOthers',
          label: 'Hide Others'
        },
        {
          role: 'unhide',
          label: 'Show All'
        },
        { type: 'separator' },
        {
          role: 'quit',
          label: `Quit ${app.getName()}`
        }
      ]
    });

    // Update File menu for macOS
    const fileMenu = template.find(item => item.label === 'File');
    if (fileMenu && 'submenu' in fileMenu) {
      const fileSubmenu = fileMenu.submenu as Electron.MenuItemConstructorOptions[];
      fileSubmenu.splice(fileSubmenu.length - 1, 1); // Remove Exit (handled by app menu)
    }
  }

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

const createWindow = async () => {
  try {
    // Create the browser window.
    mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    // Handle window errors
    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
      console.error('Window failed to load:', errorCode, errorDescription);
    });

    mainWindow.webContents.on('render-process-gone', (event, details) => {
      console.error('Renderer process gone:', details.reason);
    });

    // and load the index.html of the app.
    if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
      // Wait for Vite dev server to be ready
      console.log('Waiting for Vite dev server...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      try {
        await loadUrlWithRetry(mainWindow, MAIN_WINDOW_VITE_DEV_SERVER_URL, 3, 1000);
      } catch (error) {
        console.log('Dev server failed, trying to load file directly...');
        // Fallback: try loading index.html directly (for development)
        const indexPath = path.join(process.cwd(), 'index.html');
        console.log('Trying to load:', indexPath);
        try {
          await mainWindow.loadFile(indexPath);
        } catch (fileError) {
          console.error('Failed to load file:', fileError);
          // Last resort: show inline HTML
          await mainWindow.loadURL(`data:text/html;charset=utf-8,
            <!DOCTYPE html>
            <html>
              <head><title>Error</title></head>
              <body style="font-family: sans-serif; padding: 2rem;">
                <h1>Failed to load application</h1>
                <p>Could not connect to dev server: ${MAIN_WINDOW_VITE_DEV_SERVER_URL}</p>
                <p>This may be due to shared memory issues on your system.</p>
                <h2>Try these fixes:</h2>
                <ul>
                  <li>Run: <code>sudo chmod 1777 /tmp /dev/shm</code></li>
                  <li>Check if you're in a container/VM with restricted /tmp access</li>
                  <li>Try running with elevated permissions</li>
                </ul>
              </body>
            </html>
          `);
        }
      }
    } else {
      await mainWindow.loadFile(
        path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
      );
    }

    // Open the DevTools.
    mainWindow.webContents.openDevTools();

    // Setup processing event listeners
    setupProcessingEvents(mainWindow);

    // Start OpenCode HTTP bridge for tools
    startBridge(mainWindow);
  } catch (error) {
    console.error('Error creating window:', error);
  }
};

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
// Store main window reference
let mainWindow: BrowserWindow | null = null;

app.whenReady().then(async () => {
  // Initialize database
  try {
    initDatabase();
    console.log('Database initialized successfully');
    
    // Reset any "processing" status back to "pending" (recovery from app restart)
    const resetCount = resetProcessingStatus();
    if (resetCount > 0) {
      console.log(`[Resume] Reset ${resetCount} assets from "processing" to "pending" status`);
    }
    
    // Check if there are pending assets to resume processing
    if (hasPendingAssets()) {
      console.log('[Resume] Found pending assets, will resume processing after window is ready');
    }
  } catch (error) {
    console.error('Failed to initialize database:', error);
  }

  // Create application menu
  createMenu();

  // Register protocol handler first
  registerAssetProtocol();

  // Small delay to ensure protocol is fully registered
  await new Promise(resolve => setTimeout(resolve, 100));

  registerIpcHandlers();
  await createWindow();
  
  // Resume processing if there are pending assets
  try {
    if (hasPendingAssets()) {
      console.log('[Resume] Starting processing queue to resume tagging operations');
      // Small delay to ensure window is fully ready
      setTimeout(() => {
        processingQueue.resumeProcessing().catch(() => {
          console.log('[Resume] AI tagging unavailable - skipping auto-resume');
        });
      }, 1000);
    }
  } catch (error) {
    console.error('[Resume] Error resuming processing:', error);
  }
}).catch((error) => {
  console.error('Error in app.whenReady():', error);
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Close database and OpenCode when app quits
app.on('before-quit', () => {
  stopOpenCodeServer();
  stopBridge();
  closeDatabase();
});

app.on('activate', () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and import them here.
