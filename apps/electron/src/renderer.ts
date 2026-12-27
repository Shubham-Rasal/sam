import './index.css';
import './simple.css';
import './shell/welcome.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Agentation } from 'agentation';
import { VideoEditor } from './editor/VideoEditor';
import { SettingsModal } from './editor/SettingsModal';
import type { AgentChatApi } from './shared/agent-api';
import type { Theme } from './shared/theme';
import { navIcons } from './nav-icons';
import { Home, welcomeAgain } from './shell/Home';
import { nameFor, type FirstRun, type NewProject, type ProjectsApi } from './shell/projects';


// Type definitions for Electron API
declare global {
  interface Window {
    electronAPI: {
      selectFolder: () => Promise<string | null>;
      /** Mac only; does nothing elsewhere. */
      openTerminal?: () => Promise<void>;
      readDirectoryRecursive?: (folderPath: string) => Promise<Array<{
        name: string;
        path: string;
        isDirectory: boolean;
        size: number;
        modified: Date;
      }>>;
      getFileUrl: (filePath: string) => string;
      getVideoDuration: (filePath: string) => Promise<number | null>;
      getWaveformChunk: (payload: { filePath: string; index: number }) => Promise<Float32Array>;
      detectSilence?: (payload: {
        filePath: string;
        noiseThresholdDb?: number;
        minSilenceDuration?: number;
        clipStart?: number;
        clipEnd?: number;
      }) => Promise<Array<{ start: number; end: number; duration: number }>>;
      extractSubtitles: (videoPath: string) => Promise<Array<{ text: string; start: number; end: number }>>;
      getAssetsWithTags: (paths: string[]) => Promise<Array<{ path: string; tags: string[] }>>;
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
          imported: Array<{
            path: string;
            name: string;
            size: number;
            type: 'image' | 'video' | 'audio' | 'document';
          }>;
        }>;
      };
      project?: {
        create: (
          name: string,
          parentDir?: string | null,
          unique?: boolean
        ) => Promise<
          | { success: true; folderPath: string; workspace: Workspace }
          | { success: false; error: string }
        >;
        addAssets: (
          workspaceId: number,
          workspaceFolder: string,
          sourcePaths: string[]
        ) => Promise<{
          success: boolean;
          error?: string;
          imported: Array<{
            path: string;
            name: string;
            size: number;
            type: 'image' | 'video' | 'audio' | 'document';
          }>;
          errors: string[];
        }>;
        indexAll: (
          workspaceId: number,
          workspaceFolder: string
        ) => Promise<{ success: boolean; error?: string; enqueued: number }>;
        getAssets: (workspaceId: number) => Promise<ProjectAssetRow[]>;
        removeAsset: (
          workspaceId: number,
          workspaceFolder: string,
          assetPath: string
        ) => Promise<{ success: true } | { success: false; error: string }>;
      };
      editor?: {
        syncSpec?: (payload: {
          spec: unknown;
          currentTime: number;
          workspaceFolder: string | null;
          selectedClipId?: string | null;
          selectedTrackId?: string | null;
          selectedClipIds?: string[];
          aspectRatio?: string;
          mediaPaths?: string[];
        }) => Promise<void>;
        syncPlayhead?: (payload: {
          currentTime: number;
          selectedClipId?: string | null;
          selectedTrackId?: string | null;
          selectedClipIds?: string[];
        }) => Promise<void>;
        render: (
          spec: import('./editor/types').EditSpec,
          outputPath: string,
          options?: { width?: number; height?: number; workspaceFolder?: string }
        ) => Promise<void>;
        cancelRender: () => void;
        exportFCPXML?: (
          spec: import('./editor/types').EditSpec,
          opts: { fps: number; width: number; height: number; name?: string }
        ) => Promise<
          | { success: true; filePath: string }
          | { success: false; cancelled?: boolean; error?: string }
        >;
        onProgress: (callback: (data: import('./editor/types').RenderProgress) => void) => () => void;
        selectOutputPath: (name?: string) => Promise<string | null>;
        showItemInFolder: (filePath: string) => Promise<void>;
        listFonts?: () => Promise<string[]>;
        watchMedia?: (files: string[]) => Promise<Record<string, string>>;
        onMediaChanged?: (callback: (stamps: Record<string, string>) => void) => () => void;
        importProjectFont?: (
          workspaceFolder: string | null
        ) => Promise<{ entry: import('./editor/types').ProjectFontEntry } | null>;
        saveProject?: (workspaceFolder: string | null, state: unknown) => Promise<{ success: boolean; error?: string }>;
        saveProjectAssets?: (
          workspaceFolder: string | null,
          videoAssets: unknown
        ) => Promise<{ success: boolean; error?: string }>;
        loadProject?: (workspaceFolder: string | null) => Promise<unknown>;
      };
      agent?: AgentChatApi & {
        onApplyEdit?: (
          callback: (data: { requestId?: string; type: string; params: unknown }) => void
        ) => () => void;
        reportApplyEditResult?: (payload: {
          requestId: string;
          ok: boolean;
          error?: string;
          clipCount?: number;
          approxDurationSec?: number;
          specHash?: string;
          trackId?: string;
        }) => Promise<void>;
        onAssetProduced?: (callback: (data: { path: string; kind: 'frame' | 'clip' }) => void) => () => void;
      };
      videoUnderstanding?: {
        retrySegment: (assetPath: string, segmentIndex: number, options?: { workspaceId?: number | null; workspaceFolder?: string | null }) => Promise<void>;
        getQueueStatus: () => Promise<Array<{ assetPath: string; queuePosition: number }>>;
        removeFromQueue: (assetPath: string) => Promise<boolean>;
        resumeAnalysisQueue: () => Promise<void>;
        clearQueue: () => Promise<number>;
        onProgress: (callback: (data: { assetPath: string; status: string; segmentIndex?: number; totalSegments?: number; message?: string; error?: string }) => void) => () => void;
      };
      on?: (channel: string, callback: (...args: unknown[]) => void) => () => void;
      /** API key management — stored in userData/api-keys.json */
      apiKeys?: {
        get: () => Promise<Record<string, string>>;
        set: (keys: Record<string, string>) => Promise<{ success: boolean; error?: string }>;
      };
      theme?: {
        get: () => Promise<Theme>;
        set: (theme: Theme) => Promise<void>;
      };
      /** Local Whisper (editor timeline transcription + model download). */
      whisper?: {
        transcribeVideo: (payload: {
          videoPath: string;
          clipStart?: number;
          clipEnd?: number;
          modelName?: string;
        }) => Promise<Array<{ text: string; start: number; end: number }>>;
      };
    };
  }
}

interface Workspace {
  id: number;
  name: string;
  folder_path: string;
  context_prompt: string | null;
  created_at: string;
  last_accessed: string;
  asset_count: number;
  /** Set when listing workspaces for home (first indexed video in DB). */
  preview_video_path?: string | null;
}

/** Row from `project:getAssets` / DB (subset used in renderer). */
interface ProjectAssetRow {
  id: number;
  workspace_id: number | null;
  path: string;
  type: 'image' | 'video' | 'audio' | 'document';
  file_size: number | null;
  file_hash: string | null;
  display_name: string | null;
  duration: number | null;
  created_at: string;
  processed_at: string | null;
  processing_status: 'pending' | 'processing' | 'completed' | 'failed';
}

class SamApp {
  private currentFolder: string | null = null;
  private currentWorkspace: Workspace | null = null;
  private workspaces: Workspace[] = [];
  /** Full queue from main process for queue panel UI */
  private queueItems: Array<{ assetPath: string; queuePosition: number }> = [];
  /** When false, the analysis queue popover is open. Default closed (compact trigger only). */
  private queuePanelCollapsed = true;

  /** What a project made on the start page begins with, until its editor has taken it. */
  private firstRun: FirstRun | null = null;

  private settingsModalRoot: ReturnType<typeof createRoot> | null = null;
  private settingsModalContainer: HTMLDivElement | null = null;

  private agentationRoot: ReturnType<typeof createRoot> | null = null;
  private agentationContainer: HTMLDivElement | null = null;

  /** Tag chips for VideoEditor ClipBin (path -> tags). */
  private editorAssetTags: Record<string, { tags?: string[] }> = {};

  /** `e.target` can be a Text node (no `closest`) — use this before any `.closest()` in global handlers. */
  private resolveEventTargetElement(e: Event): Element | null {
    const t = e.target;
    if (t instanceof Element) return t;
    if (t instanceof Text) return t.parentElement;
    if (t instanceof Node && t.parentElement) return t.parentElement;
    return null;
  }

  /** Dismiss queue popover on outside press (pointerdown reaches reliably when click is swallowed). */
  private readonly handleQueuePointerDownCapture = (e: PointerEvent): void => {
    if (this.queuePanelCollapsed) return;
    const el = this.resolveEventTargetElement(e);
    if (!el) return;
    if (el.closest('.analysis-queue-anchor')) return;
    this.queuePanelCollapsed = true;
    queueMicrotask(() => {
      const anchor = document.querySelector('.analysis-queue-anchor');
      if (anchor) this.applyQueuePanelOpenState(anchor);
    });
  };

  /** Stable refs so we can remove listeners — avoids duplicate handlers when `attachEventListeners` runs repeatedly. */
  private readonly handleGlobalDocumentClick = (e: MouseEvent): void => {
    const el = this.resolveEventTargetElement(e);
    if (!el) return;

    const queueToggle = el.closest('[data-action="toggle-queue-panel"]');
    if (queueToggle) {
      e.preventDefault();
      e.stopPropagation();
      this.queuePanelCollapsed = !this.queuePanelCollapsed;
      queueMicrotask(() => {
        const anchor = document.querySelector('.analysis-queue-anchor');
        if (!anchor) return;
        this.applyQueuePanelOpenState(anchor);
        if (!this.queuePanelCollapsed) {
          window.setTimeout(() => {
            void this.refreshQueueStatus().then(() => {
              if (!this.currentWorkspace) return;
              const a = document.querySelector('.analysis-queue-anchor');
              if (a) this.patchQueuePanelContents(a);
            });
          }, 0);
        }
      });
      return;
    }

    const inQueueAnchor = el.closest('.analysis-queue-anchor');
    if (!inQueueAnchor && !this.queuePanelCollapsed) {
      this.queuePanelCollapsed = true;
      queueMicrotask(() => {
        const anchor = document.querySelector('.analysis-queue-anchor');
        if (anchor) this.applyQueuePanelOpenState(anchor);
      });
    }
  };

  private readonly handleGlobalEscapeKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    if (!this.queuePanelCollapsed) {
      this.queuePanelCollapsed = true;
      queueMicrotask(() => {
        const anchor = document.querySelector('.analysis-queue-anchor');
        if (anchor) this.applyQueuePanelOpenState(anchor);
      });
    }
  };

  private readonly handleQueueAnchorClick = (e: MouseEvent): void => {
    const el = this.resolveEventTargetElement(e);
    if (!el) return;
    const cancelBtn = el.closest('[data-action="cancel-queue-item"]');
    if (cancelBtn) {
      e.preventDefault();
      e.stopPropagation();
      const idxStr = cancelBtn.getAttribute('data-queue-index');
      const idx = idxStr != null ? parseInt(idxStr, 10) : -1;
      const assetPath = idx >= 0 && idx < this.queueItems.length ? this.queueItems[idx].assetPath : null;
      if (assetPath && window.electronAPI.videoUnderstanding?.removeFromQueue) {
        window.electronAPI.videoUnderstanding.removeFromQueue(assetPath).then((removed) => {
          if (removed) {
            this.showNotification('Removed from queue');
            this.refreshQueueStatus().then(() => {
              this.syncQueuePanelDom();
            });
          }
        });
      }
      return;
    }
    const resumeBtn = el.closest('[data-action="resume-analysis-queue"]');
    if (resumeBtn) {
      e.preventDefault();
      e.stopPropagation();
      window.electronAPI.videoUnderstanding?.resumeAnalysisQueue?.();
      this.showNotification('Resuming analysis…');
      this.refreshQueueStatus().then(() => {
        this.syncQueuePanelDom();
      });
      return;
    }
    const clearBtn = el.closest('[data-action="clear-queue"]');
    if (clearBtn) {
      e.preventDefault();
      e.stopPropagation();
      window.electronAPI.videoUnderstanding?.clearQueue?.().then((removed) => {
        if (removed > 0) {
          this.showNotification(`Removed ${removed} item${removed === 1 ? '' : 's'} from queue`);
          this.refreshQueueStatus().then(() => {
            this.syncQueuePanelDom();
          });
        }
      });
      return;
    }
  };

  constructor() {
    this.init();
  }

  private async init() {
    this.setupMenuEventListeners();
    this.setupVideoUnderstandingListeners();
    
    // Load workspaces
    await this.loadWorkspaces();

    this.mountAgentation();

    this.render();
    this.attachEventListeners();
  }

  /** Agentation design-feedback toolbar (Vite dev only; mirrors Next.js NODE_ENV guard). */
  private mountAgentation(): void {
    if (!import.meta.env.DEV) return;
    if (this.agentationContainer) return;
    this.agentationContainer = document.createElement('div');
    this.agentationContainer.id = 'sam-agentation-root';
    document.body.appendChild(this.agentationContainer);
    this.agentationRoot = createRoot(this.agentationContainer);
    this.agentationRoot.render(React.createElement(Agentation));
  }

  private setupVideoUnderstandingListeners() {
    window.electronAPI.videoUnderstanding?.onProgress?.((data: {
      assetPath: string;
      status: string;
      queuePosition?: number;
      totalQueued?: number;
      totalSegments?: number;
      message?: string;
      error?: string;
    }) => {
      const baseName = data.assetPath.split(/[/\\]/).pop() ?? data.assetPath;

      if (data.status === 'completed') {
        this.showNotification(`Analysis complete: ${baseName}`);
      }

      if (data.status === 'failed') {
        const isCancel =
          data.message === 'Cancelled' ||
          data.error === 'Cancelled' ||
          data.message?.includes('Cancel');
        if (!isCancel) {
          this.showNotification(`Analysis failed: ${data.error ?? data.message ?? 'Unknown error'}`);
        }
      }

      if (data.status === 'completed' || data.status === 'failed') {
        void Promise.all([this.refreshQueueStatus(), this.loadAssetTags()]).then(() => {
          this.syncQueuePanelDom();
          this.mountVideoEditor();
        });
        return;
      }

      void this.refreshQueueStatus().then(() => {
        this.syncQueuePanelDom();
      });
    });
  }

  private async refreshQueueStatus() {
    try {
      const items = await window.electronAPI.videoUnderstanding?.getQueueStatus?.() ?? [];
      this.queueItems = items;
    } catch {
      this.queueItems = [];
    }
  }

  private closeSettingsModal() {
    if (this.settingsModalRoot) {
      this.settingsModalRoot.render(null);
    }
  }

  private applyAfterSettingsSave() {
    this.render();
    this.attachEventListeners();
    if (this.currentWorkspace) {
      this.mountVideoEditor();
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
    window.electronAPI.on?.('menu:newWorkspace', () => void this.goToStart());

    window.electronAPI.on?.('menu:openWorkspace', () => {
      this.handleSelectFolder();
    });

    window.electronAPI.on?.('menu:closeWorkspace', () => void this.goToStart());

    window.electronAPI.on?.('menu:importFolder', () => {
      this.handleSelectFolder();
    });

    window.electronAPI.on?.('menu:toggleSearch', () => {
      const search = document.querySelector<HTMLInputElement>('.editor-clip-bin-search-input, #homeProjectSearch');
      search?.focus();
      search?.select();
    });

    // Preferences menu
    window.electronAPI.on?.('menu:preferences', () => {
      if (this.currentWorkspace) {
        window.dispatchEvent(new CustomEvent('sam:open-settings'));
        return;
      }
      this.openSettingsModal();
    });

    // Assets menu
    window.electronAPI.on?.('menu:refreshAssets', () => {
      if (this.currentFolder) {
        void this.loadProjectAssets().then(() => {
          this.render();
          this.attachEventListeners();
        });
      }
    });

    // Help menu
    window.electronAPI.on?.('menu:showWelcome', () => {
      welcomeAgain();
      this.closeStartScreen();
      void this.goToStart();
    });

    window.electronAPI.on?.('menu:showShortcuts', () => {
      alert(`Keyboard Shortcuts:

File:
  Ctrl/Cmd+N - New Video
  Ctrl/Cmd+O - Open Folder
  Ctrl/Cmd+W - Close Video
  Ctrl/Cmd+I - Import Folder

View:
  Ctrl/Cmd+F - Focus search (when available)
  F5 - Refresh project library`);
    });
  }

  private render() {
    const app = document.getElementById('app');
    if (!app) return;

    // Show home screen if no workspace is selected
    if (!this.currentWorkspace) {
      this.renderStartScreen(app);
      return;
    }

    this.closeStartScreen();
    app.innerHTML = `
      <div class="sam-app">
        <!-- Unified thin navbar -->
        <div class="unified-nav">
          <button id="homeBtn" class="unified-nav-home nav-icon-btn nav-icon-btn--minimal" type="button" title="Home" aria-label="Home">${navIcons.home}</button>
          <div class="unified-nav-left unified-nav-left--queue">
            ${this.renderQueuePanel()}
          </div>

          <div id="editor-nav-slot" class="editor-nav-slot"></div>
        </div>

        <!-- Content: video editor; project media lives in the editor left panel (library) -->
        <div class="content content--full">
          <div id="video-editor-root" class="video-editor-container" style="height:100%"></div>
        </div>
        
      </div>
    `;
  }

  // ---- Start page and the list of videos ----

  private startRoot: ReturnType<typeof createRoot> | null = null;

  private renderStartScreen(app: HTMLElement): void {
    document.documentElement.dataset.view = 'simple';
    if (!this.startRoot) {
      app.innerHTML = '<div id="start-root"></div>';
      this.startRoot = createRoot(document.getElementById('start-root')!);
    }
    this.startRoot.render(React.createElement(Home, { projects: this.projectsApi() }));
  }

  private closeStartScreen(): void {
    this.startRoot?.unmount();
    this.startRoot = null;
  }

  private async goToStart(): Promise<void> {
    if (this.currentWorkspace) {
      this.unmountVideoEditor();
      this.currentWorkspace = null;
      this.currentFolder = null;
      this.firstRun = null;
      this.editorAssetTags = {};
    }
    await this.loadWorkspaces();
    this.render();
    this.attachEventListeners();
  }

  /** Shows the list of videos again after it changed, wherever it is on screen. */
  private refreshProjects(): void {
    if (this.currentWorkspace) this.mountVideoEditor();
    else this.render();
  }

  private projectsApi(): ProjectsApi {
    const find = (id: number) => this.workspaces.find((w) => w.id === id);
    return {
      list: this.workspaces.map((w) => ({
        id: w.id,
        name: w.name,
        folder: w.folder_path,
        openedAt: w.last_accessed || w.created_at,
        previewVideo: w.preview_video_path ?? null,
      })),
      currentId: this.currentWorkspace?.id ?? null,
      open: (id) => {
        const workspace = find(id);
        if (!workspace) return;
        this.firstRun = null;
        void this.openWorkspace(workspace);
      },
      startNew: () => void this.goToStart(),
      create: (project) => this.createProject(project),
      openFolder: () => void this.handleSelectFolder(),
      rename: async (id, name) => {
        const workspace = find(id);
        if (!workspace) return;
        await window.electronAPI.workspace.updateName(id, name);
        workspace.name = name;
        if (this.currentWorkspace?.id === id) this.currentWorkspace = { ...this.currentWorkspace, name };
        this.refreshProjects();
      },
      remove: async (id) => {
        const workspace = find(id);
        if (workspace) await this.confirmDeleteProject(workspace);
      },
      openSettings: () => {
        if (this.currentWorkspace) window.dispatchEvent(new CustomEvent('sam:open-settings'));
        else this.openSettingsModal();
      },
    };
  }

  private async createProject(project: NewProject): Promise<void> {
    const api = window.electronAPI.project;
    if (!api) throw new Error('This version of SAM cannot make projects.');
    const made = await api.create(nameFor(project), null, true);
    if (made.success === false) throw new Error(made.error);
    let files: string[] = [];
    if (project.files.length) {
      const res = await api.addAssets(made.workspace.id, made.folderPath, project.files);
      files = res.imported.map((f) => f.path);
      if (!files.length) {
        // Nothing to work with: do not leave an empty project behind in the list.
        await window.electronAPI.workspace.delete(made.workspace.id);
        throw new Error(res.error ?? res.errors[0] ?? 'The footage could not be copied.');
      }
    }
    await this.loadWorkspaces();
    this.firstRun = { files, message: project.message };
    await this.openWorkspace(this.workspaces.find((w) => w.id === made.workspace.id) ?? made.workspace);
  }

  private async confirmDeleteProject(workspace: Workspace): Promise<void> {
    const ok = confirm(
      `Remove “${workspace.name}” from SAM?\n\nThe folder with your footage and the edit stays on this Mac.`
    );
    if (!ok) return;
    try {
      const res = await window.electronAPI.workspace.delete(workspace.id);
      if (!res?.success) {
        this.showNotification((res as { error?: string })?.error ?? 'Could not remove project');
        return;
      }
      if (this.currentWorkspace?.id === workspace.id) return void (await this.goToStart());
      await this.loadWorkspaces();
      this.refreshProjects();
    } catch (err) {
      this.showNotification(err instanceof Error ? err.message : 'Could not remove project');
    }
  }

  private videoEditorRoot: ReturnType<typeof createRoot> | null = null;
  private videoEditorRootEl: HTMLElement | null = null;

  private mountVideoEditor(): void {
    const el = document.getElementById('video-editor-root');
    if (!el || !window.electronAPI?.isVideo) return;
    // Updating in place keeps undo history, selection and unsaved edits when only the tags changed.
    if (!this.videoEditorRoot || this.videoEditorRootEl !== el) {
      this.unmountVideoEditor();
      this.videoEditorRoot = createRoot(el);
      this.videoEditorRootEl = el;
    }
    this.videoEditorRoot.render(
      React.createElement(VideoEditor, {
        key: this.currentFolder ?? 'none',
        videoAssets: [],
        assetTags: this.editorAssetTags,
        workspaceFolder: this.currentFolder,
        workspaceName: this.currentWorkspace?.name ?? '',
        workspaceId: this.currentWorkspace?.id ?? null,
        projects: this.projectsApi(),
        firstRun: this.firstRun,
      })
    );
  }

  private unmountVideoEditor(): void {
    this.videoEditorRoot?.unmount();
    this.videoEditorRoot = null;
    this.videoEditorRootEl = null;
  }

  private renderQueueListBodyHtml(): string {
    const count = this.queueItems.length;
    const hasItems = count > 0;
    if (!hasItems) {
      return '<div class="analysis-queue-empty">Nothing is waiting to be analyzed</div>';
    }
    return this.queueItems
      .map((q, idx) => {
        const name = q.assetPath.split(/[/\\]/).pop() ?? q.assetPath;
        const itemProcessing = q.queuePosition === 0;
        const status = itemProcessing ? 'Processing' : `Queued #${q.queuePosition}`;
        const statusClass = itemProcessing
          ? 'analysis-queue-item--processing'
          : 'analysis-queue-item--queued';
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
      })
      .join('');
  }

  /** Inner HTML for `.analysis-queue-actions` wrapper, or empty string. */
  private renderQueueActionsWrapHtml(): string {
    const count = this.queueItems.length;
    const hasItems = count > 0;
    const isProcessing = hasItems && this.queueItems.some((q) => q.queuePosition === 0);
    const needsResume = hasItems && !isProcessing;
    const resumeBtn = needsResume
      ? `<button class="analysis-queue-resume" data-action="resume-analysis-queue" type="button">Resume analysis</button>`
      : '';
    const clearBtn = hasItems
      ? `<button class="analysis-queue-clear" data-action="clear-queue" type="button" title="Remove all from queue">Clear all</button>`
      : '';
    const actionsInner = [resumeBtn, clearBtn].filter(Boolean).join('');
    return actionsInner ? `<div class="analysis-queue-actions">${actionsInner}</div>` : '';
  }

  /** What the queue button shows and says on hover. */
  private queueTrigger(): { title: string; inner: string } {
    const count = this.queueItems.length;
    const isProcessing = this.queueItems.some((q) => q.queuePosition === 0);
    return {
      title: count
        ? `${count} item${count === 1 ? '' : 's'} in queue`
        : 'Video analysis queue — click to view progress',
      inner: `
          <span class="analysis-queue-trigger-label">Queue</span>
          ${isProcessing ? '<span class="analysis-queue-trigger-pulse" aria-hidden="true"></span>' : ''}
          ${count ? `<span class="analysis-queue-trigger-badge">${count}</span>` : ''}
          <span class="analysis-queue-trigger-chevron" aria-hidden="true">${this.queuePanelCollapsed ? '▾' : '▴'}</span>`,
    };
  }

  /** Inner HTML for `.analysis-queue-anchor` (trigger + popover). Popover stays in the DOM; use `hidden` when collapsed so toggling does not replace the trigger node. */
  private renderQueuePanelInnerHtml(): string {
    const collapsed = this.queuePanelCollapsed;
    const { title, inner } = this.queueTrigger();
    const popoverOpen = !collapsed;

    return `
        <button
          type="button"
          class="analysis-queue-trigger"
          data-action="toggle-queue-panel"
          aria-expanded="${popoverOpen}"
          aria-haspopup="dialog"
          ${popoverOpen ? 'aria-controls="analysis-queue-popover"' : ''}
          title="${title}"
        >
          ${inner}
        </button>
        <div
          id="analysis-queue-popover"
          class="analysis-queue-popover"
          role="dialog"
          aria-label="Analysis queue"
          ${collapsed ? 'hidden' : ''}
        >
          <div class="analysis-queue-popover-body">
            <div class="analysis-queue-list">
              ${this.renderQueueListBodyHtml()}
            </div>
            ${this.renderQueueActionsWrapHtml()}
          </div>
        </div>
    `;
  }

  private renderQueuePanel(): string {
    return `
      <div class="analysis-queue-anchor">
        ${this.renderQueuePanelInnerHtml()}
      </div>
    `;
  }

  /** Toggle popover visibility without replacing the trigger (avoids nav thrash). */
  private applyQueuePanelOpenState(anchor: Element): void {
    const popover = anchor.querySelector('#analysis-queue-popover');
    const trigger = anchor.querySelector('.analysis-queue-trigger');
    const chevron = anchor.querySelector('.analysis-queue-trigger-chevron');
    const collapsed = this.queuePanelCollapsed;
    if (popover) {
      if (collapsed) popover.setAttribute('hidden', '');
      else popover.removeAttribute('hidden');
    }
    if (trigger) {
      trigger.setAttribute('aria-expanded', String(!collapsed));
      if (collapsed) trigger.removeAttribute('aria-controls');
      else trigger.setAttribute('aria-controls', 'analysis-queue-popover');
    }
    if (chevron) chevron.textContent = collapsed ? '▾' : '▴';
  }

  private patchQueueTriggerChrome(anchor: Element): void {
    const trigger = anchor.querySelector('.analysis-queue-trigger');
    if (!trigger) return;
    const { title, inner } = this.queueTrigger();
    trigger.setAttribute('title', title);
    trigger.innerHTML = inner;
  }

  /** Updates queue list, actions, trigger chrome, and popover visibility from `queuePanelCollapsed` / `queueItems`. */
  private patchQueuePanelContents(anchor: Element): void {
    if (!this.currentWorkspace) return;
    const list = anchor.querySelector('.analysis-queue-list');
    if (list) list.innerHTML = this.renderQueueListBodyHtml();
    const body = anchor.querySelector('.analysis-queue-popover-body');
    const existingActions = anchor.querySelector('.analysis-queue-actions');
    const actionsWrap = this.renderQueueActionsWrapHtml();
    if (actionsWrap) {
      if (existingActions) existingActions.outerHTML = actionsWrap;
      else if (body) body.insertAdjacentHTML('beforeend', actionsWrap);
    } else if (existingActions) {
      existingActions.remove();
    }
    this.patchQueueTriggerChrome(anchor);
    this.applyQueuePanelOpenState(anchor);
  }

  /** Sync queue nav from state without rebuilding `#app` (avoids remounting the editor and asset grid). */
  private syncQueuePanelDom(): void {
    if (!this.currentWorkspace) return;
    const anchor = document.querySelector('.analysis-queue-anchor');
    if (anchor) this.patchQueuePanelContents(anchor);
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private attachEventListeners() {
    document.removeEventListener('click', this.handleGlobalDocumentClick, true);
    document.removeEventListener('pointerdown', this.handleQueuePointerDownCapture, true);
    document.removeEventListener('keydown', this.handleGlobalEscapeKey);
    document.querySelector('.analysis-queue-anchor')?.removeEventListener('click', this.handleQueueAnchorClick);

    // The start page looks after itself.
    if (!this.currentWorkspace) return;

    const homeBtn = document.getElementById('homeBtn');
    homeBtn?.addEventListener('click', () => void this.goToStart());

    const queuePanel = document.querySelector('.analysis-queue-anchor');
    if (queuePanel) {
      queuePanel.addEventListener('click', this.handleQueueAnchorClick);
    }

    document.addEventListener('click', this.handleGlobalDocumentClick, true);
    document.addEventListener('pointerdown', this.handleQueuePointerDownCapture, true);
    document.addEventListener('keydown', this.handleGlobalEscapeKey);

    this.mountVideoEditor();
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

      // Counts as opened now, for the order of the list.
      void window.electronAPI.workspace.upsert(workspace.folder_path);
      await this.loadProjectAssets();
      this.render();
      this.attachEventListeners();
    } catch (error) {
      console.error('Error opening workspace:', error);
      alert('Failed to open workspace. Please try again.');
    }
  }

  private async handleSelectFolder() {
    try {
      const folderPath = await window.electronAPI.selectFolder();
      if (folderPath) {
        const workspace = await window.electronAPI.workspace.upsert(folderPath);
        
        this.currentFolder = folderPath;
        this.currentWorkspace = workspace;
        
        await this.loadProjectAssets();
        await this.loadWorkspaces(); // Refresh workspace list
        this.render();
        this.attachEventListeners();
      }
    } catch (error) {
      console.error('Error selecting folder:', error);
      alert('Failed to select folder. Please try again.');
    }
  }

  private async loadProjectAssets(): Promise<void> {
    await Promise.all([this.loadAssetTags(), this.refreshQueueStatus()]);
  }

  private async loadAssetTags(): Promise<void> {
    const api = window.electronAPI;
    let tagged: Array<{ path: string; tags: string[] }> = [];
    try {
      const assets = this.currentWorkspace ? await api.project?.getAssets(this.currentWorkspace.id) : [];
      if (assets?.length) tagged = await api.getAssetsWithTags(assets.map((a) => a.path));
    } catch (error) {
      console.error('Error loading asset tags:', error);
    }
    this.editorAssetTags = Object.fromEntries(tagged.map(({ path, tags }) => [path, { tags }]));
  }
}

// Initialize SAM when DOM is ready
function initApp() {
  
  const app = document.getElementById('app');
  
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

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
