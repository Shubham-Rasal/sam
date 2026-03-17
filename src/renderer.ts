import './index.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { VideoEditor } from './editor/VideoEditor';
import { navIcons } from './nav-icons';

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
      editor?: {
        parsePrompt: (prompt: string) => Promise<{ searchQuery: string; action: string }>;
        syncSpec?: (payload: { spec: unknown; currentTime: number; workspaceFolder: string | null }) => Promise<void>;
        render: (
          spec: import('./editor/types').EditSpec,
          outputPath: string,
          options?: { width?: number; height?: number }
        ) => Promise<void>;
        cancelRender: () => void;
        onProgress: (callback: (data: import('./editor/types').RenderProgress) => void) => () => void;
        selectOutputPath: () => Promise<string | null>;
        selectAudioFile: () => Promise<string | null>;
        saveProject?: (workspaceFolder: string | null, state: unknown) => Promise<{ success: boolean; error?: string }>;
        loadProject?: (workspaceFolder: string | null) => Promise<unknown>;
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
  private searchResults: MediaFile[] = [];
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
    
    this.setupMenuEventListeners();
    
    // Load workspaces
    await this.loadWorkspaces();
    
    this.render();
    this.attachEventListeners();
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
      <div class="assets-manager">
        <!-- Unified thin navbar -->
        <div class="unified-nav">
          <div class="nav-brand">
            <button id="homeBtn" class="nav-icon-btn" title="Home">${navIcons.home}</button>
            <span class="brand-icon">${navIcons.brand}</span>
            <span class="brand-text">Assets</span>
          </div>

          <div class="tab-nav-inline">
            <button class="tab-btn ${this.activeTab === 'assets' ? 'active' : ''}" data-tab="assets">Asset Manager</button>
            <button class="tab-btn ${this.activeTab === 'editor' ? 'active' : ''}" data-tab="editor">Video Editor</button>
          </div>

          <span class="workspace-name-badge workspace-name-badge--inline">${this.currentWorkspace.name}</span>
          <button class="workspace-context-btn workspace-context-btn--inline" title="Edit workspace context prompt" data-action="edit-context">${navIcons.settings}</button>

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
            </div>
            <div class="media-info">
              <div class="media-name" title="${file.name}">${this.getDisplayName(file.name)}</div>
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
              const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
              const description = this.generateDescription(file);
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
                      ${description}
                    </div>
                  </td>
                  <td class="col-actions">
                    <button class="table-action-btn" data-action="preview" data-path="${file.path}" title="Preview">👁</button>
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
      const resultPaths = new Set(this.searchResults.map(r => r.path));
      files = resultPaths.size > 0
        ? files.filter(file => resultPaths.has(file.path))
        : files.filter(file => file.name.toLowerCase().includes(this.searchQuery.toLowerCase()));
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
          if (file && action === 'preview') {
            this.featuredFile = file;
            this.showPreview(file);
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

  private performSearch() {
    if (!this.searchQuery || this.searchQuery.length < 2) {
      this.searchResults = [];
      this.debouncedRender();
      return;
    }
    const q = this.searchQuery.toLowerCase().trim();
    this.searchResults = this.mediaFiles.filter(
      (f) => !f.isDirectory && (f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q))
    );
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
      const files = await window.electronAPI.readDirectory(folderPath);
      this.mediaFiles = files.filter((file) => 
        !file.isDirectory && window.electronAPI.isMedia(file.name)
      );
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

  private showPreview(file: MediaFile) {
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

    previewInfo.innerHTML = `
      <div class="preview-header">
        <h3>${file.name}</h3>
      </div>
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
