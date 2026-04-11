import './index.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Agentation } from 'agentation';
import { VideoEditor } from './editor/VideoEditor';
import { SettingsModal } from './editor/SettingsModal';
import type { AgentMainContext } from './services/agent-provider';
import { readGlobalSettings } from './settings/global-settings';
import { relativePathFromWorkspace } from './editor/workspace-path-utils';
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
      getWaveformPeaks?: (payload: {
        filePath: string;
        trimStartSec: number;
        trimEndSecExclusive: number;
        timelineDurationSec: number;
        barCount: number;
      }) => Promise<number[]>;
      detectSilence?: (payload: {
        filePath: string;
        noiseThresholdDb?: number;
        minSilenceDuration?: number;
        clipStart?: number;
        clipEnd?: number;
      }) => Promise<Array<{ start: number; end: number; duration: number }>>;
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
      isDocument: (fileName: string) => boolean;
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
          parentDir?: string | null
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
      updateAssetDisplayName?: (payload: {
        assetId: number;
        displayName: string | null;
      }) => Promise<{ success: boolean; error?: string }>;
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
        selectOutputPath: () => Promise<string | null>;
        showItemInFolder: (filePath: string) => Promise<void>;
        selectAudioFile: () => Promise<string | null>;
        selectImageFile: () => Promise<string | null>;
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
      studio?: {
        saveReference: (payload: {
          workspaceFolder: string;
          sourcePath: string;
        }) => Promise<{ path: string; type: 'image' | 'video' }>;
        generateSceneImage: (payload: {
          workspaceFolder: string;
          sceneId: string;
          studioState: unknown;
        }) => Promise<{ scene: unknown }>;
        generateImageBatch: (payload: {
          workspaceFolder: string;
          sceneId: string;
          count: number;
          studioState: unknown;
        }) => Promise<{ scene: unknown }>;
        refineSceneImage: (payload: {
          workspaceFolder: string;
          sceneId: string;
          imagePath: string;
          maskBase64: string;
          maskMime: string;
          instruction: string;
          studioState: unknown;
        }) => Promise<{ scene: unknown }>;
        generateStudioVoiceover: (payload: {
          workspaceFolder: string;
          scriptText: string;
          provider: 'gemini' | 'elevenlabs';
        }) => Promise<{ voiceover: unknown }>;
        onStudioContextUpdate: (cb: (patch: unknown) => void) => () => void;
      };
      agent?: {
        getModels?: (ctx: AgentMainContext) => Promise<string[]>;
        getCurrentModel?: (ctx: AgentMainContext) => Promise<string>;
        setModel?: (modelId: string, ctx: AgentMainContext) => Promise<{ success: boolean; error?: string }>;
        send: (params: {
          prompt: string;
          sessionId: string;
          spec: unknown;
          currentTime: number;
          workspaceFolder: string | null;
          agentMode?: 'explore' | 'edit' | 'studio';
          studioContext?: unknown;
          agentContext: AgentMainContext;
        }) => Promise<void>;
        fetchHistory?: (
          workspaceFolder: string | null,
          ctx: AgentMainContext
        ) => Promise<{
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
        }>;
        listSessions?: (
          workspaceFolder: string | null,
          ctx: AgentMainContext
        ) => Promise<Array<{ id: string; title: string; updatedAt: number }>>;
        loadSession?: (payload: {
          sessionId: string;
          workspaceFolder: string | null;
          agentContext: AgentMainContext;
        }) => Promise<{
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
        }>;
        cancel: (ctx: AgentMainContext) => Promise<void>;
        newSession: (sessionId: string, ctx: AgentMainContext) => Promise<void>;
        getCurrentSessionId?: (ctx: AgentMainContext) => Promise<string | null>;
        getProviderStatus?: (ctx: AgentMainContext) => Promise<{
          kind: string;
          installed: boolean;
          version: string | null;
          authenticated: boolean | null;
          message?: string;
        }>;
        permissionResponse?: (params: {
          sessionId: string;
          permissionId: string;
          response: 'once' | 'always' | 'reject';
          agentContext: AgentMainContext;
        }) => Promise<void>;
        onStreamDelta?: (callback: (data: { kind?: 'text' | 'reasoning'; text?: string; delta?: string }) => void) => () => void;
        onPart?: (callback: (data: { type: string; text?: string }) => void) => () => void;
        onTodo?: (callback: (data: { items: Array<{ id?: string; content?: string; status?: string }> }) => void) => () => void;
        onDone?: (callback: (data?: { cancelled?: boolean }) => void) => () => void;
        onError?: (callback: (data: { error: string }) => void) => () => void;
        onTool?: (
          callback: (data: {
            tool: string;
            status: string;
            title: string;
            input: Record<string, unknown>;
            output?: string;
            error?: string;
          }) => void
        ) => () => void;
        onPermissionPending?: (callback: (data: {
          permissionId: string;
          sessionId: string;
          title: string;
          type: string;
          metadata: Record<string, unknown>;
          promptBody?: string;
        }) => void) => () => void;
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
        onPlanUpdate?: (callback: (data: unknown) => void) => () => void;
        onAssetProduced?: (callback: (data: { path: string; kind: 'frame' | 'clip' }) => void) => () => void;
      };
      videoUnderstanding?: {
        enqueue: (assetPath: string, options?: { workspaceId?: number | null; workspaceFolder?: string | null }) => Promise<{ queuePosition: number }>;
        retrySegment: (assetPath: string, segmentIndex: number, options?: { workspaceId?: number | null; workspaceFolder?: string | null }) => Promise<void>;
        deleteSegment: (assetPath: string, segmentIndex: number) => Promise<{ ok: true } | { ok: false; error: string }>;
        getStatus: (assetPath: string) => Promise<{ hasUnderstanding: boolean; segmentCount: number; processingStatus: string }>;
        getQueueStatus: () => Promise<Array<{ assetPath: string; queuePosition: number }>>;
        removeFromQueue: (assetPath: string) => Promise<boolean>;
        resumeAnalysisQueue: () => Promise<void>;
        clearQueue: () => Promise<number>;
        onProgress: (callback: (data: { assetPath: string; status: string; segmentIndex?: number; totalSegments?: number; message?: string; error?: string }) => void) => () => void;
      };
      keyframeSearch?: (query: string) => Promise<Array<{ path: string; matches: Array<{ frameTime: number; caption: string }> }>>;
      on?: (channel: string, callback: (...args: unknown[]) => void) => () => void;
      /** API key management — stored in userData/api-keys.json */
      apiKeys?: {
        get: () => Promise<Record<string, string>>;
        set: (keys: Record<string, string>) => Promise<{ success: boolean; error?: string }>;
        onOpenSettings: (callback: (data: { tab: string }) => void) => () => void;
      };
      /** Local Whisper (editor timeline transcription + model download). */
      whisper?: {
        transcribeVideo: (payload: {
          videoPath: string;
          clipStart?: number;
          clipEnd?: number;
          modelName?: string;
        }) => Promise<Array<{ text: string; start: number; end: number }>>;
        transcribeAndSaveToAsset: (payload: {
          filePath: string;
          assetId?: number;
          modelName?: string;
        }) => Promise<{ ok: true; segmentCount: number } | { ok: false; error: string }>;
        onAssetTranscribeProgress: (callback: (data: { phase: string; message?: string }) => void) => () => void;
        onDownloadProgress?: (
          callback: (data: { modelName: string; downloaded: number; total: number | null }) => void
        ) => () => void;
      };
    };
  }
}

interface MediaFile {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modified: Date;
  assetId?: number;
  displayName?: string;
  processingStatus?: ProjectAssetRow['processing_status'];
  dbType?: ProjectAssetRow['type'];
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
  private mediaFiles: MediaFile[] = [];
  private featuredFile: MediaFile | null = null;
  private featuredSeekToSeconds: number | null = null;
  private searchQuery = '';
  /** Active tab inside the asset detail dialog */
  private assetDetailTab: 'original' | 'segments' | 'tags' | 'transcripts' | 'analysis' = 'original';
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
  /** When false, the analysis queue popover is open. Default closed (compact trigger only). */
  private queuePanelCollapsed = true;

  /** Next `render()` of the main app adds a one-shot enter animation (after home exit transition). */
  private animateWorkspaceEnterNext = false;

  /** Filters project cards on the home dashboard (persisted while on home). */
  private homeProjectSearchQuery = '';

  // Search timestamp matches (for expand-timeline UI)
  private timestampSearchResults: Array<{ path: string; matches: Array<unknown> }> = [];
  /** Per-segment search results (assetPath -> matches) */
  private segmentMatchResults: Array<{ path: string; matches: Array<{ frameTime: number; caption: string }> }> = [];
  /** Highlights the last clicked keyframe search result (`path|frameTime`) */
  private selectedSegmentMatchKey: string | null = null;

  private transcriptProgressUnsub: (() => void) | null = null;

  // Event cleanup functions
  private cleanupFunctions: Array<() => void> = [];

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

  private closeHomeProjectMenus(): void {
    document.querySelectorAll('.home-project-card__menu-popover.is-open').forEach((node) => {
      node.classList.remove('is-open');
      (node as HTMLElement).hidden = true;
    });
    document.querySelectorAll('.home-project-card__menu-btn[aria-expanded="true"]').forEach((b) => {
      b.setAttribute('aria-expanded', 'false');
    });
  }

  /** Stable refs so we can remove listeners — avoids duplicate handlers when `attachEventListeners` runs repeatedly. */
  private readonly handleGlobalDocumentClick = (e: MouseEvent): void => {
    const el = this.resolveEventTargetElement(e);
    if (!el) return;
    if (!this.currentWorkspace && !el.closest('.home-project-card__sheet')) {
      this.closeHomeProjectMenus();
    }
    if (el.closest('.expand-timeline-btn')) return;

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
      return;
    }

    const assetDetailSeekBtn = el.closest('[data-action="asset-detail-seek"]');
    if (assetDetailSeekBtn) {
      e.preventDefault();
      e.stopPropagation();
      const seekTo = parseFloat(assetDetailSeekBtn.getAttribute('data-seek') ?? '0');
      this.assetDetailTab = 'original';
      this.syncAssetDetailTabUi();
      this.seekAssetDetailVideo(seekTo);
      return;
    }

    const assetDetailDeleteSeg = el.closest('[data-action="asset-detail-delete-segment"]');
    if (assetDetailDeleteSeg) {
      e.preventDefault();
      e.stopPropagation();
      const path = assetDetailDeleteSeg.getAttribute('data-path');
      const segIdxStr = assetDetailDeleteSeg.getAttribute('data-segment-index');
      const api = window.electronAPI.videoUnderstanding?.deleteSegment;
      if (!path || !api) return;
      const segIdx = segIdxStr != null ? parseInt(segIdxStr, 10) : NaN;
      if (!Number.isFinite(segIdx) || segIdx < 0) return;
      if (
        !confirm(
          'Remove this analysed segment from the library? Descriptions, tags in search, and transcript lines for this time range will be removed.'
        )
      ) {
        return;
      }
      void api(path, segIdx).then((res) => {
        if (res.ok) {
          this.showNotification('Segment removed');
          void window.electronAPI.getUnderstandingStatuses?.([path]).then((st) => {
            if (st && path in st) {
              this.understandingStatuses[path] = st[path];
            }
          });
          this.hydrateAssetDetailModal();
          this.render();
          this.attachEventListeners();
        } else {
          const errMsg = 'error' in res ? res.error : 'Could not delete segment';
          this.showNotification(errMsg);
        }
      });
      return;
    }

    const genTranscriptBtn = el.closest('[data-action="generate-transcript"]');
    if (genTranscriptBtn && genTranscriptBtn instanceof HTMLButtonElement) {
      e.preventDefault();
      e.stopPropagation();
      void this.handleGenerateTranscript(genTranscriptBtn);
      return;
    }

    const actionBtn = el.closest('.table-action-btn, .analyze-btn');
    if (actionBtn) {
      e.stopPropagation();
      const action = actionBtn.getAttribute('data-action');
      const filePath = actionBtn.getAttribute('data-path');
      if (filePath) {
        const file = this.mediaFiles.find((f) => f.path === filePath);
        if (file && action === 'preview') {
          this.openAssetMetadata(file);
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
          });
          this.render();
          this.attachEventListeners();
        }
      }
      return;
    }

    const seekSegmentBtn = el.closest('[data-action="seek-segment"]');
    if (seekSegmentBtn) {
      e.preventDefault();
      e.stopPropagation();
      const filePath = seekSegmentBtn.getAttribute('data-path');
      const frameTime = parseFloat(seekSegmentBtn.getAttribute('data-frame-time') ?? '0');
      if (filePath) {
        const file = this.resolveMediaFileForSearchPath(filePath);
        if (file) {
          this.selectedSegmentMatchKey = this.segmentMatchSelectionKey(filePath, frameTime);
          this.openAssetMetadata(file, frameTime);
          document
            .querySelectorAll('.segment-match-list-item.segment-match-list-item--selected')
            .forEach((el) => el.classList.remove('segment-match-list-item--selected'));
          seekSegmentBtn.classList.add('segment-match-list-item--selected');
        } else {
          this.showNotification(
            'Could not open that clip — the file path does not match the current folder. Reselect the workspace or refresh.'
          );
        }
      }
      return;
    }

    const previewSegmentBtn = el.closest('[data-action="preview-segment"]');
    if (previewSegmentBtn) {
      e.preventDefault();
      e.stopPropagation();
      const filePath = previewSegmentBtn.getAttribute('data-path');
      const seekTo = parseFloat(previewSegmentBtn.getAttribute('data-seek') ?? '0');
      if (filePath) {
        const file = this.resolveMediaFileForSearchPath(filePath);
        if (file) {
          this.openAssetMetadata(file, seekTo);
        } else {
          this.showNotification('Could not open that clip — the file path does not match the current folder.');
        }
      }
      return;
    }

    const mediaItem = el.closest('.media-item');
    if (mediaItem) {
      const filePath = mediaItem.getAttribute('data-path');
      if (filePath) {
        const file = this.mediaFiles.find((f) => f.path === filePath);
        if (file) {
          this.openAssetMetadata(file);
        }
      }
    }
  };

  private readonly handleGlobalEscapeKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    if (!this.currentWorkspace && document.querySelector('.home-project-card__menu-popover.is-open')) {
      this.closeHomeProjectMenus();
      e.preventDefault();
      return;
    }
    if (!this.queuePanelCollapsed) {
      this.queuePanelCollapsed = true;
      queueMicrotask(() => {
        const anchor = document.querySelector('.analysis-queue-anchor');
        if (anchor) this.applyQueuePanelOpenState(anchor);
      });
      return;
    }
    if (this.featuredFile) {
      this.closeAssetDetailModal();
      return;
    }
    const modal = document.getElementById('previewModal');
    if (modal?.classList.contains('active')) {
      const video = modal.querySelector('video');
      video?.pause();
      if (video) video.currentTime = 0;
      modal.classList.remove('active');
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
            delete this.queuePositions[assetPath];
            this.showNotification('Removed from queue');
            this.refreshQueueStatus().then(() => {
              this.syncQueuePanelDom();
              this.updateMediaItemUnderstandingUi(assetPath);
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
          this.queuePositions = {};
          this.showNotification(`Removed ${removed} item${removed === 1 ? '' : 's'} from queue`);
          this.refreshQueueStatus().then(() => {
            this.render();
            this.attachEventListeners();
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
    // Load configuration from localStorage
    this.loadConfiguration();
    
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
    const unsub = window.electronAPI.videoUnderstanding?.onProgress?.((data: {
      assetPath: string;
      status: string;
      queuePosition?: number;
      totalQueued?: number;
      totalSegments?: number;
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
        void this.fetchAssetsData().then(() => {
          this.syncQueuePanelDom();
          this.mountVideoEditor();
        });
        return;
      }

      void this.refreshQueueStatus().then(() => {
        this.syncQueuePanelDom();
        this.updateMediaItemUnderstandingUi(data.assetPath);
      });
    });
    if (unsub) {
      this.cleanupFunctions.push(unsub);
    }
  }

  private async fetchAssetsData() {
    const videoPaths = this.mediaFiles
      .filter((f) => !f.isDirectory && window.electronAPI.isVideo(this.fileBasename(f)))
      .map((f) => f.path);
    if (videoPaths.length === 0) {
      this.assetsWithTags = {};
      this.understandingStatuses = {};
      await this.refreshQueueStatus();
      await this.refreshEditorAssetTags();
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
      await this.refreshEditorAssetTags();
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
      this.featuredSeekToSeconds = null;
      this.assetDetailTab = 'original';
      this.render();
      this.attachEventListeners();
    });

    window.electronAPI.on?.('menu:importFolder', () => {
      this.handleSelectFolder();
    });

    // View menu — grid-only asset manager; ignore table mode from older menus
    window.electronAPI.on?.('menu:setViewMode', () => {
      if (this.currentWorkspace) {
        this.mountVideoEditor();
      }
    });

    window.electronAPI.on?.('menu:toggleSearch', () => {
      const searchBar = document.getElementById('searchBar') as HTMLInputElement;
      if (searchBar) {
        searchBar.focus();
        searchBar.select();
        return;
      }
      const homeSearch = document.getElementById('homeProjectSearch') as HTMLInputElement | null;
      if (homeSearch) {
        homeSearch.focus();
        homeSearch.select();
      }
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
        void this.loadMediaFiles(this.currentFolder).then(() => {
          this.render();
          this.attachEventListeners();
        });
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
  Ctrl/Cmd+F - Focus search (when available)
  F5 - Refresh project library`);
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

    const workEnterClass = this.animateWorkspaceEnterNext ? ' sam-app--enter' : '';
    this.animateWorkspaceEnterNext = false;

    app.innerHTML = `
      <div class="sam-app${workEnterClass}">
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
          ${this.renderVideoEditor()}
        </div>
        
        <!-- Modal -->
        <div id="previewModal" class="modal">
          <div class="modal-content">
            <span class="close">&times;</span>
            <div id="previewContent" class="preview-content"></div>
            <div id="previewInfo" class="preview-info"></div>
          </div>
        </div>
        ${this.featuredFile ? this.renderAssetDetailModal() : ''}
      </div>
    `;
  }

  private formatTimeRange(startSec: number, endSec: number): string {
    return `${this.formatTimestamp(startSec)} – ${this.formatTimestamp(endSec)}`;
  }

  private workspacesMatchingHomeSearch(): Workspace[] {
    const q = this.homeProjectSearchQuery.trim().toLowerCase();
    if (!q) return this.workspaces;
    return this.workspaces.filter(
      (w) => w.name.toLowerCase().includes(q) || w.folder_path.toLowerCase().includes(q)
    );
  }

  /** Relative label for `last_accessed` / `created_at` ISO strings. */
  /** Thumbnail area: project video frame when indexed, else placeholder image. */
  private homeProjectThumbInner(workspace: Workspace): string {
    const raw = workspace.preview_video_path?.trim();
    if (raw && window.electronAPI?.getFileUrl) {
      const url = window.electronAPI.getFileUrl(raw);
      const safe = this.escapeHtml(url);
      return `<video class="home-project-card__thumb-video" muted playsinline preload="metadata" src="${safe}" data-home-preview="1" aria-hidden="true"></video>`;
    }
    return `<img class="home-project-card__thumb-img" src="/home-project-thumb-placeholder.png" alt="" loading="lazy" draggable="false" />`;
  }

  /** Seek home-card videos to a mid-ish frame so previews are not black. */
  private attachHomeProjectMenus(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-action="home-project-menu"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const pop = btn.nextElementSibling as HTMLElement | null;
        const wasOpen = pop?.classList.contains('is-open') ?? false;
        this.closeHomeProjectMenus();
        if (!wasOpen && pop) {
          pop.classList.add('is-open');
          pop.hidden = false;
          btn.setAttribute('aria-expanded', 'true');
        }
      });
    });
    document.querySelectorAll<HTMLButtonElement>('[data-action="home-delete-project"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const id = parseInt(btn.getAttribute('data-workspace-id') || '0', 10);
        const ws = this.workspaces.find((w) => w.id === id);
        if (ws) void this.confirmDeleteProject(ws);
      });
    });
  }

  private async confirmDeleteProject(workspace: Workspace): Promise<void> {
    this.closeHomeProjectMenus();
    const ok = confirm(
      `Remove “${workspace.name}” from SAM?\n\nYour project folder and files on disk are not deleted — only this entry and its library index.`
    );
    if (!ok) return;
    try {
      const res = await window.electronAPI.workspace.delete(workspace.id);
      if (!res?.success) {
        this.showNotification((res as { error?: string })?.error ?? 'Could not remove project');
        return;
      }
      await this.loadWorkspaces();
      this.render();
      this.attachEventListeners();
      this.showNotification('Project removed from SAM');
    } catch (err) {
      this.showNotification(err instanceof Error ? err.message : 'Could not remove project');
    }
  }

  private primeHomeProjectCardVideos(): void {
    document.querySelectorAll<HTMLVideoElement>('video.home-project-card__thumb-video[data-home-preview]').forEach((video) => {
      if (video.dataset.homePreviewPrimed === '1') return;
      video.dataset.homePreviewPrimed = '1';

      const showFallback = (): void => {
        const parent = video.parentElement;
        if (!parent || parent.querySelector('.home-project-card__thumb-img')) return;
        const img = document.createElement('img');
        img.className = 'home-project-card__thumb-img';
        img.src = '/home-project-thumb-placeholder.png';
        img.alt = '';
        img.draggable = false;
        video.remove();
        parent.appendChild(img);
      };

      video.addEventListener('error', showFallback, { once: true });

      const runSeek = (): void => {
        const d = video.duration;
        const t =
          Number.isFinite(d) && d > 0 ? Math.min(0.5, Math.max(0.05, d * 0.02)) : 0.1;
        const onSeeked = (): void => {
          video.pause();
          video.removeEventListener('seeked', onSeeked);
        };
        video.addEventListener('seeked', onSeeked);
        try {
          video.currentTime = t;
        } catch {
          showFallback();
        }
      };

      if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
        runSeek();
      } else {
        video.addEventListener('loadedmetadata', runSeek, { once: true });
      }
    });
  }

  private formatLastEdited(iso: string): string {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    const diff = Date.now() - t;
    if (diff < 0) return 'Just now';
    const sec = Math.floor(diff / 1000);
    if (sec < 60) return 'Just now';
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min} min ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} hour${hr === 1 ? '' : 's'} ago`;
    const day = Math.floor(hr / 24);
    if (day < 14) return `${day} day${day === 1 ? '' : 's'} ago`;
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  private renderHomeScreen(): string {
    const sorted = [...this.workspacesMatchingHomeSearch()].sort((a, b) => {
      const tb = Date.parse(b.last_accessed || b.created_at) || 0;
      const ta = Date.parse(a.last_accessed || a.created_at) || 0;
      return tb - ta;
    });

    const menuDotsSvg =
      '<svg class="home-project-card__dots" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

    const projectCards = sorted
      .map((workspace) => {
        const edited = this.formatLastEdited(workspace.last_accessed || workspace.created_at);
        const meta = edited ? `last edited ${edited}` : `last edited ${this.shortenPath(workspace.folder_path)}`;
        return `
          <div
            class="home-project-card"
            data-workspace-id="${workspace.id}"
            tabindex="0"
            aria-label="Open ${this.escapeHtml(workspace.name)}"
          >
            <div class="home-project-card__thumb">
              <div class="home-project-card__thumb-inner">
                ${this.homeProjectThumbInner(workspace)}
              </div>
              <div class="home-project-card__sheet">
                <button
                  type="button"
                  class="home-project-card__menu-btn"
                  data-action="home-project-menu"
                  data-workspace-id="${workspace.id}"
                  aria-label="Project menu"
                  aria-haspopup="menu"
                  aria-expanded="false"
                >${menuDotsSvg}</button>
                <div class="home-project-card__menu-popover" hidden role="menu">
                  <button
                    type="button"
                    class="home-project-card__menu-item home-project-card__menu-item--danger"
                    role="menuitem"
                    data-action="home-delete-project"
                    data-workspace-id="${workspace.id}"
                  >Delete project…</button>
                </div>
              </div>
            </div>
            <div class="home-project-card__body">
              <div class="home-project-card__title">${this.escapeHtml(workspace.name)}</div>
              <div class="home-project-card__meta">${this.escapeHtml(meta)}</div>
            </div>
          </div>`;
      })
      .join('');

    const searchVal = this.escapeHtml(this.homeProjectSearchQuery);
    const hasWorkspaces = this.workspaces.length > 0;
    const emptyMessage = !hasWorkspaces
      ? `<p class="home-dashboard__empty" role="status">No projects yet — use New project to get started.</p>`
      : sorted.length === 0
        ? `<p class="home-dashboard__empty" role="status">No projects match your search.</p>`
        : '';

    return `
      <div class="home-screen home-screen--cursor home-dashboard">
        <header class="home-dashboard__top">
          <label class="home-dashboard__search" aria-label="Search projects">
            <span class="home-dashboard__search-icon">${navIcons.search}</span>
            <input
              id="homeProjectSearch"
              class="home-dashboard__search-input"
              type="search"
              placeholder="Search projects..."
              autocomplete="off"
              value="${searchVal}"
            />
          </label>
          <button type="button" class="home-dashboard__settings" id="homeSettingsLink" aria-label="Settings" title="Settings">
            ${navIcons.settings}
          </button>
        </header>
        <main class="home-dashboard__main">
          <div class="home-project-grid" aria-label="Projects">
            <button type="button" id="createWorkspaceBtn" class="home-project-card home-project-card--new" title="Create a new project">
              <div class="home-project-card__thumb home-project-card__thumb--new" aria-hidden="true">
                <span class="home-project-card__new-icon">${navIcons.plus}</span>
              </div>
              <div class="home-project-card__body">
                <div class="home-project-card__title">New project</div>
                <div class="home-project-card__meta">Choose a folder or name to get started</div>
              </div>
            </button>
            ${projectCards}
          </div>
          ${emptyMessage}
        </main>
      </div>
    `;
  }

  /** Fade out home UI; sets one-shot editor enter animation. No-op if not on home. */
  private async maybeTransitionHomeExit(): Promise<void> {
    const home = document.querySelector('.home-screen');
    if (!home) return;
    home.classList.add('home-screen--leaving');
    await new Promise<void>((resolve) => {
      const done = (): void => resolve();
      home.addEventListener('transitionend', done, { once: true });
      window.setTimeout(done, 420);
    });
    this.animateWorkspaceEnterNext = true;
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
        assetTags: this.editorAssetTags,
        workspaceFolder: this.currentFolder,
        workspaceName: this.currentWorkspace?.name ?? '',
        workspaceId: this.currentWorkspace?.id ?? null,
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
      return `
        <div class="content-area">
          <div class="empty-state"><p>No matching assets</p></div>
        </div>
      `;
    }

    // Reset page if search changed
    if (this.searchQuery) {
      this.currentPage = 0;
    }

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

  private renderAssetDetailModal(): string {
    const file = this.featuredFile;
    if (!file) return '';

    const tab = this.assetDetailTab;
    const tabs: Array<{ id: typeof this.assetDetailTab; label: string }> = [
      { id: 'original', label: 'Original' },
      { id: 'segments', label: 'Segments' },
      { id: 'tags', label: 'Tags' },
      { id: 'transcripts', label: 'Transcripts' },
      { id: 'analysis', label: 'Analysis' },
    ];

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
    const previewHtml = isImage
      ? `<img src="${fileUrl}" alt="${this.escapeHtml(file.name)}" />`
      : isVideo
        ? `<video controls playsinline preload="metadata" data-asset-detail-video="true"><source src="${fileUrl}" type="video/${this.escapeHtml(ext)}"></video>`
        : isAudio
          ? `<audio controls preload="metadata" class="preview-audio"><source src="${fileUrl}" /></audio>`
          : isDocument
            ? `<div class="asset-metadata-preview-empty">Open from workspace for full document preview.</div>`
            : `<div class="asset-metadata-preview-empty">No inline preview for this file type.</div>`;

    const tabsHtml = tabs
      .map(
        (t) =>
          `<button type="button" class="asset-detail-tab ${tab === t.id ? 'active' : ''}" data-asset-detail-tab="${t.id}" role="tab" aria-selected="${tab === t.id}">${this.escapeHtml(t.label)}</button>`
      )
      .join('');

    const panelHidden = (id: typeof tab) => (tab === id ? '' : ' hidden');

    return `
      <div id="assetDetailModal" class="modal asset-detail-modal active" role="dialog" aria-modal="true" aria-labelledby="assetDetailTitle">
        <div class="modal-content asset-detail-modal-content">
          <button type="button" class="close asset-detail-modal-close" data-action="close-asset-detail" aria-label="Close">&times;</button>
          <div class="asset-detail-modal-head">
            <h2 id="assetDetailTitle" class="asset-metadata-title">${this.escapeHtml(this.assetLabel(file))}</h2>
            <div class="asset-metadata-filename">${this.escapeHtml(file.name)}</div>
          </div>
          <div class="asset-detail-tabs" role="tablist" aria-label="Asset details">
            ${tabsHtml}
          </div>
          <div class="asset-detail-panels">
            <div class="asset-detail-panel"${panelHidden('original')} data-asset-detail-panel="original">
              <div class="asset-metadata-preview asset-detail-original-preview">${previewHtml}</div>
              <div class="asset-metadata-overview asset-detail-file-facts">
                <div class="asset-metadata-row">
                  <span class="asset-metadata-label">Type</span>
                  <span class="asset-metadata-value">${isVideo ? 'Video' : isImage ? 'Image' : isAudio ? 'Audio' : isDocument ? 'Document' : 'File'}</span>
                </div>
                <div class="asset-metadata-row">
                  <span class="asset-metadata-label">Size</span>
                  <span class="asset-metadata-value">${sizeStr}</span>
                </div>
                <div class="asset-metadata-row asset-metadata-row-duration asset-detail-duration-row" style="display:none">
                  <span class="asset-metadata-label">Duration</span>
                  <span class="asset-metadata-value asset-detail-duration-value">—</span>
                </div>
                <div class="asset-metadata-row">
                  <span class="asset-metadata-label">Modified</span>
                  <span class="asset-metadata-value">${new Date(file.modified).toLocaleString()}</span>
                </div>
              </div>
            </div>
            <div class="asset-detail-panel"${panelHidden('segments')} data-asset-detail-panel="segments">
              <div id="assetDetailSegmentsBody" class="asset-detail-panel-body">
                <div class="preview-meta-loading">Loading segments…</div>
              </div>
            </div>
            <div class="asset-detail-panel"${panelHidden('tags')} data-asset-detail-panel="tags">
              <div id="assetDetailTagsBody" class="asset-detail-panel-body">
                <div class="preview-meta-loading">Loading tags…</div>
              </div>
            </div>
            <div class="asset-detail-panel"${panelHidden('transcripts')} data-asset-detail-panel="transcripts">
              <div id="assetDetailTranscriptsBody" class="asset-detail-panel-body">
                <div class="preview-meta-loading">Loading transcripts…</div>
              </div>
            </div>
            <div class="asset-detail-panel"${panelHidden('analysis')} data-asset-detail-panel="analysis">
              <div id="assetDetailAnalysisBody" class="asset-detail-panel-body">
                <div class="preview-meta-loading">Loading analysis…</div>
              </div>
            </div>
          </div>
        </div>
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
      .map((m) => {
        const selKey = this.segmentMatchSelectionKey(m.path, m.frameTime);
        const selected = this.selectedSegmentMatchKey === selKey ? ' segment-match-list-item--selected' : '';
        const timeLabel = this.formatTimestamp(m.frameTime);
        return `<button type="button" class="segment-match-list-item${selected}" data-action="seek-segment" data-path="${this.escapeHtml(m.path)}" data-frame-time="${m.frameTime}" title="${this.escapeHtml(`${m.fileName} · ${timeLabel}`)}" aria-label="${this.escapeHtml(`Preview ${m.fileName} at ${timeLabel}`)}">
            <span class="segment-match-list-main">
              <span class="segment-match-list-row segment-match-list-row--top">
                <span class="segment-match-list-source">${this.escapeHtml(m.fileName)}</span>
                <span class="segment-match-list-time-badge" aria-hidden="true">${this.escapeHtml(timeLabel)}</span>
              </span>
              <span class="segment-match-list-caption">${this.escapeHtml(m.caption)}</span>
            </span>
            <span class="segment-match-list-chevron" aria-hidden="true">▶</span>
          </button>`;
      })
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

  private renderQueueListBodyHtml(): string {
    const count = this.queueItems.length;
    const hasItems = count > 0;
    if (!hasItems) {
      return '<div class="analysis-queue-empty">No items — click <strong>Analyze</strong> on a video to add</div>';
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

  /** Inner HTML for `.analysis-queue-anchor` (trigger + popover). Popover stays in the DOM; use `hidden` when collapsed so toggling does not replace the trigger node. */
  private renderQueuePanelInnerHtml(): string {
    const collapsed = this.queuePanelCollapsed;
    const count = this.queueItems.length;
    const hasItems = count > 0;
    const isProcessing = hasItems && this.queueItems.some((q) => q.queuePosition === 0);
    const label = hasItems
      ? (count === 1 ? '1 item in queue' : `${count} items in queue`)
      : 'Analysis queue';
    const popoverOpen = !collapsed;

    return `
        <button
          type="button"
          class="analysis-queue-trigger"
          data-action="toggle-queue-panel"
          aria-expanded="${popoverOpen}"
          aria-haspopup="dialog"
          ${popoverOpen ? 'aria-controls="analysis-queue-popover"' : ''}
          title="${hasItems ? label : 'Video analysis queue — click to view progress'}"
        >
          <span class="analysis-queue-trigger-label">Queue</span>
          ${isProcessing ? '<span class="analysis-queue-trigger-pulse" aria-hidden="true"></span>' : ''}
          ${hasItems ? `<span class="analysis-queue-trigger-badge">${count}</span>` : ''}
          <span class="analysis-queue-trigger-chevron" aria-hidden="true">${popoverOpen ? '▴' : '▾'}</span>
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
    const count = this.queueItems.length;
    const hasItems = count > 0;
    const isProcessing = hasItems && this.queueItems.some((q) => q.queuePosition === 0);
    const label = hasItems
      ? (count === 1 ? '1 item in queue' : `${count} items in queue`)
      : 'Analysis queue';
    const collapsed = this.queuePanelCollapsed;
    const popoverOpen = !collapsed;
    trigger.setAttribute('title', hasItems ? label : 'Video analysis queue — click to view progress');
    trigger.setAttribute('aria-expanded', String(popoverOpen));
    if (popoverOpen) trigger.setAttribute('aria-controls', 'analysis-queue-popover');
    else trigger.removeAttribute('aria-controls');
    trigger.innerHTML = `
          <span class="analysis-queue-trigger-label">Queue</span>
          ${isProcessing ? '<span class="analysis-queue-trigger-pulse" aria-hidden="true"></span>' : ''}
          ${hasItems ? `<span class="analysis-queue-trigger-badge">${count}</span>` : ''}
          <span class="analysis-queue-trigger-chevron" aria-hidden="true">${popoverOpen ? '▴' : '▾'}</span>
        `;
  }

  /** Updates queue list, actions, trigger chrome, and popover visibility from `queuePanelCollapsed` / `queueItems`. */
  private patchQueuePanelContents(anchor: Element): void {
    if (!this.currentWorkspace) return;
    const popover = anchor.querySelector('#analysis-queue-popover');
    if (popover) {
      if (this.queuePanelCollapsed) popover.setAttribute('hidden', '');
      else popover.removeAttribute('hidden');
    }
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
  }

  /** Sync queue nav from state without rebuilding `#app` (avoids remounting the editor and asset grid). */
  private syncQueuePanelDom(): void {
    if (!this.currentWorkspace) return;
    const anchor = document.querySelector('.analysis-queue-anchor');
    if (!anchor) return;
    if (!anchor.querySelector('#analysis-queue-popover')) {
      anchor.innerHTML = this.renderQueuePanelInnerHtml();
      this.applyQueuePanelOpenState(anchor);
      return;
    }
    this.patchQueuePanelContents(anchor);
  }

  /** Updates Analyze / index badges for one grid row when understanding state changes without a full `render()`. */
  private updateMediaItemUnderstandingUi(assetPath: string): void {
    const file = this.mediaFiles.find((f) => f.path === assetPath);
    if (!file || !window.electronAPI.isVideo(this.fileBasename(file))) return;

    const row = Array.from(document.querySelectorAll('.media-item')).find(
      (el) => el.getAttribute('data-path') === assetPath
    );
    if (!row) return;

    const status = this.understandingStatuses[file.path];
    const isProcessing = status?.processingStatus === 'processing';
    const isQueued = status?.processingStatus === 'queued' || file.path in this.queuePositions;
    const hasUnderstanding = status?.hasUnderstanding ?? false;
    const btnDisabled = isProcessing || isQueued;
    const btnLabel = isProcessing ? 'Analyzing...' : isQueued ? 'Queued' : hasUnderstanding ? 'Re-analyze' : 'Analyze';

    const overlay = row.querySelector('.analyze-overlay') as HTMLElement | null;
    if (overlay) {
      const safePath = this.escapeHtml(file.path);
      const safeTitle = this.escapeHtml(btnLabel);
      overlay.innerHTML = `<button class="analyze-btn ${isProcessing ? 'analyzing' : ''} ${isQueued ? 'queued' : ''}" data-action="analyze" data-path="${safePath}" title="${safeTitle}" ${btnDisabled ? 'disabled' : ''}>
              ${isProcessing ? '⟳' : isQueued ? '···' : '🔍'} ${btnLabel}
            </button>`;
    }

    if (file.processingStatus) {
      const meta = row.querySelector('.media-meta');
      const label = this.indexStatusLabel(file);
      let badge = row.querySelector('.media-index-badge');
      if (meta) {
        if (badge) badge.textContent = label;
        else {
          badge = document.createElement('span');
          badge.className = 'media-index-badge';
          badge.setAttribute('title', 'Library index');
          badge.textContent = label;
          meta.appendChild(badge);
        }
      }
    }
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** Compare paths across DB vs filesystem (slashes, casing, symlinks). */
  private normalizePathKey(p: string): string {
    return p
      .replace(/\\/g, '/')
      .replace(/\/+/g, '/')
      .replace(/\/$/, '')
      .toLowerCase();
  }

  /**
   * Map a keyframe search `path` from the DB to a loaded `MediaFile`.
   * Falls back when absolute paths differ in formatting from `mediaFiles`.
   */
  private resolveMediaFileForSearchPath(searchPath: string): MediaFile | undefined {
    if (!searchPath) return undefined;
    const exact = this.mediaFiles.find((f) => f.path === searchPath);
    if (exact) return exact;
    const keySearch = this.normalizePathKey(searchPath);
    const byNorm = this.mediaFiles.find((f) => this.normalizePathKey(f.path) === keySearch);
    if (byNorm) return byNorm;
    if (this.currentFolder) {
      const relS = relativePathFromWorkspace(this.currentFolder, searchPath).replace(/\\/g, '/');
      const relKey = this.normalizePathKey(relS);
      for (const f of this.mediaFiles) {
        const relF = relativePathFromWorkspace(this.currentFolder, f.path).replace(/\\/g, '/');
        if (this.normalizePathKey(relF) === relKey) return f;
      }
    }
    const base = searchPath.split(/[/\\]/).pop();
    if (base) {
      const matches = this.mediaFiles.filter((f) => {
        const fp = f.path.split(/[/\\]/).pop() ?? f.name.split(/[/\\]/).pop();
        return fp === base;
      });
      if (matches.length === 1) return matches[0];
    }
    return undefined;
  }

  private segmentMatchSelectionKey(path: string, frameTime: number): string {
    return `${path}|${frameTime}`;
  }

  private renderMediaGrid(files: MediaFile[]): string {
    return files
      .map((file, index) => {
        const base = this.fileBasename(file);
        const isImage = window.electronAPI.isImage(base);
        const isVideo = window.electronAPI.isVideo(base);
        const isAudio = window.electronAPI.isAudio(base);
        const isDocument = window.electronAPI.isDocument(base);
        const baseName = base;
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
        const indexBadge = file.processingStatus
          ? `<span class="media-index-badge" title="Library index">${this.escapeHtml(this.indexStatusLabel(file))}</span>`
          : '';
        const titleLabel = this.assetLabel(file);
        return `
          <div class="media-item" data-path="${file.path}" data-lazy-load="true">
            <div class="media-preview">
              ${isImage 
                ? `<img src="${fileUrl}" alt="${this.escapeHtml(titleLabel)}" loading="lazy" />`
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
              <div class="media-name" title="${this.escapeHtml(file.path)}">${this.escapeHtml(titleLabel)}</div>
              ${tagsHtml}
              <div class="media-meta">
                <span>${sizeMB} MB</span>
                ${indexBadge}
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  private getFilteredFiles(): MediaFile[] {
    let files = this.mediaFiles.filter((file) => {
      if (file.isDirectory) return false;
      const base = file.path.split(/[/\\]/).pop() ?? file.name;
      return window.electronAPI.isMedia(base);
    });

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
    document.removeEventListener('click', this.handleGlobalDocumentClick, true);
    document.removeEventListener('pointerdown', this.handleQueuePointerDownCapture, true);
    document.removeEventListener('keydown', this.handleGlobalEscapeKey);
    document.querySelector('.analysis-queue-anchor')?.removeEventListener('click', this.handleQueueAnchorClick);

    // Home screen event listeners
    if (!this.currentWorkspace) {
      document.getElementById('createWorkspaceBtn')?.addEventListener('click', () => this.showNewProjectModal());

      document.getElementById('homeSettingsLink')?.addEventListener('click', (e) => {
        e.preventDefault();
        this.openSettingsModal();
      });

      const homeSearch = document.getElementById('homeProjectSearch') as HTMLInputElement | null;
      homeSearch?.addEventListener('input', (e) => {
        const el = e.target as HTMLInputElement;
        const start = el.selectionStart;
        const end = el.selectionEnd;
        this.homeProjectSearchQuery = el.value;
        this.render();
        this.attachEventListeners();
        requestAnimationFrame(() => {
          const next = document.getElementById('homeProjectSearch') as HTMLInputElement | null;
          if (next) {
            next.focus();
            if (start != null && end != null) next.setSelectionRange(start, end);
          }
        });
      });

      document.querySelectorAll('.home-project-card:not(.home-project-card--new)').forEach((cardEl) => {
        const workspaceId = parseInt(cardEl.getAttribute('data-workspace-id') || '0', 10);
        const workspace = this.workspaces.find((w) => w.id === workspaceId);
        if (!workspace) return;

        const openIfNotMenu = (e: Event): void => {
          const t = e.target;
          if (t instanceof Element && t.closest('.home-project-card__sheet')) return;
          e.preventDefault();
          void this.openWorkspace(workspace);
        };

        cardEl.addEventListener('click', openIfNotMenu);
        cardEl.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          const t = e.target;
          if (t instanceof Element && t.closest('.home-project-card__sheet')) return;
          e.preventDefault();
          void this.openWorkspace(workspace);
        });
      });

      this.attachHomeProjectMenus();
      this.primeHomeProjectCardVideos();

      return; // Don't attach other listeners when showing home screen
    }

    // Home button
    const homeBtn = document.getElementById('homeBtn');
    homeBtn?.addEventListener('click', () => {
      this.unmountVideoEditor();
      this.currentWorkspace = null;
      this.currentFolder = null;
      this.homeProjectSearchQuery = '';
      this.mediaFiles = [];
      this.featuredFile = null;
      this.featuredSeekToSeconds = null;
      this.assetDetailTab = 'original';
      this.render();
      this.attachEventListeners();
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


    // Pagination buttons
    const prevPageBtn = document.getElementById('prevPage');
    prevPageBtn?.addEventListener('click', () => {
      if (this.currentPage > 0) {
        this.currentPage--;
        this.render();
        this.attachEventListeners();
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

    const queuePanel = document.querySelector('.analysis-queue-anchor');
    if (queuePanel) {
      queuePanel.addEventListener('click', this.handleQueueAnchorClick);
    }

    const assetDetailModalEl = document.getElementById('assetDetailModal');
    assetDetailModalEl?.addEventListener('click', (e) => {
      if (e.target === assetDetailModalEl) {
        this.closeAssetDetailModal();
      }
    });
    document.querySelector('[data-action="close-asset-detail"]')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.closeAssetDetailModal();
    });
    document.querySelectorAll('[data-asset-detail-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-asset-detail-tab');
        if (
          id === 'original' ||
          id === 'segments' ||
          id === 'tags' ||
          id === 'transcripts' ||
          id === 'analysis'
        ) {
          this.assetDetailTab = id;
          this.syncAssetDetailTabUi();
        }
      });
    });

    document.addEventListener('click', this.handleGlobalDocumentClick, true);
    document.addEventListener('pointerdown', this.handleQueuePointerDownCapture, true);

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
    
    document.addEventListener('keydown', this.handleGlobalEscapeKey);

    if (this.featuredFile) {
      this.hydrateAssetDetailModal();
    }

    if (this.currentWorkspace) {
      this.mountVideoEditor();
    }
    setTimeout(() => {
      if (document.getElementById('mediaGrid')) {
        this.setupVideoThumbnails();
      }
    }, 100);
  }

  private openAssetMetadata(file: MediaFile, seekToSeconds?: number) {
    this.featuredFile = file;
    this.featuredSeekToSeconds = typeof seekToSeconds === 'number' ? seekToSeconds : null;
    this.assetDetailTab = 'original';
    this.render();
    this.attachEventListeners();
  }

  private closeAssetDetailModal() {
    this.transcriptProgressUnsub?.();
    this.transcriptProgressUnsub = null;
    const video = document.querySelector(
      '#assetDetailModal video[data-asset-detail-video]'
    ) as HTMLVideoElement | null;
    video?.pause();
    this.featuredFile = null;
    this.featuredSeekToSeconds = null;
    this.assetDetailTab = 'original';
    this.render();
    this.attachEventListeners();
  }

  private syncAssetDetailTabUi() {
    const tab = this.assetDetailTab;
    document.querySelectorAll('[data-asset-detail-tab]').forEach((btn) => {
      const id = btn.getAttribute('data-asset-detail-tab');
      const active = id === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('[data-asset-detail-panel]').forEach((panel) => {
      const id = panel.getAttribute('data-asset-detail-panel');
      if (id === tab) panel.removeAttribute('hidden');
      else panel.setAttribute('hidden', '');
    });
  }

  private seekAssetDetailVideo(seconds: number) {
    const video = document.querySelector(
      '#assetDetailModal video[data-asset-detail-video]'
    ) as HTMLVideoElement | null;
    if (!video) return;
    const t = Math.max(0, seconds);
    const apply = () => {
      try {
        video.currentTime = t;
      } catch {
        /* ignore */
      }
    };
    if (video.readyState >= 1) apply();
    else video.addEventListener('loadedmetadata', apply, { once: true });
  }

  private async handleGenerateTranscript(btn: HTMLButtonElement) {
    const filePath = btn.getAttribute('data-path');
    if (!filePath) return;
    const api = window.electronAPI.whisper;
    if (!api?.transcribeAndSaveToAsset) {
      this.showNotification('Transcription is not available in this build.');
      return;
    }

    const assetIdStr = btn.getAttribute('data-asset-id')?.trim();
    const assetIdParsed = assetIdStr ? parseInt(assetIdStr, 10) : NaN;
    const assetId = Number.isFinite(assetIdParsed) ? assetIdParsed : undefined;

    const statusEl = document.getElementById('assetDetailTranscriptStatus');
    btn.disabled = true;
    if (statusEl) statusEl.textContent = 'Starting…';

    this.transcriptProgressUnsub?.();
    this.transcriptProgressUnsub = null;
    if (api.onAssetTranscribeProgress) {
      this.transcriptProgressUnsub = api.onAssetTranscribeProgress((data) => {
        if (!statusEl) return;
        const msg = data.message;
        switch (data.phase) {
          case 'preparing':
            statusEl.textContent = msg ?? 'Preparing audio…';
            break;
          case 'model':
            statusEl.textContent = msg ?? 'Checking Whisper model…';
            break;
          case 'transcribing':
            statusEl.textContent = msg ?? 'Transcribing (this may take a while)…';
            break;
          case 'saving':
            statusEl.textContent = msg ?? 'Saving…';
            break;
          case 'done':
            statusEl.textContent = '';
            break;
          case 'error':
            statusEl.textContent = msg ? msg.slice(0, 160) : 'Error';
            break;
          default:
            if (msg) statusEl.textContent = msg.slice(0, 160);
        }
      });
    }

    let dlUnsub: (() => void) | undefined;
    if (api.onDownloadProgress) {
      dlUnsub = api.onDownloadProgress((d) => {
        if (!statusEl) return;
        if (d.total != null && d.total > 0) {
          const pct = Math.min(99, Math.round((d.downloaded / d.total) * 100));
          statusEl.textContent = `Downloading Whisper model ${pct}%`;
        } else {
          statusEl.textContent = 'Downloading Whisper model…';
        }
      });
    }

    try {
      const res = await api.transcribeAndSaveToAsset({
        filePath,
        ...(assetId != null ? { assetId } : {}),
      });
      if (res.ok) {
        const note =
          res.segmentCount > 0
            ? `Transcript saved (${res.segmentCount} segment${res.segmentCount === 1 ? '' : 's'})`
            : 'Transcription finished — no speech detected';
        if (statusEl) statusEl.textContent = note;
        this.showNotification(note);
        this.hydrateAssetDetailModal();
      } else {
        if (statusEl) statusEl.textContent = res.error.slice(0, 160);
        this.showNotification(res.error);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (statusEl) statusEl.textContent = msg.slice(0, 160);
      this.showNotification(msg);
    } finally {
      dlUnsub?.();
      this.transcriptProgressUnsub?.();
      this.transcriptProgressUnsub = null;
      btn.disabled = false;
    }
  }

  private hydrateAssetDetailModal() {
    const file = this.featuredFile;
    const modal = document.getElementById('assetDetailModal');
    if (!file || !modal) return;

    const isVideo = window.electronAPI.isVideo(file.name);
    const isImage = window.electronAPI.isImage(file.name);
    const isAudio = window.electronAPI.isAudio(file.name);

    const previewRoot = modal.querySelector('.asset-detail-original-preview');
    if (isVideo) {
      const video = previewRoot?.querySelector('video[data-asset-detail-video]') as HTMLVideoElement | undefined;
      if (video && this.featuredSeekToSeconds != null && this.featuredSeekToSeconds > 0) {
        const seek = () => {
          video.currentTime = this.featuredSeekToSeconds as number;
          video.removeEventListener('loadedmetadata', seek);
        };
        video.addEventListener('loadedmetadata', seek);
        if (video.readyState >= 1) seek();
      }
    }

    if (isVideo || isAudio) {
      void window.electronAPI
        .getVideoDuration(file.path)
        .then((dur) => {
          const row = modal.querySelector('.asset-detail-duration-row') as HTMLElement | null;
          const val = modal.querySelector('.asset-detail-duration-value');
          if (dur != null && dur > 0 && row && val) {
            val.textContent = this.formatTimestamp(dur);
            row.style.display = '';
          }
        })
        .catch(() => {
          /* ignore */
        });
    }

    const segmentsBody = document.getElementById('assetDetailSegmentsBody');
    const tagsBody = document.getElementById('assetDetailTagsBody');
    const transcriptsBody = document.getElementById('assetDetailTranscriptsBody');
    const analysisBody = document.getElementById('assetDetailAnalysisBody');
    if (!segmentsBody || !tagsBody || !transcriptsBody || !analysisBody) return;

    const fillNonVideo = () => {
      segmentsBody.innerHTML = `
        <section class="asset-metadata-section asset-metadata-section-muted">
          <p>Segments are generated for analyzed video files. This asset has no scene segments.</p>
        </section>
      `;
      tagsBody.innerHTML = `
        <section class="asset-metadata-section asset-metadata-section-muted">
          <p>Tag indexing applies to video and image assets.</p>
        </section>
      `;
      transcriptsBody.innerHTML = `
        <section class="asset-metadata-section asset-metadata-section-muted">
          <p>No AI transcript for this file type.</p>
        </section>
      `;
      analysisBody.innerHTML = `
        <section class="asset-metadata-section asset-metadata-section-muted">
          <p>Scene analysis is available for video and image assets. This file remains searchable in the workspace.</p>
        </section>
      `;
    };

    if (!(isVideo || isImage || isAudio)) {
      fillNonVideo();
      return;
    }

    void window.electronAPI
      .getAssetPreviewDetails(file.path)
      .then((meta) => {
        const u = meta.understanding;

        // Tags tab
        if (meta.inDatabase && meta.tags.length) {
          tagsBody.innerHTML = `<div class="preview-tags">${meta.tags.map((t) => `<span class="media-tag">${this.escapeHtml(t)}</span>`).join('')}</div>`;
        } else if (!meta.inDatabase) {
          tagsBody.innerHTML = `<section class="asset-metadata-section asset-metadata-section-muted"><p>Not in the asset database yet. Run <strong>Analyze</strong> to index tags.</p></section>`;
        } else {
          tagsBody.innerHTML = `<section class="asset-metadata-section asset-metadata-section-muted"><p>No tags stored for this asset yet.</p></section>`;
        }

        // Transcripts tab — local Whisper STT + existing DB / analyze transcripts
        const sttSupported = isVideo || isAudio;
        const canRunWhisper = meta.inDatabase && sttSupported && Boolean(window.electronAPI.whisper?.transcribeAndSaveToAsset);
        const assetIdAttr =
          file.assetId != null && Number.isFinite(file.assetId) ? String(file.assetId) : '';
        const sttActions = canRunWhisper
          ? `<div class="asset-detail-stt-actions">
            <button type="button" class="btn btn-primary" data-action="generate-transcript" data-path="${this.escapeHtml(file.path)}" data-asset-id="${this.escapeHtml(assetIdAttr)}" title="Run local Whisper on the full file">Generate transcript (local Whisper)</button>
            <span id="assetDetailTranscriptStatus" class="asset-detail-stt-status" aria-live="polite"></span>
          </div>
          <p class="asset-detail-stt-hint">Saves timed segments to the project library. First run may download the Whisper model (~140&nbsp;MB for the default).</p>`
          : meta.inDatabase || !sttSupported
            ? ''
            : `<section class="asset-metadata-section asset-metadata-section-muted"><p>Add this file to the project library to generate and save a transcript.</p></section>`;

        const transcriptPre = meta.transcriptPreview
          ? `<pre class="preview-text-block">${this.escapeHtml(meta.transcriptPreview)}</pre>`
          : `<section class="asset-metadata-section asset-metadata-section-muted"><p>No transcript in the library yet. ${sttSupported ? 'Use the button above for local speech-to-text, or run <strong>Analyze</strong> for AI metadata.' : ''}</p></section>`;
        transcriptsBody.innerHTML = `${sttActions}${transcriptPre}`;

        // Analysis tab — status + captions / overview (not duplicate of Transcripts)
        const analysisParts: string[] = [];
        analysisParts.push(`
          <section class="asset-metadata-section">
            <h3 class="asset-metadata-section-title">Understanding</h3>
            <div class="asset-metadata-row">
              <span class="asset-metadata-label">Index status</span>
              <span class="asset-metadata-value">${this.escapeHtml(u.processingStatus)}</span>
            </div>
            <div class="asset-metadata-row">
              <span class="asset-metadata-label">Segments</span>
              <span class="asset-metadata-value">${u.segmentCount}${u.hasUnderstanding ? '' : ' — run <strong>Analyze</strong> to generate scene metadata'}</span>
            </div>
          </section>
        `);
        if (!meta.inDatabase) {
          analysisParts.push(`
            <section class="asset-metadata-section asset-metadata-section-muted">
              <p>Not in the asset database yet. Run <strong>Analyze</strong> to index descriptions and transcripts.</p>
            </section>
          `);
        } else if (meta.captions.length) {
          analysisParts.push(`
            <section class="asset-metadata-section">
              <h3 class="asset-metadata-section-title">Scene descriptions</h3>
              <pre class="preview-text-block">${this.escapeHtml(meta.captions.join('\n\n'))}</pre>
            </section>
          `);
        } else {
          analysisParts.push(`
            <section class="asset-metadata-section asset-metadata-section-muted">
              <p>No scene descriptions stored yet.</p>
            </section>
          `);
        }
        analysisBody.innerHTML = analysisParts.join('');
      })
      .catch(() => {
        tagsBody.innerHTML = '<div class="preview-meta-loading preview-meta-error">Could not load tags.</div>';
        transcriptsBody.innerHTML = '<div class="preview-meta-loading preview-meta-error">Could not load transcripts.</div>';
        analysisBody.innerHTML = '<div class="preview-meta-loading preview-meta-error">Could not load analysis.</div>';
      });

    // Segments tab (video only — images get empty segments from API)
    if (isVideo) {
      void window.electronAPI
        .getSegmentsForPaths([file.path])
        .then((rows) => {
          const segs = rows.filter((r) => r.path === file.path);
          if (segs.length === 0) {
            segmentsBody.innerHTML = `
              <section class="asset-metadata-section asset-metadata-section-muted">
                <p>No segments yet. Use <strong>Analyze</strong> on this video to generate clips with descriptions and tags.</p>
              </section>
            `;
            return;
          }
          const rowsHtml = segs
            .map((seg) => {
              const timeRange = this.formatTimeRange(seg.startTime, seg.endTime);
              const explanation = seg.description ?? '—';
              const tagsStr =
                seg.tags.length > 0
                  ? seg.tags.map((t) => this.escapeHtml(t)).join(', ')
                  : '—';
              return `
                <tr class="asset-detail-seg-row">
                  <td class="asset-detail-seg-time">
                    <div class="clip-time">${this.escapeHtml(timeRange)}</div>
                    <button type="button" class="table-action-btn" data-action="asset-detail-seek" data-seek="${seg.startTime}" title="Jump to this time in Original">▶ Original</button>
                  </td>
                  <td class="asset-detail-seg-tags">${tagsStr}</td>
                  <td class="asset-detail-seg-desc" title="${this.escapeHtml(explanation)}">${this.escapeHtml(explanation.slice(0, 200))}${explanation.length > 200 ? '…' : ''}</td>
                  <td class="asset-detail-seg-actions">
                    <button type="button" class="table-action-btn asset-detail-seg-delete" data-action="asset-detail-delete-segment" data-path="${this.escapeHtml(file.path)}" data-segment-index="${seg.segmentIndex}" title="Remove this segment from the library">Delete</button>
                  </td>
                </tr>
              `;
            })
            .join('');
          segmentsBody.innerHTML = `
            <div class="table-view-container asset-detail-segments-wrap">
              <table class="assets-table assets-table--segments">
                <thead>
                  <tr>
                    <th class="col-clip">Time</th>
                    <th class="col-tags">Tags</th>
                    <th class="col-explanation">Description</th>
                    <th class="col-seg-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          `;
        })
        .catch(() => {
          segmentsBody.innerHTML = '<div class="preview-meta-loading preview-meta-error">Could not load segments.</div>';
        });
    } else {
      segmentsBody.innerHTML = `
        <section class="asset-metadata-section asset-metadata-section-muted">
          <p>${
            isAudio
              ? 'Scene segments are generated when you analyze <strong>video</strong> files. Use the Transcripts tab for speech-to-text on this audio file.'
              : 'Segments are created for video analysis. Still images do not have a segment timeline.'
          }</p>
        </section>
      `;
    }
  }

  private async performSearch() {
    if (!this.searchQuery || this.searchQuery.length < 2) {
      this.searchResults = [];
      this.segmentMatchResults = [];
      this.selectedSegmentMatchKey = null;
      this.debouncedRender();
      return;
    }
    const q = this.searchQuery.toLowerCase().trim();
    this.searchResults = this.mediaFiles.filter(
      (f) => !f.isDirectory && (f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q))
    );
    this.selectedSegmentMatchKey = null;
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
      this.featuredFile = null;
      this.featuredSeekToSeconds = null;
      this.assetDetailTab = 'original';

      await this.loadMediaFiles(workspace.folder_path);
      await this.maybeTransitionHomeExit();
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
        // Create or update workspace
        const workspace = await window.electronAPI.workspace.upsert(folderPath);
        
        this.currentFolder = folderPath;
        this.currentWorkspace = workspace;
        this.featuredFile = null;
        this.featuredSeekToSeconds = null;
        this.assetDetailTab = 'original';
        
        await this.loadMediaFiles(folderPath);
        await this.loadWorkspaces(); // Refresh workspace list
        await this.maybeTransitionHomeExit();
        this.render();
        this.attachEventListeners();
      }
    } catch (error) {
      console.error('Error selecting folder:', error);
      alert('Failed to select folder. Please try again.');
    }
  }

  private async loadMediaFiles(folderPath: string) {
    try {
      const ws = this.currentWorkspace;
      const api = window.electronAPI;
      if (ws?.id != null && api.project?.getAssets) {
        const rows = await api.project.getAssets(ws.id);
        const list: MediaFile[] = [];
        for (const a of rows) {
          const st = await api.getFileStats(a.path);
          list.push({
            path: a.path,
            name: relativePathFromWorkspace(folderPath, a.path),
            isDirectory: false,
            size: st?.size ?? a.file_size ?? 0,
            modified: st?.modified ?? new Date(a.created_at),
            assetId: a.id,
            displayName: a.display_name ?? undefined,
            processingStatus: a.processing_status,
            dbType: a.type,
          });
        }
        this.mediaFiles = list;
      } else {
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
      }
      await this.fetchAssetsData();
      await this.refreshEditorAssetTags();
      await this.refreshQueueStatus();
    } catch (error) {
      console.error('Error loading media files:', error);
      this.mediaFiles = [];
    }
  }

  private async refreshEditorAssetTags() {
    const paths = this.mediaFiles.map((f) => f.path);
    if (paths.length === 0) {
      this.editorAssetTags = {};
      return;
    }
    try {
      const list = await window.electronAPI.getAssetsWithTags(paths);
      const map: Record<string, { tags?: string[] }> = {};
      for (const a of list) {
        map[a.path] = { tags: a.tags };
      }
      this.editorAssetTags = map;
    } catch {
      this.editorAssetTags = {};
    }
  }

  private fileBasename(file: MediaFile): string {
    return file.path.split(/[/\\]/).pop() ?? file.name;
  }

  private assetLabel(file: MediaFile): string {
    if (file.displayName?.trim()) return file.displayName.trim();
    return this.getDisplayName(file.name);
  }

  private indexStatusLabel(file: MediaFile): string {
    const st = this.understandingStatuses[file.path];
    const q = this.queuePositions[file.path];
    if (file.processingStatus === 'processing' || st?.processingStatus === 'processing') return 'Indexing…';
    if (q != null || st?.processingStatus === 'queued') return 'Queued';
    if (file.processingStatus === 'failed' || st?.processingStatus === 'failed') return 'Failed';
    if (file.processingStatus === 'completed') return 'Indexed';
    if (file.processingStatus === 'pending') return 'Not indexed';
    return st?.hasUnderstanding ? 'Indexed' : '—';
  }

  private showNewProjectModal() {
    const modal = document.createElement('div');
    modal.className = 'preferences-modal preferences-modal--new-project active';
    modal.innerHTML = `
      <div class="preferences-content preferences-content--new-project">
        <div class="preferences-header preferences-header--new-project">
          <h2 id="new-project-title">New project</h2>
          <button class="preferences-close preferences-close--new-project" type="button" aria-label="Close">&times;</button>
        </div>
        <div class="preferences-body preferences-body--new-project">
          <label class="preference-item preference-item--new-project" for="newProjectName">
            <span class="new-project-label">Name</span>
            <input id="newProjectName" class="preference-input preference-input--new-project" type="text" placeholder="My video project" autocomplete="off" />
          </label>
          <p class="preference-description new-project-hint">Creates a folder in Documents using this name (invalid characters become dashes).</p>
        </div>
        <div class="preferences-footer preferences-footer--new-project">
          <button class="new-project-btn new-project-btn--ghost preferences-cancel" type="button">Cancel</button>
          <button class="new-project-btn new-project-btn--primary preferences-save" type="button">Create</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelector('.preferences-close')?.addEventListener('click', close);
    modal.querySelector('.preferences-cancel')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });

    const saveBtn = modal.querySelector('.preferences-save');
    saveBtn?.addEventListener('click', async () => {
      const input = modal.querySelector('#newProjectName') as HTMLInputElement;
      const name = input?.value?.trim();
      if (!name) {
        this.showNotification('Enter a project name');
        return;
      }
      try {
        const res = await window.electronAPI.project?.create(name, null);
        if (!res || !('success' in res) || !res.success) {
          this.showNotification((res as { error?: string })?.error ?? 'Could not create project');
          return;
        }
        close();
        this.currentFolder = res.folderPath;
        this.currentWorkspace = res.workspace;
        this.featuredFile = null;
        this.featuredSeekToSeconds = null;
        this.assetDetailTab = 'original';
        await this.loadWorkspaces();
        await this.loadMediaFiles(res.folderPath);
        await this.maybeTransitionHomeExit();
        this.render();
        this.attachEventListeners();
        this.showNotification('Project created — use the library in the editor to add files and index.');
      } catch (e) {
        this.showNotification(String(e));
      }
    });

    setTimeout(() => {
      (modal.querySelector('#newProjectName') as HTMLInputElement | null)?.focus();
    }, 100);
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
