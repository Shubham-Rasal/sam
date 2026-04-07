// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts

console.log('Preload script starting...');

import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AgentMainContext } from './services/agent-provider';

console.log('Electron modules imported');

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

console.log('Setting up contextBridge...');

// Event callback types
type EventCallback = (data: unknown) => void;

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
try {
  contextBridge.exposeInMainWorld('electronAPI', {
    // Select a folder dialog
    selectFolder: () => ipcRenderer.invoke('dialog:selectFolder'),
    
    // Read directory contents
    readDirectory: (folderPath: string) => ipcRenderer.invoke('fs:readDirectory', folderPath),
    readDirectoryRecursive: (folderPath: string) => ipcRenderer.invoke('fs:readDirectoryRecursive', folderPath),
    
    // Get file stats
    getFileStats: (filePath: string) => ipcRenderer.invoke('fs:getFileStats', filePath),
    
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

    /** Downsampled waveform peaks (main process FFmpeg + disk cache). */
    getWaveformPeaks: (payload: {
      filePath: string;
      trimStartSec: number;
      trimEndSecExclusive: number;
      timelineDurationSec: number;
      barCount: number;
    }) => ipcRenderer.invoke('audio:getWaveformPeaks', payload) as Promise<number[]>,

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

    // Get video understanding status for multiple paths
    getUnderstandingStatuses: (paths: string[]) =>
      ipcRenderer.invoke('assets:getUnderstandingStatuses', paths),

    // Indexed metadata for a single asset (preview modal)
    getAssetPreviewDetails: (assetPath: string) =>
      ipcRenderer.invoke('assets:getPreviewDetails', assetPath),

    // Segments (clips) for table view — path, time range, tags, description
    getSegmentsForPaths: (paths: string[]) =>
      ipcRenderer.invoke('assets:getSegmentsForPaths', paths) as Promise<
        Array<{ path: string; segmentIndex: number; startTime: number; endTime: number; description: string | null; tags: string[] }>
      >,

    /** Semantic + keyword search over indexed assets (used by prompt chat). alias: vlm */
    vlm: {
      search: (query: string) =>
        ipcRenderer.invoke('assets:hybridSearch', query) as Promise<
          Array<{ path: string; tags: string[]; caption: string | null; score: number }>
        >,
    },

    /** Keyframe/segment search — returns per-segment matches with timestamps */
    keyframeSearch: (query: string) =>
      ipcRenderer.invoke('assets:keyframeSearch', query) as Promise<
        Array<{ path: string; matches: Array<{ frameTime: number; caption: string }> }>
      >,

    // Check if file is an image
    isImage,
    
    // Check if file is a video
    isVideo,

    // Audio files (for timeline + asset panel)
    isAudio,
    
    // Check if file is media (image, video, audio, or document)
    isMedia,

    /** Scripts, markdown, and other text files for the asset manager */
    isDocument,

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
      create: (name: string, parentDir?: string | null) =>
        ipcRenderer.invoke('project:create', { name, parentDir }) as Promise<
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

    updateAssetDisplayName: (payload: { assetId: number; displayName: string | null }) =>
      ipcRenderer.invoke('assets:updateDisplayName', payload) as Promise<{ success: boolean; error?: string }>,

    // ============ Multi-provider agent API (OpenCode / Codex / Claude Code) ============

    agent: {
      getModels: (ctx: AgentMainContext) =>
        ipcRenderer.invoke('agent:getModels', ctx) as Promise<string[]>,
      getCurrentModel: (ctx: AgentMainContext) =>
        ipcRenderer.invoke('agent:getCurrentModel', ctx) as Promise<string>,
      setModel: (modelId: string, ctx: AgentMainContext) =>
        ipcRenderer.invoke('agent:setModel', { modelId, agentContext: ctx }) as Promise<{
          success: boolean;
          error?: string;
        }>,
      send: (params: {
        prompt: string;
        sessionId: string;
        spec: unknown;
        currentTime: number;
        workspaceFolder: string | null;
        agentMode?: 'explore' | 'edit' | 'studio';
        studioContext?: unknown;
        agentContext: AgentMainContext;
      }) => ipcRenderer.invoke('agent:send', params),
      fetchHistory: (workspaceFolder: string | null, ctx: AgentMainContext) =>
        ipcRenderer.invoke('agent:fetch_history', { workspaceFolder, agentContext: ctx }),
      listSessions: (workspaceFolder: string | null, ctx: AgentMainContext) =>
        ipcRenderer.invoke('agent:list_sessions', { workspaceFolder, agentContext: ctx }) as Promise<
          Array<{ id: string; title: string; updatedAt: number }>
        >,
      loadSession: (payload: {
        sessionId: string;
        workspaceFolder: string | null;
        agentContext: AgentMainContext;
      }) =>
        ipcRenderer.invoke('agent:load_session', payload) as Promise<{
          sessionId: string;
          messages: Array<{
            role: 'user' | 'assistant' | 'tool';
            text: string;
            toolName?: string;
            toolStatus?: 'completed' | 'error';
            toolInput?: Record<string, unknown>;
            toolOutput?: string;
            toolError?: string;
          }>;
        }>,
      cancel: (ctx: AgentMainContext) => ipcRenderer.invoke('agent:cancel', ctx),
      newSession: (sessionId: string, ctx: AgentMainContext) =>
        ipcRenderer.invoke('agent:new_session', { sessionId, agentContext: ctx }),
      getCurrentSessionId: (ctx: AgentMainContext) =>
        ipcRenderer.invoke('agent:get_current_session', ctx) as Promise<string | null>,
      getProviderStatus: (ctx: AgentMainContext) =>
        ipcRenderer.invoke('agent:provider_status', ctx) as Promise<{
          kind: string;
          installed: boolean;
          version: string | null;
          authenticated: boolean | null;
          message?: string;
        }>,
      permissionResponse: (params: {
        sessionId: string;
        permissionId: string;
        response: 'once' | 'always' | 'reject';
        agentContext: AgentMainContext;
      }) => ipcRenderer.invoke('agent:permission_response', params),
      onStreamDelta: (callback: (data: { kind?: 'text' | 'reasoning'; text?: string; delta?: string }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { kind?: 'text' | 'reasoning'; text?: string; delta?: string }) =>
          callback(data);
        ipcRenderer.on('agent:stream:delta', handler);
        return () => ipcRenderer.removeListener('agent:stream:delta', handler);
      },
      onPart: (callback: (data: { type: string; text?: string }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { type: string; text?: string }) =>
          callback(data);
        ipcRenderer.on('agent:part', handler);
        return () => ipcRenderer.removeListener('agent:part', handler);
      },
      onTodo: (callback: (data: { items: Array<{ id?: string; content?: string; status?: string }> }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { items: Array<{ id?: string; content?: string; status?: string }> }) =>
          callback(data);
        ipcRenderer.on('agent:todo', handler);
        return () => ipcRenderer.removeListener('agent:todo', handler);
      },
      onDone: (callback: (data?: { cancelled?: boolean }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data?: { cancelled?: boolean }) =>
          callback(data);
        ipcRenderer.on('agent:stream:done', handler);
        return () => ipcRenderer.removeListener('agent:stream:done', handler);
      },
      onError: (callback: (data: { error: string }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { error: string }) =>
          callback(data);
        ipcRenderer.on('agent:stream:error', handler);
        return () => ipcRenderer.removeListener('agent:stream:error', handler);
      },
      onTool: (
        callback: (data: {
          tool: string;
          status: string;
          title: string;
          input: Record<string, unknown>;
          output?: string;
          error?: string;
        }) => void
      ) => {
        const handler = (
          _event: Electron.IpcRendererEvent,
          data: {
            tool: string;
            status: string;
            title: string;
            input: Record<string, unknown>;
            output?: string;
            error?: string;
          }
        ) => callback(data);
        ipcRenderer.on('agent:tool', handler);
        return () => ipcRenderer.removeListener('agent:tool', handler);
      },
      onPermissionPending: (
        callback: (data: {
          permissionId: string;
          sessionId: string;
          title: string;
          type: string;
          metadata: Record<string, unknown>;
          promptBody?: string;
        }) => void
      ) => {
        const handler = (
          _event: Electron.IpcRendererEvent,
          data: {
            permissionId: string;
            sessionId: string;
            title: string;
            type: string;
            metadata: Record<string, unknown>;
            promptBody?: string;
          }
        ) => callback(data);
        ipcRenderer.on('agent:permission_pending', handler);
        return () => ipcRenderer.removeListener('agent:permission_pending', handler);
      },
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
      onPlanUpdate: (callback: (data: unknown) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
        ipcRenderer.on('agent:plan_update', handler);
        return () => ipcRenderer.removeListener('agent:plan_update', handler);
      },
      onAssetProduced: (callback: (data: { path: string; kind: 'frame' | 'clip' }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { path: string; kind: 'frame' | 'clip' }) =>
          callback(data);
        ipcRenderer.on('agent:asset-produced', handler);
        return () => ipcRenderer.removeListener('agent:asset-produced', handler);
      },
    },

    // ============ Video Understanding API ============

    videoUnderstanding: {
      enqueue: (assetPath: string, options?: { workspaceId?: number | null; workspaceFolder?: string | null }) =>
        ipcRenderer.invoke('video:enqueueUnderstanding', {
          assetPath,
          workspaceId: options?.workspaceId,
          workspaceFolder: options?.workspaceFolder,
        }) as Promise<{ queuePosition: number }>,
      retrySegment: (assetPath: string, segmentIndex: number, options?: { workspaceId?: number | null; workspaceFolder?: string | null }) =>
        ipcRenderer.invoke('video:retrySegment', {
          assetPath,
          segmentIndex,
          workspaceId: options?.workspaceId,
          workspaceFolder: options?.workspaceFolder,
        }),
      deleteSegment: (assetPath: string, segmentIndex: number) =>
        ipcRenderer.invoke('video:deleteSegment', { assetPath, segmentIndex }) as Promise<
          { ok: true } | { ok: false; error: string }
        >,
      getStatus: (assetPath: string) =>
        ipcRenderer.invoke('video:getUnderstandingStatus', assetPath),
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
      parsePrompt: (prompt: string) =>
        ipcRenderer.invoke('editor:parsePrompt', prompt),

      syncSpec: (payload: {
        spec: unknown;
        currentTime: number;
        workspaceFolder: string | null;
        selectedClipId?: string | null;
        selectedTrackId?: string | null;
        selectedClipIds?: string[];
      }) => ipcRenderer.invoke('editor:spec:sync', payload),

      selectOutputPath: () =>
        ipcRenderer.invoke('editor:selectOutputPath'),

      showItemInFolder: (filePath: string) =>
        ipcRenderer.invoke('editor:showItemInFolder', filePath),

      selectAudioFile: () =>
        ipcRenderer.invoke('editor:selectAudioFile'),

      selectImageFile: () =>
        ipcRenderer.invoke('editor:selectImageFile'),

      importProjectFont: (workspaceFolder: string | null) =>
        ipcRenderer.invoke('editor:importProjectFont', workspaceFolder) as Promise<{
          entry: { id: string; label: string; fontFamilyName: string; relativePath: string };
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

    studio: {
      saveReference: (payload: { workspaceFolder: string; sourcePath: string }) =>
        ipcRenderer.invoke('studio:saveReference', payload) as Promise<{
          path: string;
          type: 'image' | 'video';
        }>,
      generateSceneImage: (payload: {
        workspaceFolder: string;
        sceneId: string;
        studioState: unknown;
      }) =>
        ipcRenderer.invoke('studio:generateSceneImage', payload) as Promise<{ scene: unknown }>,
      generateImageBatch: (payload: {
        workspaceFolder: string;
        sceneId: string;
        count: number;
        studioState: unknown;
      }) =>
        ipcRenderer.invoke('studio:generateImageBatch', payload) as Promise<{ scene: unknown }>,
      refineSceneImage: (payload: {
        workspaceFolder: string;
        sceneId: string;
        imagePath: string;
        maskBase64: string;
        maskMime: string;
        instruction: string;
        studioState: unknown;
      }) =>
        ipcRenderer.invoke('studio:refineSceneImage', payload) as Promise<{ scene: unknown }>,
      generateStudioVoiceover: (payload: {
        workspaceFolder: string;
        scriptText: string;
        provider: 'gemini' | 'elevenlabs';
      }) =>
        ipcRenderer.invoke('studio:generateStudioVoiceover', payload) as Promise<{ voiceover: unknown }>,
      onStudioContextUpdate: (cb: (patch: unknown) => void) => {
        const handler = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
        ipcRenderer.on('studio:studioContextUpdate', handler);
        return () => ipcRenderer.removeListener('studio:studioContextUpdate', handler);
      },
    },

    // ============ Local Whisper model management ============

    whisper: {
      /** Returns whether the default (or specified) GGML model is present on disk. */
      getModelStatus: (modelName?: string) =>
        ipcRenderer.invoke('whisper:getModelStatus', modelName) as Promise<{
          modelName: string;
          modelPath: string;
          present: boolean;
          sizeBytes: number | null;
        }>,

      /**
       * Download the GGML model file from HuggingFace.
       * Progress events arrive as `whisper:downloadProgress` on the `on()` channel.
       */
      downloadModel: (modelName?: string) =>
        ipcRenderer.invoke('whisper:downloadModel', modelName) as Promise<string>,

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

      /** Full-file local Whisper STT, saved to project DB (video / audio assets). */
      transcribeAndSaveToAsset: (payload: { filePath: string; assetId?: number; modelName?: string }) =>
        ipcRenderer.invoke('whisper:transcribeAndSaveToAsset', payload) as Promise<
          { ok: true; segmentCount: number } | { ok: false; error: string }
        >,

      onAssetTranscribeProgress: (callback: (data: { phase: string; message?: string }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { phase: string; message?: string }) =>
          callback(data);
        ipcRenderer.on('whisper:assetTranscribeProgress', handler);
        return () => ipcRenderer.removeListener('whisper:assetTranscribeProgress', handler);
      },

      /** Listen for download progress events. */
      onDownloadProgress: (
        callback: (data: { modelName: string; downloaded: number; total: number | null }) => void
      ) => {
        const handler = (
          _event: Electron.IpcRendererEvent,
          data: { modelName: string; downloaded: number; total: number | null }
        ) => callback(data);
        ipcRenderer.on('whisper:downloadProgress', handler);
        return () => ipcRenderer.removeListener('whisper:downloadProgress', handler);
      },
    },

    // ============ API Key management ============

    apiKeys: {
      get: () => ipcRenderer.invoke('app:getApiKeys') as Promise<Record<string, string>>,
      set: (keys: Record<string, string>) =>
        ipcRenderer.invoke('app:setApiKeys', keys) as Promise<{ success: boolean; error?: string }>,
      onOpenSettings: (callback: (data: { tab: string }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { tab: string }) => callback(data);
        ipcRenderer.on('app:open-settings', handler);
        return () => ipcRenderer.removeListener('app:open-settings', handler);
      },
    },

    // Menu event listeners
    on: (channel: string, callback: (...args: unknown[]) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args);
      ipcRenderer.on(channel, handler);
      return () => ipcRenderer.removeListener(channel, handler);
    },
  });
  console.log('contextBridge.exposeInMainWorld completed successfully');
} catch (error) {
  console.error('Error in contextBridge.exposeInMainWorld:', error);
}
