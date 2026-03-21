// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts

console.log('Preload script starting...');

import { contextBridge, ipcRenderer, webUtils } from 'electron';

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
  return ['.mp3', '.wav', '.aac', '.m4a', '.flac', '.opus', '.wma', '.aiff', '.aif'].includes(ext);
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
          imported: Array<{ path: string; name: string; size: number; type: 'image' | 'video' }>;
        }>,

      /** Newest `*storyboard*.md` or `plans/*.md` in the workspace — single canonical story file for the session */
      readStoryboardMarkdown: (workspaceFolder: string) =>
        ipcRenderer.invoke('workspace:readStoryboardMarkdown', workspaceFolder) as Promise<{
          path: string;
          content: string;
          mtimeMs: number;
        } | null>,
    },

    // ============ OpenCode Agent API (SDK-based) ============

    agent: {
      getModels: () => ipcRenderer.invoke('agent:getModels') as Promise<string[]>,
      getCurrentModel: () => ipcRenderer.invoke('agent:getCurrentModel') as Promise<string>,
      setModel: (modelId: string) =>
        ipcRenderer.invoke('agent:setModel', modelId) as Promise<{ success: boolean; error?: string }>,
      send: (params: {
        prompt: string;
        sessionId: string;
        spec: unknown;
        currentTime: number;
        workspaceFolder: string | null;
        agentMode?: 'explore' | 'edit';
      }) => ipcRenderer.invoke('agent:send', params),
      fetchHistory: (workspaceFolder: string | null) =>
        ipcRenderer.invoke('agent:fetch_history', workspaceFolder),
      listSessions: (workspaceFolder: string | null) =>
        ipcRenderer.invoke('agent:list_sessions', workspaceFolder) as Promise<
          Array<{ id: string; title: string; updatedAt: number }>
        >,
      loadSession: (payload: { sessionId: string; workspaceFolder: string | null }) =>
        ipcRenderer.invoke('agent:load_session', payload) as Promise<{
          sessionId: string;
          messages: Array<{ role: 'user' | 'assistant' | 'tool'; text: string; toolName?: string }>;
        }>,
      cancel: () => ipcRenderer.invoke('agent:cancel'),
      newSession: (sessionId: string) => ipcRenderer.invoke('agent:new_session', sessionId),
      getCurrentSessionId: () =>
        ipcRenderer.invoke('agent:get_current_session') as Promise<string | null>,
      permissionResponse: (params: {
        sessionId: string;
        permissionId: string;
        response: 'once' | 'always' | 'reject';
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
      onDone: (callback: () => void) => {
        const handler = () => callback();
        ipcRenderer.on('agent:stream:done', handler);
        return () => ipcRenderer.removeListener('agent:stream:done', handler);
      },
      onError: (callback: (data: { error: string }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { error: string }) =>
          callback(data);
        ipcRenderer.on('agent:stream:error', handler);
        return () => ipcRenderer.removeListener('agent:stream:error', handler);
      },
      onTool: (callback: (data: { tool: string; status: string; title: string; input: Record<string, unknown> }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { tool: string; status: string; title: string; input: Record<string, unknown> }) =>
          callback(data);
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
      onApplyEdit: (callback: (data: { type: string; params: unknown }) => void) => {
        const handler = (
          _event: Electron.IpcRendererEvent,
          data: { type: string; params: unknown }
        ) => callback(data);
        ipcRenderer.on('agent:apply_edit', handler);
        return () => ipcRenderer.removeListener('agent:apply_edit', handler);
      },
      onPlanUpdate: (callback: (data: unknown) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
        ipcRenderer.on('agent:plan_update', handler);
        return () => ipcRenderer.removeListener('agent:plan_update', handler);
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

      render: (spec: unknown, outputPath: string, options?: { width?: number; height?: number }) =>
        ipcRenderer.invoke('editor:render', spec, outputPath, options),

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

      loadProject: (workspaceFolder: string | null) =>
        ipcRenderer.invoke('editor:loadProject', workspaceFolder),

      getStoryPlan: () => ipcRenderer.invoke('editor:getStoryPlan'),

      updateStoryPlan: (plan: unknown) =>
        ipcRenderer.invoke('editor:updateStoryPlan', plan),

      saveStoryPlanMarkdown: (opts?: { filename?: string }) =>
        ipcRenderer.invoke('editor:saveStoryPlanMarkdown', opts ?? {}),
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
