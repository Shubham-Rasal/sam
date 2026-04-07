import 'dotenv/config';
import { app, BrowserWindow, dialog, ipcMain, protocol, session, Menu, shell, nativeImage } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import { createReadStream } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import started from 'electron-squirrel-startup';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegStaticPath from 'ffmpeg-static';
import * as ffprobeStatic from 'ffprobe-static';
import { getWaveformPeaksCached } from './services/waveform-peaks';
import { detectSilenceRegions } from './services/silence-detection';
import { bundle } from '@remotion/bundler';
import { makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer';
import type { EditSpec, ProjectFontEntry } from './editor/types';
import { getEditSpecDurationFrames, normalizeSpec } from './editor/spec-utils';

/**
 * Icons for window / taskbar / dock. Packaged builds use `extraResource` assets;
 * dev (`pnpm start`) resolves from cwd / app path / main bundle dir — `app.getAppPath()`
 * is often wrong under Electron Forge.
 *
 * On macOS, `nativeImage.createFromPath` often fails on newer `.icns` (`ic12`); prefer `icon.png`
 * for anything that goes through `nativeImage` (dock, BrowserWindow when using NativeImage).
 */
function getAppIconPath(): string | undefined {
  const candidates: string[] = [];

  if (app.isPackaged) {
    const res = path.join(process.resourcesPath, 'assets');
    if (process.platform === 'darwin') {
      candidates.push(path.join(res, 'icon.png'), path.join(res, 'icon.icns'));
    } else {
      candidates.push(path.join(res, 'icon.icns'), path.join(res, 'icon.png'));
    }
    candidates.push(path.join(res, 'icon.ico'));
  } else {
    const assetDirs = [
      path.join(app.getAppPath(), 'assets'),
      path.join(process.cwd(), 'assets'),
      path.resolve(__dirname, '../../assets'),
    ];
    const prefer = (base: string) => {
      if (process.platform === 'darwin') {
        // PNG first: Electron loads it reliably; some .icns (e.g. ic12) fail in nativeImage.
        candidates.push(path.join(base, 'icon.png'), path.join(base, 'icon.icns'));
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

/** First icon path that `nativeImage` can decode (PNG preferred on macOS). */
function getAppIconNativeImage(): Electron.NativeImage | undefined {
  const dirs: string[] = [];
  if (app.isPackaged) {
    dirs.push(path.join(process.resourcesPath, 'assets'));
  } else {
    dirs.push(
      path.join(app.getAppPath(), 'assets'),
      path.join(process.cwd(), 'assets'),
      path.resolve(__dirname, '../../assets')
    );
  }
  const extOrder =
    process.platform === 'darwin'
      ? ['png', 'icns', 'ico']
      : process.platform === 'win32'
        ? ['ico', 'png']
        : ['png'];
  for (const dir of dirs) {
    for (const ext of extOrder) {
      const p = path.join(dir, `icon.${ext}`);
      if (!fsSync.existsSync(p)) continue;
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

/** macOS: dock icon is the Electron binary in dev unless we set it explicitly. */
function setDockIconIfNeeded(): void {
  if (process.platform !== 'darwin' || !app.dock) return;
  const img = getAppIconNativeImage();
  if (!img) return;
  try {
    app.dock.setIcon(img);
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
  getAssetById,
  getTagsForAsset,
  getCaptionsForAsset,
  getVideoUnderstandingStatus,
  getAssetPreviewDetails,
  getSegmentsForPaths,
  hybridSearch,
  hybridKeyframeSearch,
  resetProcessingStatus,
  upsertWorkspace,
  getAllWorkspaces,
  getWorkspaceByPath,
  updateWorkspaceName,
  updateWorkspaceContext,
  deleteWorkspace,
  upsertAsset,
  updateWorkspaceAssetCount,
  getProjectAssets,
  updateAssetDisplayName,
  addTranscriptSegments,
  deleteTranscriptsForAsset,
  updateFTSIndex,
  deleteVideoSegmentForAsset,
  type Workspace,
  type AssetMediaType,
} from './database';
import {
  createProject,
  addAssetsToProject,
  indexProject,
  classifyMediaType,
  removeAssetFromProject,
} from './services/project-service';
import { randomUUID } from 'node:crypto';
import {
  parsePromptToJson,
  generateImageFromPrompt,
  refineStudioImage,
} from './services/gemini-service';
import { extForMime } from './services/studio-assemble-service';
import type { StudioScene, StudioState, StudioVoiceover } from './studio/studio-types';
import { generateTts } from './services/tts-service';
import { generateEmbedding } from './services/embedding-service';
import {
  startBridge,
  updateBridgeState,
  stopBridge,
  registerAgentEditResultHandler,
} from './services/opencode-bridge';
import { stopOpenCodeServer } from './services/opencode-service';
import { getProvider } from './services/agent-registry';
import { checkProviderStatus } from './services/agent-status';
import {
  defaultAgentMainContext,
  normalizeProviderKind,
  type AgentMainContext,
  type ProviderKind,
} from './services/agent-provider';
import {
  getMediaDurationSec,
  retryVideoSegment,
} from './services/video-understanding-service';
import {
  getWhisperModelStatus,
  downloadWhisperModel,
  DEFAULT_MODEL_NAME,
} from './services/local-transcription-service';
import { transcribeMediaFileRange } from './services/transcribe-media-range';
import {
  clearQueue as clearAnalysisQueue,
  enqueue as enqueueAnalysis,
  getQueue as getAnalysisQueue,
  initAnalysisQueue,
  removeFromQueue as removeFromAnalysisQueue,
  setProgressCallback,
  startProcessingIfNeeded,
  type QueueProgressCallback,
} from './services/analysis-queue';
import { normalizeWorkspaceFolderPath } from './shared/workspace-path';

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

// ============================================================
// API Key management — stored in userData/api-keys.json
// Loaded into process.env at startup so all services pick them up.
// ============================================================

const API_KEY_NAMES = [
  'GEMINI_API_KEY',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'ELEVENLABS_API_KEY',
  'TAVILY_API_KEY',
  'PEXELS_API_KEY',
] as const;
type ApiKeyName = (typeof API_KEY_NAMES)[number];

function getApiKeysFilePath(): string {
  return path.join(app.getPath('userData'), 'api-keys.json');
}

function readApiKeysFromDisk(): Partial<Record<ApiKeyName, string>> {
  try {
    const raw = fsSync.readFileSync(getApiKeysFilePath(), 'utf-8');
    return JSON.parse(raw) as Partial<Record<ApiKeyName, string>>;
  } catch {
    return {};
  }
}

function writeApiKeysToDisk(keys: Partial<Record<ApiKeyName, string>>): void {
  const filePath = getApiKeysFilePath();
  fsSync.mkdirSync(path.dirname(filePath), { recursive: true });
  fsSync.writeFileSync(filePath, JSON.stringify(keys, null, 2), 'utf-8');
}

/** Load persisted API keys into process.env (only for keys not already set via .env). */
function loadPersistedApiKeys(): void {
  const stored = readApiKeysFromDisk();
  for (const key of API_KEY_NAMES) {
    if (!process.env[key] && stored[key]) {
      process.env[key] = stored[key];
    }
  }
}

/** Returns true if at least one of the required keys is configured. */
function hasCriticalApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY);
}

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
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
        '.m4b': 'audio/mp4',
        '.aac': 'audio/aac',
        '.flac': 'audio/flac',
        '.md': 'text/markdown',
        '.mdx': 'text/markdown',
        '.markdown': 'text/markdown',
        '.txt': 'text/plain',
        '.rst': 'text/plain',
        '.csv': 'text/csv',
        '.json': 'application/json',
        '.yaml': 'text/yaml',
        '.yml': 'text/yaml',
        '.toml': 'text/plain',
        '.xml': 'application/xml',
        '.html': 'text/html',
        '.htm': 'text/html',
        '.env': 'text/plain',
      };
      const contentType = mime[ext] || 'application/octet-stream';

      const headers: Record<string, string> = {
        'Accept-Ranges': 'bytes',
        /** Local files are immutable for a given mtime+size — helps Chromium reuse media cache when seeking. */
        'Cache-Control': 'public, max-age=86400',
        ETag: `"${stat.mtimeMs}-${stat.size}"`,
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
  // ---- API key management ----
  ipcMain.handle('app:getApiKeys', () => {
    const stored = readApiKeysFromDisk();
    // Merge with process.env (env always wins for display — shows user what's active)
    const result: Partial<Record<ApiKeyName, string>> = {};
    for (const key of API_KEY_NAMES) {
      result[key] = process.env[key] || stored[key] || '';
    }
    return result;
  });

  ipcMain.handle('app:setApiKeys', (_event, keys: Partial<Record<ApiKeyName, string>>) => {
    try {
      const existing = readApiKeysFromDisk();
      const merged = { ...existing };
      for (const key of API_KEY_NAMES) {
        if (keys[key] !== undefined) {
          const val = keys[key]!.trim();
          merged[key] = val;
          process.env[key] = val; // hot-patch for current session
        }
      }
      writeApiKeysToDisk(merged);
      return { success: true };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  });


  // Load persisted queue (after app.setPath etc. so userData is correct)
  initAnalysisQueue();
  // Reset any assets stuck in 'processing' from a prior crash/restart — avoids "analysing" with empty queue
  const resetCount = resetProcessingStatus();
  if (resetCount > 0) {
    console.log(`[Analysis] Reset ${resetCount} stuck asset(s) from processing to pending`);
  }
  // Register progress callback for analysis queue (so persisted queue can send progress to renderer)
  setProgressCallback((p) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win && !win.isDestroyed()) {
      win.webContents.send('video:understanding:progress', p);
    }
  });
  // Resume any jobs restored from disk (React editor has no "Resume analysis" control; legacy renderer still can call video:resumeAnalysisQueue).
  startProcessingIfNeeded();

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
      const resolved = normalizeWorkspaceFolderPath(folderPath);
      let root: string;
      try {
        root = await fs.realpath(resolved);
      } catch {
        root = resolved;
      }
      const results: Array<{ name: string; path: string; isDirectory: boolean; size: number; modified: Date }> = [];
      /** Skip heavy or irrelevant subtrees when scanning project folders */
      const SKIP_DIR_NAMES = new Set([
        'node_modules',
        '.git',
        'dist',
        'build',
        '.next',
        'out',
        'coverage',
        '__pycache__',
        '.venv',
        'venv',
        '.cache',
        'target',
      ]);
      const walk = async (dir: string) => {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const ent of entries) {
          const filePath = path.join(dir, ent.name);
          try {
            if (ent.isDirectory()) {
              if (SKIP_DIR_NAMES.has(ent.name)) {
                continue;
              }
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
      await walk(root);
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

  const WORKSPACE_SETTINGS_FILE = 'workspace-settings.json';

  ipcMain.handle('workspace:readSettings', async (_event, workspaceFolder: string | null) => {
    try {
      if (!workspaceFolder || typeof workspaceFolder !== 'string') {
        return null;
      }
      const projectDir = path.join(workspaceFolder, '.sam');
      const filePath = path.join(projectDir, WORKSPACE_SETTINGS_FILE);
      const raw = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(raw) as unknown;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      console.error('Error reading workspace settings:', err);
      return null;
    }
  });

  ipcMain.handle(
    'workspace:writeSettings',
    async (_event, payload: { workspaceFolder: string; data: unknown }) => {
      try {
        const { workspaceFolder, data } = payload;
        if (!workspaceFolder || typeof workspaceFolder !== 'string') {
          return { success: false, error: 'No workspace folder' };
        }
        const projectDir = path.join(workspaceFolder, '.sam');
        await fs.mkdir(projectDir, { recursive: true });
        const filePath = path.join(projectDir, WORKSPACE_SETTINGS_FILE);
        await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
        return { success: true };
      } catch (error) {
        console.error('Error writing workspace settings:', error);
        return { success: false, error: String(error) };
      }
    }
  );

  function isPathInsideWorkspace(workspaceFolder: string, filePath: string): boolean {
    const ws = path.resolve(normalizeWorkspaceFolderPath(workspaceFolder));
    const fp = path.resolve(filePath);
    const rel = path.relative(ws, fp);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  }

  ipcMain.handle('workspace:pickMediaFiles', async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'Add media to workspace',
        properties: ['openFile', 'multiSelections'],
        filters: [
          {
            name: 'Media (video, image, audio)',
            extensions: [
              'mp4',
              'webm',
              'ogg',
              'mov',
              'avi',
              'mkv',
              'jpg',
              'jpeg',
              'png',
              'gif',
              'webp',
              'bmp',
              'avif',
              'svg',
              'mp3',
              'wav',
              'm4a',
              'm4b',
              'aac',
              'flac',
              'opus',
            ],
          },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths;
    } catch (error) {
      console.error('Error in workspace:pickMediaFiles:', error);
      return null;
    }
  });

  ipcMain.handle(
    'workspace:importMediaFiles',
    async (_event, payload: { workspaceFolder: string; sourcePaths: string[] }) => {
      try {
        const { workspaceFolder, sourcePaths } = payload;
        if (!workspaceFolder || typeof workspaceFolder !== 'string') {
          return { success: false, error: 'No workspace folder', imported: [] };
        }
        if (!Array.isArray(sourcePaths) || sourcePaths.length === 0) {
          return { success: false, error: 'No files selected', imported: [] };
        }
        const rootFolder = normalizeWorkspaceFolderPath(workspaceFolder);
        if (!rootFolder) {
          return { success: false, error: 'No workspace folder', imported: [] };
        }
        const dirStat = await fs.stat(rootFolder).catch(() => null);
        if (!dirStat?.isDirectory()) {
          return { success: false, error: 'Workspace folder not found', imported: [] };
        }

        const ws = upsertWorkspace(rootFolder);
        const importsDir = path.join(rootFolder, 'imports');
        await fs.mkdir(importsDir, { recursive: true });

        const win = BrowserWindow.getAllWindows()[0];
        const sendProgress: QueueProgressCallback = (p) => {
          if (win && !win.isDestroyed()) {
            win.webContents.send('video:understanding:progress', p);
          }
        };

        const imported: Array<{ path: string; name: string; size: number; type: AssetMediaType }> = [];
        const seen = new Set<string>();

        for (const srcRaw of sourcePaths) {
          if (!srcRaw || typeof srcRaw !== 'string') continue;
          const src = path.resolve(srcRaw);
          if (seen.has(src)) continue;
          seen.add(src);
          if (!fsSync.existsSync(src)) continue;
          const st = await fs.stat(src);
          if (!st.isFile()) continue;

          const mediaType = classifyMediaType(src);
          if (!mediaType) continue;

          const base = path.basename(src);
          const insideWs = isPathInsideWorkspace(rootFolder, src);

          let destPath: string;
          if (insideWs) {
            destPath = src;
          } else {
            const ext = path.extname(base);
            const stem = path.basename(base, ext);
            let destName = base;
            destPath = path.join(importsDir, destName);
            let n = 2;
            while (fsSync.existsSync(destPath)) {
              destName = `${stem}_${n}${ext}`;
              destPath = path.join(importsDir, destName);
              n++;
            }
            await fs.copyFile(src, destPath);
          }

          const finalStats = await fs.stat(destPath);
          upsertAsset(destPath, mediaType, finalStats.size, ws.id);
          updateWorkspaceAssetCount(ws.id);
          imported.push({
            path: destPath,
            name: path.basename(destPath),
            size: finalStats.size,
            type: mediaType,
          });

          const workspace = getWorkspaceByPath(rootFolder);
          const contextPrompt = workspace?.context_prompt ?? null;
          const kind =
            mediaType === 'video'
              ? 'video'
              : mediaType === 'image'
                ? 'image'
                : mediaType === 'audio'
                  ? 'audio'
                  : 'document';
          enqueueAnalysis(
            { assetPath: destPath, workspaceId: ws.id, contextPrompt, kind },
            sendProgress
          );
        }

        return { success: true, imported };
      } catch (e) {
        console.error('[workspace:importMediaFiles]', e);
        return {
          success: false,
          error: e instanceof Error ? e.message : String(e),
          imported: [],
        };
      }
    }
  );

  ipcMain.handle(
    'project:create',
    async (_event, payload: { name: string; parentDir?: string | null }) => {
      try {
        const { name, parentDir } = payload ?? { name: '' };
        if (!name || typeof name !== 'string') {
          return { success: false as const, error: 'Project name required' };
        }
        const r = await createProject(name, parentDir ?? undefined);
        return { success: true as const, folderPath: r.folderPath, workspace: r.workspace };
      } catch (e) {
        console.error('[project:create]', e);
        return {
          success: false as const,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    }
  );

  ipcMain.handle(
    'project:addAssets',
    async (
      _event,
      payload: { workspaceId: number; workspaceFolder: string; sourcePaths: string[] }
    ) => {
      try {
        const { workspaceId, workspaceFolder, sourcePaths } = payload;
        if (!workspaceId || !workspaceFolder || !Array.isArray(sourcePaths)) {
          return { success: false as const, error: 'Invalid payload', imported: [], errors: [] };
        }
        const { imported, errors } = await addAssetsToProject(workspaceId, workspaceFolder, sourcePaths);
        return { success: true as const, imported, errors };
      } catch (e) {
        console.error('[project:addAssets]', e);
        return {
          success: false as const,
          error: e instanceof Error ? e.message : String(e),
          imported: [],
          errors: [],
        };
      }
    }
  );

  ipcMain.handle(
    'project:indexAll',
    async (_event, payload: { workspaceId: number; workspaceFolder: string }) => {
      try {
        const { workspaceId, workspaceFolder } = payload;
        if (!workspaceId || !workspaceFolder) {
          return { success: false as const, error: 'Invalid payload', enqueued: 0 };
        }
        const ws = getWorkspaceByPath(workspaceFolder);
        const contextPrompt = ws?.context_prompt ?? null;
        const win = BrowserWindow.getAllWindows()[0];
        const sendProgress: QueueProgressCallback = (p) => {
          if (win && !win.isDestroyed()) {
            win.webContents.send('video:understanding:progress', p);
          }
        };
        const { enqueued } = indexProject(workspaceId, workspaceFolder, contextPrompt, sendProgress);
        return { success: true as const, enqueued };
      } catch (e) {
        console.error('[project:indexAll]', e);
        return {
          success: false as const,
          error: e instanceof Error ? e.message : String(e),
          enqueued: 0,
        };
      }
    }
  );

  ipcMain.handle('project:getAssets', (_event, workspaceId: number) => {
    try {
      if (typeof workspaceId !== 'number') return [];
      return getProjectAssets(workspaceId);
    } catch (e) {
      console.error('[project:getAssets]', e);
      return [];
    }
  });

  ipcMain.handle(
    'project:removeAsset',
    async (
      _event,
      payload: { workspaceId: number; workspaceFolder: string; assetPath: string }
    ) => {
      try {
        const { workspaceId, workspaceFolder, assetPath } = payload ?? {};
        if (!workspaceId || !workspaceFolder || !assetPath) {
          return { success: false as const, error: 'Invalid payload' };
        }
        return await removeAssetFromProject(workspaceId, workspaceFolder, assetPath);
      } catch (e) {
        console.error('[project:removeAsset]', e);
        return {
          success: false as const,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    }
  );

  ipcMain.handle(
    'assets:updateDisplayName',
    (_event, payload: { assetId: number; displayName: string | null }) => {
      try {
        updateAssetDisplayName(payload.assetId, payload.displayName ?? null);
        return { success: true };
      } catch (e) {
        console.error('[assets:updateDisplayName]', e);
        return { success: false, error: e instanceof Error ? e.message : String(e) };
      }
    }
  );

  // Video Editor IPC handlers — Remotion export cancel (see editor:render / editor:cancelRender)
  let currentRenderCancel: (() => void) | null = null;

  // ffmpeg-static path can be wrong when main process is bundled (__dirname → .vite/build)
  const ffmpegPath =
    ffmpegStaticPath &&
    typeof ffmpegStaticPath === 'string' &&
    fsSync.existsSync(ffmpegStaticPath)
      ? ffmpegStaticPath
      : 'ffmpeg'; // fallback to system PATH
  ffmpeg.setFfmpegPath(ffmpegPath);

  const ffprobePath =
    ffprobeStatic &&
    typeof ffprobeStatic.path === 'string' &&
    fsSync.existsSync(ffprobeStatic.path)
      ? ffprobeStatic.path
      : 'ffprobe';
  ffmpeg.setFfprobePath(ffprobePath);

  ipcMain.handle(
    'audio:getWaveformPeaks',
    async (
      _e,
      payload: {
        filePath: string;
        trimStartSec: number;
        trimEndSecExclusive: number;
        timelineDurationSec: number;
        barCount: number;
      }
    ) => {
      try {
        return await getWaveformPeaksCached(ffmpegPath, payload);
      } catch (err) {
        console.warn('[audio:getWaveformPeaks] falling back to flat peaks:', err);
        const n = Math.max(0, Math.floor(Number(payload.barCount)));
        return n > 0 ? Array(n).fill(0) : [];
      }
    }
  );

  ipcMain.handle('audio:detectSilence', async (_e, payload: {
    filePath: string;
    noiseThresholdDb?: number;
    minSilenceDuration?: number;
    clipStart?: number;
    clipEnd?: number;
  }) => {
    return detectSilenceRegions(ffmpegPath, payload);
  });

  // ---------------------------------------------------------------------------
  // Local Whisper model management IPC
  // ---------------------------------------------------------------------------

  ipcMain.handle('whisper:getModelStatus', (_e, modelName?: string) => {
    return getWhisperModelStatus(modelName ?? DEFAULT_MODEL_NAME);
  });

  ipcMain.handle('whisper:downloadModel', async (event, modelName?: string) => {
    const name = modelName ?? DEFAULT_MODEL_NAME;
    return downloadWhisperModel(name, (downloaded, total) => {
      event.sender.send('whisper:downloadProgress', { modelName: name, downloaded, total });
    });
  });

  /**
   * Transcribe a clip from a video/audio file using local Whisper.
   * Extracts the requested time range as 16 kHz mono WAV via ffmpeg,
   * runs whisper.cpp (Metal on Apple Silicon, CPU fallback), then
   * returns an array of timed segments ready to be placed on the timeline.
   *
   * @param payload.videoPath  Absolute path to the source video/audio.
   * @param payload.clipStart  Start of the portion to transcribe (seconds, default 0).
   * @param payload.clipEnd    End of the portion to transcribe (seconds, default = full file).
   * @param payload.modelName  GGML model name (default: ggml-base.en).
   */
  ipcMain.handle(
    'whisper:transcribeVideo',
    async (
      _e,
      payload: {
        videoPath: string;
        clipStart?: number;
        clipEnd?: number;
        modelName?: string;
      }
    ) => {
      const { videoPath, clipStart = 0, clipEnd, modelName } = payload;
      return transcribeMediaFileRange(videoPath, clipStart, clipEnd, modelName);
    }
  );

  /**
   * Full-file STT for an asset in the library: Whisper → transcript rows in DB + FTS update.
   * Progress: `whisper:assetTranscribeProgress` { phase, message? }.
   */
  ipcMain.handle(
    'whisper:transcribeAndSaveToAsset',
    async (
      event,
      payload: {
        filePath: string;
        assetId?: number;
        modelName?: string;
      }
    ) => {
      try {
        const asset =
          payload.assetId != null ? getAssetById(payload.assetId) : getAssetByPath(payload.filePath);
        if (!asset) {
          return {
            ok: false as const,
            error:
              'This file is not in the project library. Use “Add assets” or index the project, then try again.',
          };
        }
        if (asset.type !== 'video' && asset.type !== 'audio') {
          return { ok: false as const, error: 'Transcription is only available for video and audio files.' };
        }

        const mediaPath = asset.path;
        event.sender.send('whisper:assetTranscribeProgress', { phase: 'preparing', message: 'Preparing audio…' });

        let clipEnd: number | undefined;
        const dur = await getMediaDurationSec(mediaPath);
        if (dur != null && dur > 0) clipEnd = dur;

        const modelLabel = payload.modelName ?? DEFAULT_MODEL_NAME;
        event.sender.send('whisper:assetTranscribeProgress', { phase: 'model', message: 'Checking Whisper model…' });
        event.sender.send('whisper:assetTranscribeProgress', { phase: 'transcribing', message: 'Running speech recognition…' });
        const segments = await transcribeMediaFileRange(mediaPath, 0, clipEnd, payload.modelName, (downloaded, total) => {
          event.sender.send('whisper:downloadProgress', { modelName: modelLabel, downloaded, total });
        });

        event.sender.send('whisper:assetTranscribeProgress', { phase: 'saving', message: 'Saving transcript…' });
        deleteTranscriptsForAsset(asset.id);
        if (segments.length > 0) {
          addTranscriptSegments(
            asset.id,
            segments.map((s) => ({ text: s.text, start_time: s.start, end_time: s.end })),
            'local_whisper'
          );
        }
        updateFTSIndex(asset.id);

        event.sender.send('whisper:assetTranscribeProgress', { phase: 'done' });
        return { ok: true as const, segmentCount: segments.length };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[whisper:transcribeAndSaveToAsset]', err);
        event.sender.send('whisper:assetTranscribeProgress', { phase: 'error', message: msg });
        return { ok: false as const, error: msg };
      }
    }
  );

  ipcMain.handle('editor:parsePrompt', async (_event, prompt: string) => {
    try {
      return await parsePromptToJson(prompt);
    } catch (error) {
      console.error('Error parsing prompt with Gemini:', error);
      throw error;
    }
  });

  function buildScenePrompt(scene: StudioScene, state: StudioState): string {
    const refLabels = scene.refIds
      .map((id) => state.refs.find((r) => r.id === id)?.label)
      .filter(Boolean);
    const refLine = refLabels.length ? `Honor these reference subjects: ${refLabels.join(', ')}.` : '';
    return [
      state.brief.visualStyle,
      state.brief.styleNotes,
      scene.imagePrompt || scene.description,
      scene.cameraMotion ? `Camera movement: ${scene.cameraMotion}` : '',
      refLine,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  function mimeFromPath(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.png') return 'image/png';
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
    if (ext === '.webp') return 'image/webp';
    return 'image/png';
  }

  function replaceScene(scenes: StudioScene[], next: StudioScene): StudioScene[] {
    return scenes.map((s) => (s.id === next.id ? next : s));
  }

  ipcMain.handle(
    'studio:saveReference',
    async (
      _event,
      payload: { workspaceFolder: string; sourcePath: string }
    ): Promise<{ path: string; type: 'image' | 'video' }> => {
      const { workspaceFolder, sourcePath } = payload;
      if (!workspaceFolder || !sourcePath) throw new Error('workspaceFolder and sourcePath required');
      const refDir = path.join(workspaceFolder, '.studio', 'refs');
      await fs.mkdir(refDir, { recursive: true });
      const ext = path.extname(sourcePath) || '.png';
      const base = path.basename(sourcePath, ext).replace(/[^a-zA-Z0-9._-]/g, '_') || 'ref';
      const dest = path.join(refDir, `${base}-${Date.now()}${ext}`);
      await fs.copyFile(sourcePath, dest);
      const isVideo = /\.(mp4|webm|mov|mkv|m4v|avi)$/i.test(dest);
      return { path: dest, type: isVideo ? 'video' : 'image' };
    }
  );

  ipcMain.handle(
    'studio:generateSceneImage',
    async (
      event,
      payload: { workspaceFolder: string; sceneId: string; studioState: StudioState }
    ): Promise<{ scene: StudioScene }> => {
      const { workspaceFolder, sceneId, studioState: state } = payload;
      const scene = state.scenes.find((s) => s.id === sceneId);
      if (!scene) throw new Error('Scene not found');
      const styleRef = [state.brief.styleNotes, state.brief.visualStyle].filter(Boolean).join('\n');
      const prompt = buildScenePrompt(scene, state);
      const img = await generateImageFromPrompt(prompt, styleRef);
      const dir = path.join(workspaceFolder, '.studio', 'scenes');
      await fs.mkdir(dir, { recursive: true });
      const fileName = `scene-${sceneId}-${Date.now()}${extForMime(img.mimeType)}`;
      const outPath = path.join(dir, fileName);
      await fs.writeFile(outPath, Buffer.from(img.base64, 'base64'));
      const variation: { savedPath: string; previewUrl: string } = {
        savedPath: outPath,
        previewUrl: '',
      };
      const updated: StudioScene = {
        ...scene,
        variations: [variation],
        activeVariationIndex: 0,
        status: 'done',
        errorMessage: undefined,
      };
      const nextScenes = replaceScene(state.scenes, updated);
      event.sender.send('studio:studioContextUpdate', { scenes: nextScenes });
      return { scene: updated };
    }
  );

  ipcMain.handle(
    'studio:generateImageBatch',
    async (
      event,
      payload: { workspaceFolder: string; sceneId: string; count: number; studioState: StudioState }
    ): Promise<{ scene: StudioScene }> => {
      const { workspaceFolder, sceneId, studioState: state, count } = payload;
      const scene = state.scenes.find((s) => s.id === sceneId);
      if (!scene) throw new Error('Scene not found');
      const styleRef = [state.brief.styleNotes, state.brief.visualStyle].filter(Boolean).join('\n');
      const basePrompt = buildScenePrompt(scene, state);
      const n = Math.min(4, Math.max(1, count || 4));
      const dir = path.join(workspaceFolder, '.studio', 'scenes');
      await fs.mkdir(dir, { recursive: true });
      const variations: { savedPath: string; previewUrl: string }[] = [];
      for (let i = 0; i < n; i++) {
        const img = await generateImageFromPrompt(`${basePrompt}\n\n(Variation ${i + 1} of ${n}.)`, styleRef);
        const fileName = `scene-${sceneId}-v${i}-${Date.now()}${extForMime(img.mimeType)}`;
        const outPath = path.join(dir, fileName);
        await fs.writeFile(outPath, Buffer.from(img.base64, 'base64'));
        variations.push({ savedPath: outPath, previewUrl: '' });
      }
      const updated: StudioScene = {
        ...scene,
        variations,
        activeVariationIndex: 0,
        status: 'done',
        errorMessage: undefined,
      };
      const nextScenes = replaceScene(state.scenes, updated);
      event.sender.send('studio:studioContextUpdate', { scenes: nextScenes });
      return { scene: updated };
    }
  );

  ipcMain.handle(
    'studio:refineSceneImage',
    async (
      event,
      payload: {
        workspaceFolder: string;
        sceneId: string;
        imagePath: string;
        maskBase64: string;
        maskMime: string;
        instruction: string;
        studioState: StudioState;
      }
    ): Promise<{ scene: StudioScene }> => {
      const { imagePath, maskBase64, maskMime, instruction, studioState: state, sceneId } = payload;
      const scene = state.scenes.find((s) => s.id === sceneId);
      if (!scene) throw new Error('Scene not found');
      const buf = await fs.readFile(imagePath);
      const sourceBase64 = buf.toString('base64');
      const sourceMime = mimeFromPath(imagePath);
      const img = await refineStudioImage({
        sourceBase64,
        sourceMime,
        maskBase64,
        maskMime,
        instruction,
      });
      const dir = path.join(payload.workspaceFolder, '.studio', 'scenes');
      await fs.mkdir(dir, { recursive: true });
      const fileName = `scene-${sceneId}-refine-${Date.now()}${extForMime(img.mimeType)}`;
      const outPath = path.join(dir, fileName);
      await fs.writeFile(outPath, Buffer.from(img.base64, 'base64'));
      const variation = { savedPath: outPath, previewUrl: '' };
      const updated: StudioScene = {
        ...scene,
        variations: [...scene.variations, variation],
        activeVariationIndex: scene.variations.length,
        status: 'done',
        errorMessage: undefined,
      };
      const nextScenes = replaceScene(state.scenes, updated);
      event.sender.send('studio:studioContextUpdate', { scenes: nextScenes });
      return { scene: updated };
    }
  );

  ipcMain.handle(
    'studio:generateStudioVoiceover',
    async (
      event,
      payload: {
        workspaceFolder: string;
        scriptText: string;
        provider: 'gemini' | 'elevenlabs';
      }
    ): Promise<{ voiceover: StudioVoiceover }> => {
      const res = await generateTts(payload.scriptText, payload.workspaceFolder, {
        provider: payload.provider,
      });
      const voiceover: StudioVoiceover = {
        scriptText: payload.scriptText,
        provider: payload.provider,
        voiceId: '',
        voiceName: '',
        savedPath: res.path,
        durationSeconds: res.durationSeconds,
        status: 'done',
      };
      event.sender.send('studio:studioContextUpdate', { voiceover });
      return { voiceover };
    }
  );

  // Multi-provider agent IPC (OpenCode / Codex / Claude Code)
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
        agentMode?: 'explore' | 'edit' | 'studio';
        studioContext?: unknown;
        agentContext?: AgentMainContext;
      }
    ) => {
      const send = (channel: string, data: unknown) => {
        event.sender.send(channel, data);
      };
      const ctx = params.agentContext ?? defaultAgentMainContext();
      const kind = normalizeProviderKind(ctx.providerKind);
      const provider = getProvider(kind);
      try {
        await provider.runAgent({
          send,
          prompt: params.prompt,
          sessionId: params.sessionId,
          workspaceFolder: params.workspaceFolder,
          agentMode: params.agentMode,
          studioContext: params.studioContext,
          modelId: ctx.defaultModelId || undefined,
          ctx,
        });
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          const msg = err instanceof Error ? err.message : String(err);
          if (
            msg.includes('binary not found') ||
            msg.includes('ENOENT') ||
            msg.includes('not found') ||
            msg.includes('OpenCode binary') ||
            msg.includes('Codex CLI')
          ) {
            const label =
              kind === 'opencode' ? 'OpenCode' : kind === 'codex' ? 'Codex' : 'Claude Code';
            dialog.showErrorBox(
              `${label} not available`,
              `${label} is required for the AI assistant.\n\nInstall the CLI and ensure it is on your PATH, then restart SAM.`
            );
          }
          send('agent:stream:error', { error: msg });
        }
      }
    }
  );

  ipcMain.handle('agent:getModels', async (_e, ctx: AgentMainContext | undefined) => {
    const c = ctx ?? defaultAgentMainContext();
    try {
      return await getProvider(normalizeProviderKind(c.providerKind)).getAvailableModels(c);
    } catch (err) {
      console.error('[Agent] getModels failed:', err);
      return [];
    }
  });

  ipcMain.handle('agent:getCurrentModel', async (_e, ctx: AgentMainContext | undefined) => {
    const c = ctx ?? defaultAgentMainContext();
    try {
      return await getProvider(normalizeProviderKind(c.providerKind)).getCurrentModel(c);
    } catch (err) {
      console.error('[Agent] getCurrentModel failed:', err);
      return '';
    }
  });

  ipcMain.handle('agent:setModel', async (_event, payload: { modelId: string; agentContext?: AgentMainContext }) => {
    const c = payload.agentContext ?? defaultAgentMainContext();
    try {
      await getProvider(normalizeProviderKind(c.providerKind)).setModel(payload.modelId, c);
      stopOpenCodeServer();
      return { success: true };
    } catch (err) {
      console.error('[Agent] setModel failed:', err);
      return { success: false, error: String(err) };
    }
  });

  ipcMain.handle(
    'agent:fetch_history',
    async (_event, payload: { workspaceFolder: string | null; agentContext?: AgentMainContext }) => {
      const c = payload.agentContext ?? defaultAgentMainContext();
      try {
        return await getProvider(normalizeProviderKind(c.providerKind)).fetchSessionHistory(
          payload.workspaceFolder,
          c
        );
      } catch (err) {
        console.error('[Agent] fetchSessionHistory failed:', err);
        throw err;
      }
    }
  );

  ipcMain.handle(
    'agent:list_sessions',
    async (_event, payload: { workspaceFolder: string | null; agentContext?: AgentMainContext }) => {
      const c = payload.agentContext ?? defaultAgentMainContext();
      try {
        return await getProvider(normalizeProviderKind(c.providerKind)).listWorkspaceSessions(
          payload.workspaceFolder,
          c
        );
      } catch (err) {
        console.error('[Agent] list_sessions failed:', err);
        return [];
      }
    }
  );

  ipcMain.handle(
    'agent:load_session',
    async (
      _event,
      payload: {
        sessionId: string;
        workspaceFolder: string | null;
        agentContext?: AgentMainContext;
      }
    ) => {
      const c = payload.agentContext ?? defaultAgentMainContext();
      try {
        return await getProvider(normalizeProviderKind(c.providerKind)).loadSession(
          payload.sessionId,
          payload.workspaceFolder,
          c
        );
      } catch (err) {
        console.error('[Agent] load_session failed:', err);
        throw err;
      }
    }
  );

  ipcMain.handle('agent:cancel', async (_e, ctx: AgentMainContext | undefined) => {
    const c = ctx ?? defaultAgentMainContext();
    await getProvider(normalizeProviderKind(c.providerKind)).cancelAgent();
  });

  ipcMain.handle('agent:new_session', (_event, payload: { sessionId: string; agentContext?: AgentMainContext }) => {
    const c = payload.agentContext ?? defaultAgentMainContext();
    getProvider(normalizeProviderKind(c.providerKind)).newSession(payload.sessionId);
  });

  ipcMain.handle('agent:get_current_session', (_e, ctx: AgentMainContext | undefined) => {
    const c = ctx ?? defaultAgentMainContext();
    return getProvider(normalizeProviderKind(c.providerKind)).getCurrentSessionId();
  });

  ipcMain.handle(
    'agent:permission_response',
    async (
      _event,
      params: {
        sessionId: string;
        permissionId: string;
        response: 'once' | 'always' | 'reject';
        agentContext?: AgentMainContext;
      }
    ) => {
      const c = params.agentContext ?? defaultAgentMainContext();
      await getProvider(normalizeProviderKind(c.providerKind)).respondToPermission(
        params.sessionId,
        params.permissionId,
        params.response
      );
    }
  );

  ipcMain.handle('agent:provider_status', async (_e, ctx: AgentMainContext | undefined) => {
    const c = ctx ?? defaultAgentMainContext();
    return checkProviderStatus(normalizeProviderKind(c.providerKind), c);
  });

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

  ipcMain.handle('video:getDuration', async (_event, videoPath: string) => {
    return new Promise<number | null>((resolve) => {
      const proc = spawn(ffprobePath, [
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
    'video:extractSubtitles',
    async (_event, videoPath: string): Promise<Array<{ text: string; start: number; end: number }>> => {
      if (!videoPath || typeof videoPath !== 'string') return [];
      const tmpDir = os.tmpdir();
      const tmpSrt = path.join(tmpDir, `sam-subtitles-${Date.now()}.srt`);
      try {
        const hasSubs = await new Promise<boolean>((resolve) => {
          const proc = spawn(ffprobePath, [
            '-v', 'error',
            '-select_streams', 's',
            '-show_entries', 'stream=index',
            '-of', 'csv=p=0',
            videoPath,
          ]);
          let out = '';
          proc.stdout?.on('data', (d) => { out += d.toString(); });
          proc.on('close', (code) => resolve(code === 0 && out.trim().length > 0));
          proc.on('error', () => resolve(false));
        });
        if (!hasSubs) return [];

        await new Promise<void>((resolve, reject) => {
          const cmd = spawn('ffmpeg', [
            '-i', videoPath,
            '-map', '0:s:0',
            '-f', 'srt',
            '-y',
            tmpSrt,
          ]);
          cmd.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}`))));
          cmd.on('error', reject);
        });

        const content = await fs.readFile(tmpSrt, 'utf-8');
        await fs.unlink(tmpSrt).catch(() => undefined);

        const entries: Array<{ text: string; start: number; end: number }> = [];
        const blocks = content.split(/\n\n+/);
        for (const block of blocks) {
          const lines = block.trim().split('\n');
          if (lines.length < 2) continue;
          const match = lines[1].match(/^(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/);
          if (!match) continue;
          const start = parseInt(match[1], 10) * 3600 + parseInt(match[2], 10) * 60 + parseInt(match[3], 10) + parseInt(match[4], 10) / 1000;
          const end = parseInt(match[5], 10) * 3600 + parseInt(match[6], 10) * 60 + parseInt(match[7], 10) + parseInt(match[8], 10) / 1000;
          const text = lines.slice(2).join('\n').trim();
          if (text) entries.push({ text, start, end });
        }
        return entries;
      } catch (err) {
        console.warn('[Video] extractSubtitles failed:', videoPath, err);
        await fs.unlink(tmpSrt).catch(() => undefined);
        return [];
      }
    }
  );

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
      const sendProgress: QueueProgressCallback = (p) => {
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

  ipcMain.handle('video:removeFromQueue', (_event, assetPath: string) => {
    return removeFromAnalysisQueue(assetPath);
  });

  ipcMain.handle('video:resumeAnalysisQueue', () => {
    startProcessingIfNeeded();
  });

  ipcMain.handle('video:clearQueue', () => {
    return clearAnalysisQueue();
  });

  ipcMain.handle(
    'video:deleteSegment',
    (
      _event,
      payload: { assetPath: string; segmentIndex: number }
    ): { ok: true } | { ok: false; error: string } => {
      const { assetPath, segmentIndex } = payload ?? {};
      if (!assetPath || typeof assetPath !== 'string') {
        return { ok: false, error: 'assetPath is required' };
      }
      if (typeof segmentIndex !== 'number' || segmentIndex < 0 || !Number.isFinite(segmentIndex)) {
        return { ok: false, error: 'segmentIndex is required' };
      }
      const asset = getAssetByPath(assetPath);
      if (!asset) {
        return { ok: false, error: 'Asset not found' };
      }
      return deleteVideoSegmentForAsset(asset.id, Math.floor(segmentIndex));
    }
  );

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

  ipcMain.handle('editor:showItemInFolder', async (_event, filePath: string) => {
    try {
      if (filePath && fsSync.existsSync(filePath)) {
        shell.showItemInFolder(filePath);
      }
    } catch (error) {
      console.error('Error in editor:showItemInFolder:', error);
    }
  });

  ipcMain.handle('editor:selectAudioFile', async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'Add Audio File',
        properties: ['openFile'],
        filters: [
          { name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'm4b', 'aac', 'ogg', 'flac', 'opus'] },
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

  ipcMain.handle('editor:selectImageFile', async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'Add Image to Timeline',
        properties: ['openFile'],
        filters: [
          { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (!result.canceled && result.filePaths.length > 0) {
        return result.filePaths[0];
      }
      return null;
    } catch (error) {
      console.error('Error in editor:selectImageFile:', error);
      return null;
    }
  });

  ipcMain.handle(
    'editor:importProjectFont',
    async (_event, workspaceFolder: string | null): Promise<{ entry: ProjectFontEntry } | null> => {
      try {
        if (!workspaceFolder || typeof workspaceFolder !== 'string') {
          return null;
        }
        const result = await dialog.showOpenDialog({
          title: 'Import font',
          properties: ['openFile'],
          filters: [
            { name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] },
            { name: 'All Files', extensions: ['*'] },
          ],
        });
        if (result.canceled || !result.filePaths[0]) return null;
        const sourcePath = result.filePaths[0];
        const ws = normalizeWorkspaceFolderPath(workspaceFolder);
        const fontsDir = path.join(ws, '.sam', 'fonts');
        await fs.mkdir(fontsDir, { recursive: true });
        const ext = path.extname(sourcePath) || '.ttf';
        const id = `font_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
        const baseLabel = path.basename(sourcePath, ext).replace(/[^\w.-]+/g, '_') || 'font';
        const destName = `${baseLabel}-${id.slice(-6)}${ext}`;
        const destAbs = path.join(fontsDir, destName);
        await fs.copyFile(sourcePath, destAbs);
        const relativePath = path.relative(ws, destAbs).replace(/\\/g, '/');
        const fontFamilyName = `SamFont_${id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
        const entry: ProjectFontEntry = {
          id,
          label: path.basename(sourcePath, ext),
          fontFamilyName,
          relativePath,
        };
        return { entry };
      } catch (error) {
        console.error('Error in editor:importProjectFont:', error);
        return null;
      }
    }
  );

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
      const tmpPath = path.join(projectDir, `project.json.${process.pid}.${Date.now()}.tmp`);
      await fs.writeFile(tmpPath, json, 'utf-8');
      await fs.rename(tmpPath, projectPath);
      return { success: true };
    } catch (error) {
      console.error('Error saving project:', error);
      return { success: false, error: String(error) };
    }
  });

  /** Merge `videoAssets` into existing project.json without touching timeline (spec) or other fields. */
  ipcMain.handle(
    'editor:saveProjectAssets',
    async (_event, workspaceFolder: string | null, videoAssets: unknown) => {
      try {
        if (!workspaceFolder || typeof workspaceFolder !== 'string') {
          return { success: false as const, error: 'No workspace folder' };
        }
        const projectDir = path.join(workspaceFolder, '.sam');
        await fs.mkdir(projectDir, { recursive: true });
        const projectPath = path.join(projectDir, 'project.json');
        let existing: Record<string, unknown> = {};
        try {
          const data = await fs.readFile(projectPath, 'utf-8');
          existing = JSON.parse(data) as Record<string, unknown>;
        } catch {
          existing = { version: 1 };
        }
        existing.videoAssets = videoAssets;
        existing.savedAt = new Date().toISOString();
        if (typeof existing.version !== 'number') {
          existing.version = 1;
        }
        const json = JSON.stringify(existing, null, 2);
        const tmpPath = path.join(projectDir, `project.json.${process.pid}.${Date.now()}.tmp`);
        await fs.writeFile(tmpPath, json, 'utf-8');
        await fs.rename(tmpPath, projectPath);
        return { success: true as const };
      } catch (error) {
        console.error('Error saving project assets:', error);
        return { success: false as const, error: String(error) };
      }
    }
  );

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

  let cachedRemotionBundlePath: string | null = null;

  function isRemotionUserCancelled(err: unknown): boolean {
    if (!(err instanceof Error)) return false;
    return (
      err.message.includes('renderMedia() got cancelled') ||
      err.message.includes('renderFrames() got cancelled')
    );
  }

  function resolveRemotionEntryPoint(): string {
    const rel = path.join('src', 'remotion', 'index.tsx');
    const candidates = [
      path.join(process.cwd(), rel),
      path.resolve(__dirname, '../../', rel),
      path.join(app.getAppPath(), rel),
    ];
    for (const c of candidates) {
      if (fsSync.existsSync(c)) return c;
    }
    throw new Error(`Cannot find Remotion entry (${rel}).`);
  }

  async function getOrCreateRemotionBundle(onBundleProgress?: (progress: number) => void): Promise<string> {
    if (cachedRemotionBundlePath) return cachedRemotionBundlePath;
    const entryPoint = resolveRemotionEntryPoint();
    const out = await bundle({
      entryPoint,
      onProgress: (p) => onBundleProgress?.(p),
    });
    cachedRemotionBundlePath = out;
    return out;
  }

  /** Paths referenced by the spec (and resolved fonts) — allowed by the local media HTTP server. */
  function collectExportMediaPaths(spec: EditSpec, workspaceFolder?: string): Set<string> {
    const set = new Set<string>();
    const add = (p: string | undefined) => {
      if (!p || typeof p !== 'string') return;
      if (!path.isAbsolute(p)) return;
      set.add(path.normalize(p));
    };
    for (const c of spec.clips ?? []) add(c.videoPath);
    for (const a of spec.audioClips ?? []) add(a.audioPath);
    if (workspaceFolder?.trim()) {
      const ws = path.normalize(workspaceFolder);
      for (const f of spec.projectFonts ?? []) {
        const full = path.join(ws, f.relativePath.replace(/\//g, path.sep));
        add(full);
      }
    }
    return set;
  }

  function exportMediaMimeFromExt(ext: string): string {
    const e = ext.toLowerCase();
    if (e === '.mp4') return 'video/mp4';
    if (e === '.mov' || e === '.qt') return 'video/quicktime';
    if (e === '.webm') return 'video/webm';
    if (e === '.mp3') return 'audio/mpeg';
    if (e === '.wav') return 'audio/wav';
    if (e === '.m4a') return 'audio/mp4';
    if (e === '.aac') return 'audio/aac';
    if (e === '.png') return 'image/png';
    if (e === '.jpg' || e === '.jpeg') return 'image/jpeg';
    if (e === '.webp') return 'image/webp';
    if (e === '.woff2') return 'font/woff2';
    if (e === '.woff') return 'font/woff';
    if (e === '.otf') return 'font/otf';
    if (e === '.ttf') return 'font/ttf';
    return 'application/octet-stream';
  }

  /**
   * Serves absolute file paths over HTTP so headless Chromium can load them from the Remotion bundle
   * origin (http://localhost). file:// media is blocked / ERR_UNKNOWN_URL_SCHEME from http pages.
   */
  async function startLocalMediaHttpServer(
    explicitPaths: Set<string>,
    workspaceFolder?: string
  ): Promise<{ baseUrl: string; close: () => Promise<void> }> {
    const isAllowed = (filePath: string): boolean => {
      const n = path.normalize(filePath);
      if (explicitPaths.has(n)) return true;
      if (workspaceFolder?.trim()) {
        const w = path.normalize(workspaceFolder);
        if (n === w || n.startsWith(w + path.sep)) return true;
      }
      return false;
    };

    const server = http.createServer((req, res) => {
      void (async () => {
        try {
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405);
            res.end();
            return;
          }
          const u = new URL(req.url ?? '/', 'http://127.0.0.1');
          if (u.pathname !== '/media') {
            res.writeHead(404);
            res.end();
            return;
          }
          const raw = u.searchParams.get('path');
          if (!raw) {
            res.writeHead(400);
            res.end();
            return;
          }
          let filePath: string;
          try {
            filePath = decodeURIComponent(raw);
          } catch {
            res.writeHead(400);
            res.end();
            return;
          }
          const normalized = path.normalize(filePath);
          if (!isAllowed(normalized)) {
            res.writeHead(403);
            res.end();
            return;
          }
          const st = await fs.stat(normalized);
          if (!st.isFile()) {
            res.writeHead(404);
            res.end();
            return;
          }
          const size = st.size;
          const mime = exportMediaMimeFromExt(path.extname(normalized));
          const range = req.headers.range;
          if (range) {
            const m = /^bytes=(\d*)-(\d*)$/.exec(range);
            if (!m) {
              res.writeHead(416);
              res.end();
              return;
            }
            let start = m[1] ? parseInt(m[1], 10) : 0;
            let end = m[2] ? parseInt(m[2], 10) : size - 1;
            if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
              res.writeHead(416);
              res.end();
              return;
            }
            end = Math.min(end, size - 1);
            const chunkSize = end - start + 1;
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${size}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(chunkSize),
              'Content-Type': mime,
              'Cross-Origin-Resource-Policy': 'cross-origin',
            });
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            createReadStream(normalized, { start, end }).pipe(res);
          } else {
            res.writeHead(200, {
              'Content-Length': String(size),
              'Content-Type': mime,
              'Accept-Ranges': 'bytes',
              'Cross-Origin-Resource-Policy': 'cross-origin',
            });
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            createReadStream(normalized).pipe(res);
          }
        } catch (e) {
          console.error('[editor:render media-http]', e);
          if (!res.headersSent) {
            res.writeHead(500);
          }
          res.end();
        }
      })();
    });

    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr && addr !== null && 'port' in addr ? addr.port : 0;
        resolve({
          baseUrl: `http://127.0.0.1:${port}`,
          close: () =>
            new Promise<void>((resClose, rej) => {
              server.close((err) => (err ? rej(err) : resClose()));
            }),
        });
      });
    });
  }

  ipcMain.handle(
    'editor:render',
    async (
      event: Electron.IpcMainInvokeEvent,
      spec: {
        clips?: Array<{ videoPath: string; start: number; end: number; trackId?: string; timelineStart?: number; mediaType?: string }>;
        tracks?: Array<{ id: string; type?: string }>;
        captions?: Array<{ text: string; start: number; end: number; position?: string; align?: string; fontSize?: number }>;
        overlays?: Array<{ text: string; start: number; end: number; type?: string; position?: string; align?: string; fontSize?: number }>;
        textClips?: Array<{
          text: string;
          start: number;
          end: number;
          mode?: string;
          words?: Array<{ text: string; start: number; end: number }>;
          position?: string;
          align?: string;
          fontSize?: number;
        }>;
        audioClips?: Array<{ audioPath: string; start: number; end: number; trimBefore?: number; trimAfter?: number; trackId?: string }>;
      },
      outputPath: string,
      options?: { width?: number; height?: number; workspaceFolder?: string; exportAudioGain?: number }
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
          status: 'processing',
          progress: 0,
          message: 'Preparing export…',
        });

        const hasRenderableContent =
          (spec.clips?.length ?? 0) > 0 ||
          (spec.audioClips?.length ?? 0) > 0 ||
          (spec.textClips?.length ?? 0) > 0 ||
          (spec.captions?.length ?? 0) > 0 ||
          (spec.overlays?.length ?? 0) > 0;
        if (!hasRenderableContent) {
          throw new Error('No content to render');
        }

        const workspaceFolder =
          options && typeof options.workspaceFolder === 'string' ? options.workspaceFolder : undefined;
        const normalized = normalizeSpec(spec as EditSpec);
        const width = options?.width ?? 1920;
        const height = options?.height ?? 1080;
        const durationInFrames = Math.max(1, getEditSpecDurationFrames(normalized));
        const exportAudioGainRaw = options?.exportAudioGain;
        const exportAudioGain =
          typeof exportAudioGainRaw === 'number' &&
          Number.isFinite(exportAudioGainRaw) &&
          exportAudioGainRaw >= 0
            ? Math.min(8, exportAudioGainRaw)
            : 1;

        sendProgress({
          status: 'processing',
          progress: 2,
          message: 'Bundling composition (first run may take a minute)…',
        });
        const serveUrl = await getOrCreateRemotionBundle((p) => {
          sendProgress({
            status: 'processing',
            progress: Math.min(10, Math.round(p * 10)),
            message: 'Bundling composition…',
          });
        });

        const explicitPaths = collectExportMediaPaths(normalized, workspaceFolder);
        const mediaServer = await startLocalMediaHttpServer(explicitPaths, workspaceFolder);
        try {
          const inputProps = {
            spec: normalized,
            workspaceFolder: workspaceFolder ?? null,
            durationInFrames,
            renderWidth: width,
            renderHeight: height,
            mediaBaseUrl: mediaServer.baseUrl,
            exportAudioGain,
          };

          const { cancelSignal, cancel } = makeCancelSignal();
          currentRenderCancel = () => {
            try {
              cancel();
            } catch {
              // ignore
            }
          };

          sendProgress({
            status: 'remotion_rendering',
            progress: 12,
            message: 'Starting video render…',
          });

          const composition = await selectComposition({
            serveUrl,
            id: 'main',
            inputProps,
          });

          await renderMedia({
            serveUrl,
            composition,
            codec: 'h264',
            outputLocation: outputPath,
            inputProps,
            chromiumOptions: {
              disableWebSecurity: true,
            },
            cancelSignal,
            onProgress: ({ progress }) => {
              const pct = Math.min(99, 12 + Math.round(progress * 87));
              sendProgress({
                status: 'remotion_rendering',
                progress: pct,
                message: `Rendering ${Math.round(progress * 100)}%`,
              });
            },
          });

          currentRenderCancel = null;
          sendProgress({
            status: 'completed',
            progress: 100,
            outputPath,
            message: 'Done',
          });
        } finally {
          await mediaServer.close().catch(() => undefined);
        }
      } catch (error) {
        currentRenderCancel = null;
        if (isRemotionUserCancelled(error)) {
          sendProgress({
            status: 'cancelled',
            progress: 0,
            message: 'Export cancelled',
          });
          throw error;
        }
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
    if (currentRenderCancel) {
      try {
        currentRenderCancel();
      } catch {
        // ignore
      }
      currentRenderCancel = null;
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
          label: 'Asset grid',
          accelerator: 'CmdOrCtrl+1',
          click: async () => {
            if (mainWindow) {
              mainWindow.webContents.send('menu:setViewMode', 'grid');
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
    const iconImage = getAppIconNativeImage();
    setDockIconIfNeeded();

    // Create the browser window.
    mainWindow = new BrowserWindow({
      width: 1200,
      height: 800,
      icon: iconImage ?? iconPath,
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

    // Open the DevTools in development only.
    if (!app.isPackaged) {
      mainWindow.webContents.openDevTools();
    }

    // Agent edit ack (renderer → main) before bridge serves HTTP
    registerAgentEditResultHandler();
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
  // Load user-persisted API keys before any services start
  loadPersistedApiKeys();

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

  // First-run: if no AI API key is configured, prompt the user to add one
  if (!hasCriticalApiKey() && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.once('did-finish-load', () => {
      // Small delay so the React app has rendered
      setTimeout(() => {
        mainWindow?.webContents.send('app:open-settings', { tab: 'api-keys' });
      }, 1500);
    });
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

// Close database, stop agent backends, and OpenCode HTTP server when app quits
app.on('before-quit', () => {
  const kinds: ProviderKind[] = ['opencode', 'codex', 'claude'];
  for (const k of kinds) {
    try {
      void getProvider(k).cancelAgent();
    } catch {
      /* ignore */
    }
  }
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
