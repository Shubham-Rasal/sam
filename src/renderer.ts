import './index.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { VideoEditor } from './editor/VideoEditor';
import { navIcons } from './nav-icons';

console.log('Renderer script loaded!');

// VLM Types
interface VLMQueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
}

interface AssetTagInfo {
  tags: Array<{ tag: string; confidence: number; source: string }> | string[];
  caption: string | null;
  status: string | null;
}

interface SearchResult {
  path: string;
  tags: string[];
  caption: string | null;
  score: number;
}

interface KeyframeMatch {
  timestamp: number;
  caption: string;
  score: number;
}

interface TimestampSearchResult {
  path: string;
  type: string;
  matches: KeyframeMatch[];
  totalScore: number;
}

// Type definitions for Electron API
declare global {
  interface Window {
    electronAPI: {
      selectFolder: () => Promise<string | null>;
      readDirectory: (folderPath: string) => Promise<Array<{
        name: string;
        path: string;
        isDirectory: boolean;
        size: number;
        modified: Date;
      }>>;
      readDirectoryRecursive?: (folderPath: string) => Promise<Array<{
        name: string;
        path: string;
        isDirectory: boolean;
        size: number;
        modified: Date;
      }>>;
      getFileStats: (filePath: string) => Promise<{
        size: number;
        modified: Date;
        isDirectory: boolean;
      } | null>;
      getFileUrl: (filePath: string) => string;
      getVideoDuration: (filePath: string) => Promise<number | null>;
      isImage: (fileName: string) => boolean;
      isVideo: (fileName: string) => boolean;
      isMedia: (fileName: string) => boolean;
      workspace: {
        getAll: () => Promise<Workspace[]>;
        getByPath: (folderPath: string) => Promise<Workspace | null>;
        upsert: (folderPath: string, name?: string) => Promise<Workspace | null>;
        updateName: (workspaceId: number, name: string) => Promise<{ success: boolean; error?: string }>;
        updateContext: (workspaceId: number, contextPrompt: string | null) => Promise<{ success: boolean; error?: string }>;
        delete: (workspaceId: number) => Promise<{ success: boolean; error?: string }>;
      };
      vlm: {
        queueFolder: (folderPath: string) => Promise<{ success: boolean; queued?: number; error?: string }>;
        queueAsset: (assetPath: string, forceReprocess?: boolean) => Promise<{ success: boolean; error?: string }>;
        getQueueStatus: () => Promise<VLMQueueStatus>;
        getQueueItems: () => Promise<{ pending: Array<{ id: number; path: string; type: string }>; processing: Array<{ id: number; path: string; type: string }>; failed: Array<{ id: number; path: string; type: string }> }>;
        stopProcessing: () => Promise<{ success: boolean; error?: string }>;
        getAssetTags: (assetPath: string) => Promise<AssetTagInfo>;
        getAssetsTags: (assetPaths: string[]) => Promise<Record<string, { tags: string[]; caption: string | null; status: string | null }>>;
        getTranscript: (assetPath: string) => Promise<{ segments: Array<{ text: string; start_time: number; end_time: number }>; fullText: string }>;
        search: (query: string) => Promise<SearchResult[]>;
        searchWithTimestamps: (query: string) => Promise<TimestampSearchResult[]>;
        getVideoTimeline: (assetPath: string) => Promise<{ keyframes: Array<{ frame_time: number; caption: string }>; segments: Array<{ text: string; start_time: number; end_time: number }> }>;
        reprocessForKeyframes: () => Promise<{ success: boolean; processed?: number; error?: string }>;
        isReady: () => Promise<{ modelsReady: boolean; isProcessing: boolean }>;
        initModels: () => Promise<{ success: boolean; error?: string }>;
        onQueueUpdated: (callback: (data: VLMQueueStatus) => void) => () => void;
        onAssetProcessing: (callback: (data: { assetId: number; path: string }) => void) => () => void;
        onAssetCompleted: (callback: (data: { assetId: number; path: string; tags: string[]; caption: string }) => void) => () => void;
        onAssetFailed: (callback: (data: { assetId: number; path: string; error: string }) => void) => () => void;
        onModelsLoading: (callback: (data: { model: string }) => void) => () => void;
        onModelsReady: (callback: () => void) => () => void;
        onModelsFailed?: (callback: (data: { error: string }) => void) => () => void;
      };
      editor?: {
        parsePrompt: (prompt: string) => Promise<{ searchQuery: string; action: string }>;
        syncSpec?: (payload: { spec: unknown; currentTime: number; workspaceFolder: string | null }) => Promise<void>;
        render: (spec: import('./editor/types').EditSpec, outputPath: string) => Promise<void>;
        cancelRender: () => void;
        onProgress: (callback: (data: import('./editor/types').RenderProgress) => void) => () => void;
        selectOutputPath: () => Promise<string | null>;
        selectAudioFile: () => Promise<string | null>;
      };
      agent?: {
        send: (params: {
          prompt: string;
          sessionId: string;
          spec: unknown;
          currentTime: number;
          workspaceFolder: string | null;
        }) => Promise<void>;
        fetchHistory?: (workspaceFolder: string | null) => Promise<{ sessionId: string; messages: Array<{ role: 'user' | 'assistant' | 'tool'; text: string; toolName?: string }> }>;
        cancel: () => Promise<void>;
        newSession: (sessionId: string) => Promise<void>;
        permissionResponse?: (params: {
          sessionId: string;
          permissionId: string;
          response: 'once' | 'always' | 'reject';
        }) => Promise<void>;
        onStreamDelta?: (callback: (data: { kind?: 'text' | 'reasoning'; text?: string; delta?: string }) => void) => () => void;
        onPart?: (callback: (data: { type: string; text?: string }) => void) => () => void;
        onTodo?: (callback: (data: { items: Array<{ id?: string; content?: string; status?: string }> }) => void) => () => void;
        onDone?: (callback: () => void) => () => void;
        onError?: (callback: (data: { error: string }) => void) => () => void;
        onTool?: (callback: (data: { tool: string; status: string; title: string; input: Record<string, unknown> }) => void) => () => void;
        onPermissionPending?: (callback: (data: { permissionId: string; sessionId: string; title: string; type: string; metadata: Record<string, unknown> }) => void) => () => void;
        onApplyEdit?: (callback: (data: { type: string; params: unknown }) => void) => () => void;
      };
      on?: (channel: string, callback: (...args: unknown[]) => void) => () => void;
    };
  }
}

interface MediaFile {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modified: Date;
  // VLM data
  tags?: string[];
  caption?: string | null;
  processingStatus?: string | null;
}

interface Workspace {
  id: number;
  name: string;
  folder_path: string;
  context_prompt: string | null;
  created_at: string;
  last_accessed: string;
  asset_count: number;
}

class AssetsManager {
  private currentFolder: string | null = null;
  private currentWorkspace: Workspace | null = null;
  private mediaFiles: MediaFile[] = [];
  private featuredFile: MediaFile | null = null;
  private searchQuery = '';
  private viewMode: 'grid' | 'table' = 'grid';
  private activeTab: 'assets' | 'editor' = 'assets';
  private workspaces: Workspace[] = [];
  private itemsPerPage = 50; // Pagination for performance
  private currentPage = 0;
  private intersectionObserver: IntersectionObserver | null = null;
  private searchDebounceDelay = 500; // Configurable search debounce delay in ms
  
  // VLM state
  private queueStatus: VLMQueueStatus = { pending: 0, processing: 0, completed: 0, failed: 0 };
  private modelsReady = false;
  private modelsLoading = false;
  private loadingModel = '';
  private modelsFailedMessage = '';
  private assetTags: Record<string, { tags: string[]; caption: string | null; status: string | null }> = {};
  private searchResults: SearchResult[] = [];
  private timestampSearchResults: TimestampSearchResult[] = [];
  private isSearchingWithAI = false;
  private searchTimeout: ReturnType<typeof setTimeout> | null = null;
  private searchInputHandler: ((e: Event) => void) | null = null;
  private searchKeyDownHandler: ((e: KeyboardEvent) => void) | null = null;
  private lastSearchQuery = '';

  // Event cleanup functions
  private cleanupFunctions: Array<() => void> = [];

  constructor() {
    this.init();
  }

  private async init() {
    // Load configuration from localStorage
    this.loadConfiguration();
    
    this.setupVLMEventListeners();
    this.setupMenuEventListeners();
    
    // Load workspaces
    await this.loadWorkspaces();
    
    this.render();
    this.attachEventListeners();
    
    // Check initial VLM status
    try {
      const status = await window.electronAPI.vlm.isReady();
      this.modelsReady = status.modelsReady;
      this.queueStatus = await window.electronAPI.vlm.getQueueStatus();
      this.render();
      this.attachEventListeners();
    } catch (error) {
      console.error('Error checking VLM status:', error);
    }
  }

  private loadConfiguration() {
    try {
      const savedDelay = localStorage.getItem('searchDebounceDelay');
      if (savedDelay) {
        const delay = parseInt(savedDelay, 10);
        if (!isNaN(delay) && delay >= 0 && delay <= 5000) {
          this.searchDebounceDelay = delay;
        }
      }
    } catch (error) {
      console.error('Error loading configuration:', error);
    }
  }

  private updateSearchDebounceDelay(delay: number) {
    if (delay >= 0 && delay <= 5000) {
      this.searchDebounceDelay = delay;
      try {
        localStorage.setItem('searchDebounceDelay', delay.toString());
        console.log('[Config] Search debounce delay updated to', delay, 'ms');
      } catch (error) {
        console.error('Error saving configuration:', error);
      }
    }
  }

  private showPreferencesDialog() {
    const currentDelay = this.searchDebounceDelay;
    
    // Create preferences modal
    const modal = document.createElement('div');
    modal.className = 'preferences-modal active';
    modal.innerHTML = `
      <div class="preferences-content">
        <div class="preferences-header">
          <h2>Preferences</h2>
          <button class="preferences-close">&times;</button>
        </div>
        <div class="preferences-body">
          <div class="preference-item">
            <label for="searchDebounceDelay">
              <strong>Search Debounce Delay</strong>
              <span class="preference-description">
                Delay in milliseconds before searching starts after you stop typing.
                Lower values = faster search, higher values = fewer searches.
              </span>
            </label>
            <div class="preference-input-group">
              <input 
                type="number" 
                id="searchDebounceDelay" 
                min="0" 
                max="5000" 
                value="${currentDelay}"
                class="preference-input"
              />
              <span class="preference-unit">ms</span>
            </div>
            <div class="preference-hint">
              Current: ${currentDelay}ms | Recommended: 300-1000ms | Range: 0-5000ms
            </div>
          </div>
        </div>
        <div class="preferences-footer">
          <button class="btn btn-secondary preferences-cancel">Cancel</button>
          <button class="btn btn-primary preferences-save">Save</button>
        </div>
      </div>
    `;
    
    document.body.appendChild(modal);
    
    // Close button
    const closeBtn = modal.querySelector('.preferences-close');
    closeBtn?.addEventListener('click', () => {
      modal.remove();
    });
    
    // Cancel button
    const cancelBtn = modal.querySelector('.preferences-cancel');
    cancelBtn?.addEventListener('click', () => {
      modal.remove();
    });
    
    // Save button
    const saveBtn = modal.querySelector('.preferences-save');
    saveBtn?.addEventListener('click', () => {
      const input = modal.querySelector('#searchDebounceDelay') as HTMLInputElement;
      if (input) {
        const delay = parseInt(input.value, 10);
        if (!isNaN(delay) && delay >= 0 && delay <= 5000) {
          this.updateSearchDebounceDelay(delay);
          modal.remove();
          // Show success message
          this.showNotification(`Search debounce delay updated to ${delay}ms`);
        } else {
          input.focus();
          input.style.borderColor = '#ef4444';
          setTimeout(() => {
            input.style.borderColor = '';
          }, 2000);
        }
      }
    });
    
    // Close on backdrop click
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.remove();
      }
    });
    
    // Close on Escape key
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        modal.remove();
        document.removeEventListener('keydown', handleEscape);
      }
    };
    document.addEventListener('keydown', handleEscape);
    
    // Focus input
    setTimeout(() => {
      const input = modal.querySelector('#searchDebounceDelay') as HTMLInputElement;
      input?.focus();
      input?.select();
    }, 100);
  }

  private showWorkspaceContextDialog() {
    if (!this.currentWorkspace) return;
    
    const currentContext = this.currentWorkspace.context_prompt || '';
    
    // Create context editor modal
    const modal = document.createElement('div');
    modal.className = 'preferences-modal active';
    modal.innerHTML = `
      <div class="preferences-content" style="max-width: 600px;">
        <div class="preferences-header">
          <h2>Workspace Context Prompt</h2>
          <button class="preferences-close">&times;</button>
        </div>
        <div class="preferences-body">
          <div class="preference-item">
            <label for="workspaceContextPrompt">
              <strong>Context Description</strong>
              <span class="preference-description">
                Describe what kind of content this workspace contains. This helps the AI generate more accurate descriptions.
                <br><br>
                <strong>Examples:</strong>
                <ul style="margin: 8px 0 0 20px; padding: 0;">
                  <li>"This workspace contains anime episodes from Solo Leveling, a Korean action anime about a weak hunter named Sung Jin-Woo who gains the power to level up"</li>
                  <li>"Nature documentary collection focusing on ocean wildlife"</li>
                  <li>"Personal vacation videos from Japan 2024"</li>
                </ul>
              </span>
            </label>
            <textarea 
              id="workspaceContextPrompt" 
              class="preference-input" 
              rows="6"
              placeholder="Enter context description (optional)..."
              style="resize: vertical; min-height: 120px; font-family: inherit;"
            >${currentContext}</textarea>
          </div>
        </div>
        <div class="preferences-footer">
          <button class="btn btn-secondary preferences-cancel">Cancel</button>
          <button class="btn btn-primary preferences-save">Save</button>
        </div>
      </div>
    `;
    
    document.body.appendChild(modal);
    
    // Close button
    const closeBtn = modal.querySelector('.preferences-close');
    closeBtn?.addEventListener('click', () => {
      modal.remove();
    });
    
    // Cancel button
    const cancelBtn = modal.querySelector('.preferences-cancel');
    cancelBtn?.addEventListener('click', () => {
      modal.remove();
    });
    
    // Save button
    const saveBtn = modal.querySelector('.preferences-save');
    saveBtn?.addEventListener('click', async () => {
      const textarea = modal.querySelector('#workspaceContextPrompt') as HTMLTextAreaElement;
      if (textarea && this.currentWorkspace) {
        const newContext = textarea.value.trim() || null;
        try {
          const result = await window.electronAPI.workspace.updateContext(
            this.currentWorkspace.id,
            newContext
          );
          
          if (result.success) {
            // Update current workspace
            this.currentWorkspace.context_prompt = newContext;
            // Reload workspaces to get updated data
            await this.loadWorkspaces();
            modal.remove();
            this.showNotification('Workspace context updated successfully');
          } else {
            this.showNotification(`Error: ${result.error || 'Failed to update context'}`);
          }
        } catch (error) {
          console.error('Error updating workspace context:', error);
          this.showNotification(`Error: ${String(error)}`);
        }
      }
    });
    
    // Close on backdrop click
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.remove();
      }
    });
    
    // Close on Escape key
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        modal.remove();
        document.removeEventListener('keydown', handleEscape);
      }
    };
    document.addEventListener('keydown', handleEscape);
    
    // Focus textarea
    setTimeout(() => {
      const textarea = modal.querySelector('#workspaceContextPrompt') as HTMLTextAreaElement;
      textarea?.focus();
      textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
    }, 100);
  }

  private showNotification(message: string) {
    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.textContent = message;
    document.body.appendChild(notification);
    
    setTimeout(() => {
      notification.classList.add('show');
    }, 10);
    
    setTimeout(() => {
      notification.classList.remove('show');
      setTimeout(() => notification.remove(), 300);
    }, 3000);
  }

  private setupMenuEventListeners() {
    // File menu
    window.electronAPI.on?.('menu:newWorkspace', () => {
      this.handleSelectFolder();
    });

    window.electronAPI.on?.('menu:openWorkspace', () => {
      this.handleSelectFolder();
    });

    window.electronAPI.on?.('menu:closeWorkspace', () => {
      this.currentWorkspace = null;
      this.currentFolder = null;
      this.mediaFiles = [];
      this.featuredFile = null;
      this.render();
      this.attachEventListeners();
    });

    window.electronAPI.on?.('menu:importFolder', () => {
      this.handleSelectFolder();
    });

    // View menu
    window.electronAPI.on?.('menu:setViewMode', (mode: 'grid' | 'table') => {
      this.viewMode = mode;
      this.render();
      this.attachEventListeners();
      if (this.activeTab === 'assets') {
        this.setupVideoThumbnails();
      }
    });

    window.electronAPI.on?.('menu:toggleSearch', () => {
      const searchBar = document.getElementById('searchBar') as HTMLInputElement;
      if (searchBar) {
        searchBar.focus();
        searchBar.select();
      }
    });


    // Preferences menu
    window.electronAPI.on?.('menu:preferences', () => {
      this.showPreferencesDialog();
    });

    // Assets menu
    window.electronAPI.on?.('menu:processAll', () => {
      this.handleProcessAll();
    });

    window.electronAPI.on?.('menu:stopProcessing', () => {
      // Stop processing is handled by the processing queue
      console.log('[Menu] Stop processing requested');
    });

    window.electronAPI.on?.('menu:refreshAssets', () => {
      if (this.currentFolder) {
        this.loadMediaFiles(this.currentFolder);
        this.loadAssetTags();
        this.render();
        this.attachEventListeners();
        this.setupVideoThumbnails();
      }
    });

    // Help menu
    window.electronAPI.on?.('menu:showShortcuts', () => {
      alert(`Keyboard Shortcuts:

File:
  Ctrl/Cmd+N - New Workspace
  Ctrl/Cmd+O - Open Workspace
  Ctrl/Cmd+W - Close Workspace
  Ctrl/Cmd+I - Import Folder

View:
  Ctrl/Cmd+1 - Grid View
  Ctrl/Cmd+2 - Table View
  Ctrl/Cmd+F - Focus Search
  Ctrl/Cmd+Shift+F - Toggle AI Search
  F5 - Refresh Assets

Assets:
  Ctrl/Cmd+P - Process All Assets
  Ctrl/Cmd+Shift+P - Stop Processing`);
    });

    window.electronAPI.on?.('menu:reportIssue', () => {
      console.log('[Menu] Report issue requested');
      // Could open a GitHub issue or email
    });
  }

  private setupVLMEventListeners() {
    // Queue status updates
    const cleanupQueue = window.electronAPI.vlm.onQueueUpdated((status) => {
      const wasProcessing = this.queueStatus.processing > 0;
      this.queueStatus = status;
      this.updateQueueStatusUI();
      // Re-render if processing state changed (to show/hide stop button)
      if (wasProcessing !== (status.processing > 0)) {
        this.render();
        this.attachEventListeners();
      }
    });
    this.cleanupFunctions.push(cleanupQueue);

    // Asset completed - update tags
    const cleanupCompleted = window.electronAPI.vlm.onAssetCompleted((data) => {
      console.log('[VLM] Asset completed:', data.path);
      this.assetTags[data.path] = {
        tags: data.tags,
        caption: data.caption,
        status: 'completed',
      };
      this.updateAssetTagsUI(data.path);
      
      // Update the file in mediaFiles
      const file = this.mediaFiles.find(f => f.path === data.path);
      if (file) {
        file.tags = data.tags;
        file.caption = data.caption;
        file.processingStatus = 'completed';
      }
    });
    this.cleanupFunctions.push(cleanupCompleted);

    // Asset processing
    const cleanupProcessing = window.electronAPI.vlm.onAssetProcessing((data) => {
      console.log('[VLM] Asset processing:', data.path);
      if (this.assetTags[data.path]) {
        this.assetTags[data.path].status = 'processing';
      } else {
        this.assetTags[data.path] = { tags: [], caption: null, status: 'processing' };
      }
      this.updateAssetTagsUI(data.path);
    });
    this.cleanupFunctions.push(cleanupProcessing);

    // Asset failed
    const cleanupFailed = window.electronAPI.vlm.onAssetFailed((data) => {
      console.log('[VLM] Asset failed:', data.path, data.error);
      if (this.assetTags[data.path]) {
        this.assetTags[data.path].status = 'failed';
      }
      this.updateAssetTagsUI(data.path);
    });
    this.cleanupFunctions.push(cleanupFailed);

    // Models loading
    const cleanupLoading = window.electronAPI.vlm.onModelsLoading((data) => {
      console.log('[VLM] Loading model:', data.model);
      this.modelsLoading = true;
      this.loadingModel = data.model;
      this.updateModelsStatusUI();
    });
    this.cleanupFunctions.push(cleanupLoading);

    // Models ready
    const cleanupReady = window.electronAPI.vlm.onModelsReady(() => {
      console.log('[VLM] Models ready');
      this.modelsReady = true;
      this.modelsLoading = false;
      this.loadingModel = '';
      this.updateModelsStatusUI();
    });
    this.cleanupFunctions.push(cleanupReady);

    // Models failed (e.g. PyTorch not installed)
    const cleanupFailedModels =
      window.electronAPI.vlm.onModelsFailed?.((data) => {
        this.modelsReady = false;
        this.modelsLoading = false;
        this.loadingModel = '';
        this.modelsFailedMessage = data?.error ?? 'AI unavailable';
        this.updateModelsStatusUI();
      });
    if (cleanupFailedModels) this.cleanupFunctions.push(cleanupFailedModels);
  }

  private updateQueueStatusUI() {
    const statusEl = document.getElementById('vlmQueueStatus');
    if (statusEl) {
      const { pending, processing, completed } = this.queueStatus;
      if (pending > 0 || processing > 0) {
        statusEl.innerHTML = `
          <div class="queue-status active">
            <span class="spinner"></span>
            <span>Processing: ${processing} | Pending: ${pending} | Done: ${completed}</span>
          </div>
        `;
      } else {
        statusEl.innerHTML = completed > 0 
          ? `<div class="queue-status done">AI Tagged: ${completed} assets</div>`
          : '';
      }
    }
  }

  private async refreshQueueStatus() {
    try {
      this.queueStatus = await window.electronAPI.vlm.getQueueStatus();
      this.updateQueueStatusUI();
      this.render(); // Re-render to update button visibility
    } catch (error) {
      console.error('[VLM] Error refreshing queue status:', error);
    }
  }

  private updateModelsStatusUI() {
    const statusEl = document.getElementById('vlmModelsStatus');
    if (statusEl) {
      if (this.modelsLoading) {
        statusEl.innerHTML = `
          <div class="models-status loading">
            <span class="spinner"></span>
            <span>Loading: ${this.loadingModel}</span>
          </div>
        `;
      } else if (this.modelsReady) {
        statusEl.innerHTML = `<div class="models-status ready">AI Ready</div>`;
      } else if (this.modelsFailedMessage) {
        statusEl.innerHTML = `
          <div class="models-status unavailable" title="${this.modelsFailedMessage}">
            AI unavailable
          </div>
        `;
      } else {
        statusEl.innerHTML = '';
      }
    }
  }

  private updateAssetTagsUI(assetPath: string) {
    const mediaItem = document.querySelector(`.media-item[data-path="${CSS.escape(assetPath)}"]`);
    if (mediaItem) {
      const tagsContainer = mediaItem.querySelector('.media-tags');
      const statusIndicator = mediaItem.querySelector('.processing-indicator');
      const tagInfo = this.assetTags[assetPath];
      
      if (tagInfo) {
        // Update status indicator
        if (statusIndicator) {
          if (tagInfo.status === 'processing') {
            statusIndicator.innerHTML = '<span class="spinner-small"></span>';
            statusIndicator.classList.add('visible');
          } else {
            statusIndicator.classList.remove('visible');
          }
        }

        // Update tags
        if (tagsContainer && tagInfo.tags.length > 0) {
          tagsContainer.innerHTML = tagInfo.tags.slice(0, 3).map(tag => 
            `<span class="tag">${tag}</span>`
          ).join('');
          if (tagInfo.tags.length > 3) {
            tagsContainer.innerHTML += `<span class="tag-more">+${tagInfo.tags.length - 3}</span>`;
          }
        }
      }
    }

  }

  private render() {
    const app = document.getElementById('app');
    if (!app) return;

    // Show home screen if no workspace is selected
    if (!this.currentWorkspace) {
      app.innerHTML = this.renderHomeScreen();
      return;
    }

    // Show workspace content with tabs
    const allMediaFiles = this.mediaFiles.filter(f => !f.isDirectory && window.electronAPI.isMedia(f.name));

    app.innerHTML = `
      <div class="assets-manager">
        <!-- Top Navigation (Adobe-style premium bar) -->
        <div class="top-nav">
          <div class="nav-brand">
            <button id="homeBtn" class="nav-icon-btn" title="Home">${navIcons.home}</button>
            <span class="brand-icon">${navIcons.brand}</span>
            <span class="brand-text">Assets</span>
          </div>

          <div class="tab-nav-inline">
            <button class="tab-btn ${this.activeTab === 'assets' ? 'active' : ''}" data-tab="assets">Asset Manager</button>
            <button class="tab-btn ${this.activeTab === 'editor' ? 'active' : ''}" data-tab="editor">Video Editor</button>
          </div>

          ${this.activeTab === 'assets' ? `
            <div class="search-wrapper">
              <span class="search-icon">${navIcons.search}</span>
              <input type="text" id="searchBar" class="search-bar" placeholder="Search assets..." value="${this.searchQuery}"/>
              ${this.isSearchingWithAI ? `<span class="search-loading">${navIcons.loading}</span>` : ''}
            </div>
          ` : '<div class="search-wrapper"></div>'}

          <div class="nav-actions">
            ${this.activeTab === 'assets' ? `
              <div class="view-toggle">
                <button id="viewGridBtn" class="view-btn ${this.viewMode === 'grid' ? 'active' : ''}" title="Grid view">${navIcons.grid}</button>
                <button id="viewTableBtn" class="view-btn ${this.viewMode === 'table' ? 'active' : ''}" title="Table view">${navIcons.table}</button>
              </div>
              <div id="vlmQueueStatus"></div>
              <div id="vlmModelsStatus"></div>
              ${this.queueStatus.processing > 0 ? `
                <button id="stopProcessingBtn" class="btn-action stop" title="Stop processing">${navIcons.stop}</button>
              ` : `
                <button id="processAllBtn" class="btn-action" title="Auto-tag all assets">${navIcons.lightning}</button>
              `}
              <button id="queueViewBtn" class="btn-action" title="View processing queue">${navIcons.queue}</button>
            ` : ''}
          </div>
        </div>

        <!-- Info Bar -->
        <div class="info-bar">
          <span class="workspace-name-badge">${this.currentWorkspace.name}</span>
          <button class="workspace-context-btn" title="Edit workspace context prompt" data-action="edit-context">${navIcons.settings}</button>
          ${this.activeTab === 'assets' ? `
            <span class="asset-count">${allMediaFiles.length} assets</span>
            <span class="folder-path">${this.currentFolder}</span>
          ` : ''}
        </div>

        <!-- Content -->
        <div class="content ${this.activeTab === 'editor' ? 'content--full' : ''}">
          ${this.activeTab === 'assets' 
            ? (this.mediaFiles.length === 0 
                ? '<div class="empty-state"><p>No media files found</p></div>'
                : this.renderContent())
            : this.renderVideoEditor()
          }
        </div>
        
        <!-- Modal -->
        <div id="previewModal" class="modal">
          <div class="modal-content">
            <span class="close">&times;</span>
            <div id="previewContent" class="preview-content"></div>
            <div id="previewInfo" class="preview-info"></div>
          </div>
        </div>
      </div>
    `;

    // Update status displays after render
    this.updateQueueStatusUI();
    this.updateModelsStatusUI();
  }

  private renderHomeScreen(): string {
    const displayWorkspaces = this.workspaces.slice(0, 5);
    return `
      <div class="home-screen home-screen--cursor">
        <div class="home-content home-content--cursor">
          <div class="home-header--cursor">
            <div class="home-logo--cursor">
              <span class="logo-icon--cursor">${navIcons.brand}</span>
              <span class="logo-text--cursor">SAM</span>
            </div>
            <div class="home-settings-link--cursor">
              <span class="home-edition--cursor">Assets</span>
              <a href="#" id="homeSettingsLink" class="home-settings-anchor--cursor">Settings</a>
            </div>
          </div>
          
          <div class="home-actions--cursor">
            <button id="openWorkspaceBtn" class="home-action-card--cursor">
              <span class="action-icon--cursor">${navIcons.folderOpen}</span>
              <span class="action-title--cursor">Open project</span>
            </button>
            <button id="createWorkspaceBtn" class="home-action-card--cursor">
              <span class="action-icon--cursor">${navIcons.clone}</span>
              <span class="action-title--cursor">New workspace</span>
            </button>
            <button id="importFolderBtn" class="home-action-card--cursor">
              <span class="action-icon--cursor">${navIcons.ssh}</span>
              <span class="action-title--cursor">Import folder</span>
            </button>
          </div>
          
          ${displayWorkspaces.length > 0 ? `
            <div class="home-section--cursor">
              <div class="home-section-grid--cursor">
                <div class="home-section-col--cursor">
                  <h2 class="home-section-title--cursor">Recent projects</h2>
                  <div class="home-workspace-list--cursor">
                    ${displayWorkspaces.map(workspace => `
                      <div class="home-workspace-item--cursor" data-workspace-id="${workspace.id}">
                        <span class="home-workspace-name--cursor">${this.escapeHtml(workspace.name)}</span>
                      </div>
                    `).join('')}
                  </div>
                </div>
                <div class="home-section-col--cursor home-section-col-right--cursor">
                  <h2 class="home-section-title--cursor">
                    ${this.workspaces.length > 0 ? `<a href="#" class="home-view-all--cursor">View all (${this.workspaces.length})</a>` : ''}
                  </h2>
                  <div class="home-workspace-paths--cursor">
                    ${displayWorkspaces.map(workspace => `
                      <div class="home-workspace-path-item--cursor" data-workspace-id="${workspace.id}">
                        <span class="home-workspace-path--cursor">${this.escapeHtml(this.shortenPath(workspace.folder_path))}</span>
                      </div>
                    `).join('')}
                  </div>
                </div>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  private shortenPath(path: string): string {
    try {
      const home = typeof process !== 'undefined' && process.env
        ? (process.platform === 'win32' ? process.env.USERPROFILE : process.env.HOME) || ''
        : '';
      if (home && path.startsWith(home)) {
        return '~' + path.slice(home.length);
      }
    } catch {
      // process may not be available in renderer
    }
    return path;
  }

  private renderVideoEditor(): string {
    return `<div id="video-editor-root" class="video-editor-container" style="height:100%"></div>`;
  }

  private videoEditorRoot: ReturnType<typeof createRoot> | null = null;

  private mountVideoEditor(): void {
    const el = document.getElementById('video-editor-root');
    if (!el || !window.electronAPI?.isVideo) return;
    if (this.videoEditorRoot) {
      this.unmountVideoEditor();
    }
    const assetTags: Record<string, { tags: string[]; caption: string | null; status: string | null }> = {};
    for (const [path, info] of Object.entries(this.assetTags)) {
      assetTags[path] = {
        tags: Array.isArray(info?.tags) ? info.tags : [],
        caption: info?.caption ?? null,
        status: info?.status ?? null,
      };
    }
    this.videoEditorRoot = createRoot(el);
    this.videoEditorRoot.render(
      React.createElement(VideoEditor, {
        videoAssets: [],
        assetTags,
        workspaceFolder: this.currentFolder,
      })
    );
  }

  private unmountVideoEditor(): void {
    const el = document.getElementById('video-editor-root');
    if (el && this.videoEditorRoot) {
      this.videoEditorRoot.unmount();
      this.videoEditorRoot = null;
    }
  }

  private renderContent(): string {
    const filteredFiles = this.getFilteredFiles();
    
    if (filteredFiles.length === 0) {
      return '<div class="empty-state"><p>No media files found</p></div>';
    }

    // Reset page if search changed
    if (this.searchQuery) {
      this.currentPage = 0;
    }

    if (this.viewMode === 'table') {
      // Table view with pagination for performance
      const totalPages = Math.ceil(filteredFiles.length / this.itemsPerPage);
      const startIndex = this.currentPage * this.itemsPerPage;
      const endIndex = Math.min(startIndex + this.itemsPerPage, filteredFiles.length);
      const paginatedFiles = filteredFiles.slice(startIndex, endIndex);
      return this.renderTableView(paginatedFiles) + (totalPages > 1 ? this.renderPagination(totalPages) : '');
    }

    // Grid view with pagination for performance
    const totalPages = Math.ceil(filteredFiles.length / this.itemsPerPage);
    const startIndex = this.currentPage * this.itemsPerPage;
    const endIndex = Math.min(startIndex + this.itemsPerPage, filteredFiles.length);
    const paginatedFiles = filteredFiles.slice(startIndex, endIndex);

    return `
      <div class="content-area">
        <div id="mediaGrid" class="media-grid">
          ${this.renderMediaGrid(paginatedFiles)}
        </div>
        ${totalPages > 1 ? this.renderPagination(totalPages) : ''}
      </div>
    `;
  }

  private renderPagination(totalPages: number): string {
    const prevDisabled = this.currentPage === 0 ? 'disabled' : '';
    const nextDisabled = this.currentPage >= totalPages - 1 ? 'disabled' : '';
    
    return `
      <div class="pagination">
        <button class="pagination-btn" id="prevPage" ${prevDisabled}>
          ← Previous
        </button>
        <span class="pagination-info">
          Page ${this.currentPage + 1} of ${totalPages} (${this.getFilteredFiles().length} total)
        </span>
        <button class="pagination-btn" id="nextPage" ${nextDisabled}>
          Next →
        </button>
      </div>
    `;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private renderMediaGrid(files: MediaFile[]): string {
    return files
      .map((file, index) => {
        const isImage = window.electronAPI.isImage(file.name);
        const isVideo = window.electronAPI.isVideo(file.name);
        const fileUrl = window.electronAPI.getFileUrl(file.path);
        const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
        
        const tagInfo = this.assetTags[file.path];
        const tags = tagInfo?.tags || file.tags || [];
        const status = tagInfo?.status || file.processingStatus;
        
        const timestampResult = this.timestampSearchResults.find((r) => r.path === file.path);
        let searchMatchHtml = '';
        if (timestampResult && timestampResult.matches.length > 0) {
          const firstMatch = timestampResult.matches[0];
          const timeStr = this.formatTimestamp(firstMatch.timestamp);
          const shortCaption =
            firstMatch.caption.length > 72
              ? this.escapeHtml(firstMatch.caption.slice(0, 72).trim()) + '…'
              : this.escapeHtml(firstMatch.caption);
          searchMatchHtml = `
            <div class="search-match-inline">
              <span class="match-timestamp">${timeStr}</span>
              <span class="match-caption">${shortCaption}</span>
            </div>`;
          if (timestampResult.matches.length > 1) {
            const timelineId = 'timeline-' + String(index).replace(/[^a-zA-Z0-9-_]/g, '_');
            searchMatchHtml += `
              <button type="button" class="expand-timeline-btn" data-path="${file.path}" data-timeline-id="${timelineId}">
                +${timestampResult.matches.length - 1}
              </button>
              <div class="timeline-matches" id="${timelineId}" style="display: none;">
                ${timestampResult.matches
                  .slice(1)
                  .map(
                    (m) => `
                  <div class="timeline-match-item">
                    <span class="match-timestamp">${this.formatTimestamp(m.timestamp)}</span>
                    <span class="match-caption">${this.escapeHtml(m.caption.length > 80 ? m.caption.slice(0, 80) + '…' : m.caption)}</span>
                  </div>`
                  )
                  .join('')}
              </div>`;
          }
        }
        
        // Use lazy loading for videos - only load when visible
        return `
          <div class="media-item" data-path="${file.path}" data-lazy-load="true">
            <div class="media-preview">
              ${isImage 
                ? `<img src="${fileUrl}" alt="${file.name}" loading="lazy" />`
                : isVideo
                ? `<video data-src="${fileUrl}" muted preload="none" data-timestamp="${index * 10}" loading="lazy"></video>
                   <div class="play-overlay">▷</div>
                   <div class="timestamp" data-duration>--:--</div>`
                : ''
              }
              <div class="processing-indicator ${status === 'processing' ? 'visible' : ''}">
                ${status === 'processing' ? '<span class="spinner-small"></span>' : ''}
              </div>
              ${status === 'completed' ? '<div class="ai-indicator" title="AI Tagged">⚡</div>' : ''}
            </div>
            <div class="media-info">
              <div class="media-name" title="${file.name}">${this.getDisplayName(file.name)}</div>
              <div class="media-tags">
                ${tags.slice(0, 2).map(tag => `<span class="tag">${tag}</span>`).join('')}
                ${tags.length > 2 ? `<span class="tag-more">+${tags.length - 2}</span>` : ''}
              </div>
              ${searchMatchHtml}
              <div class="media-meta">
                <span>${sizeMB} MB</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  private renderTableView(files: MediaFile[]): string {
    return `
      <div class="table-view-container">
        <table class="assets-table">
          <thead>
            <tr>
              <th class="col-thumbnail">Thumbnail</th>
              <th class="col-filename">Filename</th>
              <th class="col-description">Description</th>
              <th class="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${files.map((file, index) => {
              const isImage = window.electronAPI.isImage(file.name);
              const isVideo = window.electronAPI.isVideo(file.name);
              const fileUrl = window.electronAPI.getFileUrl(file.path);
              const tagInfo = this.assetTags[file.path];
              const tags = tagInfo?.tags || file.tags || [];
              const caption = tagInfo?.caption || file.caption || '';
              const status = tagInfo?.status || file.processingStatus;
              const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
              const timestampResult = this.timestampSearchResults.find((r) => r.path === file.path);
              const firstMatch = timestampResult?.matches[0];
              const matchDesc = firstMatch
                ? ` [${this.formatTimestamp(firstMatch.timestamp)}] ${firstMatch.caption}${timestampResult && timestampResult.matches.length > 1 ? ` (+${timestampResult.matches.length - 1} more)` : ''}`
                : '';
              // Combine caption and tags into description
              const description = caption || this.generateDescription(file);
              const tagsText = tags.length > 0 ? tags.join(', ') : '';
              let fullDescription = tagsText ? `${description} [Tags: ${tagsText}]` : description;
              if (matchDesc) fullDescription += matchDesc;
              
              return `
                <tr class="table-row ${this.featuredFile?.path === file.path ? 'selected' : ''}" data-path="${file.path}">
                  <td class="col-thumbnail">
                    <div class="table-thumbnail">
                      ${isImage 
                        ? `<img src="${fileUrl}" alt="${file.name}" loading="lazy" />`
                        : isVideo
                        ? `<video src="${fileUrl}" muted preload="none" data-src="${fileUrl}" data-timestamp="${index * 10}"></video>
                           <div class="play-overlay-small">▷</div>`
                        : ''
                      }
                      ${status === 'processing' ? '<div class="table-processing"><span class="spinner-small"></span></div>' : ''}
                      ${status === 'completed' ? '<div class="table-ai-badge">⚡</div>' : ''}
                    </div>
                  </td>
                  <td class="col-filename">
                    <div class="filename-cell">
                      <div class="filename-main">${this.getDisplayName(file.name)}</div>
                      <div class="filename-meta">${sizeMB} MB</div>
                    </div>
                  </td>
                  <td class="col-description">
                    <div class="description-cell">
                      ${fullDescription}
                    </div>
                  </td>
                  <td class="col-actions">
                    <button class="table-action-btn" data-action="preview" data-path="${file.path}" title="Preview">👁</button>
                    <button class="table-action-btn" data-action="retag" data-path="${file.path}" title="Re-tag">↻</button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  private getFilteredFiles(): MediaFile[] {
    let files = this.mediaFiles.filter((file) => 
      !file.isDirectory && window.electronAPI.isMedia(file.name)
    );

    // If we have search results from database, use them
    if (this.searchQuery && this.searchQuery.length >= 2 && this.searchResults.length > 0) {
      const resultPaths = new Set(this.searchResults.map(r => r.path));
      files = files.filter(file => resultPaths.has(file.path));
      // Sort by search score (if available)
      files.sort((a, b) => {
        const aResult = this.searchResults.find(r => r.path === a.path);
        const bResult = this.searchResults.find(r => r.path === b.path);
        const aScore = aResult?.score || 0;
        const bScore = bResult?.score || 0;
        return bScore - aScore;
      });
    } else if (this.searchQuery && this.searchQuery.length >= 2 && !this.isSearchingWithAI && this.searchResults.length === 0) {
      // Fallback to filename search - only after search has completed with no database results
      // Don't do filename filtering while waiting (isSearchingWithAI is true)
      const query = this.searchQuery.toLowerCase();
      files = files.filter(file => 
        file.name.toLowerCase().includes(query)
      );
    }
    // If isSearchingWithAI is true, show all files until search completes (no filtering during delay)

    return files;
  }

  private getDisplayName(filename: string): string {
    // Remove extension and clean up
    const name = filename.replace(/\.[^/.]+$/, '');
    // Replace underscores and dashes with spaces
    return name.replace(/[_-]/g, ' ').trim() || filename;
  }

  private generateDescription(file: MediaFile): string {
    const name = this.getDisplayName(file.name);
    // Generate a simple description based on filename
    return `${name} - Media file captured on ${new Date(file.modified).toLocaleDateString()}.`;
  }

  private formatDuration(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return '--:--';
    }
    const totalSeconds = Math.floor(seconds);
    const minutes = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${minutes}:${String(secs).padStart(2, '0')}`;
  }

  private attachEventListeners() {
    // Home screen event listeners
    if (!this.currentWorkspace) {
      const openFolder = () => this.handleSelectFolder();

      document.getElementById('openWorkspaceBtn')?.addEventListener('click', openFolder);
      document.getElementById('createWorkspaceBtn')?.addEventListener('click', openFolder);
      document.getElementById('importFolderBtn')?.addEventListener('click', openFolder);

      document.getElementById('homeSettingsLink')?.addEventListener('click', (e) => {
        e.preventDefault();
        this.showPreferencesDialog();
      });

      // Workspace item clicks (both name and path columns)
      document.querySelectorAll('.home-workspace-item--cursor, .home-workspace-path-item--cursor').forEach(item => {
        const workspaceId = parseInt(item.getAttribute('data-workspace-id') || '0');
        const workspace = this.workspaces.find(w => w.id === workspaceId);
        if (workspace) {
          item.addEventListener('click', async () => {
            await this.openWorkspace(workspace);
          });
        }
      });

      return; // Don't attach other listeners when showing home screen
    }

    // Tab navigation
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const tab = btn.getAttribute('data-tab');
        if (tab === 'assets' || tab === 'editor') {
          if (tab === 'assets' && this.activeTab === 'editor') {
            this.unmountVideoEditor();
          }
          this.activeTab = tab;
          this.render();
          this.attachEventListeners();
          if (tab === 'assets') {
            this.setupVideoThumbnails();
          }
          if (tab === 'editor') {
            this.mountVideoEditor();
          }
        }
      });
    });

    // Home button
    const homeBtn = document.getElementById('homeBtn');
    homeBtn?.addEventListener('click', () => {
      this.unmountVideoEditor();
      this.currentWorkspace = null;
      this.currentFolder = null;
      this.mediaFiles = [];
      this.featuredFile = null;
      this.render();
      this.attachEventListeners();
    });

    // Workspace context button
    const contextBtn = document.querySelector('.workspace-context-btn');
    contextBtn?.addEventListener('click', () => {
      if (this.currentWorkspace) {
        this.showWorkspaceContextDialog();
      }
    });

    // Select folder button (for adding assets to current workspace)
    const selectFolderBtn = document.getElementById('selectFolderBtn');
    selectFolderBtn?.addEventListener('click', () => this.handleSelectFolder());

    // Queue view button
    const queueViewBtn = document.getElementById('queueViewBtn');
    queueViewBtn?.addEventListener('click', () => {
      this.showQueueView();
    });

    // Stop processing button
    const stopProcessingBtn = document.getElementById('stopProcessingBtn');
    stopProcessingBtn?.addEventListener('click', async () => {
      await this.handleStopProcessing();
    });

    // Search bar - only search on Enter key press
    const searchBar = document.getElementById('searchBar') as HTMLInputElement;
    if (searchBar) {
      // Create input handler to just update the query value (no search)
      if (!this.searchInputHandler) {
        this.searchInputHandler = (e: Event) => {
          const newQuery = (e.target as HTMLInputElement).value;
          const previousQueryLength = this.searchQuery.length;
          
          // Update search query state (non-blocking, no render)
          this.searchQuery = newQuery;
          
          // Only clear search and render if transitioning from valid search (2+ chars) to invalid (<2 chars)
          // This prevents renders when typing first characters or building up a new query
          if (newQuery.length < 2) {
            // Check if we're transitioning FROM a valid search TO invalid (not just starting to type)
            const wasClearingValidSearch = previousQueryLength >= 2;
            const hadActiveResults = this.searchResults.length > 0 || this.isSearchingWithAI;
            
            if (this.searchTimeout) {
              clearTimeout(this.searchTimeout);
              this.searchTimeout = null;
            }
            this.isSearchingWithAI = false;
            this.searchResults = [];
            this.timestampSearchResults = [];
            this.lastSearchQuery = '';
            this.updateSearchLoadingUI(false);
            
            // Only render if we're actually clearing a valid search (going from 2+ chars to <2 chars)
            // This prevents reload when typing first character or building new query
            // Check if search input is focused - if so, preserve focus after render
            const searchInputFocused = document.activeElement === e.target;
            if (wasClearingValidSearch || hadActiveResults) {
              if (searchInputFocused) {
                // Use immediate render with focus restoration for better UX
                this.render();
                this.attachEventListeners();
                const newSearchBar = document.getElementById('searchBar') as HTMLInputElement;
                if (newSearchBar) {
                  requestAnimationFrame(() => {
                    newSearchBar.focus();
                    const cursorPos = newQuery.length;
                    if (newSearchBar.setSelectionRange) {
                      newSearchBar.setSelectionRange(cursorPos, cursorPos);
                    }
                  });
                }
                if (this.activeTab === 'assets') {
                  this.setupVideoThumbnails();
                }
              } else {
                this.debouncedRender();
              }
            }
          }
        };
      }
      
      // Create Enter key handler for search (once)
      if (!this.searchKeyDownHandler) {
        this.searchKeyDownHandler = (e: KeyboardEvent) => {
          if (e.key === 'Enter') {
            const newQuery = (e.target as HTMLInputElement).value;
            this.searchQuery = newQuery;
            
            // Only search if query is at least 2 characters
            if (newQuery.length >= 2 && newQuery !== this.lastSearchQuery) {
              // Clear previous timeout if any
              if (this.searchTimeout) {
                clearTimeout(this.searchTimeout);
                this.searchTimeout = null;
              }
              
              // Trigger search immediately on Enter
              this.isSearchingWithAI = true;
              this.updateSearchLoadingUI(true);
              this.lastSearchQuery = newQuery;
              this.performSearch();
            }
          }
        };
      }
      
      // Always reattach to the new element (after render creates new DOM)
      // Remove any existing listeners first to avoid duplicates
      if (this.searchInputHandler) {
        searchBar.removeEventListener('input', this.searchInputHandler as EventListener);
      }
      if (this.searchKeyDownHandler) {
        searchBar.removeEventListener('keydown', this.searchKeyDownHandler);
      }
      
      // Add listeners
      searchBar.addEventListener('input', this.searchInputHandler, { passive: true });
      searchBar.addEventListener('keydown', this.searchKeyDownHandler);
    }


    // View toggle buttons
    const viewGridBtn = document.getElementById('viewGridBtn');
    viewGridBtn?.addEventListener('click', () => {
      this.viewMode = 'grid';
      this.currentPage = 0; // Reset pagination
      this.render();
      this.attachEventListeners();
      this.setupVideoThumbnails();
    });

    const viewTableBtn = document.getElementById('viewTableBtn');
    viewTableBtn?.addEventListener('click', () => {
      this.viewMode = 'table';
      this.currentPage = 0; // Reset pagination
      this.render();
      this.attachEventListeners();
      this.setupVideoThumbnails();
    });

    // Process all button
    const processAllBtn = document.getElementById('processAllBtn');
    processAllBtn?.addEventListener('click', () => this.handleProcessAll());

    // Pagination buttons
    const prevPageBtn = document.getElementById('prevPage');
    prevPageBtn?.addEventListener('click', () => {
      if (this.currentPage > 0) {
        this.currentPage--;
        this.render();
        this.attachEventListeners();
        this.setupVideoThumbnails();
        // Scroll to top of grid
        const mediaGrid = document.getElementById('mediaGrid');
        if (mediaGrid) {
          mediaGrid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });

    const nextPageBtn = document.getElementById('nextPage');
    nextPageBtn?.addEventListener('click', () => {
      const filteredFiles = this.getFilteredFiles();
      const totalPages = Math.ceil(filteredFiles.length / this.itemsPerPage);
      if (this.currentPage < totalPages - 1) {
        this.currentPage++;
        this.render();
        this.attachEventListeners();
        this.setupVideoThumbnails();
        // Scroll to top of grid
        const mediaGrid = document.getElementById('mediaGrid');
        if (mediaGrid) {
          mediaGrid.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });

    // Expand timeline button (search timestamp matches)
    document.querySelectorAll('.expand-timeline-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const timelineId = btn.getAttribute('data-timeline-id');
        const path = btn.getAttribute('data-path');
        if (timelineId) {
          const timeline = document.getElementById(timelineId);
          if (timeline) {
            const isHidden = timeline.style.display === 'none';
            timeline.style.display = isHidden ? 'block' : 'none';
            const result = path ? this.timestampSearchResults.find((r) => r.path === path) : null;
            btn.textContent = isHidden
              ? (result ? `Hide matches` : 'Hide matches')
              : (result ? `+${result.matches.length - 1} more matches` : '+ more matches');
          }
        }
      });
    });

    // Media item clicks
    document.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.expand-timeline-btn')) return;
      const mediaItem = (e.target as HTMLElement).closest('.media-item');
      if (mediaItem) {
        const filePath = mediaItem.getAttribute('data-path');
        if (filePath) {
          const file = this.mediaFiles.find((f) => f.path === filePath);
          if (file) {
            this.featuredFile = file;
            this.showPreview(file);
          }
        }
      }

      // Table row clicks
      const tableRow = (e.target as HTMLElement).closest('.table-row');
      if (tableRow && !(e.target as HTMLElement).closest('.table-action-btn')) {
        const filePath = tableRow.getAttribute('data-path');
        if (filePath) {
          const file = this.mediaFiles.find((f) => f.path === filePath);
          if (file) {
            this.featuredFile = file;
            this.showPreview(file);
          }
        }
      }

      // Table action buttons
      const actionBtn = (e.target as HTMLElement).closest('.table-action-btn');
      if (actionBtn) {
        e.stopPropagation();
        const action = actionBtn.getAttribute('data-action');
        const filePath = actionBtn.getAttribute('data-path');
        if (filePath) {
          const file = this.mediaFiles.find((f) => f.path === filePath);
          if (file) {
            if (action === 'preview') {
              this.featuredFile = file;
              this.showPreview(file);
            } else if (action === 'retag') {
              this.handleRegenerateTags(filePath);
            }
          }
        }
      }
    });

    // Close modal
    const modal = document.getElementById('previewModal');
    const closeBtn = modal?.querySelector('.close');
    
    const closeModal = () => {
      // Pause any playing video in the modal
      const video = modal?.querySelector('video');
      if (video) {
        video.pause();
        video.currentTime = 0; // Reset to beginning
      }
      modal?.classList.remove('active');
    };
    
    closeBtn?.addEventListener('click', closeModal);

    modal?.addEventListener('click', (e) => {
      if (e.target === modal) {
        closeModal();
      }
    });
    
    // Close modal on Escape key
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modal?.classList.contains('active')) {
        closeModal();
      }
    };
    document.addEventListener('keydown', handleEscape);

    // Setup video thumbnails after render
    setTimeout(() => this.setupVideoThumbnails(), 100);
  }

  private async performSearch() {
    if (!this.searchQuery || this.searchQuery.length < 2) {
      this.searchResults = [];
      this.isSearchingWithAI = false;
      this.updateSearchLoadingUI(false);
      this.debouncedRender();
      return;
    }

    try {
      console.log('[Search] Performing timestamp search for:', this.searchQuery);
      this.timestampSearchResults = await window.electronAPI.vlm.searchWithTimestamps(this.searchQuery);
      this.searchResults = this.timestampSearchResults.map((r) => ({
        path: r.path,
        tags: [],
        caption: r.matches[0]?.caption ?? null,
        score: r.totalScore,
      }));
      console.log('[Search] Found', this.timestampSearchResults.length, 'results with timestamps');
    } catch (error) {
      console.error('[Search] Error:', error);
      this.searchResults = [];
      this.timestampSearchResults = [];
      // Show error state (optional - could add error indicator)
    } finally {
      // Always update UI state regardless of success/failure
      this.isSearchingWithAI = false;
      this.updateSearchLoadingUI(false);
      this.debouncedRender();
    }
  }

  private renderTimeout: ReturnType<typeof setTimeout> | null = null;
  private debouncedRender() {
    if (this.renderTimeout) {
      clearTimeout(this.renderTimeout);
    }
    
    // Check if search input has focus before rendering
    const searchBar = document.getElementById('searchBar') as HTMLInputElement;
    const hadSearchFocus = searchBar && document.activeElement === searchBar;
    
    // Use requestAnimationFrame for smoother rendering
    this.renderTimeout = setTimeout(() => {
      requestAnimationFrame(() => {
        this.render();
        this.attachEventListeners();
        
        // Restore focus to search input if it had focus before
        if (hadSearchFocus) {
          const newSearchBar = document.getElementById('searchBar') as HTMLInputElement;
          if (newSearchBar) {
            // Use setTimeout to ensure DOM is ready
            setTimeout(() => {
              newSearchBar.focus();
              // Restore cursor position if possible
              const cursorPos = this.searchQuery.length;
              if (newSearchBar.setSelectionRange) {
                newSearchBar.setSelectionRange(cursorPos, cursorPos);
              }
            }, 0);
          }
        }
        
        if (this.activeTab === 'assets') {
          this.setupVideoThumbnails();
        }
      });
    }, 100); // Increased debounce for render
  }

  private updateSearchLoadingUI(isLoading: boolean) {
    const searchWrapper = document.querySelector('.search-wrapper');
    if (!searchWrapper) return;
    
    let loadingIndicator = searchWrapper.querySelector('.search-loading');
    if (isLoading && !loadingIndicator) {
      loadingIndicator = document.createElement('span');
      loadingIndicator.className = 'search-loading';
      loadingIndicator.textContent = '⟳';
      searchWrapper.appendChild(loadingIndicator);
    } else if (!isLoading && loadingIndicator) {
      loadingIndicator.remove();
    }
  }

  private async handleProcessAll() {
    if (!this.currentFolder) return;

    try {
      console.log('[VLM] Queueing folder for processing:', this.currentFolder);
      const result = await window.electronAPI.vlm.queueFolder(this.currentFolder);
      
      if (result.success) {
        console.log('[VLM] Queued', result.queued, 'assets');
      } else {
        console.error('[VLM] Failed to queue folder:', result.error);
        alert('Failed to start processing: ' + result.error);
      }
    } catch (error) {
      console.error('[VLM] Error queuing folder:', error);
      alert('Error starting processing');
    }
  }

  private async handleRegenerateTags(assetPath: string) {
    try {
      console.log('[VLM] Regenerating tags for:', assetPath);
      const result = await window.electronAPI.vlm.queueAsset(assetPath, true);
      
      if (!result.success) {
        console.error('[VLM] Failed to queue asset:', result.error);
      }
    } catch (error) {
      console.error('[VLM] Error queuing asset:', error);
    }
  }

  private async handleStopProcessing() {
    try {
      console.log('[VLM] Stopping processing');
      const result = await window.electronAPI.vlm.stopProcessing();
      
      if (result.success) {
        this.showNotification('Processing will stop after current item completes');
        // Refresh status immediately and then periodically until stopped
        this.refreshQueueStatus();
        const checkInterval = setInterval(() => {
          this.refreshQueueStatus();
          if (this.queueStatus.processing === 0) {
            clearInterval(checkInterval);
          }
        }, 1000);
        // Stop checking after 30 seconds
        setTimeout(() => clearInterval(checkInterval), 30000);
      } else {
        console.error('[VLM] Failed to stop processing:', result.error);
        this.showNotification('Failed to stop processing: ' + (result.error || 'Unknown error'));
      }
    } catch (error) {
      console.error('[VLM] Error stopping processing:', error);
      this.showNotification('Error stopping processing');
    }
  }

  private async showQueueView() {
    try {
      const queueItems = await window.electronAPI.vlm.getQueueItems();
      
      // Create queue view modal
      const modal = document.createElement('div');
      modal.className = 'preferences-modal active';
      modal.innerHTML = `
        <div class="preferences-content" style="max-width: 800px; max-height: 80vh;">
          <div class="preferences-header">
            <h2>Processing Queue</h2>
            <button class="preferences-close">&times;</button>
          </div>
          <div class="preferences-body" style="overflow-y: auto; max-height: calc(80vh - 120px);">
            ${queueItems.processing.length > 0 ? `
              <div class="queue-section">
                <h3 class="queue-section-title processing">Processing (${queueItems.processing.length})</h3>
                <div class="queue-list">
                  ${queueItems.processing.map(item => {
                    const fileName = item.path.split(/[/\\]/).pop() || item.path;
                    return `
                    <div class="queue-item processing">
                      <span class="queue-item-icon">⏳</span>
                      <div class="queue-item-info">
                        <div class="queue-item-name">${fileName}</div>
                        <div class="queue-item-path">${item.path}</div>
                      </div>
                      <span class="queue-item-type">${item.type}</span>
                    </div>
                  `;
                  }).join('')}
                </div>
              </div>
            ` : ''}
            
            ${queueItems.pending.length > 0 ? `
              <div class="queue-section">
                <h3 class="queue-section-title pending">Pending (${queueItems.pending.length})</h3>
                <div class="queue-list">
                  ${queueItems.pending.slice(0, 50).map(item => {
                    const fileName = item.path.split(/[/\\]/).pop() || item.path;
                    return `
                    <div class="queue-item pending">
                      <span class="queue-item-icon">⏸</span>
                      <div class="queue-item-info">
                        <div class="queue-item-name">${fileName}</div>
                        <div class="queue-item-path">${item.path}</div>
                      </div>
                      <span class="queue-item-type">${item.type}</span>
                    </div>
                  `;
                  }).join('')}
                  ${queueItems.pending.length > 50 ? `<div class="queue-more">... and ${queueItems.pending.length - 50} more</div>` : ''}
                </div>
              </div>
            ` : ''}
            
            ${queueItems.failed.length > 0 ? `
              <div class="queue-section">
                <h3 class="queue-section-title failed">Failed (${queueItems.failed.length})</h3>
                <div class="queue-list">
                  ${queueItems.failed.map(item => {
                    const fileName = item.path.split(/[/\\]/).pop() || item.path;
                    return `
                    <div class="queue-item failed">
                      <span class="queue-item-icon">❌</span>
                      <div class="queue-item-info">
                        <div class="queue-item-name">${fileName}</div>
                        <div class="queue-item-path">${item.path}</div>
                      </div>
                      <span class="queue-item-type">${item.type}</span>
                      <button class="queue-item-retry" data-path="${item.path}" title="Retry">↻</button>
                    </div>
                  `;
                  }).join('')}
                </div>
              </div>
            ` : ''}
            
            ${queueItems.processing.length === 0 && queueItems.pending.length === 0 && queueItems.failed.length === 0 ? `
              <div class="queue-empty">
                <p>No items in queue</p>
              </div>
            ` : ''}
          </div>
          <div class="preferences-footer">
            <button class="btn btn-secondary preferences-close">Close</button>
            <button class="btn btn-secondary" id="reprocessKeyframesBtn" title="Generate keyframe embeddings for existing videos (enables timestamp search)">Generate Keyframe Embeddings</button>
            <button class="btn btn-primary" id="refreshQueueBtn">Refresh</button>
          </div>
        </div>
      `;
      
      document.body.appendChild(modal);
      
      // Close button
      const closeBtn = modal.querySelector('.preferences-close');
      closeBtn?.addEventListener('click', () => {
        modal.remove();
      });
      
      // Refresh button
      const refreshBtn = modal.querySelector('#refreshQueueBtn');
      refreshBtn?.addEventListener('click', () => {
        modal.remove();
        this.showQueueView();
      });

      // Generate keyframe embeddings (one-time for existing videos)
      const reprocessBtn = modal.querySelector('#reprocessKeyframesBtn');
      reprocessBtn?.addEventListener('click', async () => {
        (reprocessBtn as HTMLButtonElement).disabled = true;
        (reprocessBtn as HTMLButtonElement).textContent = 'Generating…';
        try {
          const result = await window.electronAPI.vlm.reprocessForKeyframes();
          if (result.success) {
            this.showNotification(`Keyframe embeddings generated for ${result.processed ?? 0} videos.`);
          } else {
            this.showNotification(`Failed: ${result.error ?? 'Unknown error'}`, true);
          }
        } finally {
          (reprocessBtn as HTMLButtonElement).disabled = false;
          (reprocessBtn as HTMLButtonElement).textContent = 'Generate Keyframe Embeddings';
        }
      });
      
      // Retry buttons
      modal.querySelectorAll('.queue-item-retry').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const assetPath = (e.target as HTMLElement).getAttribute('data-path');
          if (assetPath) {
            await this.handleRegenerateTags(assetPath);
            modal.remove();
            this.showQueueView();
          }
        });
      });
      
      // Close on backdrop click
      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          modal.remove();
        }
      });
      
      // Close on Escape key
      const handleEscape = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          modal.remove();
          document.removeEventListener('keydown', handleEscape);
        }
      };
      document.addEventListener('keydown', handleEscape);
    } catch (error) {
      console.error('Error showing queue view:', error);
      this.showNotification('Error loading queue view');
    }
  }

  private setupVideoThumbnails() {
    // Clean up previous observer
    if (this.intersectionObserver) {
      this.intersectionObserver.disconnect();
    }

    // Create Intersection Observer for lazy loading videos
    this.intersectionObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const mediaItem = entry.target as HTMLElement;
          const video = mediaItem.querySelector('video[data-src]') as HTMLVideoElement;
          
          if (video && video.dataset.src) {
            // Load video source when visible
            video.src = video.dataset.src;
            video.preload = 'metadata';
            video.removeAttribute('data-src');
            
            const timestamp = parseInt(video.getAttribute('data-timestamp') || '0');
            const durationElement = video.parentElement?.querySelector('[data-duration]');
            
            video.addEventListener('loadedmetadata', () => {
              if (durationElement) {
                durationElement.textContent = this.formatDuration(video.duration);
              }
              if (video.duration > timestamp) {
                video.currentTime = Math.min(timestamp, video.duration * 0.1);
              }
            }, { once: true });

            // Try to seek immediately if metadata is already loaded
            if (video.readyState >= 1) {
              if (durationElement) {
                durationElement.textContent = this.formatDuration(video.duration);
              }
              if (video.duration > timestamp) {
                video.currentTime = Math.min(timestamp, video.duration * 0.1);
              }
            }
            
            // Stop observing once loaded
            this.intersectionObserver?.unobserve(mediaItem);
          }
        }
      });
    }, {
      rootMargin: '100px' // Start loading 100px before entering viewport
    });

    // Observe all media items with lazy-load attribute
    document.querySelectorAll('.media-item[data-lazy-load="true"]').forEach(item => {
      this.intersectionObserver?.observe(item);
    });

    // Handle videos that are already loaded (no data-src)
    document.querySelectorAll('.media-preview video:not([data-src])').forEach((video) => {
      const videoElement = video as HTMLVideoElement;
      const timestamp = parseInt(videoElement.getAttribute('data-timestamp') || '0');
      const durationElement = videoElement.parentElement?.querySelector('[data-duration]');
      
      if (videoElement.readyState >= 1) {
        if (durationElement) {
          durationElement.textContent = this.formatDuration(videoElement.duration);
        }
        if (videoElement.duration > timestamp) {
          videoElement.currentTime = Math.min(timestamp, videoElement.duration * 0.1);
        }
      } else {
        videoElement.addEventListener('loadedmetadata', () => {
          if (durationElement) {
            durationElement.textContent = this.formatDuration(videoElement.duration);
          }
          if (videoElement.duration > timestamp) {
            videoElement.currentTime = Math.min(timestamp, videoElement.duration * 0.1);
          }
        }, { once: true });
      }
    });

    // Handle table view videos with lazy loading (data-src) using a single observer
    const tableVideos = document.querySelectorAll('.table-thumbnail video[data-src]');
    if (tableVideos.length > 0) {
      // Create a single observer for all table rows
      const tableObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const row = entry.target as HTMLElement;
            const vid = row.querySelector('video[data-src]') as HTMLVideoElement;
            
            if (vid && vid.dataset.src) {
              // Load video source when row is visible
              vid.src = vid.dataset.src;
              vid.preload = 'metadata';
              vid.removeAttribute('data-src');
              
              const timestamp = parseInt(vid.getAttribute('data-timestamp') || '0');
              vid.addEventListener('loadedmetadata', () => {
                if (vid.duration > timestamp) {
                  vid.currentTime = Math.min(timestamp, vid.duration * 0.1);
                }
              }, { once: true });
              
              // Try to seek immediately if metadata is already loaded
              if (vid.readyState >= 1 && vid.duration > timestamp) {
                vid.currentTime = Math.min(timestamp, vid.duration * 0.1);
              }
              
              tableObserver.unobserve(row);
            }
          }
        });
      }, {
        rootMargin: '100px'
      });
      
      // Observe all table rows containing lazy videos
      tableVideos.forEach(video => {
        const tableRow = (video as HTMLElement).closest('.table-row');
        if (tableRow) {
          tableObserver.observe(tableRow);
        }
      });
    }

    // Set video thumbnails for table view videos already loaded (no data-src)
    document.querySelectorAll('.table-thumbnail video:not([data-src])').forEach((video) => {
      const videoElement = video as HTMLVideoElement;
      const timestamp = parseInt(videoElement.getAttribute('data-timestamp') || '0');
      
      if (videoElement.readyState >= 1 && videoElement.duration > timestamp) {
        videoElement.currentTime = Math.min(timestamp, videoElement.duration * 0.1);
      } else {
        videoElement.addEventListener('loadedmetadata', () => {
          if (videoElement.duration > timestamp) {
            videoElement.currentTime = Math.min(timestamp, videoElement.duration * 0.1);
          }
        }, { once: true });
      }
    });
  }

  private async loadWorkspaces() {
    try {
      this.workspaces = await window.electronAPI.workspace.getAll();
    } catch (error) {
      console.error('Error loading workspaces:', error);
      this.workspaces = [];
    }
  }

  private async openWorkspace(workspace: Workspace) {
    try {
      this.currentFolder = workspace.folder_path;
      this.currentWorkspace = workspace;
      this.activeTab = 'assets'; // Default to assets tab
      this.featuredFile = null;
      
      await this.loadMediaFiles(workspace.folder_path);
      await this.loadAssetTags();
      this.render();
      this.attachEventListeners();
      this.setupVideoThumbnails();
    } catch (error) {
      console.error('Error opening workspace:', error);
      alert('Failed to open workspace. Please try again.');
    }
  }

  private async handleSelectFolder() {
    try {
      const folderPath = await window.electronAPI.selectFolder();
      if (folderPath) {
        // Create or update workspace
        const workspace = await window.electronAPI.workspace.upsert(folderPath);
        
        this.currentFolder = folderPath;
        this.currentWorkspace = workspace;
        this.activeTab = 'assets'; // Default to assets tab
        this.featuredFile = null;
        
        await this.loadMediaFiles(folderPath);
        await this.loadAssetTags();
        await this.loadWorkspaces(); // Refresh workspace list
        this.render();
        this.attachEventListeners();
        this.setupVideoThumbnails();
      }
    } catch (error) {
      console.error('Error selecting folder:', error);
      alert('Failed to select folder. Please try again.');
    }
  }

  private async loadMediaFiles(folderPath: string) {
    try {
      const files = await window.electronAPI.readDirectory(folderPath);
      this.mediaFiles = files.filter((file) => 
        !file.isDirectory && window.electronAPI.isMedia(file.name)
      );
    } catch (error) {
      console.error('Error loading media files:', error);
      this.mediaFiles = [];
    }
  }

  private async loadAssetTags() {
    if (this.mediaFiles.length === 0) return;

    try {
      const paths = this.mediaFiles.map(f => f.path);
      const tagsData = await window.electronAPI.vlm.getAssetsTags(paths);
      
      this.assetTags = tagsData;
      
      // Update mediaFiles with tag data
      for (const file of this.mediaFiles) {
        const tagInfo = tagsData[file.path];
        if (tagInfo) {
          file.tags = tagInfo.tags;
          file.caption = tagInfo.caption;
          file.processingStatus = tagInfo.status;
        }
      }
      
      console.log('[VLM] Loaded tags for', Object.keys(tagsData).length, 'assets');
    } catch (error) {
      console.error('Error loading asset tags:', error);
    }
  }

  /**
   * Format timestamp in seconds to MM:SS or HH:MM:SS format
   */
  private formatTimestamp(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
  }

  /**
   * Find transcript segments that overlap with a given timestamp
   */
  private findOverlappingTranscripts(
    timestamp: number,
    segments: Array<{ text: string; start_time: number; end_time: number }>
  ): Array<{ text: string; start_time: number; end_time: number }> {
    return segments.filter(
      seg => seg.start_time <= timestamp && timestamp <= seg.end_time
    );
  }

  private async showPreview(file: MediaFile) {
    const modal = document.getElementById('previewModal');
    const previewContent = document.getElementById('previewContent');
    const previewInfo = document.getElementById('previewInfo');

    if (!modal || !previewContent || !previewInfo) return;

    const fileUrl = window.electronAPI.getFileUrl(file.path);
    const isImage = window.electronAPI.isImage(file.name);
    const isVideo = window.electronAPI.isVideo(file.name);
    const sizeMB = (file.size / (1024 * 1024)).toFixed(2);

    if (isImage) {
      previewContent.innerHTML = `<img src="${fileUrl}" alt="${file.name}" />`;
    } else if (isVideo) {
      previewContent.innerHTML = `
        <video controls autoplay>
          <source src="${fileUrl}" type="video/${file.name.split('.').pop()}">
          Your browser does not support the video tag.
        </video>
      `;
    }

    // Get tag info
    const tagInfo = this.assetTags[file.path] || { tags: [], caption: null, status: null };
    const tags = tagInfo.tags || file.tags || [];
    const caption = tagInfo.caption || file.caption;

    // Get transcript for videos
    let transcript = '';
    let timelineData: { keyframes: Array<{ frame_time: number; caption: string }>; segments: Array<{ text: string; start_time: number; end_time: number }> } | null = null;
    
    if (isVideo) {
      try {
        const transcriptData = await window.electronAPI.vlm.getTranscript(file.path);
        transcript = transcriptData.fullText;
        
        // Get timeline data (keyframes + segments)
        timelineData = await window.electronAPI.vlm.getVideoTimeline(file.path);
      } catch (e) {
        console.error('Error loading transcript/timeline:', e);
      }
    }

    // Build timeline HTML for videos
    let timelineHTML = '';
    if (isVideo && timelineData) {
      const { keyframes, segments } = timelineData;
      
      if (keyframes.length > 0 || segments.length > 0) {
        timelineHTML = '<div class="info-section"><span class="info-label">Timeline:</span>';
        
        // Show keyframes with linked transcripts
        if (keyframes.length > 0) {
          timelineHTML += '<div class="timeline-keyframes" style="margin-top: 8px;">';
          timelineHTML += '<strong style="display: block; margin-bottom: 8px;">Keyframes:</strong>';
          
          for (const kf of keyframes) {
            const timeStr = this.formatTimestamp(kf.frame_time);
            const overlappingSegs = this.findOverlappingTranscripts(kf.frame_time, segments);
            
            timelineHTML += `<div class="timeline-item" style="margin-bottom: 12px; padding: 8px; background: #f5f5f5; border-radius: 4px;">`;
            timelineHTML += `<div style="font-weight: 600; color: #333; margin-bottom: 4px;">${timeStr}</div>`;
            timelineHTML += `<div style="color: #666; font-size: 0.9em; margin-bottom: 4px;">${kf.caption || '(no caption)'}</div>`;
            
            if (overlappingSegs.length > 0) {
              timelineHTML += `<div style="color: #888; font-size: 0.85em; font-style: italic; margin-top: 4px; padding-left: 8px; border-left: 2px solid #ccc;">`;
              timelineHTML += overlappingSegs.map(seg => 
                `"${seg.text}"`
              ).join(' ');
              timelineHTML += `</div>`;
            }
            
            timelineHTML += `</div>`;
          }
          
          timelineHTML += '</div>';
        }
        
        // Show transcript segments with timestamps
        if (segments.length > 0) {
          timelineHTML += '<div class="timeline-transcript" style="margin-top: 16px;">';
          timelineHTML += '<strong style="display: block; margin-bottom: 8px;">Transcript Segments:</strong>';
          
          for (const seg of segments) {
            const startStr = this.formatTimestamp(seg.start_time);
            const endStr = this.formatTimestamp(seg.end_time);
            
            timelineHTML += `<div class="transcript-segment" style="margin-bottom: 8px; padding: 6px; background: #fafafa; border-radius: 4px;">`;
            timelineHTML += `<span style="color: #666; font-size: 0.85em; font-weight: 600;">[${startStr} – ${endStr}]</span> `;
            timelineHTML += `<span style="color: #333;">${seg.text}</span>`;
            timelineHTML += `</div>`;
          }
          
          timelineHTML += '</div>';
        }
        
        timelineHTML += '</div>';
      }
    }

    previewInfo.innerHTML = `
      <div class="preview-header">
        <h3>${file.name}</h3>
        <button id="modalRegenerateBtn" class="btn btn-small" data-path="${file.path}">↻ Re-tag</button>
      </div>
      
      ${caption ? `
        <div class="info-section">
          <span class="info-label">AI Caption:</span>
          <p class="ai-caption">${caption}</p>
        </div>
      ` : ''}
      
      ${tags.length > 0 ? `
        <div class="info-section">
          <span class="info-label">Tags:</span>
          <div class="preview-tags">
            ${tags.map(tag => `<span class="tag">${tag}</span>`).join('')}
          </div>
        </div>
      ` : ''}
      
      ${transcript ? `
        <div class="info-section">
          <span class="info-label">Full Transcript:</span>
          <p class="ai-transcript">${transcript}</p>
        </div>
      ` : ''}
      
      ${timelineHTML}
      
      <div class="info-row">
        <span class="info-label">Size:</span>
        <span>${sizeMB} MB</span>
      </div>
      <div class="info-row">
        <span class="info-label">Modified:</span>
        <span>${new Date(file.modified).toLocaleString()}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Path:</span>
        <span class="info-path">${file.path}</span>
      </div>
    `;

    // Attach regenerate button listener in modal
    const modalRegenerateBtn = document.getElementById('modalRegenerateBtn');
    modalRegenerateBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const path = modalRegenerateBtn.getAttribute('data-path');
      if (path) {
        this.handleRegenerateTags(path);
      }
    });

    modal.classList.add('active');
  }
}

// Initialize the assets manager when DOM is ready
function initApp() {
  console.log('initApp called, document.readyState:', document.readyState);
  console.log('electronAPI available:', !!window.electronAPI);
  
  const app = document.getElementById('app');
  console.log('app element found:', !!app);
  
  // Check if electronAPI is available
  if (!window.electronAPI) {
    console.error('Electron API is not available. Make sure the preload script is loaded.');
    if (app) {
      app.innerHTML = `
        <div style="padding: 2rem; text-align: center; color: #e0e0e0; background: #1a1a1a;">
          <h1>⚠️ Error</h1>
          <p>Electron API is not available. Please restart the application.</p>
          <p style="color: #666; font-size: 0.9rem;">Check DevTools console for more details.</p>
        </div>
      `;
    }
    return;
  }

  try {
    new AssetsManager();
    console.log('AssetsManager initialized successfully');
  } catch (error) {
    console.error('Error initializing AssetsManager:', error);
    if (app) {
      app.innerHTML = `
        <div style="padding: 2rem; text-align: center; color: #e0e0e0; background: #1a1a1a;">
          <h1>⚠️ Initialization Error</h1>
          <p>${error}</p>
        </div>
      `;
    }
  }
}

console.log('Setting up initialization, readyState:', document.readyState);

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
