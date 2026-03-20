// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts

console.log('Preload script starting...');

import { contextBridge, ipcRenderer } from 'electron';

console.log('Electron modules imported');

// Helper functions for file type checking
const getFileExtension = (fileName: string): string => {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot === -1) return '';
  return fileName.slice(lastDot).toLowerCase();
};

const isImage = (fileName: string): boolean => {
  const ext = getFileExtension(fileName);
  return ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.svg'].includes(ext);
};

const isVideo = (fileName: string): boolean => {
  const ext = getFileExtension(fileName);
  return ['.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv'].includes(ext);
};

const isMedia = (fileName: string): boolean => {
  return isImage(fileName) || isVideo(fileName);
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
    
    // Check if file is media (image or video)
    isMedia,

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
    },

    // ============ OpenCode Agent API (SDK-based) ============

    agent: {
      send: (params: {
        prompt: string;
        sessionId: string;
        spec: unknown;
        currentTime: number;
        workspaceFolder: string | null;
      }) => ipcRenderer.invoke('agent:send', params),
      fetchHistory: (workspaceFolder: string | null) =>
        ipcRenderer.invoke('agent:fetch_history', workspaceFolder),
      cancel: () => ipcRenderer.invoke('agent:cancel'),
      newSession: (sessionId: string) => ipcRenderer.invoke('agent:new_session', sessionId),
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

      selectAudioFile: () =>
        ipcRenderer.invoke('editor:selectAudioFile'),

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
