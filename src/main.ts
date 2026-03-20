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

/**
 * Icons for window / taskbar / dock. Packaged builds use `extraResource` assets;
 * dev (`pnpm start`) resolves from cwd / app path / main bundle dir — `app.getAppPath()`
 * is often wrong under Electron Forge.
 */
function getAppIconPath(): string | undefined {
  const candidates: string[] = [];

  if (app.isPackaged) {
    const res = path.join(process.resourcesPath, 'assets');
    candidates.push(
      path.join(res, 'icon.icns'),
      path.join(res, 'icon.png'),
      path.join(res, 'icon.ico')
    );
  } else {
    const assetDirs = [
      path.join(app.getAppPath(), 'assets'),
      path.join(process.cwd(), 'assets'),
      path.resolve(__dirname, '../../assets'),
    ];
    const prefer = (base: string) => {
      if (process.platform === 'darwin') {
        candidates.push(path.join(base, 'icon.icns'), path.join(base, 'icon.png'));
      } else if (process.platform === 'win32') {
        candidates.push(path.join(base, 'icon.ico'), path.join(base, 'icon.png'));
      } else {
        candidates.push(path.join(base, 'icon.png'));
      }
    };
    for (const dir of assetDirs) {
      prefer(dir);
    }
  }

  for (const p of candidates) {
    if (fsSync.existsSync(p)) return p;
  }
  console.warn('[SAM] App icon not found (checked assets/icon.* under project and resources).');
  return undefined;
}

/** macOS: dock icon is the Electron binary in dev unless we set it explicitly. */
function setDockIconIfNeeded(iconPath: string | undefined): void {
  if (process.platform !== 'darwin' || !iconPath || !app.dock) return;
  try {
    app.dock.setIcon(iconPath);
  } catch (err) {
    console.warn('[SAM] app.dock.setIcon failed:', err);
  }
}

// Database and services imports
import { 
  initDatabase, 
  closeDatabase,
  getAssetsWithTags,
  getAssetByPath,
  getTagsForAsset,
  getCaptionsForAsset,
  getVideoUnderstandingStatus,
  getAssetPreviewDetails,
  getSegmentsForPaths,
  hybridSearch,
  hybridKeyframeSearch,
  upsertWorkspace,
  getAllWorkspaces,
  getWorkspaceByPath,
  updateWorkspaceName,
  updateWorkspaceContext,
  deleteWorkspace,
  type Workspace,
} from './database';
import { parsePromptToJson } from './services/gemini-service';
import { generateEmbedding } from './services/embedding-service';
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
import { isImageMediaPath } from './editor/media-utils';
import {
  retryVideoSegment,
} from './services/video-understanding-service';
import { enqueue as enqueueAnalysis, getQueue as getAnalysisQueue } from './services/analysis-queue';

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
        selectedClipId?: string | null;
        selectedTrackId?: string | null;
        selectedClipIds?: string[];
      }
    ) => {
      updateBridgeState({
        spec: payload.spec as import('./editor/types').EditSpec,
        currentTime: payload.currentTime,
        workspaceFolder: payload.workspaceFolder,
        selectedClipId: payload.selectedClipId ?? null,
        selectedTrackId: payload.selectedTrackId ?? null,
        selectedClipIds: payload.selectedClipIds ?? [],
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

  ipcMain.handle(
    'video:enqueueUnderstanding',
    async (
      _event,
      payload: { assetPath: string; workspaceId?: number | null; workspaceFolder?: string | null }
    ) => {
      const { assetPath, workspaceId, workspaceFolder } = payload;
      if (!assetPath || typeof assetPath !== 'string') {
        throw new Error('assetPath is required');
      }
      const workspace = workspaceFolder ? getWorkspaceByPath(workspaceFolder) : undefined;
      const contextPrompt = workspace?.context_prompt ?? null;
      const win = BrowserWindow.getAllWindows()[0];
      const sendProgress = (p: { assetPath: string; status: string; [key: string]: unknown }) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('video:understanding:progress', p);
        }
      };
      return enqueueAnalysis(
        {
          assetPath,
          workspaceId: workspaceId ?? workspace?.id ?? null,
          contextPrompt,
        },
        sendProgress
      );
    }
  );

  ipcMain.handle('video:getUnderstandingStatus', (_event, assetPath: string) => {
    return getVideoUnderstandingStatus(assetPath);
  });

  ipcMain.handle('video:getQueueStatus', () => {
    return getAnalysisQueue();
  });

  ipcMain.handle(
    'video:retrySegment',
    async (
      _event,
      payload: { assetPath: string; segmentIndex: number; workspaceId?: number | null; workspaceFolder?: string | null }
    ) => {
      const { assetPath, segmentIndex, workspaceId, workspaceFolder } = payload;
      if (!assetPath || typeof assetPath !== 'string') {
        throw new Error('assetPath is required');
      }
      if (typeof segmentIndex !== 'number' || segmentIndex < 0) {
        throw new Error('segmentIndex is required');
      }
      const workspace = workspaceFolder ? getWorkspaceByPath(workspaceFolder) : undefined;
      const contextPrompt = workspace?.context_prompt ?? null;
      await retryVideoSegment(
        assetPath,
        segmentIndex,
        workspaceId ?? workspace?.id ?? null,
        contextPrompt,
        (progress) => {
          const win = BrowserWindow.getAllWindows()[0];
          if (win && !win.isDestroyed()) {
            win.webContents.send('video:understanding:progress', progress);
          }
        }
      );
    }
  );

  ipcMain.handle('assets:getWithTags', (_event, paths: string[]) => {
    return getAssetsWithTags(Array.isArray(paths) ? paths : []);
  });

  ipcMain.handle('assets:getUnderstandingStatuses', (_event, paths: string[]) => {
    const pathList = Array.isArray(paths) ? paths : [];
    const result: Record<string, { hasUnderstanding: boolean; segmentCount: number; processingStatus: string }> = {};
    for (const p of pathList) {
      result[p] = getVideoUnderstandingStatus(p);
    }
    return result;
  });

  ipcMain.handle('assets:getPreviewDetails', (_event, assetPath: string) => {
    if (!assetPath || typeof assetPath !== 'string') {
      return {
        inDatabase: false,
        tags: [],
        captions: [],
        transcriptPreview: '',
        understanding: { hasUnderstanding: false, segmentCount: 0, processingStatus: 'pending' },
      };
    }
    return getAssetPreviewDetails(assetPath);
  });

  ipcMain.handle('assets:getSegmentsForPaths', (_event, paths: string[]) => {
    try {
      return getSegmentsForPaths(Array.isArray(paths) ? paths : []);
    } catch (err) {
      console.error('[assets:getSegmentsForPaths]', err);
      return [];
    }
  });

  ipcMain.handle('assets:hybridSearch', async (_event, query: string) => {
    const q = typeof query === 'string' ? query.trim() : '';
    if (!q) return [];
    let embedding: Float32Array | undefined;
    try {
      embedding = await generateEmbedding(q);
    } catch {
      // FTS-only search
    }
    const rows = hybridSearch(q, embedding, 50);
    return rows
      .filter((r) => /\.(mp4|webm|mov|avi|mkv|ogg)$/i.test(r.asset.path))
      .map((r) => ({
        path: r.asset.path,
        tags: r.tags.map((t) => t.tag),
        caption: r.captions[0]?.caption ?? null,
        score: r.score,
      }));
  });

  ipcMain.handle('assets:keyframeSearch', async (_event, query: string) => {
    const q = typeof query === 'string' ? query.trim() : '';
    if (!q) return [];
    let embedding: Float32Array | undefined;
    try {
      embedding = await generateEmbedding(q);
    } catch {
      // FTS-only search
    }
    const results = hybridKeyframeSearch(q, embedding, 20);
    return results
      .filter((r) => /\.(mp4|webm|mov|avi|mkv|ogg)$/i.test(r.asset.path))
      .map((r) => ({
        path: r.asset.path,
        matches: r.matches.slice(0, 3).map((m) => ({
          frameTime: m.frameTime,
          caption: m.caption,
        })),
      }));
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

  const PROJECT_FILE = '.sam/project.json';

  ipcMain.handle('editor:saveProject', async (_event, workspaceFolder: string | null, state: unknown) => {
    try {
      if (!workspaceFolder || typeof workspaceFolder !== 'string') {
        return { success: false, error: 'No workspace folder' };
      }
      const projectDir = path.join(workspaceFolder, '.sam');
      await fs.mkdir(projectDir, { recursive: true });
      const projectPath = path.join(projectDir, 'project.json');
      const json = JSON.stringify(state, null, 2);
      await fs.writeFile(projectPath, json, 'utf-8');
      return { success: true };
    } catch (error) {
      console.error('Error saving project:', error);
      return { success: false, error: String(error) };
    }
  });

  ipcMain.handle('editor:loadProject', async (_event, workspaceFolder: string | null) => {
    try {
      if (!workspaceFolder || typeof workspaceFolder !== 'string') {
        return null;
      }
      const projectPath = path.join(workspaceFolder, PROJECT_FILE);
      const data = await fs.readFile(projectPath, 'utf-8');
      return JSON.parse(data) as unknown;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      console.error('Error loading project:', err);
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
      outputPath: string,
      options?: { width?: number; height?: number }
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
        const OUTPUT_WIDTH = options?.width ?? 1280;
        const OUTPUT_HEIGHT = options?.height ?? 720;
        const OUTPUT_FPS = 30;

        // Use first video track's clips sorted by timelineStart (multi-track overlay not yet supported in ffmpeg path)
        const videoTracks = (spec.tracks ?? []).filter((t: { type?: string }) => t.type === 'video');
        const firstTrackId = videoTracks[0]?.id;
        const allClips = spec.clips ?? [];
        const clipsToRender = (firstTrackId
          ? allClips.filter((c: { trackId?: string }) => c.trackId === firstTrackId)
          : allClips
        ).sort((a: { timelineStart?: number }, b: { timelineStart?: number }) =>
          (a.timelineStart ?? 0) - (b.timelineStart ?? 0)
        );

        type RenderClip = {
          videoPath: string;
          start: number;
          end: number;
          mediaType?: string;
        };
        const isClipImage = (clip: RenderClip): boolean =>
          clip.mediaType === 'image' || isImageMediaPath(clip.videoPath);

        // Trim each clip (or loop stills), normalize to same resolution/fps for concat compatibility
        const videoOutputs: string[] = [];
        const audioOutputs: string[] = [];
        clipsToRender.forEach((clip: RenderClip, i: number) => {
          const vLabel = `v${i}`;
          const aLabel = `a${i}`;
          const image = isClipImage(clip);
          const dur = Math.max(clip.end - clip.start, 1 / OUTPUT_FPS);
          if (image) {
            filterParts.push(
              `[${i}:v]scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=decrease,` +
                `pad=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:(ow-iw)/2:(oh-ih)/2,` +
                `format=yuv420p,fps=${OUTPUT_FPS}[${vLabel}]`
            );
            filterParts.push(
              `anullsrc=r=48000:cl=stereo,atrim=end=${dur},asetpts=PTS-STARTPTS[${aLabel}]`
            );
          } else {
            filterParts.push(
              `[${i}:v]trim=start=${clip.start}:end=${clip.end},setpts=PTS-STARTPTS,` +
                `scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=decrease,` +
                `pad=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:(ow-iw)/2:(oh-ih)/2,` +
                `format=yuv420p,fps=${OUTPUT_FPS}[${vLabel}]`
            );
            filterParts.push(
              `[${i}:a]atrim=start=${clip.start}:end=${clip.end},asetpts=PTS-STARTPTS,` +
                `aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[${aLabel}]`
            );
          }
          videoOutputs.push(`[${vLabel}]`);
          audioOutputs.push(`[${aLabel}]`);
        });

        // Concat video + audio (interleave v0,a0,v1,a1,...)
        const concatInputs = videoOutputs
          .map((v, i) => v + audioOutputs[i])
          .join('');
        filterParts.push(
          `${concatInputs}concat=n=${clipsToRender.length}:v=1:a=1[vout][aout]`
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

        const videoMapLabel = textItems.length > 0 ? '[vfinal]' : '[vout]';

        const filterComplex = filterParts.join(';');

        const runFfmpegWithAudio = (): Promise<void> =>
          new Promise((resolve, reject) => {
            let cmd = ffmpeg();
            clipsToRender.forEach((clip: RenderClip) => {
              if (isClipImage(clip)) {
                const dur = Math.max(clip.end - clip.start, 1 / OUTPUT_FPS);
                cmd = cmd.input(clip.videoPath).inputOptions([
                  '-loop',
                  '1',
                  '-t',
                  String(dur),
                  '-framerate',
                  String(OUTPUT_FPS),
                ]);
              } else {
                cmd = cmd.input(clip.videoPath);
              }
            });
            cmd = cmd
              .outputOptions([
                '-filter_complex',
                filterComplex,
                '-map',
                videoMapLabel,
                '-map',
                '[aout]',
                '-c:v',
                'libx264',
                '-preset',
                'medium',
                '-crf',
                '23',
                '-r',
                String(OUTPUT_FPS),
                '-c:a',
                'aac',
                '-b:a',
                '192k',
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
                reject(err);
              });

            currentFfmpegProcess = cmd;
            cmd.run();
          });

        const runFfmpegVideoOnly = (): Promise<void> => {
          const videoOnlyFilterParts: string[] = [];
          const voLabels: string[] = [];
          clipsToRender.forEach((clip: RenderClip, i: number) => {
            const outLabel = `v${i}`;
            voLabels.push(`[${outLabel}]`);
            if (isClipImage(clip)) {
              videoOnlyFilterParts.push(
                `[${i}:v]scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=decrease,` +
                  `pad=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:(ow-iw)/2:(oh-ih)/2,` +
                  `format=yuv420p,fps=${OUTPUT_FPS}[${outLabel}]`
              );
            } else {
              videoOnlyFilterParts.push(
                `[${i}:v]trim=start=${clip.start}:end=${clip.end},setpts=PTS-STARTPTS,` +
                  `scale=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:force_original_aspect_ratio=decrease,` +
                  `pad=${OUTPUT_WIDTH}:${OUTPUT_HEIGHT}:(ow-iw)/2:(oh-ih)/2,` +
                  `format=yuv420p,fps=${OUTPUT_FPS}[${outLabel}]`
              );
            }
          });
          videoOnlyFilterParts.push(
            `${voLabels.join('')}concat=n=${clipsToRender.length}:v=1:a=0[vout]`
          );
          let lastLabel = 'vout';
          textItems.forEach((item, i) => {
            const escaped = (item.text || '')
              .replace(/'/g, "'\\''")
              .replace(/\\/g, '\\\\')
              .replace(/:/g, '\\:');
            const enable = `between(t\\,${item.start}\\,${item.end})`;
            const nextLabel = i < textItems.length - 1 ? `vt${i}` : 'vfinal';
            videoOnlyFilterParts.push(
              `[${lastLabel}]drawtext=text='${escaped}':fontsize=24:fontcolor=white:x=(w-text_w)/2:y=h-80:enable='${enable}'[${nextLabel}]`
            );
            lastLabel = nextLabel;
          });
          const videoOnlyMapLabel = textItems.length > 0 ? '[vfinal]' : '[vout]';
          const videoOnlyFilterComplex = videoOnlyFilterParts.join(';');

          return new Promise((resolve, reject) => {
            let cmd = ffmpeg();
            clipsToRender.forEach((clip: RenderClip) => {
              if (isClipImage(clip)) {
                const dur = Math.max(clip.end - clip.start, 1 / OUTPUT_FPS);
                cmd = cmd.input(clip.videoPath).inputOptions([
                  '-loop',
                  '1',
                  '-t',
                  String(dur),
                  '-framerate',
                  String(OUTPUT_FPS),
                ]);
              } else {
                cmd = cmd.input(clip.videoPath);
              }
            });
            cmd = cmd
              .outputOptions([
                '-filter_complex',
                videoOnlyFilterComplex,
                '-map',
                videoOnlyMapLabel,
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
                  message: 'Encoding (video only)...',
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
        };

        try {
          await runFfmpegWithAudio();
        } catch (audioErr) {
          const errMsg = audioErr instanceof Error ? audioErr.message : String(audioErr);
          if (
            errMsg.includes('does not contain any stream') ||
            errMsg.includes('Stream specifier') ||
            errMsg.includes('Invalid argument')
          ) {
            try {
              await runFfmpegVideoOnly();
            } catch (videoOnlyErr) {
              const msg = videoOnlyErr instanceof Error ? videoOnlyErr.message : String(videoOnlyErr);
              sendProgress({ status: 'failed', progress: 0, error: msg });
              throw videoOnlyErr;
            }
          } else {
            sendProgress({
              status: 'failed',
              progress: 0,
              error: errMsg,
            });
            throw audioErr;
          }
        }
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
        window.loadURL(`data:text/html,<h1>Failed to connect to dev server</h1><p>URL: ${url}</p><p>Please restart SAM.</p>`);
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
          label: 'About SAM',
          click: async () => {
            if (mainWindow) {
              dialog.showMessageBox(mainWindow, {
                type: 'info',
                title: 'About SAM',
                message: 'SAM',
                detail:
                  'AI-assisted video editor and asset workspace.\n\nVersion 1.0.0',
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
    const iconPath = getAppIconPath();
    setDockIconIfNeeded(iconPath);

    // Create the browser window.
    mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      icon: iconPath,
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
                <h1>Failed to load SAM</h1>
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
