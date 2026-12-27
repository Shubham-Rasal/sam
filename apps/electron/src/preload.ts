// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts


import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AgentChatApi } from './shared/agent-api';
import type { AgentEvent } from './shared/agent-chat';
import type { Theme } from './shared/theme';


// Helper functions for file type checking
const getFileExtension = (fileName: string): string => {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1) return '';
  return fileName.slice(lastDot).toLowerCase();
};

const isImage = (fileName: string): boolean => {
  const ext = getFileExtension(fileName);
  return ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.svg', '.avif', '.heif', '.heic'].includes(ext);
};

const isVideo = (fileName: string): boolean => {
  const ext = getFileExtension(fileName);
  return ['.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv', '.m4v', '.wmv'].includes(ext);
};

const isAudio = (fileName: string): boolean => {
  const ext = getFileExtension(fileName);
  return ['.mp3', '.wav', '.aac', '.m4a', '.m4b', '.flac', '.opus', '.wma', '.aiff', '.aif'].includes(ext);
};

/** Markdown, notes, and common text/config assets (not necessarily timeline-eligible). */
const isDocument = (fileName: string): boolean => {
  const ext = getFileExtension(fileName);
  return [
    '.md',
    '.mdx',
    '.markdown',
    '.txt',
    '.rst',
    '.csv',
    '.json',
    '.yaml',
    '.yml',
    '.toml',
    '.xml',
    '.html',
    '.htm',
    '.env',
  ].includes(ext);
};

const isMedia = (fileName: string): boolean => {
  return isImage(fileName) || isVideo(fileName) || isAudio(fileName) || isDocument(fileName);
};


// `display-mode: fullscreen` does not match in a full screen Mac window, so the CSS reads this.
ipcRenderer.on('window:full-screen', (_event, on: boolean) => {
  document.documentElement.toggleAttribute('data-full-screen', on);
});

// Event callback types
type EventCallback = (data: unknown) => void;

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
try {
const agentChatApi: AgentChatApi = {
  send: (params) => ipcRenderer.invoke('agent:send', params),
  steer: (params) => ipcRenderer.invoke('agent:steer', params),
  rewind: (params) => ipcRenderer.invoke('agent:rewind', params),
  saveImage: (data, type, workspaceFolder) => ipcRenderer.invoke('agent:save_image', { data, type, workspaceFolder }),
  answerQuestion: (params) => ipcRenderer.invoke('agent:answer_question', params),
  cancel: (ctx) => ipcRenderer.invoke('agent:cancel', ctx),
  onEvent: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, data: AgentEvent) => callback(data);
    ipcRenderer.on('agent:event', handler);
    return () => ipcRenderer.removeListener('agent:event', handler);
  },
  permissionResponse: (params) => ipcRenderer.invoke('agent:permission_response', params),
  getModels: (workspaceFolder, agentContext) => ipcRenderer.invoke('agent:models', { workspaceFolder, agentContext }),
  fetchHistory: (workspaceFolder, agentContext) =>
    ipcRenderer.invoke('agent:fetch_history', { workspaceFolder, agentContext }),
  listSessions: (workspaceFolder, agentContext) =>
    ipcRenderer.invoke('agent:list_sessions', { workspaceFolder, agentContext }),
  loadSession: (sessionId, workspaceFolder, agentContext) =>
    ipcRenderer.invoke('agent:load_session', { sessionId, workspaceFolder, agentContext }),
  getStatuses: (agentContext, refresh = false) => ipcRenderer.invoke('agent:statuses', { agentContext, refresh }),
};

  contextBridge.exposeInMainWorld('electronAPI', {
    selectFolder: () => ipcRenderer.invoke('dialog:selectFolder'),

    openTerminal: () => ipcRenderer.invoke('system:openTerminal') as Promise<void>,
    
    readDirectoryRecursive: (folderPath: string) => ipcRenderer.invoke('fs:readDirectoryRecursive', folderPath),
    
    // Get file path for display (convert to custom protocol URL)
    getFileUrl: (filePath: string) => {
      // Normalize path for URL: use forward slashes, ensure leading slash for absolute paths
      const normalized = filePath.replace(/\\/g, '/');
      const pathForUrl = normalized.startsWith('/') ? normalized : `/${normalized}`;
      const url = new URL('asset://local');
      url.pathname = pathForUrl;
      return url.toString();
    },
    
    // Get video duration via ffprobe (main process)
    getVideoDuration: (filePath: string) =>
      ipcRenderer.invoke('video:getDuration', filePath),

    /** Loudness of one two-minute part of a file (main process FFmpeg + disk cache). */
    getWaveformChunk: (payload: { filePath: string; index: number }) =>
      ipcRenderer.invoke('audio:getWaveformChunk', payload) as Promise<Float32Array>,

    /** Detect silence regions in a media file using ffmpeg silencedetect. */
    detectSilence: (payload: {
      filePath: string;
      noiseThresholdDb?: number;
      minSilenceDuration?: number;
      clipStart?: number;
      clipEnd?: number;
    }) => ipcRenderer.invoke('audio:detectSilence', payload) as Promise<
      Array<{ start: number; end: number; duration: number }>
    >,

    // Extract embedded subtitles from video to SRT entries
    extractSubtitles: (videoPath: string) =>
      ipcRenderer.invoke('video:extractSubtitles', videoPath) as Promise<
        Array<{ text: string; start: number; end: number }>
      >,

    // Get assets with tags (for display)
    getAssetsWithTags: (paths: string[]) =>
      ipcRenderer.invoke('assets:getWithTags', paths),

    isImage,
    
    isVideo,

    // Audio files (for timeline + asset panel)
    isAudio,
    
    isMedia,

    /** Absolute path for a File from a file input (Electron). */
    getPathForFile: (file: File) => {
      try {
        return webUtils.getPathForFile(file);
      } catch {
        return '';
      }
    },

    // ============ Workspace API ============
    
    workspace: {
      // Get all workspaces
      getAll: () => 
        ipcRenderer.invoke('workspace:getAll'),
      
      // Get workspace by path
      getByPath: (folderPath: string) => 
        ipcRenderer.invoke('workspace:getByPath', folderPath),
      
      // Create or update workspace
      upsert: (folderPath: string, name?: string) => 
        ipcRenderer.invoke('workspace:upsert', folderPath, name),
      
      // Update workspace name
      updateName: (workspaceId: number, name: string) => 
        ipcRenderer.invoke('workspace:updateName', workspaceId, name),
      
      // Update workspace context prompt
      updateContext: (workspaceId: number, contextPrompt: string | null) => 
        ipcRenderer.invoke('workspace:updateContext', workspaceId, contextPrompt),
      
      // Delete workspace
      delete: (workspaceId: number) => 
        ipcRenderer.invoke('workspace:delete', workspaceId),

      readSettings: (workspaceFolder: string) =>
        ipcRenderer.invoke('workspace:readSettings', workspaceFolder) as Promise<unknown | null>,

      writeSettings: (workspaceFolder: string, data: unknown) =>
        ipcRenderer.invoke('workspace:writeSettings', { workspaceFolder, data }) as Promise<{
          success: boolean;
          error?: string;
        }>,

      /** Native open dialog — multi-select images & video. */
      pickMediaFiles: () =>
        ipcRenderer.invoke('workspace:pickMediaFiles') as Promise<string[] | null>,

      /** Copy files into workspace / imports, register in DB, queue video analysis. */
      importMediaFiles: (workspaceFolder: string, sourcePaths: string[]) =>
        ipcRenderer.invoke('workspace:importMediaFiles', { workspaceFolder, sourcePaths }) as Promise<{
          success: boolean;
          error?: string;
          imported: Array<{
            path: string;
            name: string;
            size: number;
            type: 'image' | 'video' | 'audio' | 'document';
          }>;
        }>,

    },

    /** Project creation, DB-backed assets, bulk index */
    project: {
      create: (name: string, parentDir?: string | null, unique?: boolean) =>
        ipcRenderer.invoke('project:create', { name, parentDir, unique }) as Promise<
          | { success: true; folderPath: string; workspace: import('./database/schema').Workspace }
          | { success: false; error: string }
        >,
      addAssets: (workspaceId: number, workspaceFolder: string, sourcePaths: string[]) =>
        ipcRenderer.invoke('project:addAssets', { workspaceId, workspaceFolder, sourcePaths }) as Promise<{
          success: boolean;
          error?: string;
          imported: Array<{
            path: string;
            name: string;
            size: number;
            type: 'image' | 'video' | 'audio' | 'document';
          }>;
          errors: string[];
        }>,
      indexAll: (workspaceId: number, workspaceFolder: string) =>
        ipcRenderer.invoke('project:indexAll', { workspaceId, workspaceFolder }) as Promise<{
          success: boolean;
          error?: string;
          enqueued: number;
        }>,
      getAssets: (workspaceId: number) =>
        ipcRenderer.invoke('project:getAssets', workspaceId) as Promise<
          import('./database/schema').Asset[]
        >,
      removeAsset: (workspaceId: number, workspaceFolder: string, assetPath: string) =>
        ipcRenderer.invoke('project:removeAsset', { workspaceId, workspaceFolder, assetPath }) as Promise<
          { success: true } | { success: false; error: string }
        >,
    },

    // ============ Multi-provider agent API (Codex / Claude Code) ============

    agent: {
      ...agentChatApi,
      onApplyEdit: (
        callback: (data: { requestId?: string; type: string; params: unknown }) => void
      ) => {
        const handler = (
          _event: Electron.IpcRendererEvent,
          data: { requestId?: string; type: string; params: unknown }
        ) => callback(data);
        ipcRenderer.on('agent:apply_edit', handler);
        return () => ipcRenderer.removeListener('agent:apply_edit', handler);
      },
      reportApplyEditResult: (payload: {
        requestId: string;
        ok: boolean;
        error?: string;
        clipCount?: number;
        approxDurationSec?: number;
        specHash?: string;
        trackId?: string;
      }) => ipcRenderer.invoke('agent:apply_edit_result', payload),
      onAssetProduced: (callback: (data: { path: string; kind: 'frame' | 'clip' }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { path: string; kind: 'frame' | 'clip' }) =>
          callback(data);
        ipcRenderer.on('agent:asset-produced', handler);
        return () => ipcRenderer.removeListener('agent:asset-produced', handler);
      },
    },

    // ============ Video Understanding API ============

    videoUnderstanding: {
      retrySegment: (assetPath: string, segmentIndex: number, options?: { workspaceId?: number | null; workspaceFolder?: string | null }) =>
        ipcRenderer.invoke('video:retrySegment', {
          assetPath,
          segmentIndex,
          workspaceId: options?.workspaceId,
          workspaceFolder: options?.workspaceFolder,
        }),
      getQueueStatus: () =>
        ipcRenderer.invoke('video:getQueueStatus') as Promise<Array<{ assetPath: string; queuePosition: number }>>,
      removeFromQueue: (assetPath: string) =>
        ipcRenderer.invoke('video:removeFromQueue', assetPath) as Promise<boolean>,
      resumeAnalysisQueue: () =>
        ipcRenderer.invoke('video:resumeAnalysisQueue'),
      clearQueue: () =>
        ipcRenderer.invoke('video:clearQueue') as Promise<number>,
      onProgress: (callback: (data: {
        assetPath: string;
        status: string;
        segmentIndex?: number;
        totalSegments?: number;
        message?: string;
        error?: string;
      }) => void) => {
        const handler = (
          _event: Electron.IpcRendererEvent,
          data: {
            assetPath: string;
            status: string;
            segmentIndex?: number;
            totalSegments?: number;
            message?: string;
            error?: string;
          }
        ) => callback(data);
        ipcRenderer.on('video:understanding:progress', handler);
        return () => ipcRenderer.removeListener('video:understanding:progress', handler);
      },
    },

    // ============ Video Editor API ============

    editor: {
      syncSpec: (payload: {
        spec: unknown;
        currentTime: number;
        workspaceFolder: string | null;
        selectedClipId?: string | null;
        selectedTrackId?: string | null;
        selectedClipIds?: string[];
        aspectRatio?: string;
        mediaPaths?: string[];
      }) => ipcRenderer.invoke('editor:spec:sync', payload),

      /** Playhead and selection only: these change many times a second, the edit does not. */
      syncPlayhead: (payload: {
        currentTime: number;
        selectedClipId?: string | null;
        selectedTrackId?: string | null;
        selectedClipIds?: string[];
      }) => ipcRenderer.invoke('editor:playhead:sync', payload),

      selectOutputPath: (name?: string) =>
        ipcRenderer.invoke('editor:selectOutputPath', name),

      showItemInFolder: (filePath: string) =>
        ipcRenderer.invoke('editor:showItemInFolder', filePath),

      /** Families installed on this computer. */
      listFonts: () => ipcRenderer.invoke('editor:listFonts') as Promise<string[]>,

      /** Says what these files are like now, and from then on when one of them changes. */
      watchMedia: (files: string[]) => ipcRenderer.invoke('editor:watchMedia', files) as Promise<Record<string, string>>,
      onMediaChanged: (callback: (stamps: Record<string, string>) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, stamps: Record<string, string>) => callback(stamps);
        ipcRenderer.on('editor:mediaChanged', handler);
        return () => ipcRenderer.removeListener('editor:mediaChanged', handler);
      },

      importProjectFont: (workspaceFolder: string | null) =>
        ipcRenderer.invoke('editor:importProjectFont', workspaceFolder) as Promise<{
          entry: { id: string; label: string; fontFamilyName: string; relativePath: string; weights?: string };
        } | null>,

      render: (
        spec: unknown,
        outputPath: string,
        options?: {
          width?: number;
          height?: number;
          workspaceFolder?: string;
          /** Master output volume multiplier for export (1 = 100%, e.g. 2 = twice as loud). */
          exportAudioGain?: number;
        }
      ) => ipcRenderer.invoke('editor:render', spec, outputPath, options),

      cancelRender: () =>
        ipcRenderer.invoke('editor:cancelRender'),

      exportFCPXML: (
        spec: unknown,
        opts: { fps: number; width: number; height: number; name?: string }
      ) =>
        ipcRenderer.invoke('editor:exportFCPXML', spec, opts) as Promise<
          | { success: true; filePath: string }
          | { success: false; cancelled?: boolean; error?: string }
        >,

      onProgress: (callback: EventCallback) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) =>
          callback(data);
        ipcRenderer.on('editor:renderProgress', handler);
        return () => ipcRenderer.removeListener('editor:renderProgress', handler);
      },

      saveProject: (workspaceFolder: string | null, state: unknown) =>
        ipcRenderer.invoke('editor:saveProject', workspaceFolder, state),

      saveProjectAssets: (workspaceFolder: string | null, videoAssets: unknown) =>
        ipcRenderer.invoke('editor:saveProjectAssets', workspaceFolder, videoAssets),

      loadProject: (workspaceFolder: string | null) =>
        ipcRenderer.invoke('editor:loadProject', workspaceFolder),

    },

    // ============ Local Whisper model management ============

    whisper: {
      /**
       * Transcribe a portion of a video/audio file using local Whisper.
       * Returns an array of segments: { text, start, end } in seconds.
       */
      transcribeVideo: (payload: {
        videoPath: string;
        clipStart?: number;
        clipEnd?: number;
        modelName?: string;
      }) =>
        ipcRenderer.invoke('whisper:transcribeVideo', payload) as Promise<
          Array<{ text: string; start: number; end: number }>
        >,

    },

    // ============ API Key management ============

    apiKeys: {
      get: () => ipcRenderer.invoke('app:getApiKeys') as Promise<Record<string, string>>,
      set: (keys: Record<string, string>) =>
        ipcRenderer.invoke('app:setApiKeys', keys) as Promise<{ success: boolean; error?: string }>,
    },

    theme: {
      get: () => ipcRenderer.invoke('theme:get') as Promise<Theme>,
      set: (theme: Theme) => ipcRenderer.invoke('theme:set', theme) as Promise<void>,
    },

    // Menu event listeners
    on: (channel: string, callback: (...args: unknown[]) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args);
      ipcRenderer.on(channel, handler);
      return () => ipcRenderer.removeListener(channel, handler);
    },
  });
} catch (error) {
  console.error('Error in contextBridge.exposeInMainWorld:', error);
}
