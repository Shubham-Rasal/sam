import './index.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { VideoEditor } from './editor/VideoEditor';
import { SettingsModal } from './editor/SettingsModal';
import { readGlobalSettings } from './settings/global-settings';
import { relativePathFromWorkspace } from './editor/workspace-path-utils';
import { navIcons, navBrandImg } from './nav-icons';

console.log('Renderer script loaded!');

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
      extractSubtitles: (videoPath: string) => Promise<Array<{ text: string; start: number; end: number }>>;
      getAssetsWithTags: (paths: string[]) => Promise<Array<{ path: string; tags: string[] }>>;
      getUnderstandingStatuses: (paths: string[]) => Promise<Record<string, { hasUnderstanding: boolean; segmentCount: number; processingStatus: string }>>;
      getAssetPreviewDetails: (assetPath: string) => Promise<{
        inDatabase: boolean;
        tags: string[];
        captions: string[];
        transcriptPreview: string;
        understanding: { hasUnderstanding: boolean; segmentCount: number; processingStatus: string };
      }>;
      getSegmentsForPaths: (paths: string[]) => Promise<Array<{
        path: string;
        segmentIndex: number;
        startTime: number;
        endTime: number;
        description: string | null;
        tags: string[];
      }>>;

      vlm?: {
        search?: (
          query: string
        ) => Promise<Array<{ path: string; tags: string[]; caption: string | null; score: number }>>;
      };
      isImage: (fileName: string) => boolean;
      isVideo: (fileName: string) => boolean;
      isAudio: (fileName: string) => boolean;
      isMedia: (fileName: string) => boolean;
      getPathForFile: (file: File) => string;
      workspace: {
        getAll: () => Promise<Workspace[]>;
        getByPath: (folderPath: string) => Promise<Workspace | null>;
        upsert: (folderPath: string, name?: string) => Promise<Workspace | null>;
        updateName: (workspaceId: number, name: string) => Promise<{ success: boolean; error?: string }>;
        updateContext: (workspaceId: number, contextPrompt: string | null) => Promise<{ success: boolean; error?: string }>;
        delete: (workspaceId: number) => Promise<{ success: boolean; error?: string }>;
        readSettings: (workspaceFolder: string) => Promise<unknown | null>;
        writeSettings: (
          workspaceFolder: string,
          data: unknown
        ) => Promise<{ success: boolean; error?: string }>;
        pickMediaFiles: () => Promise<string[] | null>;
        importMediaFiles: (
          workspaceFolder: string,
          sourcePaths: string[]
        ) => Promise<{
          success: boolean;
          error?: string;
          imported: Array<{ path: string; name: string; size: number; type: 'image' | 'video' }>;
        }>;
      };
      editor?: {
        parsePrompt: (prompt: string) => Promise<{ searchQuery: string; action: string; explanation?: string }>;
        syncSpec?: (payload: {
          spec: unknown;
          currentTime: number;
          workspaceFolder: string | null;
          selectedClipId?: string | null;
          selectedTrackId?: string | null;
          selectedClipIds?: string[];
        }) => Promise<void>;
        render: (
          spec: import('./editor/types').EditSpec,
          outputPath: string,
          options?: { width?: number; height?: number }
        ) => Promise<void>;
        cancelRender: () => void;
        onProgress: (callback: (data: import('./editor/types').RenderProgress) => void) => () => void;
        selectOutputPath: () => Promise<string | null>;
        showItemInFolder: (filePath: string) => Promise<void>;
        selectAudioFile: () => Promise<string | null>;
        selectImageFile: () => Promise<string | null>;
        saveProject?: (workspaceFolder: string | null, state: unknown) => Promise<{ success: boolean; error?: string }>;
        loadProject?: (workspaceFolder: string | null) => Promise<unknown>;
        getStoryPlan?: () => Promise<unknown>;
        updateStoryPlan?: (plan: unknown) => Promise<{ ok: boolean }>;
      };
      agent?: {
        getModels?: () => Promise<string[]>;
        getCurrentModel?: () => Promise<string>;
        setModel?: (modelId: string) => Promise<{ success: boolean; error?: string }>;
        send: (params: {
          prompt: string;
          sessionId: string;
          spec: unknown;
          currentTime: number;
          workspaceFolder: string | null;
          agentMode?: 'explore' | 'edit';
        }) => Promise<void>;
        fetchHistory?: (workspaceFolder: string | null) => Promise<{ sessionId: string; messages: Array<{ role: 'user' | 'assistant' | 'tool'; text: string; toolName?: string }> }>;
        listSessions?: (workspaceFolder: string | null) => Promise<Array<{ id: string; title: string; updatedAt: number }>>;
        loadSession?: (payload: {
          sessionId: string;
          workspaceFolder: string | null;
        }) => Promise<{
          sessionId: string;
          messages: Array<{ role: 'user' | 'assistant' | 'tool'; text: string; toolName?: string }>;
        }>;
        cancel: () => Promise<void>;
        newSession: (sessionId: string) => Promise<void>;
        getCurrentSessionId?: () => Promise<string | null>;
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
        onPermissionPending?: (callback: (data: {
          permissionId: string;
          sessionId: string;
          title: string;
          type: string;
          metadata: Record<string, unknown>;
          promptBody?: string;
        }) => void) => () => void;
        onApplyEdit?: (callback: (data: { type: string; params: unknown }) => void) => () => void;
        onPlanUpdate?: (callback: (data: unknown) => void) => () => void;
      };
      videoUnderstanding?: {
        enqueue: (assetPath: string, options?: { workspaceId?: number | null; workspaceFolder?: string | null }) => Promise<{ queuePosition: number }>;
        retrySegment: (assetPath: string, segmentIndex: number, options?: { workspaceId?: number | null; workspaceFolder?: string | null }) => Promise<void>;
        getStatus: (assetPath: string) => Promise<{ hasUnderstanding: boolean; segmentCount: number; processingStatus: string }>;
        getQueueStatus: () => Promise<Array<{ assetPath: string; queuePosition: number }>>;
        removeFromQueue: (assetPath: string) => Promise<boolean>;
        resumeAnalysisQueue: () => Promise<void>;
        clearQueue: () => Promise<number>;
        onProgress: (callback: (data: { assetPath: string; status: string; segmentIndex?: number; totalSegments?: number; message?: string; error?: string }) => void) => () => void;
      };
      keyframeSearch?: (query: string) => Promise<Array<{ path: string; matches: Array<{ frameTime: number; caption: string }> }>>;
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

class SamApp {
  private currentFolder: string | null = null;
  private currentWorkspace: Workspace | null = null;
  private mediaFiles: MediaFile[] = [];
  private featuredFile: MediaFile | null = null;
  private searchQuery = '';
  private viewMode: 'grid' | 'table' = 'grid';
  private activeTab: 'assets' | 'editor' = 'assets';
  private workspaces: Workspace[] = [];
  private itemsPerPage = readGlobalSettings().itemsPerPage;
  private currentPage = 0;
  private intersectionObserver: IntersectionObserver | null = null;
  private searchDebounceDelay = readGlobalSettings().searchDebounceMs;
  private searchResults: MediaFile[] = [];
  private searchTimeout: ReturnType<typeof setTimeout> | null = null;
  private searchInputHandler: ((e: Event) => void) | null = null;
  private searchKeyDownHandler: ((e: KeyboardEvent) => void) | null = null;
  private lastSearchQuery = '';

  // Video understanding state
  private assetsWithTags: Record<string, string[]> = {};
  private understandingStatuses: Record<string, { hasUnderstanding: boolean; segmentCount: number; processingStatus: string }> = {};
  /** Queue positions (assetPath -> queuePosition) for "Queued" badge */
  private queuePositions: Record<string, number> = {};
  /** Full queue from main process for queue panel UI */
  private queueItems: Array<{ assetPath: string; queuePosition: number }> = [];
  private queuePanelCollapsed = false;

  // Search timestamp matches (for expand-timeline UI)
  private timestampSearchResults: Array<{ path: string; matches: Array<unknown> }> = [];
  /** Per-segment search results (assetPath -> matches) */
  private segmentMatchResults: Array<{ path: string; matches: Array<{ frameTime: number; caption: string }> }> = [];

  /** Segments for table view (clips with tags + explanation) */
  private tableSegments: Array<{
    path: string;
    segmentIndex: number;
    startTime: number;
    endTime: number;
    description: string | null;
    tags: string[];
  }> = [];

  // Event cleanup functions
  private cleanupFunctions: Array<() => void> = [];

  private settingsModalRoot: ReturnType<typeof createRoot> | null = null;
  private settingsModalContainer: HTMLDivElement | null = null;

  constructor() {
    this.init();
  }

  private async init() {
    // Load configuration from localStorage
    this.loadConfiguration();
    
    this.setupMenuEventListeners();
    this.setupVideoUnderstandingListeners();
    
    // Load workspaces
    await this.loadWorkspaces();
    
    this.render();
    this.attachEventListeners();
  }

  private setupVideoUnderstandingListeners() {
    const unsub = window.electronAPI.videoUnderstanding?.onProgress?.((data: {
      assetPath: string;
      status: string;
      queuePosition?: number;
      totalQueued?: number;
      message?: string;
      error?: string;
    }) => {
      const baseName = data.assetPath.split(/[/\\]/).pop() ?? data.assetPath;

      if (data.status === 'queued' && data.queuePosition != null) {
        this.queuePositions[data.assetPath] = data.queuePosition;
      }

      this.understandingStatuses[data.assetPath] = {
        hasUnderstanding: data.status === 'completed',
        segmentCount: data.totalSegments ?? this.understandingStatuses[data.assetPath]?.segmentCount ?? 0,
        processingStatus:
          data.status === 'completed'
            ? 'completed'
            : data.status === 'failed'
              ? 'failed'
              : data.status === 'queued'
                ? 'queued'
                : 'processing',
      };

      if (data.status === 'completed') {
        delete this.queuePositions[data.assetPath];
        this.showNotification(`Analysis complete: ${baseName}`);
      }

      if (data.status === 'failed') {
        delete this.queuePositions[data.assetPath];
        const isCancel =
          data.message === 'Cancelled' ||
          data.error === 'Cancelled' ||
          data.message?.includes('Cancel');
        if (!isCancel) {
          this.showNotification(`Analysis failed: ${data.error ?? data.message ?? 'Unknown error'}`);
        }
      }

      if (data.status === 'completed' || data.status === 'failed') {
        this.fetchAssetsData();
      }
      this.refreshQueueStatus().then(() => {
        if (this.activeTab === 'assets' && this.viewMode === 'table') {
          this.fetchTableSegments();
        } else {
          this.render();
          this.attachEventListeners();
          if (this.activeTab === 'assets') this.setupVideoThumbnails();
        }
      });
    });
    if (unsub) {
      this.cleanupFunctions.push(unsub);
    }
  }

  private async fetchAssetsData() {
    const videoPaths = this.mediaFiles
      .filter((f) => !f.isDirectory && window.electronAPI.isVideo(f.name))
      .map((f) => f.path);
    if (videoPaths.length === 0) {
      this.assetsWithTags = {};
      this.understandingStatuses = {};
      await this.refreshQueueStatus();
      return;
    }
    try {
      const [assetsWithTagsList, statuses] = await Promise.all([
        window.electronAPI.getAssetsWithTags(videoPaths),
        window.electronAPI.getUnderstandingStatuses?.(videoPaths) ?? Promise.resolve({}),
      ]);
      this.assetsWithTags = {};
      for (const a of assetsWithTagsList) {
        this.assetsWithTags[a.path] = a.tags ?? [];
      }
      this.understandingStatuses = statuses ?? {};
      await this.refreshQueueStatus();
    } catch (err) {
      console.error('[SAM] fetchAssetsData error:', err);
    }
  }

  private async refreshQueueStatus() {
    try {
      const items = await window.electronAPI.videoUnderstanding?.getQueueStatus?.() ?? [];
      this.queueItems = items;
    } catch {
      this.queueItems = [];
    }
  }

  private async fetchTableSegments() {
    // Always fetch from ALL videos with understanding — search filtering happens at display time
    const videoPaths = this.mediaFiles
      .filter((f) => !f.isDirectory && window.electronAPI.isVideo(f.name))
      .filter((f) => (this.understandingStatuses[f.path]?.hasUnderstanding) === true)
      .map((f) => f.path);
    if (videoPaths.length === 0) {
      this.tableSegments = [];
      this.render();
      this.attachEventListeners();
      if (this.activeTab === 'assets') this.setupVideoThumbnails();
      return;
    }
    try {
      this.tableSegments = await window.electronAPI.getSegmentsForPaths(videoPaths);
    } catch {
      this.tableSegments = [];
    }
    const maxPage = Math.max(0, Math.ceil(this.getFilteredTableSegments().length / this.itemsPerPage) - 1);
    if (this.currentPage > maxPage) this.currentPage = maxPage;
    this.render();
    this.attachEventListeners();
    if (this.activeTab === 'assets') this.setupVideoThumbnails();
  }

  /** Filter table segments by search: semantic (keyframe) + text match on description/tags */
  private getFilteredTableSegments(): Array<{
    path: string;
    segmentIndex: number;
    startTime: number;
    endTime: number;
    description: string | null;
    tags: string[];
  }> {
    const q = this.searchQuery?.toLowerCase().trim() ?? '';
    if (q.length < 2) return this.tableSegments;

    // Semantic search: when keyframeSearch returned matches, filter to those segments
    if (this.segmentMatchResults.length > 0) {
      const matchFrameTimesByPath = new Map<string, Set<number>>();
      for (const r of this.segmentMatchResults) {
        matchFrameTimesByPath.set(r.path, new Set(r.matches.map((m) => m.frameTime)));
      }
      const semanticMatches = this.tableSegments.filter((seg) => {
        const matchTimes = matchFrameTimesByPath.get(seg.path);
        if (!matchTimes) return false;
        return [...matchTimes].some((ft) => ft >= seg.startTime && ft < seg.endTime);
      });
      if (semanticMatches.length > 0) return semanticMatches;
    }

    // Text search: filter by description or tags containing the query
    const textMatches = this.tableSegments.filter((seg) => {
      const desc = (seg.description ?? '').toLowerCase();
      const tagMatch = seg.tags.some((t) => t.toLowerCase().includes(q));
      return desc.includes(q) || tagMatch;
    });
    // If no text matches, show all segments so user can see their indexed clips
    return textMatches.length > 0 ? textMatches : this.tableSegments;
  }

  private loadConfiguration() {
    try {
      const g = readGlobalSettings();
      this.searchDebounceDelay = g.searchDebounceMs;
      this.itemsPerPage = g.itemsPerPage;
    } catch (error) {
      console.error('Error loading configuration:', error);
    }
  }

  private closeSettingsModal() {
    if (this.settingsModalRoot) {
      this.settingsModalRoot.render(null);
    }
  }

  private applyAfterSettingsSave() {
    const g = readGlobalSettings();
    this.searchDebounceDelay = g.searchDebounceMs;
    this.itemsPerPage = g.itemsPerPage;
    this.render();
    this.attachEventListeners();
    if (this.activeTab === 'assets') {
      this.setupVideoThumbnails();
    }
  }

  private openSettingsModal() {
    if (!this.settingsModalContainer) {
      this.settingsModalContainer = document.createElement('div');
      this.settingsModalContainer.id = 'sam-settings-root';
      document.body.appendChild(this.settingsModalContainer);
    }
    if (!this.settingsModalRoot) {
      this.settingsModalRoot = createRoot(this.settingsModalContainer);
    }
    this.settingsModalRoot.render(
      React.createElement(SettingsModal, {
        open: true,
        onClose: () => this.closeSettingsModal(),
        workspaceFolder: this.currentFolder,
        workspaceId: this.currentWorkspace?.id ?? null,
        workspaceName: this.currentWorkspace?.name ?? null,
        onAfterSave: () => this.applyAfterSettingsSave(),
      })
    );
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
      if (this.activeTab === 'editor') {
        window.dispatchEvent(new CustomEvent('sam:open-settings'));
        return;
      }
      this.openSettingsModal();
    });

    // Assets menu
    window.electronAPI.on?.('menu:refreshAssets', () => {
      if (this.currentFolder) {
        this.loadMediaFiles(this.currentFolder);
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
  F5 - Refresh Assets`);
    });

    window.electronAPI.on?.('menu:reportIssue', () => {
      console.log('[Menu] Report issue requested');
      // Could open a GitHub issue or email
    });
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
      <div class="sam-app">
        <!-- Unified thin navbar -->
        <div class="unified-nav">
          <div class="nav-brand">
            <button id="homeBtn" class="nav-icon-btn" title="Home">${navIcons.home}</button>
            <span class="brand-icon">${navBrandImg}</span>
            <span class="brand-text">SAM</span>
          </div>

          <div class="tab-nav-inline">
            <button class="tab-btn ${this.activeTab === 'assets' ? 'active' : ''}" data-tab="assets">Asset Manager</button>
            <button class="tab-btn ${this.activeTab === 'editor' ? 'active' : ''}" data-tab="editor">Video Editor</button>
          </div>

          ${this.activeTab === 'assets' ? `<span class="workspace-name-badge workspace-name-badge--inline">${this.currentWorkspace.name}</span>` : ''}

          ${this.activeTab === 'assets' ? `
            <div class="search-wrapper">
              <span class="search-icon">${navIcons.search}</span>
              <input type="text" id="searchBar" class="search-bar" placeholder="Search assets..." value="${this.searchQuery}"/>
            </div>
            <span class="asset-count">${allMediaFiles.length} assets</span>
            <span class="folder-path folder-path--inline">${this.currentFolder}</span>
          ` : ''}

          ${this.activeTab === 'assets' ? `
            <div class="nav-actions">
              <div class="view-toggle">
                <button id="viewGridBtn" class="view-btn ${this.viewMode === 'grid' ? 'active' : ''}" title="Grid view">${navIcons.grid}</button>
                <button id="viewTableBtn" class="view-btn ${this.viewMode === 'table' ? 'active' : ''}" title="Table view">${navIcons.table}</button>
              </div>
            </div>
          ` : '<div id="editor-nav-slot" class="editor-nav-slot"></div>'}

          <button class="nav-icon-btn workspace-context-btn workspace-context-btn--inline" title="Edit workspace context prompt" data-action="edit-context">${navIcons.settings}</button>
        </div>

        <!-- Content -->
        <div class="content ${this.activeTab === 'editor' ? 'content--full' : ''}">
          ${this.activeTab === 'assets' 
            ? (this.mediaFiles.length === 0 
                ? '<div class="empty-state"><p>No assets found in this workspace</p></div>'
                : this.renderContent())
            : this.renderVideoEditor()
          }
        </div>
        ${this.activeTab === 'assets' ? this.renderQueuePanel() : ''}
        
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
  }

  private formatTimeRange(startSec: number, endSec: number): string {
    return `${this.formatTimestamp(startSec)} – ${this.formatTimestamp(endSec)}`;
  }

  private renderHomeScreen(): string {
    const displayWorkspaces = this.workspaces.slice(0, 5);
    return `
      <div class="home-screen home-screen--cursor">
        <div class="home-content home-content--cursor">
          <div class="home-header--cursor">
            <div class="home-logo--cursor">
              <span class="logo-icon--cursor">${navBrandImg}</span>
              <span class="logo-text--cursor">SAM</span>
            </div>
            <div class="home-settings-link--cursor">
              <span class="home-edition--cursor">SAM</span>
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
    this.videoEditorRoot = createRoot(el);
    this.videoEditorRoot.render(
      React.createElement(VideoEditor, {
        videoAssets: [],
        assetTags: {},
        workspaceFolder: this.currentFolder,
        workspaceName: this.currentWorkspace?.name ?? '',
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
      return '<div class="empty-state"><p>No matching assets</p></div>';
    }

    // Reset page if search changed
    if (this.searchQuery) {
      this.currentPage = 0;
    }

    if (this.viewMode === 'table') {
      // Table view: clips with tags and explanation (semantically searchable)
      const filteredSegments = this.getFilteredTableSegments();
      const totalPages = Math.max(1, Math.ceil(filteredSegments.length / this.itemsPerPage));
      const startIndex = this.currentPage * this.itemsPerPage;
      const endIndex = Math.min(startIndex + this.itemsPerPage, filteredSegments.length);
      const paginatedSegments = filteredSegments.slice(startIndex, endIndex);
      return this.renderSegmentsTableView(paginatedSegments) + (filteredSegments.length > this.itemsPerPage ? this.renderPagination(totalPages, filteredSegments.length) : '');
    }

    // Grid view with pagination for performance
    const totalPages = Math.ceil(filteredFiles.length / this.itemsPerPage);
    const startIndex = this.currentPage * this.itemsPerPage;
    const endIndex = Math.min(startIndex + this.itemsPerPage, filteredFiles.length);
    const paginatedFiles = filteredFiles.slice(startIndex, endIndex);

    const segmentMatchListHtml = this.renderSegmentMatchList();

    return `
      <div class="content-area">
        ${segmentMatchListHtml}
        <div id="mediaGrid" class="media-grid">
          ${this.renderMediaGrid(paginatedFiles)}
        </div>
        ${totalPages > 1 ? this.renderPagination(totalPages) : ''}
      </div>
    `;
  }

  private renderSegmentMatchList(): string {
    if (this.segmentMatchResults.length === 0) return '';

    const allMatches: Array<{ path: string; fileName: string; frameTime: number; caption: string }> = [];
    for (const r of this.segmentMatchResults) {
      const fileName = r.path.split(/[/\\]/).pop() ?? r.path;
      for (const m of r.matches) {
        allMatches.push({ path: r.path, fileName, frameTime: m.frameTime, caption: m.caption });
      }
    }
    if (allMatches.length === 0) return '';

    const itemsHtml = allMatches
      .map(
        (m) =>
          `<button type="button" class="segment-match-list-item" data-action="seek-segment" data-path="${m.path}" data-frame-time="${m.frameTime}" title="${this.escapeHtml(m.caption)}">
            <span class="segment-match-list-source">${this.escapeHtml(m.fileName)}</span>
            <span class="segment-match-list-time">${this.formatTimestamp(m.frameTime)}</span>
            <span class="segment-match-list-caption">${this.escapeHtml(m.caption.length > 50 ? m.caption.slice(0, 50) + '…' : m.caption)}</span>
          </button>`
      )
      .join('');

    return `
      <div class="segment-match-list">
        <h3 class="segment-match-list-title">Search results (${allMatches.length} clip${allMatches.length === 1 ? '' : 's'})</h3>
        <div class="segment-match-list-items">
          ${itemsHtml}
        </div>
      </div>
    `;
  }

  private renderPagination(totalPages: number, totalCount?: number): string {
    const prevDisabled = this.currentPage === 0 ? 'disabled' : '';
    const nextDisabled = this.currentPage >= totalPages - 1 ? 'disabled' : '';
    const total = totalCount ?? this.getFilteredFiles().length;
    
    return `
      <div class="pagination">
        <button class="pagination-btn" id="prevPage" ${prevDisabled}>
          ← Previous
        </button>
        <span class="pagination-info">
          Page ${this.currentPage + 1} of ${totalPages} (${total} total)
        </span>
        <button class="pagination-btn" id="nextPage" ${nextDisabled}>
          Next →
        </button>
      </div>
    `;
  }

  private renderQueuePanel(): string {
    const collapsed = this.queuePanelCollapsed;
    const count = this.queueItems.length;
    const hasItems = count > 0;
    const isProcessing = hasItems && this.queueItems.some((q) => q.queuePosition === 0);
    const needsResume = hasItems && !isProcessing;
    const label = hasItems
      ? (count === 1 ? '1 item in queue' : `${count} items in queue`)
      : 'Analysis queue';

    const itemsHtml = this.queueItems.map((q, idx) => {
      const name = q.assetPath.split(/[/\\]/).pop() ?? q.assetPath;
      const itemProcessing = q.queuePosition === 0;
      const status = itemProcessing ? 'Processing' : `Queued #${q.queuePosition}`;
      const statusClass = itemProcessing ? 'queue-item--processing' : 'queue-item--queued';
      const cancelBtn = itemProcessing
        ? ''
        : `<button class="analysis-queue-cancel" data-action="cancel-queue-item" data-queue-index="${idx}" type="button" title="Remove from queue">✕</button>`;
      return `
        <div class="analysis-queue-item ${statusClass}">
          <span class="analysis-queue-item-name">${this.escapeHtml(name)}</span>
          <span class="analysis-queue-item-status">${status}</span>
          ${cancelBtn}
        </div>
      `;
    }).join('');

    const resumeBtn = needsResume
      ? `<button class="analysis-queue-resume" data-action="resume-analysis-queue" type="button">Resume analysis</button>`
      : '';
    const clearBtn = hasItems
      ? `<button class="analysis-queue-clear" data-action="clear-queue" type="button" title="Remove all from queue">Clear all</button>`
      : '';

    return `
      <div class="analysis-queue-panel ${collapsed && hasItems ? 'analysis-queue-panel--collapsed' : ''}">
        <button class="analysis-queue-header" data-action="toggle-queue-panel" type="button">
          <span class="analysis-queue-header-label">${label}</span>
          <span class="analysis-queue-header-chevron">${collapsed && hasItems ? '▶' : '▼'}</span>
        </button>
        ${!collapsed ? `
          <div class="analysis-queue-list">
            ${hasItems ? itemsHtml : '<div class="analysis-queue-empty">No items — click Analyze on a video to add</div>'}
            <div class="analysis-queue-actions">
              ${resumeBtn}
              ${clearBtn}
            </div>
          </div>
        ` : ''}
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
        const isAudio = window.electronAPI.isAudio(file.name);
        const isDocument = window.electronAPI.isDocument(file.name);
        const baseName = file.name.split(/[/\\]/).pop() ?? file.name;
        const dot = baseName.lastIndexOf('.');
        const extLabel = dot >= 0 ? baseName.slice(dot).toUpperCase() : '';
        const fileUrl = window.electronAPI.getFileUrl(file.path);
        const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
        const tags = this.assetsWithTags[file.path] ?? [];
        const status = this.understandingStatuses[file.path];
        const isProcessing = status?.processingStatus === 'processing';
        const isQueued = status?.processingStatus === 'queued' || file.path in this.queuePositions;
        const hasUnderstanding = status?.hasUnderstanding ?? false;
        const tagsHtml = tags.length > 0
          ? `<div class="media-tags">${tags.slice(0, 3).map((t) => `<span class="media-tag">${this.escapeHtml(t)}</span>`).join('')}${tags.length > 3 ? `<span class="media-tag media-tag-more">+${tags.length - 3}</span>` : ''}</div>`
          : '';
        const btnDisabled = isProcessing || isQueued;
        const btnLabel = isProcessing ? 'Analyzing...' : isQueued ? 'Queued' : hasUnderstanding ? 'Re-analyze' : 'Analyze';
        const analyzeBtn = isVideo
          ? `<button class="analyze-btn ${isProcessing ? 'analyzing' : ''} ${isQueued ? 'queued' : ''}" data-action="analyze" data-path="${file.path}" title="${btnLabel}" ${btnDisabled ? 'disabled' : ''}>
              ${isProcessing ? '⟳' : isQueued ? '···' : '🔍'} ${btnLabel}
            </button>`
          : '';
        return `
          <div class="media-item" data-path="${file.path}" data-lazy-load="true">
            <div class="media-preview">
              ${isImage 
                ? `<img src="${fileUrl}" alt="${file.name}" loading="lazy" />`
                : isVideo
                ? `<video data-src="${fileUrl}" muted preload="none" data-timestamp="${index * 10}" loading="lazy"></video>
                   <div class="play-overlay">▷</div>
                   <div class="timestamp" data-duration>--:--</div>
                   <div class="analyze-overlay">${analyzeBtn}</div>`
                : isAudio
                ? `<div class="media-preview-placeholder media-preview-placeholder--audio" aria-hidden="true">
                     <span class="media-preview-audio-icon">♪</span>
                     <span class="media-preview-audio-label">Audio</span>
                   </div>`
                : isDocument
                ? `<div class="media-preview-placeholder media-preview-placeholder--doc" aria-hidden="true">
                     <span class="media-preview-doc-ext">${this.escapeHtml(extLabel || 'FILE')}</span>
                   </div>`
                : ''
              }
            </div>
            <div class="media-info">
              <div class="media-name" title="${file.name}">${this.getDisplayName(file.name)}</div>
              ${tagsHtml}
              <div class="media-meta">
                <span>${sizeMB} MB</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  private renderSegmentsTableView(segments: Array<{
    path: string;
    segmentIndex: number;
    startTime: number;
    endTime: number;
    description: string | null;
    tags: string[];
  }>): string {
    if (segments.length === 0) {
      return `
        <div class="table-view-container">
          <div class="empty-state" style="padding: 3rem;">
            <p>No analyzed clips yet</p>
            <p style="font-size: 0.85rem; color: var(--nav-text-muted); margin-top: 0.5rem;">Click Analyze on videos in grid view to generate clips with tags and descriptions</p>
          </div>
        </div>
      `;
    }
    return `
      <div class="table-view-container">
        <table class="assets-table assets-table--segments">
          <thead>
            <tr>
              <th class="col-clip">Clip</th>
              <th class="col-tags">Tags</th>
              <th class="col-explanation">Explanation</th>
              <th class="col-actions">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${segments.map((seg) => {
              const fileName = seg.path.split(/[/\\]/).pop() ?? seg.path;
              const timeRange = `${this.formatTimestamp(seg.startTime)} – ${this.formatTimestamp(seg.endTime)}`;
              const tagsStr = seg.tags.length > 0
                ? seg.tags.slice(0, 6).join(', ') + (seg.tags.length > 6 ? ` +${seg.tags.length - 6}` : '')
                : '—';
              const explanation = seg.description ?? '—';
              const isFeatured = this.featuredFile?.path === seg.path;
              return `
                <tr class="table-row table-row--segment ${isFeatured ? 'selected' : ''}" data-path="${seg.path}" data-seek="${seg.startTime}">
                  <td class="col-clip">
                    <div class="clip-cell">
                      <div class="clip-source">${this.escapeHtml(fileName)}</div>
                      <div class="clip-time">${timeRange}</div>
                    </div>
                  </td>
                  <td class="col-tags">
                    <div class="tags-cell">${this.escapeHtml(tagsStr)}</div>
                  </td>
                  <td class="col-explanation">
                    <div class="explanation-cell" title="${this.escapeHtml(explanation)}">${this.escapeHtml(explanation.slice(0, 120))}${explanation.length > 120 ? '…' : ''}</div>
                  </td>
                  <td class="col-actions">
                    <button class="table-action-btn" data-action="preview-segment" data-path="${seg.path}" data-seek="${seg.startTime}" title="Preview at ${timeRange}">👁</button>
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

    if (this.searchQuery && this.searchQuery.length >= 2) {
      const resultPaths = new Set(this.searchResults.map((r) => r.path));
      const segmentPaths = new Set(this.segmentMatchResults.map((r) => r.path));
      const allMatchPaths = new Set([...resultPaths, ...segmentPaths]);
      files =
        allMatchPaths.size > 0
          ? files.filter((file) => allMatchPaths.has(file.path))
          : files.filter((file) =>
              file.name.toLowerCase().includes(this.searchQuery.toLowerCase())
            );
    }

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
        this.openSettingsModal();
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
          if (tab === 'assets') {
            await this.refreshQueueStatus();
            if (this.viewMode === 'table') this.fetchTableSegments();
          }
          this.render();
          this.attachEventListeners();
          if (tab === 'assets') this.setupVideoThumbnails();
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

    // Search bar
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
          if (newQuery.length < 2) {
            const wasClearingValidSearch = previousQueryLength >= 2;
            const hadActiveResults = this.searchResults.length > 0;
            
            if (this.searchTimeout) {
              clearTimeout(this.searchTimeout);
              this.searchTimeout = null;
            }
            this.searchResults = [];
            this.lastSearchQuery = '';
            
            // Only render if we're actually clearing a valid search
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
              if (this.searchTimeout) {
                clearTimeout(this.searchTimeout);
                this.searchTimeout = null;
              }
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
      this.currentPage = 0;
      this.render();
      this.attachEventListeners();
      this.setupVideoThumbnails();
    });

    const viewTableBtn = document.getElementById('viewTableBtn');
    viewTableBtn?.addEventListener('click', () => {
      this.viewMode = 'table';
      this.currentPage = 0;
      this.render();
      this.attachEventListeners();
      this.setupVideoThumbnails();
      this.fetchTableSegments();
    });

    // Process all button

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
            const result = path ? this.timestampSearchResults.find((r: { path: string }) => r.path === path) : null;
            btn.textContent = isHidden
              ? (result ? `Hide matches` : 'Hide matches')
              : (result ? `+${result.matches.length - 1} more matches` : '+ more matches');
          }
        }
      });
    });

    // Queue panel: cancel and resume (direct delegation so clicks are reliably handled)
    const queuePanel = document.querySelector('.analysis-queue-panel');
    if (queuePanel) {
      queuePanel.addEventListener('click', (e) => {
        const cancelBtn = (e.target as HTMLElement).closest('[data-action="cancel-queue-item"]');
        if (cancelBtn) {
          e.preventDefault();
          e.stopPropagation();
          const idxStr = cancelBtn.getAttribute('data-queue-index');
          const idx = idxStr != null ? parseInt(idxStr, 10) : -1;
          const assetPath = idx >= 0 && idx < this.queueItems.length ? this.queueItems[idx].assetPath : null;
          if (assetPath && window.electronAPI.videoUnderstanding?.removeFromQueue) {
            window.electronAPI.videoUnderstanding.removeFromQueue(assetPath).then((removed) => {
              if (removed) {
                delete this.queuePositions[assetPath];
                this.showNotification('Removed from queue');
                this.refreshQueueStatus().then(() => {
                  this.render();
                  this.attachEventListeners();
                  this.setupVideoThumbnails();
                });
              }
            });
          }
          return;
        }
        const resumeBtn = (e.target as HTMLElement).closest('[data-action="resume-analysis-queue"]');
        if (resumeBtn) {
          e.preventDefault();
          e.stopPropagation();
          window.electronAPI.videoUnderstanding?.resumeAnalysisQueue?.();
          this.showNotification('Resuming analysis…');
          this.refreshQueueStatus().then(() => {
            this.render();
            this.attachEventListeners();
            this.setupVideoThumbnails();
          });
          return;
        }
        const clearBtn = (e.target as HTMLElement).closest('[data-action="clear-queue"]');
        if (clearBtn) {
          e.preventDefault();
          e.stopPropagation();
          window.electronAPI.videoUnderstanding?.clearQueue?.().then((removed) => {
            if (removed > 0) {
              this.queuePositions = {};
              this.showNotification(`Removed ${removed} item${removed === 1 ? '' : 's'} from queue`);
              this.refreshQueueStatus().then(() => {
                this.render();
                this.attachEventListeners();
                this.setupVideoThumbnails();
              });
            }
          });
          return;
        }
      });
    }

    // Media item clicks
    document.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.expand-timeline-btn')) return;

      const queueToggle = (e.target as HTMLElement).closest('[data-action="toggle-queue-panel"]');
      if (queueToggle) {
        e.preventDefault();
        this.queuePanelCollapsed = !this.queuePanelCollapsed;
        this.render();
        this.attachEventListeners();
        if (this.activeTab === 'assets') this.setupVideoThumbnails();
        return;
      }

      // Handle action buttons (Analyze, Preview) first — before media-item so Analyze works
      const actionBtn = (e.target as HTMLElement).closest('.table-action-btn, .analyze-btn');
      if (actionBtn) {
        e.stopPropagation();
        const action = actionBtn.getAttribute('data-action');
        const filePath = actionBtn.getAttribute('data-path');
        if (filePath) {
          const file = this.mediaFiles.find((f) => f.path === filePath);
          if (file && action === 'preview') {
            this.featuredFile = file;
            this.showPreview(file);
          }
          if (file && action === 'analyze' && window.electronAPI.videoUnderstanding) {
            window.electronAPI.videoUnderstanding.enqueue(filePath, {
              workspaceFolder: this.currentFolder,
              workspaceId: this.currentWorkspace?.id,
            });
            this.understandingStatuses[filePath] = { hasUnderstanding: false, segmentCount: 0, processingStatus: 'processing' };
            this.showNotification(`"${file.name}" added to analysis queue`);
            this.refreshQueueStatus().then(() => {
              this.render();
              this.attachEventListeners();
              this.setupVideoThumbnails();
            });
            this.render();
            this.attachEventListeners();
            this.setupVideoThumbnails();
          }
        }
        return;
      }

      const seekSegmentBtn = (e.target as HTMLElement).closest('[data-action="seek-segment"]');
      if (seekSegmentBtn) {
        e.preventDefault();
        e.stopPropagation();
        const filePath = seekSegmentBtn.getAttribute('data-path');
        const frameTime = parseFloat(seekSegmentBtn.getAttribute('data-frame-time') ?? '0');
        if (filePath) {
          const file = this.mediaFiles.find((f) => f.path === filePath);
          if (file) {
            this.featuredFile = file;
            this.showPreview(file, frameTime);
          }
        }
        return;
      }

      const previewSegmentBtn = (e.target as HTMLElement).closest('[data-action="preview-segment"]');
      if (previewSegmentBtn) {
        e.preventDefault();
        e.stopPropagation();
        const filePath = previewSegmentBtn.getAttribute('data-path');
        const seekTo = parseFloat(previewSegmentBtn.getAttribute('data-seek') ?? '0');
        if (filePath) {
          const file = this.mediaFiles.find((f) => f.path === filePath);
          if (file) {
            this.featuredFile = file;
            this.showPreview(file, seekTo);
          }
        }
        return;
      }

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

      // Table row clicks (segment rows seek to timestamp)
      const tableRow = (e.target as HTMLElement).closest('.table-row');
      if (tableRow && !(e.target as HTMLElement).closest('.table-action-btn')) {
        const filePath = tableRow.getAttribute('data-path');
        const seekTo = tableRow.getAttribute('data-seek');
        if (filePath) {
          const file = this.mediaFiles.find((f) => f.path === filePath);
          if (file) {
            this.featuredFile = file;
            this.showPreview(file, seekTo ? parseFloat(seekTo) : undefined);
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
      this.segmentMatchResults = [];
      this.debouncedRender();
      return;
    }
    const q = this.searchQuery.toLowerCase().trim();
    this.searchResults = this.mediaFiles.filter(
      (f) => !f.isDirectory && (f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q))
    );
    try {
      this.segmentMatchResults = (await window.electronAPI.keyframeSearch?.(this.searchQuery)) ?? [];
    } catch {
      this.segmentMatchResults = [];
    }
    this.debouncedRender();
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
        if (this.activeTab === 'assets' && this.viewMode === 'table') {
          this.fetchTableSegments();
        }
        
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
      const read =
        typeof window.electronAPI.readDirectoryRecursive === 'function'
          ? window.electronAPI.readDirectoryRecursive.bind(window.electronAPI)
          : window.electronAPI.readDirectory.bind(window.electronAPI);
      const files = await read(folderPath);
      const flat = Array.isArray(files) ? files : [];
      const recursive = typeof window.electronAPI.readDirectoryRecursive === 'function';
      this.mediaFiles = flat
        .filter(
          (file) =>
            !file.isDirectory &&
            !file.name.startsWith('.') &&
            window.electronAPI.isMedia(file.name)
        )
        .map((f) => ({
          ...f,
          name: recursive ? relativePathFromWorkspace(folderPath, f.path) : f.name,
        }));
      await this.fetchAssetsData();
      await this.refreshQueueStatus();
      if (this.viewMode === 'table') this.fetchTableSegments();
    } catch (error) {
      console.error('Error loading media files:', error);
      this.mediaFiles = [];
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

  private showPreview(file: MediaFile, seekToSeconds?: number) {
    const modal = document.getElementById('previewModal');
    const previewContent = document.getElementById('previewContent');
    const previewInfo = document.getElementById('previewInfo');

    if (!modal || !previewContent || !previewInfo) return;

    const fileUrl = window.electronAPI.getFileUrl(file.path);
    const isImage = window.electronAPI.isImage(file.name);
    const isVideo = window.electronAPI.isVideo(file.name);
    const isAudio = window.electronAPI.isAudio(file.name);
    const isDocument = window.electronAPI.isDocument(file.name);
    const sizeStr =
      file.size < 1024
        ? `${file.size} B`
        : file.size < 1024 * 1024
          ? `${(file.size / 1024).toFixed(1)} KB`
          : `${(file.size / (1024 * 1024)).toFixed(2)} MB`;
    const baseForExt = file.name.split(/[/\\]/).pop() ?? file.name;
    const ext = (baseForExt.includes('.') ? baseForExt.slice(baseForExt.lastIndexOf('.') + 1) : 'mp4').toLowerCase();

    if (isImage) {
      previewContent.innerHTML = `<img src="${fileUrl}" alt="${this.escapeHtml(file.name)}" />`;
    } else if (isVideo) {
      previewContent.innerHTML = `
        <video controls playsinline preload="metadata">
          <source src="${fileUrl}" type="video/${this.escapeHtml(ext)}">
          Your browser does not support the video tag.
        </video>
      `;
      if (seekToSeconds != null && seekToSeconds > 0) {
        const video = previewContent.querySelector('video');
        if (video) {
          const seek = () => {
            video.currentTime = seekToSeconds;
            video.removeEventListener('loadedmetadata', seek);
          };
          video.addEventListener('loadedmetadata', seek);
          if (video.readyState >= 1) seek();
        }
      }
    } else if (isAudio) {
      previewContent.innerHTML = `<audio controls preload="metadata" class="preview-audio"><source src="${fileUrl}" /></audio>`;
    } else if (isDocument) {
      previewContent.innerHTML = `<p class="preview-text-loading">Loading…</p>`;
      const maxChars = 200_000;
      void fetch(fileUrl)
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.text();
        })
        .then((text) => {
          const truncated = text.length > maxChars ? `${text.slice(0, maxChars)}\n\n… (${text.length - maxChars} more characters not shown)` : text;
          previewContent.innerHTML = `<pre class="preview-text-body">${this.escapeHtml(truncated)}</pre>`;
        })
        .catch(() => {
          previewContent.innerHTML = `<p class="preview-nonmedia">Could not load this file for preview.</p>`;
        });
    } else {
      previewContent.innerHTML = `<p class="preview-nonmedia">No preview for this file type.</p>`;
    }

    previewInfo.innerHTML = `
      <div class="preview-header">
        <h3>${this.escapeHtml(file.name)}</h3>
      </div>
      <div class="info-row">
        <span class="info-label">Size:</span>
        <span>${sizeStr}</span>
      </div>
      <div class="info-row preview-duration-row" style="display:none">
        <span class="info-label">Duration:</span>
        <span class="preview-duration-value">—</span>
      </div>
      <div class="info-row">
        <span class="info-label">Modified:</span>
        <span>${new Date(file.modified).toLocaleString()}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Path:</span>
        <span class="info-path">${this.escapeHtml(file.path)}</span>
      </div>
      <div class="preview-meta-loading">Loading indexed metadata…</div>
    `;

    modal.classList.add('active');

    if (isVideo || isAudio) {
      void window.electronAPI
        .getVideoDuration(file.path)
        .then((dur) => {
          const row = previewInfo.querySelector('.preview-duration-row');
          const val = previewInfo.querySelector('.preview-duration-value');
          if (dur != null && dur > 0 && row && val) {
            val.textContent = this.formatTimestamp(dur);
            (row as HTMLElement).style.display = '';
          }
        })
        .catch(() => {
          /* ignore */
        });
    }

    if (isVideo || isImage) {
      void window.electronAPI
        .getAssetPreviewDetails(file.path)
        .then((meta) => {
          const loading = previewInfo.querySelector('.preview-meta-loading');
          if (loading) loading.remove();

          const blocks: string[] = [];
          const u = meta.understanding;
          const statusLabel = u.processingStatus;
          blocks.push(`
        <div class="preview-section">
          <h4 class="preview-section-title">Video understanding</h4>
          <div class="info-row"><span class="info-label">Index status:</span><span>${this.escapeHtml(statusLabel)}</span></div>
          <div class="info-row"><span class="info-label">Segments:</span><span>${u.segmentCount}${u.hasUnderstanding ? '' : ' — use <strong>Analyze</strong> on this asset to create scene segments'}</span></div>
        </div>
      `);

          if (!meta.inDatabase) {
            blocks.push(
              `<div class="preview-section preview-section-muted"><p>Not in the asset database yet. Open this folder as a workspace in the editor or run <strong>Analyze</strong> to index tags and transcripts.</p></div>`
            );
          } else {
            if (meta.tags.length) {
              blocks.push(`
            <div class="preview-section">
              <h4 class="preview-section-title">Tags</h4>
              <div class="preview-tags">${meta.tags.map((t) => `<span class="media-tag">${this.escapeHtml(t)}</span>`).join('')}</div>
            </div>
          `);
            }
            if (meta.captions.length) {
              const capText = meta.captions.join('\n\n');
              blocks.push(`
            <div class="preview-section">
              <h4 class="preview-section-title">Captions / scene descriptions</h4>
              <pre class="preview-text-block">${this.escapeHtml(capText)}</pre>
            </div>
          `);
            }
            if (meta.transcriptPreview) {
              blocks.push(`
            <div class="preview-section">
              <h4 class="preview-section-title">Transcript (preview)</h4>
              <pre class="preview-text-block">${this.escapeHtml(meta.transcriptPreview)}</pre>
            </div>
          `);
            }
            if (!meta.tags.length && !meta.captions.length && !meta.transcriptPreview) {
              blocks.push(
                `<div class="preview-section preview-section-muted"><p>No tags, captions, or transcript stored for this asset yet. Run analysis to populate metadata.</p></div>`
              );
            }
          }

          previewInfo.insertAdjacentHTML('beforeend', blocks.join(''));
        })
        .catch(() => {
          const loading = previewInfo.querySelector('.preview-meta-loading');
          if (loading) {
            loading.textContent = 'Could not load indexed metadata.';
            loading.classList.add('preview-meta-error');
          }
        });
    } else {
      const loading = previewInfo.querySelector('.preview-meta-loading');
      if (loading) loading.remove();
      if (isDocument || isAudio) {
        previewInfo.insertAdjacentHTML(
          'beforeend',
          `<div class="preview-section preview-section-muted"><p>Scene analysis and segment tags apply to video and image assets. Text and audio files are still listed so you can search and open them from the workspace.</p></div>`
        );
      }
    }
  }
}

// Initialize SAM when DOM is ready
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
          <p>Electron API is not available. Please restart SAM.</p>
          <p style="color: #666; font-size: 0.9rem;">Check DevTools console for more details.</p>
        </div>
      `;
    }
    return;
  }

  try {
    new SamApp();
    console.log('SAM initialized successfully');
  } catch (error) {
    console.error('Error initializing SAM:', error);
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
