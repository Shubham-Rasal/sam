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

// VLM event callback types
type VLMCallback = (data: unknown) => void;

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

    // ============ VLM Auto-Tagging API ============
    
    vlm: {
      // Queue a folder for VLM processing
      queueFolder: (folderPath: string) => 
        ipcRenderer.invoke('vlm:queueFolder', folderPath),
      
      // Queue a single asset for processing (with optional reprocess flag)
      queueAsset: (assetPath: string, forceReprocess = false) => 
        ipcRenderer.invoke('vlm:queueAsset', assetPath, forceReprocess),
      
      // Get processing queue status
      getQueueStatus: () => 
        ipcRenderer.invoke('vlm:getQueueStatus'),
      
      // Get queue items (detailed view)
      getQueueItems: () => 
        ipcRenderer.invoke('vlm:getQueueItems'),
      
      // Stop processing
      stopProcessing: () => 
        ipcRenderer.invoke('vlm:stopProcessing'),
      
      // Get tags for a specific asset
      getAssetTags: (assetPath: string) => 
        ipcRenderer.invoke('vlm:getAssetTags', assetPath),
      
      // Get tags for multiple assets
      getAssetsTags: (assetPaths: string[]) => 
        ipcRenderer.invoke('vlm:getAssetsTags', assetPaths),
      
      // Get transcript for a video
      getTranscript: (assetPath: string) => 
        ipcRenderer.invoke('vlm:getTranscript', assetPath),
      
      // Get video timeline (keyframes with timestamps + transcript segments)
      getVideoTimeline: (assetPath: string) => 
        ipcRenderer.invoke('vlm:getVideoTimeline', assetPath),
      
      // Search assets by text query (unified hybrid search)
      search: (query: string) => 
        ipcRenderer.invoke('vlm:search', query),
      
      // Search with timestamps (keyframe-level, returns matching moments)
      searchWithTimestamps: (query: string) => 
        ipcRenderer.invoke('vlm:searchWithTimestamps', query),
      
      // Generate keyframe embeddings for existing videos (one-time reprocess)
      reprocessForKeyframes: () => 
        ipcRenderer.invoke('vlm:reprocessForKeyframes'),
      
      // Check if models are ready
      isReady: () => 
        ipcRenderer.invoke('vlm:isReady'),
      
      // Initialize models proactively
      initModels: () => 
        ipcRenderer.invoke('vlm:initModels'),

      // Event listeners
      onQueueUpdated: (callback: VLMCallback) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
        ipcRenderer.on('vlm:queueUpdated', handler);
        return () => ipcRenderer.removeListener('vlm:queueUpdated', handler);
      },

      onAssetProcessing: (callback: VLMCallback) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
        ipcRenderer.on('vlm:assetProcessing', handler);
        return () => ipcRenderer.removeListener('vlm:assetProcessing', handler);
      },

      onAssetCompleted: (callback: VLMCallback) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
        ipcRenderer.on('vlm:assetCompleted', handler);
        return () => ipcRenderer.removeListener('vlm:assetCompleted', handler);
      },

      onAssetFailed: (callback: VLMCallback) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
        ipcRenderer.on('vlm:assetFailed', handler);
        return () => ipcRenderer.removeListener('vlm:assetFailed', handler);
      },

      onModelsLoading: (callback: VLMCallback) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
        ipcRenderer.on('vlm:modelsLoading', handler);
        return () => ipcRenderer.removeListener('vlm:modelsLoading', handler);
      },

      onModelsReady: (callback: VLMCallback) => {
        const handler = (_event: Electron.IpcRendererEvent) => callback({});
        ipcRenderer.on('vlm:modelsReady', handler);
        return () => ipcRenderer.removeListener('vlm:modelsReady', handler);
      },

      onModelsFailed: (callback: (data: { error: string }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { error: string }) =>
          callback(data);
        ipcRenderer.on('vlm:modelsFailed', handler);
        return () => ipcRenderer.removeListener('vlm:modelsFailed', handler);
      },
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
      onPermissionPending: (callback: (data: { permissionId: string; sessionId: string; title: string; type: string; metadata: Record<string, unknown> }) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, data: { permissionId: string; sessionId: string; title: string; type: string; metadata: Record<string, unknown> }) =>
          callback(data);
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

    // ============ Video Editor API ============

    editor: {
      parsePrompt: (prompt: string) =>
        ipcRenderer.invoke('editor:parsePrompt', prompt),

      syncSpec: (payload: {
        spec: unknown;
        currentTime: number;
        workspaceFolder: string | null;
      }) => ipcRenderer.invoke('editor:spec:sync', payload),

      selectOutputPath: () =>
        ipcRenderer.invoke('editor:selectOutputPath'),

      selectAudioFile: () =>
        ipcRenderer.invoke('editor:selectAudioFile'),

      render: (spec: unknown, outputPath: string) =>
        ipcRenderer.invoke('editor:render', spec, outputPath),

      cancelRender: () =>
        ipcRenderer.invoke('editor:cancelRender'),

      onProgress: (callback: VLMCallback) => {
        const handler = (_event: Electron.IpcRendererEvent, data: unknown) =>
          callback(data);
        ipcRenderer.on('editor:renderProgress', handler);
        return () => ipcRenderer.removeListener('editor:renderProgress', handler);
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
