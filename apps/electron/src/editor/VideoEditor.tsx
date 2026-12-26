import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DockviewApi } from 'dockview';
import { createPortal } from 'react-dom';
import type { PlayerRef } from '@remotion/player';
import { ClipBin, type TextTemplateInsertPayload, type VideoAsset } from './ClipBin';
import { AgentChat } from './AgentChat';
import { AgentChatProvider, type ChatReview } from './useAgentChat';
import { CommentEditor } from './CommentEditor';
import { ReviewBar } from './ReviewBar';
import { SimpleView } from './SimpleView';
import { useTimedComments } from './useTimedComments';
import type { FirstRun, ProjectsApi } from '../shell/projects';
import { fileName } from '../shell/Footage';
import type { TimedComment } from '../shared/timed-comments';
import { PlayerPanel } from './PlayerPanel';
import { EditorTimelineThrottled } from './EditorTimelineThrottled';
import { PlaybackSync } from './PlaybackSync';
import { clearWaveformRendererCache } from './AudioWaveform';
import { perfMark } from './perf-hooks';
import { SpecPanel } from './SpecPanel';
import { RenderPanel } from './RenderPanel';
import { ExportPreview, type ExportConfirmPayload } from './ExportPreview';
import { ExportProgressDialog } from './ExportProgressDialog';
import { SilenceRemovalDialog } from './SilenceRemovalDialog';
import { PerformanceOverlay, shouldShowPerformanceOverlay } from './PerformanceOverlay';
import { SettingsModal, SETTINGS_OPEN_EVENT } from './SettingsModal';
import {
  IconExport,
  IconClose,
  IconLoader,
  IconLayers,
  IconRedo,
  IconSave,
  IconSettings,
  IconUndo,
} from './EditorIcons';
import { LayoutModifiersMenu } from './LayoutModifiersMenu';
import { loadEditorLayoutPanelVisibility, saveEditorLayoutPanelVisibility } from './editor-layout-visibility';
import { PropertiesPanel } from './PropertiesPanel';
import { useEditStore } from './useEditStore';
import { createEditStore, type CommitOptions } from './edit-store';
import { PlaygroundPanel } from './PlaygroundPanel';
import {
  insertTransferPayloadIntoSpec,
  removeTransferPayloadFromSpec,
  type TimelineClipTransferPayload,
} from './timeline-transfer';
import { computeSpecMetrics } from '../shared/spec-metrics';
import {
  EditorProjectProvider,
  EditorPlaybackProvider,
  EditorSelectionProvider,
  PlaygroundProjectProvider,
} from './EditorContext';
import { TransportBar } from './TransportBar';
import { EditorLayout } from './EditorLayout';
import {
  normalizeSpec,
  createDefaultTracks,
  getVideoTracks,
  getAudioTracks,
  getTextTracks,
  CAPTIONS_TRACK_ID,
  addTrack,
  getMainVideoTrack,
  isTrackLocked,
  deleteTrackFromSpec,
} from './spec-utils';
import {
  FRAME,
  applySilenceCuts,
  copyItems,
  deleteItems,
  duplicateItems,
  findFreeAudioTrack,
  findItem,
  getEditPoints,
  getItemsToCut,
  getTimelineItems,
  getTimelineLength,
  isVideoRangeUsed,
  moveItems,
  pasteItems,
  patchClip,
  placeClip,
  removeRange,
  rippleDelete,
  setClipSpeed,
  sliceSpec,
  snapToFrame,
  splitItemsAt,
  toggleLink,
  trimToTime,
  type Edge,
} from './timeline-ops';
import { editorClipboard } from './editor-clipboard';
import {
  REVIEW_COMMANDS,
  REVIEW_SHORTCUT_HELP,
  SHORTCUT_HELP,
  isTypingTarget,
  matchShortcut,
  type EditorCommand,
} from './editor-shortcuts';
import { getKnownDuration, probeDuration, probeShape } from './media-durations';
import { TIMELINE_ZOOM_MAX, TIMELINE_ZOOM_MIN, clampZoom } from './timeline-view';
import { clearThumbnailCache } from './thumbnail-cache';
import type { SilenceRegion } from '../services/silence-detection';
import { applyTextClipUpdates } from './text-clip-sync';
import { isPathUnderWorkspaceAssets, relativePathFromWorkspace } from './workspace-path-utils';
import type {
  EditSpec,
  ProjectFontEntry,
  RenderProgress,
  Clip,
  TextClip,
  AudioClip,
  Track,
  TrackType,
  AspectRatioId,
  TransitionType,
  ColorGrade,
} from './types';
import { ASPECT_RATIO_PRESETS } from './types';
import {
  isImageClip,
  isImageMediaPath,
  isAudioMediaPath,
  isVideoMediaPath,
  isTimelineMediaPath,
  mediaPathsEqual,
  TIMELINE_FPS,
} from './media-utils';
import {
  CHAT_WIDTH_MAX,
  CHAT_WIDTH_MIN,
  LEFT_PANEL_WIDTH_MAX,
  LEFT_PANEL_WIDTH_MIN,
  TIMELINE_HEIGHT_MAX,
  TIMELINE_HEIGHT_MIN,
} from '../settings/types';
import { loadEditorLayoutFromGlobal, patchGlobalSettings } from '../settings/global-settings';
import { mergeLayoutWithGlobal, normalizeWorkspaceSettingsFile } from '../settings/workspace-merge';

const FPS = 30;

/** Still images / static assets on the timeline (no intrinsic duration). */
const DEFAULT_STATIC_TIMELINE_DURATION_SEC = 5;


/** Wait this long after the last edit before saving. */
const AUTOSAVE_DELAY_MS = 1500;
const NO_IDS: Set<string> = new Set();

/** An editing preference that is remembered between sessions. */
function useStoredFlag(key: string, initial: boolean): [boolean, () => void] {
  const [on, setOn] = useState(() => {
    const saved = localStorage.getItem(key);
    return saved == null ? initial : saved === 'true';
  });
  const toggle = useCallback(() => {
    setOn((v) => {
      localStorage.setItem(key, String(!v));
      return !v;
    });
  }, [key]);
  return [on, toggle];
}

function generateId(): string {
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/** The timeline editor puts its panels on screen a little later, so the player may take some frames to appear. */
function whenMounted<T>(ref: React.RefObject<T | null>, use: (el: T) => void | (() => void)): () => void {
  let cleanup: (() => void) | undefined;
  let raf = 0;
  const look = () => {
    raf = requestAnimationFrame(() => {
      if (ref.current) cleanup = use(ref.current) || undefined;
      else look();
    });
  };
  look();
  return () => {
    cancelAnimationFrame(raf);
    cleanup?.();
  };
}

function formatTimeDisplay(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

interface VideoEditorProps {
  videoAssets: VideoAsset[];
  assetTags?: Record<string, { tags?: string[]; caption?: string | null; status?: string | null }>;
  workspaceFolder?: string | null;
  workspaceName?: string | null;
  workspaceId?: number | null;
  /** Every project, for the list beside the chat. */
  projects: ProjectsApi;
  /** Set when the project was just made on the start page. */
  firstRun?: FirstRun | null;
}

const initialSpec: EditSpec = {
  tracks: createDefaultTracks(),
  clips: [],
  captions: [],
  overlays: [],
  textClips: [],
  defaultTransition: { type: 'crossfade', durationSeconds: 0.5 },
};

/** A clip and the sound that comes with it, before either is placed on the timeline. */
function makeClip(
  path: string,
  trackId: string,
  timelineStart: number,
  start: number,
  end: number,
  isImage: boolean,
  id = generateId()
): { clip: Clip; audio: AudioClip | null } {
  const clip: Clip = {
    id,
    trackId,
    videoPath: path,
    mediaType: isImage ? 'image' : 'video',
    start,
    end,
    timelineStart,
  };
  if (isImage) return { clip, audio: null };
  return {
    clip,
    // placeClip chooses the audio track and copies the timing from the picture.
    audio: { id: `audio_${id}`, trackId: '', audioPath: path, start: 0, end: 0, volume: 1, linkedClipId: id },
  };
}

const SAVED_STATE_VERSION = 1;

interface SavedProjectState {
  version: number;
  savedAt: string;
  spec: EditSpec;
  /** Scratch timeline — optional for older saves. */
  playgroundSpec?: EditSpec;
  videoAssets: VideoAsset[];
  currentTime?: number;
  timelineZoom?: number;
  activeTab?: 'timeline' | 'studio';
  inPoint?: number | null;
  outPoint?: number | null;
  aspectRatio?: AspectRatioId;
  /** Master mix gain for preview + export (1 = 100%). */
  outputAudioGain?: number;
}

/** Stable JSON for dirty detection (excludes playhead `currentTime` so playback does not flash Save). */
function computeProjectDigest(input: {
  spec: EditSpec;
  playgroundSpec: EditSpec;
  videoAssets: VideoAsset[];
  timelineZoom: number;
  activeTab: 'timeline' | 'studio';
  inPoint: number | null;
  outPoint: number | null;
  aspectRatio: AspectRatioId;
  outputAudioGain: number;
}): string {
  const assets = [...input.videoAssets]
    .map((a) => ({
      path: a.path,
      name: a.name,
      size: a.size ?? null,
      displayName: a.displayName ?? null,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
  return JSON.stringify({
    spec: input.spec,
    playgroundSpec: input.playgroundSpec,
    videoAssets: assets,
    timelineZoom: input.timelineZoom,
    activeTab: input.activeTab,
    inPoint: input.inPoint,
    outPoint: input.outPoint,
    aspectRatio: input.aspectRatio,
    outputAudioGain: input.outputAudioGain,
  });
}

/** Stable digest for project library list only (autosave assets without touching timeline). */
function computeAssetsDigest(videoAssets: VideoAsset[]): string {
  const assets = [...videoAssets]
    .map((a) => ({
      path: a.path,
      name: a.name,
      size: a.size ?? null,
      displayName: a.displayName ?? null,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
  return JSON.stringify(assets);
}

/** Timeline + UI dirty detection (excludes library list so asset-only edits don't require Save). */
function computeRestDigest(input: {
  spec: EditSpec;
  playgroundSpec: EditSpec;
  timelineZoom: number;
  activeTab: 'timeline' | 'studio';
  inPoint: number | null;
  outPoint: number | null;
  aspectRatio: AspectRatioId;
  outputAudioGain: number;
}): string {
  return JSON.stringify({
    spec: input.spec,
    playgroundSpec: input.playgroundSpec,
    timelineZoom: input.timelineZoom,
    activeTab: input.activeTab,
    inPoint: input.inPoint,
    outPoint: input.outPoint,
    aspectRatio: input.aspectRatio,
    outputAudioGain: input.outputAudioGain,
  });
}

export const VideoEditor: React.FC<VideoEditorProps> = ({
  videoAssets: initialVideoAssets,
  assetTags = {},
  workspaceFolder = null,
  workspaceName = null,
  workspaceId = null,
  projects,
  firstRun = null,
}) => {
  /** `simple` is the chat and the video; `hand` adds the timeline, the library and the inspector. */
  const [view, setView] = useState<'simple' | 'hand'>('simple');
  const [videoAssets, setVideoAssets] = useState<VideoAsset[]>(initialVideoAssets);
  const [isLoadingAssets, setIsLoadingAssets] = useState(false);
  const {
    store,
    spec,
    commit,
    undo: handleUndo,
    redo: handleRedo,
    loadProject: loadEditProject,
    canUndo,
    canRedo,
    pushAgentSnapshot,
    agentUndo,
  } = useEditStore(initialSpec);

  const playgroundStore = useMemo(() => createEditStore(normalizeSpec(initialSpec)), []);
  const playgroundSpec = useSyncExternalStore(
    playgroundStore.subscribe,
    playgroundStore.getSpec,
    playgroundStore.getSpec
  );
  const playgroundCommit = useCallback(
    (updater: EditSpec | ((prev: EditSpec) => EditSpec), options?: CommitOptions) => {
      playgroundStore.commit(updater, options);
    },
    [playgroundStore]
  );

  const handleTimelineClipTransfer = useCallback(
    (payload: TimelineClipTransferPayload, timelineStart: number, trackId: string) => {
      const fromMain = payload.source === 'main';
      const target = fromMain ? playgroundStore : store;
      (fromMain ? commit : playgroundCommit)((prev) => removeTransferPayloadFromSpec(prev, payload));
      target.commit((prev) => insertTransferPayloadIntoSpec(prev, payload, trackId, timelineStart).spec);
    },
    [commit, playgroundCommit, playgroundStore, store]
  );

  const playgroundProjectValue = useMemo(
    () => ({
      spec: playgroundSpec,
      commit: playgroundCommit,
      undo: () => playgroundStore.undo(),
      redo: () => playgroundStore.redo(),
      canUndo: playgroundStore.getCanUndo(),
      canRedo: playgroundStore.getCanRedo(),
    }),
    [playgroundCommit, playgroundSpec, playgroundStore]
  );

  const dockApiRef = useRef<DockviewApi | null>(null);
  const handleDockApiReady = useCallback((api: DockviewApi) => {
    dockApiRef.current = api;
  }, []);

  const togglePlaygroundPanel = useCallback(() => {
    const api = dockApiRef.current;
    if (!api) return;
    const existing = api.getPanel('playground');
    if (existing) {
      existing.api.close();
      return;
    }
    api.addPanel({
      id: 'playground',
      component: 'playground',
      title: 'Playground',
      position: { direction: 'right', referencePanel: 'timeline' },
    });
  }, []);

  const [isSaving, setIsSaving] = useState(false);
  /** Increment when saved project JSON has been applied (or no file / no API). */
  const [projectHydrationVersion, setProjectHydrationVersion] = useState(0);
  /** Increment when workspace asset list has settled (or no scanner). */
  const [assetHydrationVersion, setAssetHydrationVersion] = useState(0);
  const [lastSavedDigest, setLastSavedDigest] = useState<string | null>(null);
  /** Baseline for Save / dirty UI: timeline + layout, not library list. */
  const [lastSavedRestDigest, setLastSavedRestDigest] = useState<string | null>(null);
  /** Baseline for library-only autosave (does not include timeline/spec). */
  const [lastSavedAssetsDigest, setLastSavedAssetsDigest] = useState<string | null>(null);

  React.useEffect(() => {
    clearWaveformRendererCache();
    clearThumbnailCache();
  }, [workspaceFolder]);

  const [silenceRemovalClip, setSilenceRemovalClip] = useState<Clip | null>(null);

  const [progress, setProgress] = useState<RenderProgress>({
    status: 'idle',
    progress: 0,
  });
  /** Selected items of any kind, plus the one the inspector shows. */
  const [selection, setSelectionState] = useState<{ ids: Set<string>; primary: string | null }>({
    ids: NO_IDS,
    primary: null,
  });
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [currentTimeState, setCurrentTimeState] = useState(0);
  /** Playhead time for the playground timeline (independent of main `currentTimeState`). */
  const [playgroundCurrentTime, setPlaygroundCurrentTime] = useState(0);
  /** Which timeline the preview player and transport follow (main vs playground scratch pad). */
  const [previewTimeline, setPreviewTimeline] = useState<'main' | 'playground'>('main');
  const [isPlaying, setIsPlaying] = useState(false);
  /** Preview speed; negative plays backward. */
  const [playbackRate, setPlaybackRate] = useState(1);
  const [snapping, toggleSnapping] = useStoredFlag('sam-editor-snapping', true);
  const [ripple, toggleRipple] = useStoredFlag('sam-editor-ripple', false);
  const [fitSeq, setFitSeq] = useState(0);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [showSpecPanel, setShowSpecPanel] = useState(false);
  const [showExportPreview, setShowExportPreview] = useState(false);
  const [isEditingTimecode, setIsEditingTimecode] = useState(false);
  const [timecodeInput, setTimecodeInput] = useState('');
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const [agentMode, setAgentMode] = useState<'explore' | 'edit'>('edit');
  const [inPoint, setInPoint] = useState<number | null>(null);
  const [outPoint, setOutPoint] = useState<number | null>(null);
  /** The in and out points only show on the timeline, so without it they must not cut anything short. */
  const range =
    view === 'hand' && inPoint != null && outPoint != null && inPoint < outPoint ? { start: inPoint, end: outPoint } : null;
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('16:9');
  /** Master output volume for preview and export (1 = 100%, same as Remotion gain multiplier). */
  const [outputAudioGain, setOutputAudioGain] = useState(1);
  const projectDigestInputsRef = useRef<{
    spec: EditSpec;
    playgroundSpec: EditSpec;
    videoAssets: VideoAsset[];
    timelineZoom: number;
    activeTab: 'timeline' | 'studio';
    inPoint: number | null;
    outPoint: number | null;
    aspectRatio: AspectRatioId;
    outputAudioGain: number;
  }>({
    spec: initialSpec,
    playgroundSpec: initialSpec,
    videoAssets: initialVideoAssets,
    timelineZoom: 1,
    activeTab: 'timeline',
    inPoint: null,
    outPoint: null,
    aspectRatio: '16:9',
    outputAudioGain: 1,
  });
  const [activityBanner, setActivityBanner] = useState<{ text: string; kind: 'info' | 'success' } | null>(null);
  const activityBannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerRef = useRef<PlayerRef>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  /** Live time while playing (updated frequently via PlaybackSync). */
  const playbackTimeRef = useRef(0);
  const lastPlaybackUiRef = useRef(0);
  const [livePlaybackForHooks, setLivePlaybackForHooks] = useState(0);
  const playgroundCurrentTimeRef = useRef(0);
  playgroundCurrentTimeRef.current = playgroundCurrentTime;
  const currentTimeStateRef = useRef(0);
  currentTimeStateRef.current = currentTimeState;

  const layoutPrefsInitial = useMemo(() => loadEditorLayoutFromGlobal(), []);
  const [timelineHeight, setTimelineHeight] = useState(layoutPrefsInitial.timelineHeight);
  const [chatWidth, setChatWidth] = useState(layoutPrefsInitial.chatWidth);
  const [leftPanelWidth, setLeftPanelWidth] = useState(layoutPrefsInitial.leftPanelWidth);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const closeSettings = useCallback(() => setShowSettingsModal(false), []);
  const [panelVisibility, setPanelVisibility] = useState(() => loadEditorLayoutPanelVisibility());
  useEffect(() => {
    saveEditorLayoutPanelVisibility(panelVisibility);
  }, [panelVisibility]);

  /** Bumped to restore DockView panels (Clips, Player, Agent, Timeline) after a tab close or drag-away. */
  const [editorLayoutResetSeq, setEditorLayoutResetSeq] = useState(0);

  useEffect(() => {
    setLastSavedDigest(null);
    setLastSavedRestDigest(null);
    setLastSavedAssetsDigest(null);
    setProjectHydrationVersion(0);
    setAssetHydrationVersion(0);
    setOutputAudioGain(1);
  }, [workspaceFolder]);

  // Load saved project + workspace UI settings
  React.useEffect(() => {
    if (!workspaceFolder) return;
    if (!window.electronAPI?.editor?.loadProject) {
      setProjectHydrationVersion((v) => v + 1);
      return;
    }
    let cancelled = false;
    const api = window.electronAPI;
    Promise.all([
      api.editor.loadProject(workspaceFolder),
      api.workspace.readSettings(workspaceFolder),
    ]).then(([data, rawWs]) => {
      if (cancelled) return;
      const ws = normalizeWorkspaceSettingsFile(rawWs);
      const g = loadEditorLayoutFromGlobal();
      const merged = mergeLayoutWithGlobal(g, ws.layoutOverride);
      setTimelineHeight(merged.timelineHeight);
      setChatWidth(merged.chatWidth);
      setLeftPanelWidth(merged.leftPanelWidth);
      if (ws.defaultAgentMode) setAgentMode(ws.defaultAgentMode);

      if (!data || typeof data !== 'object') {
        loadEditProject(normalizeSpec(initialSpec));
        playgroundStore.loadProject(normalizeSpec(initialSpec));
        setProjectHydrationVersion((v) => v + 1);
        return;
      }
      const saved = data as Partial<SavedProjectState> & { loadNotice?: string };
      if (saved.loadNotice) setActivityBanner({ text: saved.loadNotice, kind: 'info' });
      loadEditProject(
        normalizeSpec(saved.spec && typeof saved.spec === 'object' ? (saved.spec as EditSpec) : initialSpec)
      );
      if (saved.playgroundSpec && typeof saved.playgroundSpec === 'object') {
        playgroundStore.loadProject(normalizeSpec(saved.playgroundSpec as EditSpec));
      } else {
        playgroundStore.loadProject(normalizeSpec(initialSpec));
      }
      if (typeof saved.currentTime === 'number' && saved.currentTime >= 0) {
        setCurrentTimeState(saved.currentTime);
      }
      if (typeof saved.timelineZoom === 'number' && saved.timelineZoom > 0) {
        setTimelineZoom(clampZoom(saved.timelineZoom));
      }
      if (saved.inPoint != null) setInPoint(saved.inPoint);
      if (saved.outPoint != null) setOutPoint(saved.outPoint);
      if (saved.aspectRatio && ['16:9', '9:16', '1:1'].includes(saved.aspectRatio)) {
        setAspectRatio(saved.aspectRatio as AspectRatioId);
      }
      if (
        typeof saved.outputAudioGain === 'number' &&
        Number.isFinite(saved.outputAudioGain) &&
        saved.outputAudioGain >= 0
      ) {
        setOutputAudioGain(Math.max(0.25, Math.min(8, saved.outputAudioGain)));
      }
      setProjectHydrationVersion((v) => v + 1);
    }).catch((err: unknown) => {
      // Stay un-hydrated: autosave must not write an empty timeline over a project we could not read.
      if (cancelled) return;
      console.error('[VideoEditor] Could not open the project:', err);
      setActivityBanner({ text: 'This project could not be opened, so changes will not be saved.', kind: 'info' });
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceFolder, loadEditProject, playgroundStore]);

  useEffect(() => {
    patchGlobalSettings({
      editorLayout: { timelineHeight, chatWidth, leftPanelWidth },
    });
  }, [timelineHeight, chatWidth, leftPanelWidth]);

  useEffect(() => {
    const onOpen = () => setShowSettingsModal(true);
    window.addEventListener(SETTINGS_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(SETTINGS_OPEN_EVENT, onOpen);
  }, []);

  const handleLeftPanelResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = leftPanelWidth;
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX;
      setLeftPanelWidth((w) =>
        Math.max(LEFT_PANEL_WIDTH_MIN, Math.min(LEFT_PANEL_WIDTH_MAX, startWidth + delta))
      );
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  }, [leftPanelWidth]);

  /** Chat column on the left (timeline): drag the handle right to widen. */
  const handleChatResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = chatWidth;
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientX - startX;
      setChatWidth((w) =>
        Math.max(CHAT_WIDTH_MIN, Math.min(CHAT_WIDTH_MAX, startWidth + delta))
      );
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  }, [chatWidth]);

  const handleTimelineResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = timelineHeight;
    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientY - startY;
      setTimelineHeight((h) =>
        Math.max(TIMELINE_HEIGHT_MIN, Math.min(TIMELINE_HEIGHT_MAX, startHeight - delta))
      );
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';
  }, [timelineHeight]);

  const viewRef = useRef(view);
  viewRef.current = view;
  // The colours follow the Mac, except beside the timeline, which is dark like any editing room.
  useLayoutEffect(() => {
    document.documentElement.dataset.view = view;
  }, [view]);

  const loaded = projectHydrationVersion > 0;
  const comments = useTimedComments(workspaceFolder, spec, loaded);

  const hasRenderableMainTimeline =
    spec.clips.length > 0 ||
    (spec.audioClips?.length ?? 0) > 0 ||
    (spec.textClips?.length ?? 0) > 0;
  const hasRenderablePlayground =
    playgroundSpec.clips.length > 0 ||
    (playgroundSpec.audioClips?.length ?? 0) > 0 ||
    (playgroundSpec.textClips?.length ?? 0) > 0;
  const previewSpec = previewTimeline === 'playground' ? playgroundSpec : spec;
  const hasPlayer =
    previewTimeline === 'playground' ? hasRenderablePlayground : hasRenderableMainTimeline;

  useEffect(() => {
    if (view === 'hand' && !hasRenderableMainTimeline && hasRenderablePlayground && previewTimeline === 'main') {
      setPreviewTimeline('playground');
    }
  }, [view, hasRenderableMainTimeline, hasRenderablePlayground, previewTimeline]);

  useEffect(() => {
    if (!hasRenderablePlayground && hasRenderableMainTimeline && previewTimeline === 'playground') {
      setPreviewTimeline('main');
    }
  }, [hasRenderablePlayground, hasRenderableMainTimeline, previewTimeline]);

  const renderCountRef = useRef(0);
  const [showPerfOverlay, setShowPerfOverlay] = useState(() => shouldShowPerformanceOverlay());

  const refreshAfterSettings = useCallback(() => {
    setShowPerfOverlay(shouldShowPerformanceOverlay());
    if (!workspaceFolder) {
      const g = loadEditorLayoutFromGlobal();
      setTimelineHeight(g.timelineHeight);
      setChatWidth(g.chatWidth);
      setLeftPanelWidth(g.leftPanelWidth);
      return;
    }
    void window.electronAPI.workspace.readSettings(workspaceFolder).then((raw) => {
      const ws = normalizeWorkspaceSettingsFile(raw);
      const g = loadEditorLayoutFromGlobal();
      const merged = mergeLayoutWithGlobal(g, ws.layoutOverride);
      setTimelineHeight(merged.timelineHeight);
      setChatWidth(merged.chatWidth);
      setLeftPanelWidth(merged.leftPanelWidth);
      if (ws.defaultAgentMode) setAgentMode(ws.defaultAgentMode);
    });
  }, [workspaceFolder]);

  useEffect(() => {
    return () => {
      if (activityBannerTimeoutRef.current) {
        clearTimeout(activityBannerTimeoutRef.current);
        activityBannerTimeoutRef.current = null;
      }
    };
  }, []);

  const onPlaybackTime = useCallback((t: number) => {
    playbackTimeRef.current = t;
    const now = performance.now();
    if (now - lastPlaybackUiRef.current >= 100) {
      lastPlaybackUiRef.current = now;
      setLivePlaybackForHooks(t);
    }
  }, []);

  useEffect(() => {
    if (!isPlaying || !hasPlayer) return;
    const fr = playerRef.current?.getCurrentFrame() ?? 0;
    const t = fr / FPS;
    playbackTimeRef.current = t;
    setLivePlaybackForHooks(t);
  }, [isPlaying, hasPlayer]);

  useEffect(() => {
    perfMark('editor-mounted');
  }, []);

  React.useEffect(() => {
    const stopAt = range?.end;
    if (!hasPlayer || !isPlaying || stopAt == null || previewTimeline !== 'main') return;
    const id = window.setInterval(() => {
      const t = playbackTimeRef.current;
      if (t >= stopAt) {
        const pl = playerRef.current;
        pl?.pause();
        pl?.seekTo(Math.round(stopAt * FPS));
        playbackTimeRef.current = stopAt;
        setLivePlaybackForHooks(stopAt);
        setCurrentTimeState(stopAt);
        setIsPlaying(false);
      }
    }, 50);
    return () => clearInterval(id);
  }, [hasPlayer, isPlaying, range?.end, previewTimeline]);

  const activeScrubTime = previewTimeline === 'playground' ? playgroundCurrentTime : currentTimeState;
  const currentTime = hasPlayer && isPlaying ? livePlaybackForHooks : activeScrubTime;

  const chatPlayheadTime = previewTimeline === 'playground' ? currentTimeState : currentTime;

  useLayoutEffect(() => {
    projectDigestInputsRef.current = {
      spec,
      playgroundSpec,
      videoAssets,
      timelineZoom,
      activeTab: 'timeline',
      inPoint,
      outPoint,
      aspectRatio,
      outputAudioGain,
    };
  }, [spec, playgroundSpec, videoAssets, timelineZoom, inPoint, outPoint, aspectRatio, outputAudioGain]);

  const currentRestDigest = useMemo(
    () =>
      computeRestDigest({
        spec,
        playgroundSpec,
        timelineZoom,
        activeTab: 'timeline',
        inPoint,
        outPoint,
        aspectRatio,
        outputAudioGain,
      }),
    [spec, playgroundSpec, timelineZoom, inPoint, outPoint, aspectRatio, outputAudioGain]
  );

  const hasUnsavedChanges =
    workspaceFolder != null &&
    lastSavedRestDigest !== null &&
    projectHydrationVersion > 0 &&
    assetHydrationVersion > 0 &&
    currentRestDigest !== lastSavedRestDigest;

  const currentAssetsDigest = useMemo(() => computeAssetsDigest(videoAssets), [videoAssets]);

  const hasUnsavedAssetChanges =
    workspaceFolder != null &&
    lastSavedAssetsDigest !== null &&
    projectHydrationVersion > 0 &&
    assetHydrationVersion > 0 &&
    currentAssetsDigest !== lastSavedAssetsDigest;

  useLayoutEffect(() => {
    if (!workspaceFolder || projectHydrationVersion === 0 || assetHydrationVersion === 0) return;
    const inputs = projectDigestInputsRef.current;
    setLastSavedDigest(computeProjectDigest(inputs));
    setLastSavedRestDigest(
      computeRestDigest({
        spec: inputs.spec,
        playgroundSpec: inputs.playgroundSpec,
        timelineZoom: inputs.timelineZoom,
        activeTab: inputs.activeTab,
        inPoint: inputs.inPoint,
        outPoint: inputs.outPoint,
        aspectRatio: inputs.aspectRatio,
        outputAudioGain: inputs.outputAudioGain,
      })
    );
    setLastSavedAssetsDigest(computeAssetsDigest(inputs.videoAssets));
  }, [workspaceFolder, projectHydrationVersion, assetHydrationVersion]);

  const writeProject = useCallback(async () => {
    if (!workspaceFolder || !window.electronAPI?.editor?.saveProject) return;
    // Remember what is being written: edits made while it is written are still unsaved afterwards.
    const inputs = projectDigestInputsRef.current;
    const state: SavedProjectState = {
      version: SAVED_STATE_VERSION,
      savedAt: new Date().toISOString(),
      ...inputs,
      currentTime: currentTimeStateRef.current,
    };
    const result = await window.electronAPI.editor.saveProject(workspaceFolder, state);
    if (!result?.success) throw new Error(result?.error ?? 'The project could not be written');
    setLastSavedDigest(computeProjectDigest(inputs));
    setLastSavedRestDigest(computeRestDigest(inputs));
    setLastSavedAssetsDigest(computeAssetsDigest(inputs.videoAssets));
  }, [workspaceFolder]);

  const handleSave = useCallback(async () => {
    if (lastSavedDigest === null) return;
    if (computeProjectDigest(projectDigestInputsRef.current) === lastSavedDigest) return;
    setIsSaving(true);
    try {
      await writeProject();
    } catch (err) {
      console.warn('[VideoEditor] Save failed:', err);
      setActivityBanner({
        text: `Could not save: ${err instanceof Error ? err.message : String(err)}`.slice(0, 160),
        kind: 'info',
      });
    } finally {
      setIsSaving(false);
    }
  }, [lastSavedDigest, writeProject]);

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const t = window.setTimeout(() => {
      void handleSaveRef.current();
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [hasUnsavedChanges, currentRestDigest]);

  // Do not wait for the timer when the app loses focus, closes, or leaves this project.
  const hasUnsavedChangesRef = useRef(false);
  hasUnsavedChangesRef.current = hasUnsavedChanges;
  useEffect(() => {
    const flush = () => {
      if (!hasUnsavedChangesRef.current) return;
      writeProject().catch((err) => console.warn('[VideoEditor] Save failed:', err));
    };
    window.addEventListener('blur', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('blur', flush);
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [writeProject]);

  const handleSaveAssetsOnly = useCallback(async () => {
    if (!workspaceFolder || !window.electronAPI?.editor?.saveProjectAssets) return;
    if (lastSavedAssetsDigest === null) return;
    const digestNow = computeAssetsDigest(videoAssets);
    if (digestNow === lastSavedAssetsDigest) return;
    try {
      const result = await window.electronAPI.editor.saveProjectAssets(workspaceFolder, videoAssets);
      if (result?.success) {
        setLastSavedAssetsDigest(computeAssetsDigest(videoAssets));
      }
    } catch (err) {
      console.warn('[VideoEditor] Autosave assets failed:', err);
    }
  }, [workspaceFolder, videoAssets, lastSavedAssetsDigest]);

  const handleSaveAssetsOnlyRef = useRef(handleSaveAssetsOnly);
  handleSaveAssetsOnlyRef.current = handleSaveAssetsOnly;

  /** The library list is saved on its own, so it is kept even when the timeline has not changed. */
  useEffect(() => {
    if (!workspaceFolder || !hasUnsavedAssetChanges) return;
    const t = window.setTimeout(() => {
      void handleSaveAssetsOnlyRef.current();
    }, 2000);
    return () => clearTimeout(t);
  }, [workspaceFolder, hasUnsavedAssetChanges, currentAssetsDigest]);

  /** Edits go to the timeline that is being previewed. */
  const activeStore = previewTimeline === 'playground' ? playgroundStore : store;
  const activeSpec = previewSpec;
  const edit = useCallback(
    (updater: EditSpec | ((prev: EditSpec) => EditSpec), options?: CommitOptions) =>
      activeStore.commit(updater, options),
    [activeStore]
  );

  /** Items can disappear through undo or the agent, so only what still exists counts as selected. */
  const selectedIds = useMemo(() => {
    if (view === 'simple') return NO_IDS;
    const existing = getTimelineItems(activeSpec).filter((i) => selection.ids.has(i.id));
    return existing.length === selection.ids.size ? selection.ids : new Set(existing.map((i) => i.id));
  }, [view, activeSpec, selection.ids]);
  const primaryId =
    selection.primary && selectedIds.has(selection.primary) ? selection.primary : ([...selectedIds][0] ?? null);
  const primaryKind = useMemo(
    () => (primaryId ? findItem(activeSpec, primaryId)?.kind : undefined),
    [activeSpec, primaryId]
  );
  const selectedClipId = primaryKind === 'video' ? primaryId : null;
  const selectedAudioClipId = primaryKind === 'audio' ? primaryId : null;
  const selectedTextClipId = primaryKind === 'text' ? primaryId : null;
  const selectedClipIds = useMemo(
    () => new Set(activeSpec.clips.filter((c) => selectedIds.has(c.id)).map((c) => c.id)),
    [activeSpec.clips, selectedIds]
  );

  const setSelection = useCallback(
    (ids: Set<string>, primary: string | null = [...ids][0] ?? null) => {
      setSelectionState({ ids, primary });
      const trackId = primary ? (findItem(store.getSpec(), primary) ?? findItem(playgroundStore.getSpec(), primary))?.trackId : undefined;
      if (trackId) setSelectedTrackId(trackId);
    },
    [playgroundStore, store]
  );
  const selectOne = useCallback(
    (id: string | null) => setSelection(id ? new Set([id]) : NO_IDS, id),
    [setSelection]
  );
  const clearSelection = useCallback(() => setSelectionState({ ids: NO_IDS, primary: null }), []);

  const handleSetInPoint = useCallback(() => {
    const playheadMain = previewTimeline === 'playground' ? currentTimeState : currentTime;
    const t = Math.max(0, Math.min(playheadMain, mainTotalDurationRef.current));
    setInPoint(t);
    if (outPoint != null && t >= outPoint) setOutPoint(null);
  }, [currentTime, currentTimeState, previewTimeline, outPoint]);

  const handleSetOutPoint = useCallback(() => {
    const playheadMain = previewTimeline === 'playground' ? currentTimeState : currentTime;
    const t = Math.max(0, Math.min(playheadMain, mainTotalDurationRef.current));
    setOutPoint(t);
    if (inPoint != null && t <= inPoint) setInPoint(null);
  }, [currentTime, currentTimeState, previewTimeline, inPoint]);

  const handleSetInPointAt = useCallback((time: number) => {
    const t = Math.max(0, Math.min(time, mainTotalDurationRef.current));
    setInPoint(t);
    setOutPoint((prev) => (prev != null && t >= prev ? null : prev));
  }, []);

  const handleSetOutPointAt = useCallback((time: number) => {
    const t = Math.max(0, Math.min(time, mainTotalDurationRef.current));
    setOutPoint(t);
    setInPoint((prev) => (prev != null && t <= prev ? null : prev));
  }, []);

  const handleClearInOut = useCallback(() => {
    setInPoint(null);
    setOutPoint(null);
  }, []);

  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  // The player starts at frame 0 each time it appears; bring it to the playhead.
  useEffect(() => {
    if (!hasPlayer) return;
    return whenMounted(playerRef, (p) => p.seekTo(Math.round(currentTimeRef.current * FPS)));
  }, [view, hasPlayer, previewTimeline, projectHydrationVersion]);
  /** Exact playhead. During playback React state lags behind, so read the player's own position. */
  const getPlayhead = useCallback(
    () => snapToFrame(isPlayingRef.current ? playbackTimeRef.current : currentTimeRef.current),
    []
  );
  const specRef = useRef(spec);
  specRef.current = spec;
  const agentSyncRef = useRef({
    workspaceFolder: null as string | null,
    currentTime: 0,
    selectedClipId: null as string | null,
    selectedTrackId: null as string | null,
    selectedClipIds: new Set<string>(),
  });
  agentSyncRef.current = {
    workspaceFolder,
    currentTime,
    selectedClipId,
    selectedTrackId,
    selectedClipIds,
  };

  const totalDuration = useMemo(() => getTimelineLength(spec), [spec]);
  const playgroundTotalDuration = useMemo(() => getTimelineLength(playgroundSpec), [playgroundSpec]);

  const activeTimelineDuration =
    previewTimeline === 'playground' ? playgroundTotalDuration : totalDuration;

  const mainTotalDurationRef = useRef(totalDuration);
  mainTotalDurationRef.current = totalDuration;
  const activeTimelineDurationRef = useRef(activeTimelineDuration);
  activeTimelineDurationRef.current = activeTimelineDuration;

  /** Video + audio file paths currently on the timeline (for “In timeline” in the Project panel). */
  const timelineMediaPaths = useMemo(() => {
    const paths = new Set<string>();
    for (const c of spec.clips) {
      if (c.videoPath) paths.add(c.videoPath);
    }
    for (const a of spec.audioClips ?? []) {
      if (a.audioPath) paths.add(a.audioPath);
    }
    return paths;
  }, [spec.clips, spec.audioClips]);

  const clipsInTimeline = useMemo(() => [...timelineMediaPaths], [timelineMediaPaths]);

  /** Workspace library plus any timeline-only sources (e.g. imports not yet in DB scan, or paths outside the folder). */
  const projectPanelMedia = useMemo((): VideoAsset[] => {
    const workspaceSet = new Set(videoAssets.map((v) => v.path));
    const out: VideoAsset[] = [...videoAssets];
    const extra = [...timelineMediaPaths]
      .filter((p) => !workspaceSet.has(p))
      .sort((a, b) => a.localeCompare(b));
    for (const p of extra) {
      out.push({
        path: p,
        name:
          workspaceFolder != null
            ? relativePathFromWorkspace(workspaceFolder, p)
            : (p.split(/[/\\]/).pop() ?? p),
      });
    }
    return out;
  }, [videoAssets, timelineMediaPaths, workspaceFolder]);

  // Trims stop at the end of the source file, so its length has to be known before the drag starts.
  useEffect(() => {
    for (const s of [spec, playgroundSpec]) {
      for (const c of s.clips) if (!isImageClip(c)) void probeDuration(c.videoPath);
      for (const a of s.audioClips ?? []) void probeDuration(a.audioPath);
    }
  }, [spec, playgroundSpec]);

  const handleSeek = useCallback(
    (time: number) => {
      const t = Math.max(0, Math.min(snapToFrame(time), activeTimelineDurationRef.current));
      if (previewTimeline === 'playground') setPlaygroundCurrentTime(t);
      else setCurrentTimeState(t);
      playbackTimeRef.current = t;
      currentTimeRef.current = t;
      setLivePlaybackForHooks(t);
      playerRef.current?.seekTo(Math.round(t * FPS));
    },
    [previewTimeline]
  );

  const seekOn = useCallback((timeline: 'main' | 'playground', time: number) => {
    setPreviewTimeline(timeline);
    if (timeline === 'playground') setPlaygroundCurrentTime(time);
    else setCurrentTimeState(time);
    playbackTimeRef.current = time;
    currentTimeRef.current = time;
    setLivePlaybackForHooks(time);
    playerRef.current?.seekTo(Math.round(time * FPS));
  }, []);
  const handleSeekMainTimeline = useCallback((time: number) => seekOn('main', time), [seekOn]);
  const handleSeekPlaygroundTimeline = useCallback((time: number) => seekOn('playground', time), [seekOn]);

  const handleActivatePlaygroundPreview = useCallback(() => {
    setPreviewTimeline('playground');
  }, []);

  useLayoutEffect(() => {
    const t =
      previewTimeline === 'playground'
        ? playgroundCurrentTimeRef.current
        : currentTimeStateRef.current;
    playbackTimeRef.current = t;
    setLivePlaybackForHooks(t);
    playerRef.current?.seekTo(Math.round(t * FPS));
  }, [previewTimeline]);

  /** After pause, copy the Remotion playhead into scrub state so the timeline and PlaybackSync stay aligned. */
  const syncScrubTimeFromPlayer = useCallback(() => {
    if (!hasPlayer) return;
    const fr = playerRef.current?.getCurrentFrame() ?? 0;
    const t = Math.max(0, Math.min(fr / FPS, activeTimelineDuration));
    playbackTimeRef.current = t;
    setLivePlaybackForHooks(t);
    if (previewTimeline === 'playground') {
      setPlaygroundCurrentTime(t);
    } else {
      setCurrentTimeState(t);
    }
  }, [hasPlayer, activeTimelineDuration, previewTimeline]);

  const handleJumpToEdit = useCallback(
    (direction: -1 | 1) => {
      const t = getPlayhead();
      const points = getEditPoints(activeStore.getSpec());
      const next =
        direction < 0 ? points.filter((p) => p < t - FRAME / 2).pop() : points.find((p) => p > t + FRAME / 2);
      if (next != null) handleSeek(next);
    },
    [activeStore, getPlayhead, handleSeek]
  );

  const handlePlayPause = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (isPlaying) {
      p.pause();
      syncScrubTimeFromPlayer();
      setIsPlaying(false);
    } else {
      if (previewTimeline === 'main' && range && (currentTime < range.start || currentTime >= range.end)) {
        p.seekTo(Math.round(range.start * FPS));
      }
      setPlaybackRate(1);
      p.play();
      setIsPlaying(true);
    }
  }, [isPlaying, range?.start, range?.end, currentTime, syncScrubTimeFromPlayer, previewTimeline]);

  const handleStep = useCallback(
    (seconds: number) => {
      if (isPlayingRef.current) {
        playerRef.current?.pause();
        setIsPlaying(false);
      }
      handleSeek(getPlayhead() + seconds);
    },
    [getPlayhead, handleSeek]
  );
  const handlePrevFrame = useCallback(() => handleStep(-FRAME), [handleStep]);
  const handleNextFrame = useCallback(() => handleStep(FRAME), [handleStep]);

  /** J and L: play in that direction; pressing again doubles the speed up to 4x. */
  const handleShuttle = useCallback(
    (direction: -1 | 1) => {
      const p = playerRef.current;
      if (!p) return;
      const already = isPlaying && Math.sign(playbackRate) === direction;
      setPlaybackRate(already ? direction * Math.min(4, Math.abs(playbackRate) * 2) : direction);
      if (!isPlaying) {
        p.play();
        setIsPlaying(true);
      }
    },
    [isPlaying, playbackRate]
  );

  const wasPlayingBeforePlayheadDrag = useRef(false);

  const handlePlayheadDragStart = useCallback(() => {
    wasPlayingBeforePlayheadDrag.current = isPlaying;
    if (isPlaying) {
      playerRef.current?.pause();
      setIsPlaying(false);
    }
  }, [isPlaying]);

  const handlePlayheadDragEnd = useCallback(() => {
    if (wasPlayingBeforePlayheadDrag.current) {
      playerRef.current?.play();
      setIsPlaying(true);
    }
  }, []);

  // --- Editing at the playhead -------------------------------------------

  const itemsToCut = useCallback(
    () => getItemsToCut(activeStore.getSpec(), getPlayhead(), selectedIds, selectedTrackId),
    [activeStore, getPlayhead, selectedIds, selectedTrackId]
  );

  const handleSplit = useCallback(
    (allTracks = false) => {
      const result = splitItemsAt(activeStore.getSpec(), allTracks ? null : itemsToCut(), getPlayhead());
      if (result.rightIds.length === 0) return;
      edit(result.spec);
      if (!allTracks) setSelection(new Set(result.rightIds));
    },
    [activeStore, edit, getPlayhead, itemsToCut, setSelection]
  );

  const handleTrimToPlayhead = useCallback(
    (side: Edge) => {
      const before = activeStore.getSpec();
      const ids = itemsToCut();
      const first = ids[0] ? findItem(before, ids[0]) : undefined;
      const next = trimToTime(before, ids, getPlayhead(), side);
      if (!first || next === before) return;
      edit(next);
      // The head is gone and the rest moved left; follow it so the same frame stays on screen.
      if (side === 'left' && first.kind !== 'text') handleSeek(first.start);
    },
    [activeStore, edit, getPlayhead, handleSeek, itemsToCut]
  );

  const handleDelete = useCallback(
    (closeGap: boolean) => {
      const before = activeStore.getSpec();
      if (selectedIds.size > 0) {
        edit(closeGap ? rippleDelete(before, selectedIds) : deleteItems(before, selectedIds));
        clearSelection();
        return;
      }
      const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
      if (!hasRange || previewTimeline !== 'main') return;
      edit(removeRange(before, inPoint, outPoint, { ripple: closeGap }));
      if (closeGap) {
        handleSeek(inPoint);
        setInPoint(null);
        setOutPoint(null);
      }
    },
    [activeStore, clearSelection, edit, handleSeek, inPoint, outPoint, previewTimeline, selectedIds]
  );

  const handleCopy = useCallback(() => {
    const board = copyItems(activeStore.getSpec(), selectedIds);
    if (board) editorClipboard.current = board;
    return board != null;
  }, [activeStore, selectedIds]);

  const handlePaste = useCallback(
    (mode: 'overwrite' | 'insert') => {
      const board = editorClipboard.current;
      if (!board) return;
      const r = pasteItems(activeStore.getSpec(), board, getPlayhead(), mode);
      edit(r.spec);
      setSelection(new Set(r.ids));
    },
    [activeStore, edit, getPlayhead, setSelection]
  );

  const handleDuplicate = useCallback(() => {
    if (selectedIds.size === 0) return;
    const r = duplicateItems(activeStore.getSpec(), selectedIds);
    edit(r.spec);
    if (r.ids.length > 0) setSelection(new Set(r.ids));
  }, [activeStore, edit, selectedIds, setSelection]);

  const handleNudge = useCallback(
    (frames: number) =>
      edit((prev) => moveItems(prev, selectedIds, frames * FRAME), {
        coalesceKey: `nudge:${[...selectedIds].join()}`,
      }),
    [edit, selectedIds]
  );

  const handleMoveRow = useCallback(
    (rows: -1 | 1) => {
      if (primaryKind) edit((prev) => moveItems(prev, selectedIds, 0, { trackDelta: rows, trackKind: primaryKind }));
    },
    [edit, primaryKind, selectedIds]
  );

  const handleSelectAll = useCallback(() => {
    const s = activeStore.getSpec();
    setSelection(new Set(getTimelineItems(s).filter((i) => !isTrackLocked(s, i.trackId)).map((i) => i.id)));
  }, [activeStore, setSelection]);

  const handleAddCaption = useCallback((
    text: string,
    start: number,
    end: number,
    style?: {
      captionStyle?: import('./types').CaptionStyle;
      textColor?: string;
      highlightColor?: string;
      fontSize?: number;
      align?: import('./types').TextAlign;
      fontFamilyId?: string;
      position?: import('./types').TextPosition;
    }
  ) => {
    commit((prev) => {
      const textTracks = getTextTracks(prev);
      const hasCaptionsTrack = textTracks.some((t) => t.id === CAPTIONS_TRACK_ID);
      let tracks = prev.tracks ?? [];
      if (!hasCaptionsTrack) {
        const maxOrder = Math.max(-1, ...tracks.map((t) => t.order));
        tracks = [...tracks, { id: CAPTIONS_TRACK_ID, type: 'text' as const, name: 'Captions', order: maxOrder + 1 }];
      }
      const trackId = textTracks.find((t) => t.id === CAPTIONS_TRACK_ID)?.id ?? CAPTIONS_TRACK_ID;
      return {
        ...prev,
        tracks,
        textClips: [
          ...(prev.textClips ?? []),
          { id: generateId(), trackId, mode: 'block' as const, text, start, end, ...style },
        ],
      };
    });
  }, [commit]);

  const handleAddOverlay = useCallback(
    (
      type: 'title' | 'lower-third',
      text: string,
      start: number,
      end: number,
      style?: {
        captionStyle?: import('./types').CaptionStyle;
        textColor?: string;
        highlightColor?: string;
        fontSize?: number;
        align?: import('./types').TextAlign;
        fontFamilyId?: string;
      }
    ) => {
      commit((prev) => {
        const textTracks = getTextTracks(prev);
        const hasCaptionsTrack = textTracks.some((t) => t.id === CAPTIONS_TRACK_ID);
        let tracks = prev.tracks ?? [];
        if (!hasCaptionsTrack) {
          const maxOrder = Math.max(-1, ...tracks.map((t) => t.order));
          tracks = [...tracks, { id: CAPTIONS_TRACK_ID, type: 'text' as const, name: 'Captions', order: maxOrder + 1 }];
        }
        const trackId = textTracks.find((t) => t.id === CAPTIONS_TRACK_ID)?.id ?? CAPTIONS_TRACK_ID;
        const position = type === 'lower-third' ? 'bottom' : ('center' as const);
        return {
          ...prev,
          tracks,
          textClips: [
            ...(prev.textClips ?? []),
            { id: generateId(), trackId, mode: 'block' as const, text, start, end, position, ...style },
          ],
        };
      });
    },
    [commit]
  );

  /** `field` keys one undo step per dragged or typed property. */
  const handleTextClipChangeById = useCallback(
    (id: string, updates: Partial<TextClip>) => {
      edit(
        (prev) => ({
          ...prev,
          textClips: (prev.textClips ?? []).map((tc) => (tc.id === id ? applyTextClipUpdates(tc, updates) : tc)),
        }),
        { coalesceKey: `text:${id}:${Object.keys(updates).join()}` }
      );
    },
    [edit]
  );

  const handleProjectFontImported = useCallback(
    (entry: ProjectFontEntry) => {
      edit((prev) => {
        const projectFonts = [...(prev.projectFonts ?? []), entry];
        const textClips = selectedTextClipId
          ? (prev.textClips ?? []).map((tc) =>
              tc.id === selectedTextClipId ? { ...tc, fontFamilyId: entry.id } : tc
            )
          : (prev.textClips ?? []);
        return { ...prev, projectFonts, textClips };
      });
    },
    [edit, selectedTextClipId]
  );

  const handleClipChangeById = useCallback(
    (id: string, updates: Partial<Clip>) => {
      const { speed, ...rest } = updates;
      edit(
        (prev) => {
          const patched = Object.keys(rest).length > 0 ? patchClip(prev, id, rest) : prev;
          return speed != null ? setClipSpeed(patched, id, speed) : patched;
        },
        { coalesceKey: `clip:${id}:${Object.keys(updates).join()}` }
      );
    },
    [edit]
  );

  const handleAudioClipChangeById = useCallback(
    (id: string, updates: Partial<AudioClip>) => {
      const { speed, ...rest } = updates;
      edit(
        (prev) => {
          const patched =
            Object.keys(rest).length > 0
              ? { ...prev, audioClips: (prev.audioClips ?? []).map((a) => (a.id === id ? { ...a, ...rest } : a)) }
              : prev;
          return speed != null ? setClipSpeed(patched, id, speed) : patched;
        },
        { coalesceKey: `audio:${id}:${Object.keys(updates).join()}` }
      );
    },
    [edit]
  );

  const handleAddTextClip = useCallback(
    (textClip: Omit<TextClip, 'id'>) => {
      commit((prev) => {
        const textTracks = getTextTracks(prev);
        let tracks = prev.tracks ?? [];
        let resolvedTrackId = textClip.trackId ?? textTracks[0]?.id ?? 'track_text_0';
        if (textClip.trackId === CAPTIONS_TRACK_ID) {
          const hasCaptionsTrack = textTracks.some((t) => t.id === CAPTIONS_TRACK_ID);
          if (!hasCaptionsTrack) {
            const maxOrder = Math.max(-1, ...tracks.map((t) => t.order));
            tracks = [...tracks, { id: CAPTIONS_TRACK_ID, type: 'text' as const, name: 'Captions', order: maxOrder + 1 }];
          }
          resolvedTrackId = CAPTIONS_TRACK_ID;
        }
        return {
          ...prev,
          tracks,
          textClips: [
            ...(prev.textClips ?? []),
            { ...textClip, id: generateId(), trackId: resolvedTrackId },
          ],
        };
      });
    },
    [commit]
  );

  const handleTextClipChange = useCallback(
    (updates: Partial<TextClip>) => {
      if (selectedTextClipId) handleTextClipChangeById(selectedTextClipId, updates);
    },
    [handleTextClipChangeById, selectedTextClipId]
  );

  /** Put a new text layer at the playhead and select it. */
  const insertTextAtPlayhead = useCallback(
    (layer: Partial<TextClip> & { text: string }, lengthSec: number, onCaptionsTrack: boolean) => {
      const id = generateId();
      const start = getPlayhead();
      edit((prev) => {
        let tracks = prev.tracks;
        let trackId = getTextTracks(prev).find((t) => !t.locked && t.id !== CAPTIONS_TRACK_ID)?.id;
        if (onCaptionsTrack || !trackId) {
          trackId = CAPTIONS_TRACK_ID;
          if (!tracks.some((t) => t.id === CAPTIONS_TRACK_ID)) {
            const order = Math.max(-1, ...tracks.map((t) => t.order)) + 1;
            tracks = [...tracks, { id: CAPTIONS_TRACK_ID, type: 'text', name: 'Captions', order }];
          }
        }
        return {
          ...prev,
          tracks,
          textClips: [
            ...(prev.textClips ?? []),
            {
              mode: 'block',
              previewX: 50,
              previewY: 50,
              previewScale: 1,
              ...layer,
              id,
              trackId,
              start,
              end: start + lengthSec,
            },
          ],
        };
      });
      selectOne(id);
    },
    [edit, getPlayhead, selectOne]
  );

  const addCaptionAtPlayhead = useCallback(
    () => insertTextAtPlayhead({ text: 'New caption', previewY: 92 }, 5, true),
    [insertTextAtPlayhead]
  );
  const addTextClipAtPlayhead = useCallback(
    () => insertTextAtPlayhead({ text: 'New text' }, 5, false),
    [insertTextAtPlayhead]
  );
  const handleAddTextTemplate = useCallback(
    ({ config, durationSec, defaultText }: TextTemplateInsertPayload) =>
      insertTextAtPlayhead({ text: defaultText ?? 'Your text here', ...config }, durationSec ?? 5, false),
    [insertTextAtPlayhead]
  );

  const handleAddTrack = useCallback(
    (type: TrackType) => {
      const added = addTrack(store.getSpec(), type);
      commit(added.spec);
      setSelectedTrackId(added.trackId);
    },
    [store, commit]
  );

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      const r = deleteTrackFromSpec(store.getSpec(), trackId);
      if (!r.ok) {
        setActivityBanner({ text: r.reason, kind: 'info' });
        setTimeout(() => setActivityBanner(null), 4000);
        return;
      }
      const next = r.spec;
      commit(next);
      setSelectedTrackId((id) => (id === trackId ? null : id));
    },
    [store, commit]
  );

  const handleImportSubtitlesFromVideo = useCallback(
    async (videoPath: string) => {
      const entries = await window.electronAPI?.extractSubtitles?.(videoPath) ?? [];
      if (entries.length === 0) return;
      const tracks = spec.tracks ?? createDefaultTracks();
      const textTracks = getTextTracks({ ...spec, tracks });
      const maxOrder = Math.max(-1, ...textTracks.map((t) => t.order));
      const newTrack = {
        id: `track_text_${Date.now()}`,
        type: 'text' as const,
        name: 'Subtitles',
        order: maxOrder + 1,
      };
      const newClips: TextClip[] = entries.map((e) => ({
        id: generateId(),
        trackId: newTrack.id,
        start: e.start,
        end: e.end,
        mode: 'block' as const,
        text: e.text,
      }));
      commit((prev) => ({
        ...prev,
        tracks: [...(prev.tracks ?? createDefaultTracks()), newTrack],
        textClips: [...(prev.textClips ?? []), ...newClips],
      }));
      setSelectedTrackId(newTrack.id);
    },
    [spec]
  );

  /** Local Whisper on the selected timeline clip → new “Transcription” text track. */
  const handleTranscribeClip = useCallback(
    async (clip: Clip) => {
      const transcribeVideo = window.electronAPI?.whisper?.transcribeVideo;
      if (!transcribeVideo) {
        setActivityBanner({ text: 'Transcription is not available in this build.', kind: 'info' });
        setTimeout(() => setActivityBanner(null), 5000);
        return;
      }

      setActivityBanner({ text: 'Transcribing… this may take a moment', kind: 'info' });

      try {
        const clipStart = clip.start ?? 0;
        const clipEnd = clip.end ?? undefined;
        const segments = await transcribeVideo({
          videoPath: clip.videoPath,
          clipStart,
          clipEnd,
        });

        if (segments.length === 0) {
          setActivityBanner({ text: 'No speech detected in this clip', kind: 'info' });
          setTimeout(() => setActivityBanner(null), 4000);
          return;
        }

        const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
        const toTimeline = (sourceSec: number) => clip.timelineStart + (sourceSec - clipStart) / speed;

        const tracks = spec.tracks ?? createDefaultTracks();
        const textTracks = getTextTracks({ ...spec, tracks });
        const maxOrder = Math.max(-1, ...textTracks.map((t) => t.order));
        const newTrack = {
          id: `track_text_${Date.now()}`,
          type: 'text' as const,
          name: 'Transcription',
          order: maxOrder + 1,
        };

        const newClips: TextClip[] = segments.map((s) => ({
          id: generateId(),
          trackId: newTrack.id,
          start: toTimeline(s.start),
          end: s.end > s.start ? toTimeline(s.end) : toTimeline(s.start) + 2,
          mode: 'block' as const,
          text: s.text,
        }));

        commit((prev) => ({
          ...prev,
          tracks: [...(prev.tracks ?? createDefaultTracks()), newTrack],
          textClips: [...(prev.textClips ?? []), ...newClips],
        }));
        setSelectedTrackId(newTrack.id);

        setActivityBanner({
          text: `Transcription complete — ${segments.length} caption${segments.length !== 1 ? 's' : ''} added`,
          kind: 'success',
        });
        setTimeout(() => setActivityBanner(null), 5000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setActivityBanner({ text: `Transcription failed: ${msg.slice(0, 120)}`, kind: 'info' });
        setTimeout(() => setActivityBanner(null), 8000);
      }
    },
    [spec, commit, setSelectedTrackId]
  );

  const handleSetRoughCut = useCallback(
    (videoPath: string, segments: Array<{ start: number; end: number }>) => {
      if (!videoPath || !Array.isArray(segments) || segments.length === 0) return;
      setVideoAssets((prev) => {
        if (prev.some((v) => v.path === videoPath)) return prev;
        const name =
          workspaceFolder != null
            ? relativePathFromWorkspace(workspaceFolder, videoPath)
            : videoPath.split(/[/\\]/).pop() ?? videoPath;
        return [...prev, { path: videoPath, name, size: undefined }];
      });
      commit((prev) => {
        const trackId = getMainVideoTrack(prev)?.id ?? 'track_video_0';
        let next: EditSpec = {
          ...prev,
          clips: [],
          audioClips: (prev.audioClips ?? []).filter((a) => !a.linkedClipId),
        };
        let timelineStart = 0;
        for (const seg of segments) {
          const { clip, audio } = makeClip(videoPath, trackId, timelineStart, seg.start, seg.end, false);
          next = placeClip(next, clip, audio, 'exact');
          timelineStart += seg.end - seg.start;
        }
        return next;
      });
    },
    [commit, workspaceFolder]
  );

  const canSplitAtPlayhead = useMemo(
    () => getItemsToCut(activeSpec, currentTime, selectedIds, selectedTrackId).length > 0,
    [activeSpec, currentTime, selectedIds, selectedTrackId]
  );

  const parseTimecode = useCallback((s: string): number | null => {
    const trimmed = s.trim();
    const match = trimmed.match(/^(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/);
    if (match) {
      const h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      const sec = parseInt(match[3], 10);
      const ms = match[4] ? parseInt(match[4].padEnd(3, '0').slice(0, 3), 10) : 0;
      return h * 3600 + m * 60 + sec + ms / 1000;
    }
    const shortMatch = trimmed.match(/^(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/);
    if (shortMatch) {
      const m = parseInt(shortMatch[1], 10);
      const sec = parseInt(shortMatch[2], 10);
      const ms = shortMatch[3] ? parseInt(shortMatch[3].padEnd(3, '0').slice(0, 3), 10) : 0;
      return m * 60 + sec + ms / 1000;
    }
    const secOnly = parseFloat(trimmed);
    if (!Number.isNaN(secOnly) && secOnly >= 0) return secOnly;
    return null;
  }, []);

  const handleTimecodeClick = useCallback(() => {
    setIsEditingTimecode(true);
    setTimecodeInput(formatTimeDisplay(currentTime));
  }, [currentTime]);

  const handleTimecodeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setTimecodeInput(e.target.value);
  }, []);

  const handleTimecodeKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const time = parseTimecode(timecodeInput);
        if (time != null) {
          handleSeek(Math.min(time, activeTimelineDuration));
          setIsEditingTimecode(false);
        }
      } else if (e.key === 'Escape') {
        setIsEditingTimecode(false);
        setTimecodeInput('');
      }
    },
    [timecodeInput, parseTimecode, handleSeek, activeTimelineDuration]
  );

  const handleTimecodeBlur = useCallback(() => {
    const time = parseTimecode(timecodeInput);
    if (time != null) {
      handleSeek(Math.min(time, activeTimelineDuration));
    }
    setIsEditingTimecode(false);
  }, [timecodeInput, parseTimecode, handleSeek, activeTimelineDuration]);

  const handleOutputAudioGainChange = useCallback((gain: number) => {
    setOutputAudioGain(Math.max(0.25, Math.min(8, gain)));
  }, []);

  const handleFitTimeline = useCallback(() => {
    setTimelineZoom(1);
    setFitSeq((n) => n + 1);
  }, []);

  /** Project library: DB-backed when `workspaceId` is set; always augmented with a recursive filesystem scan. */
  const loadWorkspaceAssetsList = useCallback(async (): Promise<VideoAsset[] | null> => {
    if (!workspaceFolder) return null;
    const api = window.electronAPI as {
      project?: {
        getAssets: (id: number) => Promise<
          Array<{
            path: string;
            file_size: number | null;
            display_name: string | null;
          }>
        >;
      };
      readDirectoryRecursive?: (folder: string) => Promise<Array<{ path: string; size: number; isDirectory: boolean }>>;
    };

    const MEDIA_EXTS = new Set([
      '.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv',
      '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif',
      '.mp3', '.wav', '.m4a', '.m4b', '.aac', '.flac', '.opus',
    ]);

    // Merge DB-registered assets + full filesystem scan so nested folders are always visible
    const byPath = new Map<string, VideoAsset>();

    if (workspaceId != null && api.project?.getAssets) {
      const rows = await api.project.getAssets(workspaceId);
      for (const a of rows) {
        byPath.set(a.path, {
          path: a.path,
          name: relativePathFromWorkspace(workspaceFolder, a.path),
          size: a.file_size ?? undefined,
          displayName: a.display_name ?? undefined,
        });
      }
    }

    if (api.readDirectoryRecursive) {
      const allFiles = await api.readDirectoryRecursive(workspaceFolder);
      for (const f of allFiles) {
        if (f.isDirectory) continue;
        const ext = f.path.slice(f.path.lastIndexOf('.')).toLowerCase();
        if (!MEDIA_EXTS.has(ext)) continue;
        if (!byPath.has(f.path)) {
          byPath.set(f.path, {
            path: f.path,
            name: relativePathFromWorkspace(workspaceFolder, f.path),
            size: f.size,
          });
        }
      }
    }

    return Array.from(byPath.values());
  }, [workspaceFolder, workspaceId]);

  useEffect(() => {
    if (!workspaceFolder) {
      setVideoAssets([]);
      return;
    }
    const canLoad =
      (workspaceId != null && (window.electronAPI as { project?: { getAssets?: unknown } }).project?.getAssets) ||
      window.electronAPI?.readDirectoryRecursive;
    if (!canLoad) {
      setVideoAssets([]);
      setAssetHydrationVersion((v) => v + 1);
      return;
    }
    let cancelled = false;
    setIsLoadingAssets(true);
    loadWorkspaceAssetsList()
      .then((list) => {
        if (!cancelled && list) setVideoAssets(list);
      })
      .catch((err) => {
        console.warn('[VideoEditor] Failed to load workspace assets:', err);
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingAssets(false);
          setAssetHydrationVersion((v) => v + 1);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceFolder, workspaceId, loadWorkspaceAssetsList]);

  const handleLoadFromWorkspace = useCallback(async () => {
    if (!workspaceFolder) return;
    setIsLoadingAssets(true);
    try {
      const list = await loadWorkspaceAssetsList();
      if (list) setVideoAssets(list);
    } catch (err) {
      console.warn('[VideoEditor] Failed to load workspace assets:', err);
    } finally {
      setIsLoadingAssets(false);
    }
  }, [workspaceFolder, workspaceId, loadWorkspaceAssetsList]);

  const projectLibraryActionsAvailable =
    workspaceId != null &&
    typeof (window.electronAPI as { project?: { addAssets?: unknown; indexAll?: unknown } }).project?.addAssets ===
      'function' &&
    typeof (window.electronAPI as { project?: { indexAll?: unknown } }).project?.indexAll === 'function';

  const projectRemoveAssetAvailable =
    workspaceId != null &&
    typeof (window.electronAPI as { project?: { removeAsset?: unknown } }).project?.removeAsset === 'function';

  const projectLibraryAssetPathsSet = useMemo(
    () => new Set(videoAssets.map((v) => v.path)),
    [videoAssets]
  );

  const handleAddProjectAssets = useCallback(async () => {
    if (!workspaceFolder || workspaceId == null) return;
    const api = window.electronAPI.project;
    if (!api?.addAssets) return;
    const paths = await window.electronAPI.workspace.pickMediaFiles();
    if (!paths?.length) return;
    if (activityBannerTimeoutRef.current) {
      clearTimeout(activityBannerTimeoutRef.current);
      activityBannerTimeoutRef.current = null;
    }
    try {
      const res = await api.addAssets(workspaceId, workspaceFolder, paths);
      if (!res.success) {
        setActivityBanner({ text: res.error ?? 'Could not add files', kind: 'info' });
        activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 5000);
        return;
      }
      if (res.errors?.length) {
        console.warn('[VideoEditor] addAssets warnings:', res.errors);
      }
      await handleLoadFromWorkspace();
      setActivityBanner({ text: `Added ${res.imported.length} file(s)`, kind: 'success' });
      activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 4000);
    } catch (e) {
      setActivityBanner({ text: String(e).slice(0, 160), kind: 'info' });
      activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 6000);
    }
  }, [workspaceFolder, workspaceId, handleLoadFromWorkspace]);

  const handleIndexProject = useCallback(async () => {
    if (!workspaceFolder || workspaceId == null) return;
    const api = window.electronAPI.project;
    if (!api?.indexAll) return;
    if (activityBannerTimeoutRef.current) {
      clearTimeout(activityBannerTimeoutRef.current);
      activityBannerTimeoutRef.current = null;
    }
    try {
      const res = await api.indexAll(workspaceId, workspaceFolder);
      if (!res.success) {
        setActivityBanner({ text: res.error ?? 'Index failed', kind: 'info' });
        activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 5000);
        return;
      }
      const msg =
        res.enqueued === 0
          ? 'Nothing new to index (already processed or queued)'
          : `Queued ${res.enqueued} item(s) for indexing`;
      setActivityBanner({ text: msg, kind: 'success' });
      activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 5000);
    } catch (e) {
      setActivityBanner({ text: String(e).slice(0, 160), kind: 'info' });
      activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 6000);
    }
  }, [workspaceFolder, workspaceId]);

  const handleRemoveProjectAsset = useCallback(
    async (assetPath: string) => {
      if (!workspaceFolder || workspaceId == null) return;
      const api = window.electronAPI.project;
      if (!api?.removeAsset) return;
      if (!projectLibraryAssetPathsSet.has(assetPath)) return;

      const onTimeline = [...timelineMediaPaths].some((p) => mediaPathsEqual(p, assetPath));
      const confirmMsg = onTimeline
        ? 'This file is on the timeline. Removing it will delete those clips from the timeline and remove the file from the project. This cannot be undone.'
        : 'Remove this file from the project library? It will be deleted from disk.';
      if (!window.confirm(confirmMsg)) return;

      if (onTimeline) {
        commit((prev) => ({
          ...prev,
          clips: prev.clips.filter((c) => !mediaPathsEqual(c.videoPath, assetPath)),
          audioClips: (prev.audioClips ?? []).filter((a) => !mediaPathsEqual(a.audioPath, assetPath)),
        }));
      }

      if (activityBannerTimeoutRef.current) {
        clearTimeout(activityBannerTimeoutRef.current);
        activityBannerTimeoutRef.current = null;
      }
      try {
        const res = await api.removeAsset(workspaceId, workspaceFolder, assetPath);
        if (res.success === false) {
          setActivityBanner({ text: res.error ?? 'Could not remove file', kind: 'info' });
          activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 6000);
        } else {
          await handleLoadFromWorkspace();
          setActivityBanner({ text: 'Removed from project library', kind: 'success' });
          activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 4000);
        }
      } catch (e) {
        setActivityBanner({ text: String(e).slice(0, 160), kind: 'info' });
        activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 6000);
      }
    },
    [
      workspaceFolder,
      workspaceId,
      timelineMediaPaths,
      commit,
      handleLoadFromWorkspace,
      projectLibraryAssetPathsSet,
    ]
  );

  const handleAddClip = useCallback(
    async (
      path: string,
      start?: number,
      end?: number,
      trackId?: string,
      timelineStartOverride?: number,
      options?: {
        addImportedToTimeline?: boolean;
        timelineTarget?: 'main' | 'playground';
        /** The agent gives exact positions; nothing else may move and the selection stays as it is. */
        exact?: boolean;
      }
    ): Promise<string | null> => {
      if (!path || typeof path !== 'string') return 'No file given';
      const usePlayground = options?.timelineTarget === 'playground';
      const target = usePlayground ? playgroundStore : store;
      const exact = options?.exact === true;
      const activeSelectedTrackId = usePlayground ? null : selectedTrackId;
      const fileBase = path.split(/[/\\]/).pop() ?? path;
      const isImage =
        (typeof window.electronAPI?.isImage === 'function' && window.electronAPI.isImage(fileBase)) ||
        isImageMediaPath(path);
      const isAudio =
        (typeof window.electronAPI?.isAudio === 'function' && window.electronAPI.isAudio(fileBase)) ||
        isAudioMediaPath(path);
      const isVideo =
        (typeof window.electronAPI?.isVideo === 'function' && window.electronAPI.isVideo(fileBase)) ||
        isVideoMediaPath(path);
      const canTimeline = isImage || isAudio || isVideo || isTimelineMediaPath(path);
      const shortLabel = fileBase.length > 52 ? `${fileBase.slice(0, 49)}…` : fileBase;
      const announce = (text: string, kind: 'info' | 'success') => {
        if (activityBannerTimeoutRef.current) clearTimeout(activityBannerTimeoutRef.current);
        setActivityBanner({ text, kind });
        activityBannerTimeoutRef.current = setTimeout(() => {
          setActivityBanner(null);
          activityBannerTimeoutRef.current = null;
        }, 5000);
      };
      // Check before importing, so a missing or damaged file does not end up in the library either.
      if (canTimeline && !isImage && (await probeDuration(path)) == null) {
        const text = `Could not read this file — ${shortLabel}`;
        announce(text, 'info');
        return text;
      }

      /** Copy into workspace/assets + DB when using a project workspace (survives reload). */
      let mediaPath = path;
      let refreshedLibraryFromDb = false;
      const projectApi = window.electronAPI.project;
      if (
        workspaceId != null &&
        workspaceFolder &&
        typeof projectApi?.addAssets === 'function' &&
        !isPathUnderWorkspaceAssets(workspaceFolder, path)
      ) {
        try {
          const res = await projectApi.addAssets(workspaceId, workspaceFolder, [path]);
          if (!res.success) {
            const problem = res.error ?? 'Could not import file into project';
            announce(problem, 'info');
            return problem;
          }
          if (res.imported?.length) {
            mediaPath = res.imported[0]!.path;
            refreshedLibraryFromDb = true;
          }
        } catch (e) {
          const problem = e instanceof Error ? e.message : String(e);
          announce(problem, 'info');
          return problem;
        }
      }

      const baseName = mediaPath.split(/[/\\]/).pop() ?? mediaPath;

      if (refreshedLibraryFromDb) {
        await handleLoadFromWorkspace();
      } else {
        setVideoAssets((prev) => {
          if (prev.some((v) => v.path === mediaPath)) return prev;
          const name =
            workspaceFolder != null
              ? relativePathFromWorkspace(workspaceFolder, mediaPath)
              : baseName;
          return [...prev, { path: mediaPath, name, size: undefined }];
        });
      }

      /** External file was copied into `assets/` — only add to timeline when explicitly requested (e.g. story plan, agent). */
      if (refreshedLibraryFromDb && options?.addImportedToTimeline !== true) {
        announce(`Added to project library — ${shortLabel}. Drag it to the timeline when you're ready.`, 'success');
        return null;
      }

      if (!canTimeline) {
        const text = `This file type can't be added to the timeline — ${shortLabel}`;
        announce(text, 'info');
        return text;
      }

      // Know the real length first, so the clip lands once, at its final size, as one undo step.
      const sourceLength = isImage ? null : await probeDuration(mediaPath);
      const from = Math.max(0, start ?? 0);
            const to = Math.min(end ?? sourceLength ?? from + DEFAULT_STATIC_TIMELINE_DURATION_SEC, sourceLength ?? Infinity);
      if (to - from < FRAME) return 'The requested part of the file is empty';

      const now = target.getSpec();
      const droppedOn = now.tracks.find((t) => t.id === trackId);
      const id = generateId();

      // A video dropped on an audio row is wanted for its sound only.
      if (isAudio || (isVideo && droppedOn?.type === 'audio')) {
        const at = snapToFrame(Math.max(0, timelineStartOverride ?? currentTimeRef.current));
        const stop = at + (to - from);
        target.commit((prev) => {
          const wanted = droppedOn?.type === 'audio' ? droppedOn.id : undefined;
          const free = exact && wanted ? { tracks: prev.tracks, trackId: wanted } : findFreeAudioTrack(prev, at, stop, wanted);
          return {
            ...prev,
            tracks: free.tracks,
            audioClips: [
              ...(prev.audioClips ?? []),
              { id, trackId: free.trackId, audioPath: mediaPath, start: at, end: stop, trimBefore: from, trimAfter: to, volume: 1 },
            ],
          };
        });
        announce(`Audio added to timeline — ${shortLabel}`, 'success');
        if (!exact) selectOne(id);
        return null;
      }

      const videoTracks = getVideoTracks(now);
      const track =
        [trackId, activeSelectedTrackId]
          .map((t) => videoTracks.find((v) => v.id === t))
          .find((t) => t && !t.locked) ??
        getMainVideoTrack(now);
      if (!track) {
        announce('Every video track is locked. Unlock one to add clips.', 'info');
        return 'Every video track is locked';
      }
      const endOfTrack = getTimelineItems(now)
        .filter((i) => i.trackId === track.id)
        .reduce((last, i) => Math.max(last, i.end), 0);
      const at = snapToFrame(Math.max(0, timelineStartOverride ?? endOfTrack));
      const { clip, audio } = makeClip(mediaPath, track.id, at, from, to, isImage, id);
      // Dropping onto existing clips makes room instead of erasing them.
      const mode = exact ? 'exact' : isVideoRangeUsed(now, track.id, at, at + (to - from)) ? 'insert' : 'overwrite';
      target.commit((prev) => placeClip(prev, clip, audio, mode));
      announce(`${isImage ? 'Image' : 'Clip'} added to timeline — ${shortLabel}`, 'success');
      if (!exact) selectOne(id);
      return null;
    },
    [selectedTrackId, workspaceFolder, workspaceId, handleLoadFromWorkspace, playgroundStore, selectOne, store]
  );

  // --- Footage ------------------------------------------------------------

  const mediaPaths = useMemo(() => projectPanelMedia.map((m) => m.path), [projectPanelMedia]);
  const handleAddClipRef = useRef(handleAddClip);
  handleAddClipRef.current = handleAddClip;

  /** Puts files one after another at the end of the cut. The first video decides the shape. */
  const appendToCut = useCallback(
    async (paths: string[]) => {
      for (const path of paths) {
        const isFirst = getTimelineLength(store.getSpec()) === 0;
        const shape = isFirst ? await probeShape(path) : null;
        const problem = await handleAddClipRef.current(path, undefined, undefined, undefined, undefined, {
          addImportedToTimeline: true,
        });
        if (!problem && shape) setAspectRatio(shape);
      }
    },
    [store]
  );

  /** Copies files into the project. Answers with what happened, in a sentence. */
  const addFootage = useCallback(
    async (paths: string[]): Promise<string> => {
      const api = window.electronAPI;
      if (!workspaceFolder || !paths.length) return '';
      let added: string[] = [];
      let problem: string | undefined;
      try {
        const res =
          workspaceId != null && api.project?.addAssets
            ? await api.project.addAssets(workspaceId, workspaceFolder, paths)
            : await api.workspace.importMediaFiles(workspaceFolder, paths);
        added = res.imported.map((f) => f.path);
        problem = 'error' in res ? res.error : undefined;
      } catch (err) {
        problem = err instanceof Error ? err.message : String(err);
      }
      if (!added.length) return problem ?? 'SAM cannot use files of this type.';
      await handleLoadFromWorkspace();
      const videos = added.filter((path) => api.isVideo(fileName(path)));
      // With nothing to watch yet, start the cut with what was just added.
      if (viewRef.current === 'simple' && videos.length && getTimelineLength(store.getSpec()) === 0) {
        await appendToCut(videos);
        return '';
      }
      return `Added ${added.length === 1 ? fileName(added[0]!) : `${added.length} files`}. Say in the chat how to use ${added.length === 1 ? 'it' : 'them'}.`;
    },
    [appendToCut, handleLoadFromWorkspace, store, workspaceFolder, workspaceId]
  );

  const showNotice = (text: string) => {
    if (!text) return;
    if (activityBannerTimeoutRef.current) clearTimeout(activityBannerTimeoutRef.current);
    setActivityBanner({ text, kind: 'info' });
    activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 5000);
  };

  // A project from the start page: lay out its footage, then hand the request to the agent.
  const [firstMessage, setFirstMessage] = useState<string | null>(null);
  const firstRunStarted = useRef(false);
  const readyForFirstRun = loaded && assetHydrationVersion > 0;
  useEffect(() => {
    if (!firstRun || !readyForFirstRun || firstRunStarted.current) return;
    firstRunStarted.current = true;
    void (async () => {
      await appendToCut(firstRun.files.filter((path) => window.electronAPI.isVideo(fileName(path))));
      // The agent is told what is on the timeline; let that reach it before the message does.
      await new Promise((resolve) => setTimeout(resolve, 150));
      if (firstRun.message) setFirstMessage(firstRun.message);
    })();
  }, [firstRun, readyForFirstRun, appendToCut]);

  // Sync spec to OpenCode bridge for tool access (retry on "No handler" race at startup)
  useEffect(() => {
    const sync = (retries = 3) => {
      const api = window.electronAPI?.editor?.syncSpec;
      if (!api) return;
      api({
        spec,
        currentTime,
        workspaceFolder,
        selectedClipId,
        selectedTrackId,
        selectedClipIds: Array.from(selectedClipIds),
        aspectRatio,
        mediaPaths,
      }).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (retries > 0 && msg.includes('No handler registered')) {
          setTimeout(() => sync(retries - 1), 200);
        } else {
          console.warn('[VideoEditor] syncSpec failed:', msg);
        }
      });
    };
    sync();
  }, [spec, currentTime, workspaceFolder, selectedClipId, selectedTrackId, selectedClipIds, aspectRatio, mediaPaths]);

  // Apply edits from OpenCode tools (agent:apply_edit); optional requestId → sync + metrics ack to main
  useEffect(() => {
    const unsub = window.electronAPI?.agent?.onApplyEdit?.(
      async (data: { requestId?: string; type: string; params: unknown }) => {
        const { type, params, requestId } = data;
        const p = params as Record<string, unknown>;

        const requireClip = (id: string) => {
          if (!store.getSpec().clips.some((c) => c.id === id)) throw new Error(`Clip not found: ${id}`);
        };
        const editOrThrow = (fn: (s: EditSpec) => EditSpec, problem: string) => {
          const before = store.getSpec();
          const after = fn(before);
          if (after === before) throw new Error(problem);
          commit(after);
        };

        const report = async (ok: boolean, err?: string, extras?: { trackId?: string }) => {
          if (!requestId) return;
          const api = window.electronAPI;
          if (!api?.agent?.reportApplyEditResult || !api?.editor?.syncSpec) return;
          if (!ok) {
            await api.agent.reportApplyEditResult({ requestId, ok: false, error: err ?? 'Edit failed' });
            return;
          }
          const sync = agentSyncRef.current;
          await api.editor.syncSpec({
            spec: store.getSpec(),
            currentTime: sync.currentTime,
            workspaceFolder: sync.workspaceFolder,
            selectedClipId: sync.selectedClipId,
            selectedTrackId: sync.selectedTrackId,
            selectedClipIds: Array.from(sync.selectedClipIds),
          });
          const metrics = computeSpecMetrics(store.getSpec());
          await api.agent.reportApplyEditResult({ requestId, ok: true, ...metrics, ...extras });
        };

        try {
          let agentEditExtras: { trackId?: string } | undefined;
          if (type !== 'undo') {
            pushAgentSnapshot();
          }
          switch (type) {
            case 'undo': {
              agentUndo();
              break;
            }
            case 'add_clip': {
              const problem = await handleAddClip(
                p.path as string,
                p.start as number | undefined,
                p.end as number | undefined,
                p.trackId as string | undefined,
                p.timelineStart as number | undefined,
                { addImportedToTimeline: true, exact: true }
              );
              if (problem) throw new Error(problem);
              break;
            }
            case 'split_at_time': {
              const time = p.time as number;
              const before = store.getSpec();
              const result = splitItemsAt(before, getItemsToCut(before, time, [], null), time);
              if (result.rightIds.length === 0) throw new Error('No unlocked clip at that time');
              commit(result.spec);
              break;
            }
            case 'add_caption':
              handleAddCaption(p.text as string, p.start as number, p.end as number, {
                captionStyle: p.captionStyle as import('./types').CaptionStyle | undefined,
                textColor: p.textColor as string | undefined,
                highlightColor: p.highlightColor as string | undefined,
                fontSize: p.fontSize as number | undefined,
                align: p.align as import('./types').TextAlign | undefined,
                fontFamilyId: p.fontFamilyId as string | undefined,
                position: p.position as import('./types').TextPosition | undefined,
              });
              break;
            case 'add_overlay':
              handleAddOverlay(
                p.type as 'title' | 'lower-third',
                p.text as string,
                p.start as number,
                p.end as number,
                {
                  captionStyle: p.captionStyle as import('./types').CaptionStyle | undefined,
                  textColor: p.textColor as string | undefined,
                  highlightColor: p.highlightColor as string | undefined,
                  fontSize: p.fontSize as number | undefined,
                  align: p.align as import('./types').TextAlign | undefined,
                  fontFamilyId: p.fontFamilyId as string | undefined,
                }
              );
              break;
            case 'add_text_clip':
              if (typeof p.text === 'string' && typeof p.start === 'number' && typeof p.end === 'number') {
                const mode = (p.mode as 'block' | 'word_timed') ?? 'block';
                const words = p.words as Array<{ text: string; start: number; end: number }> | undefined;
                const animation = p.animation as import('./types').TextClipAnimation | undefined;
                handleAddTextClip({
                  trackId: p.trackId as string | undefined,
                  start: p.start,
                  end: p.end,
                  mode,
                  text: p.text,
                  words: mode === 'word_timed' ? words : undefined,
                  position: p.position as import('./types').TextPosition | undefined,
                  align: p.align as import('./types').TextAlign | undefined,
                  fontSize: p.fontSize as number | undefined,
                  captionStyle: p.captionStyle as import('./types').CaptionStyle | undefined,
                  textColor: p.textColor as string | undefined,
                  highlightColor: p.highlightColor as string | undefined,
                  fontFamilyId: p.fontFamilyId as string | undefined,
                  previewX: p.previewX as number | undefined,
                  previewY: p.previewY as number | undefined,
                  previewScale: p.previewScale as number | undefined,
                  ...(animation ? { animation } : {}),
                });
              }
              break;
            case 'add_audio_clip':
              if (typeof p.path === 'string') {
                const start = (p.start as number) ?? currentTimeRef.current;
                const length = await probeDuration(p.path);
                if (length == null) throw new Error(`Could not read this file: ${p.path}`);
                const end = (p.end as number) ?? start + length;
                const audioPath = p.path;
                commit((prev) => {
                  // An exact track is respected; otherwise music must not land on top of other sound.
                  const free =
                    typeof p.trackId === 'string'
                      ? { tracks: prev.tracks, trackId: p.trackId }
                      : findFreeAudioTrack(prev, start, end);
                  return {
                    ...prev,
                    tracks: free.tracks,
                    audioClips: [
                      ...(prev.audioClips ?? []),
                      { id: generateId(), trackId: free.trackId, audioPath, start, end, volume: 1 },
                    ],
                  };
                });
              }
              break;
            case 'delete_clip':
              editOrThrow((s) => deleteItems(s, [p.clipId as string]), 'Clip not found, or its track is locked');
              break;
            case 'delete_text_clip':
              if (typeof p.textClipId === 'string') {
                commit((prev) => ({
                  ...prev,
                  textClips: (prev.textClips ?? []).filter((tc) => tc.id !== p.textClipId),
                }));
              }
              break;
            case 'update_text_clip':
              if (typeof p.textClipId === 'string' && typeof p.updates === 'object' && p.updates) {
                const updates = p.updates as Partial<TextClip>;
                commit((prev) => ({
                  ...prev,
                  textClips: (prev.textClips ?? []).map((tc) =>
                    tc.id === p.textClipId ? applyTextClipUpdates(tc, updates) : tc
                  ),
                }));
              }
              break;
            case 'seek_to':
              handleSeek(p.time as number);
              break;
            case 'set_aspect_ratio':
              setAspectRatio(p.aspectRatio as AspectRatioId);
              break;
            case 'set_in_point':
              handleSetInPointAt(p.time as number);
              break;
            case 'set_out_point':
              handleSetOutPointAt(p.time as number);
              break;
            case 'trim_clip': {
              const clipId = p.clipId as string;
              requireClip(clipId);
              commit((prev) => patchClip(prev, clipId, { start: p.start as number, end: p.end as number }));
              break;
            }
            case 'move_clip': {
              const clipId = p.clipId as string;
              requireClip(clipId);
              commit((prev) => patchClip(prev, clipId, { timelineStart: p.timelineStart as number }));
              break;
            }
            case 'set_volume': {
              const volume = p.volume as number;
              if (typeof p.audioClipId === 'string') {
                commit((prev) => ({
                  ...prev,
                  audioClips: (prev.audioClips ?? []).map((ac) =>
                    ac.id === p.audioClipId ? { ...ac, volume } : ac
                  ),
                }));
              } else if (typeof p.trackId === 'string') {
                commit((prev) => ({
                  ...prev,
                  tracks: (prev.tracks ?? []).map((t) =>
                    t.id === p.trackId ? { ...t, volume } : t
                  ),
                }));
              }
              break;
            }
            case 'replace_clip': {
              const clipId = p.clipId as string;
              const videoPath = p.videoPath as string;
              commit((prev) => ({
                ...prev,
                clips: prev.clips.map((c) => (c.id === clipId ? { ...c, videoPath } : c)),
                audioClips: (prev.audioClips ?? []).map((a) =>
                  a.linkedClipId === clipId ? { ...a, audioPath: videoPath } : a
                ),
              }));
              break;
            }
            case 'set_transition': {
              const clipId = p.clipId as string;
              const tr = p.transition as { type?: string; durationSeconds?: number };
              if (!tr?.type) break;
              commit((prev) => ({
                ...prev,
                clips: prev.clips.map((c) =>
                  c.id === clipId
                    ? {
                        ...c,
                        outTransition: {
                          type: tr.type as TransitionType,
                          durationSeconds: tr.durationSeconds,
                        },
                      }
                    : c
                ),
              }));
              break;
            }
            case 'apply_color_grade': {
              const clipId = p.clipId as string;
              const cg = p.colorGrade as Partial<ColorGrade>;
              commit((prev) => ({
                ...prev,
                clips: prev.clips.map((c) =>
                  c.id === clipId ? { ...c, colorGrade: { ...c.colorGrade, ...cg } } : c
                ),
              }));
              break;
            }
            case 'reorder_track': {
              const trackId = p.trackId as string;
              const direction = p.direction as 'up' | 'down';
              commit((prev) => {
                const tracks = [...(prev.tracks ?? [])];
                const sorted = [...tracks].sort((a, b) => a.order - b.order);
                const idx = sorted.findIndex((t) => t.id === trackId);
                if (idx < 0) return prev;
                const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
                if (swapIdx < 0 || swapIdx >= sorted.length) return prev;
                const a = sorted[idx]!;
                const b = sorted[swapIdx]!;
                const orderA = a.order;
                const orderB = b.order;
                return {
                  ...prev,
                  tracks: tracks.map((t) => {
                    if (t.id === a.id) return { ...t, order: orderB };
                    if (t.id === b.id) return { ...t, order: orderA };
                    return t;
                  }),
                };
              });
              break;
            }
            case 'set_track_muted': {
              const trackId = p.trackId as string;
              const muted = p.muted as boolean;
              commit((prev) => ({
                ...prev,
                tracks: (prev.tracks ?? []).map((t) => (t.id === trackId ? { ...t, muted } : t)),
              }));
              break;
            }
            case 'set_clip_speed': {
              const clipId = p.clipId as string;
              const speed = p.speed as number;
              requireClip(clipId);
              commit((prev) => setClipSpeed(prev, clipId, speed));
              break;
            }
            case 'set_audio_fade': {
              const audioClipId = p.audioClipId as string;
              commit((prev) => ({
                ...prev,
                audioClips: (prev.audioClips ?? []).map((a) => {
                  if (a.id !== audioClipId) return a;
                  const next = { ...a };
                  if (typeof p.fadeInDuration === 'number') next.fadeInDuration = p.fadeInDuration;
                  if (typeof p.fadeOutDuration === 'number') next.fadeOutDuration = p.fadeOutDuration;
                  return next;
                }),
              }));
              break;
            }
            case 'trim_audio_clip': {
              const audioClipId = p.audioClipId as string;
              commit((prev) => ({
                ...prev,
                audioClips: (prev.audioClips ?? []).map((a) => {
                  if (a.id !== audioClipId) return a;
                  const next = { ...a };
                  if (typeof p.trimBefore === 'number') next.trimBefore = p.trimBefore;
                  if (typeof p.trimAfter === 'number') next.trimAfter = p.trimAfter;
                  if (next.trimAfter != null) {
                    next.end = next.start + Math.max(FRAME, next.trimAfter - (next.trimBefore ?? 0)) / (next.speed ?? 1);
                  }
                  return next;
                }),
              }));
              break;
            }
            case 'update_clip': {
              const clipId = p.clipId as string;
              const updates = p.updates as Partial<Clip>;
              requireClip(clipId);
              commit((prev) => patchClip(prev, clipId, updates));
              break;
            }
            case 'update_audio_clip': {
              const audioClipId = p.audioClipId as string;
              const updates = p.updates as Partial<AudioClip>;
              const cur = (store.getSpec().audioClips ?? []).find((a) => a.id === audioClipId);
              if (!cur) throw new Error('audio clip not found');
              commit((prev) => ({
                ...prev,
                audioClips: (prev.audioClips ?? []).map((a) =>
                  a.id === audioClipId ? { ...a, ...updates } : a
                ),
              }));
              break;
            }
            case 'add_track': {
              const name = typeof p.name === 'string' ? p.name : undefined;
              const added = addTrack(store.getSpec(), p.type as TrackType, name);
              commit(added.spec);
              setSelectedTrackId(added.trackId);
              agentEditExtras = { trackId: added.trackId };
              break;
            }
            case 'delete_track': {
              const trackId = p.trackId as string;
              const r = deleteTrackFromSpec(store.getSpec(), trackId);
              if (!r.ok) throw new Error(r.reason);
              const next = r.spec;
              commit(next);
              setSelectedTrackId((id) => (id === trackId ? null : id));
              break;
            }
            case 'update_track': {
              const trackId = p.trackId as string;
              const updates = p.updates as Partial<Track>;
              const cur = (store.getSpec().tracks ?? []).find((t) => t.id === trackId);
              if (!cur) throw new Error('track not found');
              commit((prev) => ({
                ...prev,
                tracks: (prev.tracks ?? []).map((t) => (t.id === trackId ? { ...t, ...updates } : t)),
              }));
              break;
            }
            case 'set_rough_cut':
              handleSetRoughCut(
                p.videoPath as string,
                (p.segments as Array<{ start: number; end: number }>) ?? []
              );
              break;
            case 'remove_silence': {
              const targetClip = specRef.current.clips.find((c) => c.id === (p.clipId as string));
              if (!targetClip) {
                void report(false, `Clip not found: ${p.clipId as string}`).catch(() => undefined);
                return;
              }
              const silRegions = p.regions as SilenceRegion[];
              const silPadding = (p.padding as number | undefined) ?? 0.1;
              commit((prev) => applySilenceCuts(prev, targetClip, silRegions, silPadding));
              break;
            }
            default:
              break;
          }
          void report(true, undefined, agentEditExtras).catch((e) => {
            console.warn('[VideoEditor] agent edit ack failed:', e);
          });
        } catch (e) {
          void report(false, e instanceof Error ? e.message : String(e)).catch(() => undefined);
        }
      }
    );
    return () => unsub?.();
  }, [
    store,
    handleAddClip,
    handleAddCaption,
    handleAddOverlay,
    handleAddTextClip,
    handleSeek,
    handleSetInPointAt,
    handleSetOutPointAt,
    handleSetRoughCut,
    pushAgentSnapshot,
    agentUndo,
    commit,
  ]);

  // Surface intermediate assets produced by agent tools (extract_frame, extract_video_clip)
  useEffect(() => {
    const unsub = (window.electronAPI?.agent as { onAssetProduced?: (cb: (d: { path: string; kind: 'frame' | 'clip' }) => void) => (() => void) } | undefined)?.onAssetProduced?.((data) => {
      if (!workspaceFolder) return;
      setVideoAssets((prev) => {
        if (prev.some((a) => a.path === data.path)) return prev;
        const name = data.path.startsWith(workspaceFolder)
          ? data.path.slice(workspaceFolder.length).replace(/^[\\/]/, '')
          : data.path;
        return [...prev, { path: data.path, name }];
      });
    });
    return () => unsub?.();
  }, [workspaceFolder]);

  const handleExportClick = useCallback(() => {
    const hasContent =
      spec.clips.length > 0 ||
      (spec.audioClips?.length ?? 0) > 0 ||
      (spec.textClips?.length ?? 0) > 0 ||
      spec.captions.length > 0 ||
      spec.overlays.length > 0;
    if (!hasContent) return;
    setShowExportPreview(true);
  }, [spec.clips.length, spec.audioClips, spec.textClips, spec.captions, spec.overlays]);

  const handleExportConfirm = useCallback(
    async (payload: ExportConfirmPayload) => {
      const exportSpec = range ? sliceSpec(spec, range.start, range.end) : spec;
      if (payload.kind === 'timeline-xml') {
        setShowExportPreview(false);
        const api = window.electronAPI?.editor?.exportFCPXML;
        if (!api) return;
        try {
          const result = await api(exportSpec, {
            fps: TIMELINE_FPS,
            width: payload.width,
            height: payload.height,
            name: 'SAM Timeline',
          });
          if (!result.success && result.error) {
            console.error('[export FCPXML]', result.error);
          }
        } catch (err) {
          console.error('[export FCPXML]', err);
        }
        return;
      }

      if (!window.electronAPI?.editor?.render) return;
      setShowExportPreview(false);
      setProgress({ status: 'queued', progress: 0 });
      try {
        const outputPath = await window.electronAPI.editor.selectOutputPath(workspaceName ?? undefined);
        if (!outputPath) {
          setProgress({ status: 'idle', progress: 0 });
          return;
        }
        await window.electronAPI.editor.render(exportSpec, outputPath, {
          width: payload.width,
          height: payload.height,
          workspaceFolder: workspaceFolder ?? undefined,
          exportAudioGain: outputAudioGain,
        });
      } catch (err) {
        setProgress({
          status: 'failed',
          progress: 0,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [spec, range?.start, range?.end, workspaceFolder, workspaceName, outputAudioGain]
  );

  const handleExportCancel = useCallback(() => {
    setShowExportPreview(false);
  }, []);

  const handleCancelRender = useCallback(() => {
    void window.electronAPI?.editor?.cancelRender?.();
    setProgress((prev) => ({
      ...prev,
      status: 'cancelled',
      progress: 0,
      message: 'Export cancelled',
    }));
  }, []);

  const handleDismissExportProgress = useCallback(() => {
    setProgress({ status: 'idle', progress: 0 });
  }, []);

  React.useEffect(() => {
    const unsub =
      window.electronAPI?.editor?.onProgress?.((data: RenderProgress) => {
        setProgress(data);
      });
    return () => unsub?.();
  }, []);

  React.useEffect(() => {
    if (!hasPlayer) return;
    return whenMounted(playerRef, (p) => {
      const onPlay = () => setIsPlaying(true);
      const onPause = () => {
        syncScrubTimeFromPlayer();
        setIsPlaying(false);
      };
      p.addEventListener('play', onPlay);
      p.addEventListener('pause', onPause);
      return () => {
        p.removeEventListener('play', onPlay);
        p.removeEventListener('pause', onPause);
      };
    });
  }, [view, hasPlayer, syncScrubTimeFromPlayer]);

  const runCommand = (command: EditorCommand): void => {
    switch (command) {
      case 'play-pause': return handlePlayPause();
      case 'shuttle-back': return handleShuttle(-1);
      case 'shuttle-forward': return handleShuttle(1);
      case 'shuttle-stop':
        if (isPlaying) handlePlayPause();
        return;
      case 'go-start': return handleSeek(0);
      case 'go-end': return handleSeek(activeTimelineDuration);
      case 'frame-back': return handleStep(-FRAME);
      case 'frame-forward': return handleStep(FRAME);
      case 'second-back': return handleStep(-1);
      case 'second-forward': return handleStep(1);
      case 'prev-edit': return handleJumpToEdit(-1);
      case 'next-edit': return handleJumpToEdit(1);
      case 'mark-in': return handleSetInPoint();
      case 'mark-out': return handleSetOutPoint();
      case 'clear-in-out': return handleClearInOut();
      case 'split': return handleSplit(false);
      case 'split-all': return handleSplit(true);
      case 'trim-start': return handleTrimToPlayhead('left');
      case 'trim-end': return handleTrimToPlayhead('right');
      case 'delete': return handleDelete(false);
      case 'ripple-delete': return handleDelete(true);
      case 'copy':
        handleCopy();
        return;
      case 'cut':
        if (handleCopy()) handleDelete(false);
        return;
      case 'paste': return handlePaste('overwrite');
      case 'paste-insert': return handlePaste('insert');
      case 'duplicate': return handleDuplicate();
      case 'select-all': return handleSelectAll();
      case 'deselect':
        setShowShortcutsHelp(false);
        return clearSelection();
      case 'nudge-left': return handleNudge(-1);
      case 'nudge-right': return handleNudge(1);
      case 'nudge-left-far': return handleNudge(-10);
      case 'nudge-right-far': return handleNudge(10);
      case 'row-up': return handleMoveRow(-1);
      case 'row-down': return handleMoveRow(1);
      case 'toggle-snap': return toggleSnapping();
      case 'toggle-ripple': return toggleRipple();
      case 'toggle-link': return edit((prev) => toggleLink(prev, selectedIds));
      case 'add-text': return addTextClipAtPlayhead();
      case 'comment': return handleComment();
      case 'undo': return activeStore.undo();
      case 'redo': return activeStore.redo();
      case 'save':
        void handleSave();
        return;
      case 'export': return handleExportClick();
      case 'zoom-in': return setTimelineZoom((z) => clampZoom(z * 1.4));
      case 'zoom-out': return setTimelineZoom((z) => clampZoom(z / 1.4));
      case 'zoom-fit': return handleFitTimeline();
      case 'settings': return setShowSettingsModal(true);
      case 'help': return setShowShortcutsHelp((v) => !v);
    }
  };
  const runCommandRef = useRef(runCommand);
  runCommandRef.current = runCommand;
  /** Shortcuts belong to the video: not to a dialog on top of it. */
  const shortcutsOffRef = useRef(false);
  shortcutsOffRef.current =
    showSettingsModal || showExportPreview || showSpecPanel || silenceRemovalClip != null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || shortcutsOffRef.current || isTypingTarget(e.target)) return;
      const command = matchShortcut(e);
      if (!command) return;
      if (viewRef.current === 'simple' && !REVIEW_COMMANDS.has(command)) return;
      // With the keyboard on a button, Space presses that button.
      if (e.key === ' ' && e.target instanceof HTMLElement && e.target.matches('button:focus-visible, summary:focus-visible')) return;
      // Leave Copy alone when text on the page, such as a chat reply, is selected.
      if (command === 'copy' && window.getSelection()?.toString()) return;
      e.preventDefault();
      const repeats = /^(frame|second|nudge|prev-edit|next-edit|zoom|undo|redo)/.test(command);
      if (e.repeat && !repeats) return;
      runCommandRef.current(command);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // --- Comments for the agent ---------------------------------------------

  /** Writing a comment pauses the video; it goes on afterwards if it was playing. */
  const resumeAfterComment = useRef(false);
  const pause = () => {
    if (!isPlayingRef.current) return false;
    playerRef.current?.pause();
    syncScrubTimeFromPlayer();
    setIsPlaying(false);
    return true;
  };
  const handleComment = (at?: { start: number; end?: number }) => {
    // Comments are about the video itself, never about the playground.
    if (previewTimeline !== 'main' || !hasRenderableMainTimeline) return;
    const now = getPlayhead();
    resumeAfterComment.current = pause();
    comments.open(at ?? range ?? { start: now });
  };
  const finishComment = (action: () => void) => {
    action();
    if (!resumeAfterComment.current) return;
    resumeAfterComment.current = false;
    playerRef.current?.play();
    setIsPlaying(true);
  };
  const openComment = (comment: TimedComment) => {
    pause();
    resumeAfterComment.current = false;
    seekOn('main', comment.start);
    comments.edit(comment);
  };
  // The conversation is redrawn when this changes, so it only does when the comments themselves do.
  const reviewActions = useRef({ openComment, pause, seekOn });
  reviewActions.current = { openComment, pause, seekOn };
  const chatReview = useMemo<ChatReview>(
    () => ({
      comments: comments.comments,
      remove: comments.remove,
      clear: comments.clear,
      open: (c) => reviewActions.current.openComment(c),
      show: (c) => {
        reviewActions.current.pause();
        reviewActions.current.seekOn('main', Math.min(c.start, mainTotalDurationRef.current));
      },
    }),
    [comments.comments, comments.remove, comments.clear]
  );

  const showView = (next: 'simple' | 'hand') => {
    pause();
    clearSelection();
    setPreviewTimeline('main');
    setView(next);
  };

  renderCountRef.current += 1;

  const exporting = !['idle', 'completed', 'failed', 'cancelled'].includes(progress.status);
  const agentChat = (
    <AgentChat
      workspaceFolder={workspaceFolder}
      agentMode={agentMode}
      onAgentModeChange={setAgentMode}
      onAddFiles={addFootage}
    />
  );
  const projectTitle = workspaceName ?? (workspaceFolder ? (workspaceFolder.split(/[/\\]/).filter(Boolean).pop() ?? 'Untitled') : 'Untitled');

  const editorTopBar = (
    <div className="editor-nav-shell">
      <div className="editor-nav-meta">
        <span className="editor-project-title">{projectTitle}</span>
      </div>
      <div className="editor-nav-controls">
        <div className="editor-nav-tools">
          <button
            type="button"
            className="editor-nav-icon-btn"
            title="Undo (⌘Z)"
            aria-label="Undo"
            disabled={!canUndo}
            onClick={handleUndo}
          >
            <IconUndo className="editor-nav-icon" />
          </button>
          <button
            type="button"
            className="editor-nav-icon-btn"
            title="Redo (⇧⌘Z)"
            aria-label="Redo"
            disabled={!canRedo}
            onClick={handleRedo}
          >
            <IconRedo className="editor-nav-icon" />
          </button>
          {workspaceFolder ? (
            <button
              type="button"
              className={`editor-nav-icon-btn editor-nav-save-btn${
                isSaving ? ' editor-nav-save-btn--saving' : hasUnsavedChanges ? ' editor-nav-save-btn--dirty' : ' editor-nav-save-btn--synced'
              }`}
              title={isSaving ? 'Saving…' : hasUnsavedChanges ? 'Saves by itself in a moment. Save now (⌘S)' : 'All changes saved'}
              aria-label={isSaving ? 'Saving project' : hasUnsavedChanges ? 'Save project' : 'All changes saved'}
              disabled={isSaving || !hasUnsavedChanges}
              onClick={() => void handleSave()}
            >
              {isSaving ? (
                <IconLoader className="editor-nav-icon editor-nav-save-icon editor-nav-save-loader" />
              ) : (
                <IconSave className="editor-nav-icon editor-nav-save-icon" />
              )}
            </button>
          ) : null}
          <button
            type="button"
            className="editor-nav-icon-btn"
            title="Playground timeline — scratch pad (toggle panel)"
            aria-label="Toggle Playground timeline panel"
            onClick={togglePlaygroundPanel}
          >
            <IconLayers className="editor-nav-icon" />
          </button>
          <LayoutModifiersMenu
            visibility={panelVisibility}
            onVisibilityChange={setPanelVisibility}
            onResetDockLayout={() => setEditorLayoutResetSeq((n) => n + 1)}
          />
          <button
            type="button"
            className="editor-nav-icon-btn"
            title="Settings (⌘,)"
            aria-label="Settings"
            onClick={() => setShowSettingsModal(true)}
          >
            <IconSettings className="editor-nav-icon" />
          </button>
          <button
            type="button"
            className="editor-export-btn editor-export-btn-nav"
            onClick={handleExportClick}
            title="Export (⌘E)"
            disabled={
              !hasRenderableMainTimeline || exporting
            }
          >
            <IconExport className="editor-export-btn-icon" />
            Export
          </button>
          <button type="button" className="sam-button is-primary" title="Back to the chat and the video" onClick={() => showView('simple')}>
            Done
          </button>
        </div>
      </div>
    </div>
  );

  const editorNavSlot = typeof document !== 'undefined' ? document.getElementById('editor-nav-slot') : null;

  return (
    <div className="editor-layout">
      {activityBanner && (view === 'hand' || activityBanner.kind === 'info') && (
        <div
          className={`editor-activity-banner editor-activity-banner-${activityBanner.kind}`}
          role="status"
          aria-live="polite"
        >
          {activityBanner.text}
        </div>
      )}
      {editorNavSlot ? createPortal(editorTopBar, editorNavSlot) : <div className="editor-top-bar">{editorTopBar}</div>}
      <AgentChatProvider workspaceFolder={workspaceFolder} agentMode={agentMode} review={chatReview} firstMessage={firstMessage}>
        <PlaygroundProjectProvider value={playgroundProjectValue}>
        <EditorProjectProvider
          value={{
            spec,
            commit,
            undo: handleUndo,
            redo: handleRedo,
            canUndo,
            canRedo,
          }}
        >
          <PlaybackSync
            playerRef={playerRef}
            hasPlayer={hasPlayer}
            isPlaying={isPlaying}
            scrubTime={activeScrubTime}
            onPlaybackTime={onPlaybackTime}
          >
            {(playbackTime: number) => (
          <EditorPlaybackProvider
            value={{
              currentTime: playbackTime,
              isPlaying,
              seek: handleSeek,
              playPause: handlePlayPause,
            }}
          >
            <EditorSelectionProvider
              value={{
                selectedClipId,
                selectedClipIds,
                selectedTextClipId,
                selectedAudioClipId,
                selectedTrackId,
              }}
            >
              {view === 'simple' ? (
                <SimpleView
                  title={projectTitle}
                  projects={projects}
                  footage={mediaPaths}
                  onAddFiles={async (paths) => showNotice(await addFootage(paths))}
                  onUseFile={(path) => void appendToCut([path])}
                  loaded={loaded}
                  hasCut={hasRenderableMainTimeline}
                  canUndo={canUndo}
                  canRedo={canRedo}
                  onUndo={handleUndo}
                  onRedo={handleRedo}
                  onEditByHand={() => showView('hand')}
                  onExport={handleExportClick}
                  exporting={exporting}
                  isPlaying={isPlaying}
                  onPlayPause={handlePlayPause}
                  chat={agentChat}
                  player={
                    <PlayerPanel
                      spec={spec}
                      workspaceFolder={workspaceFolder}
                      outputAudioGain={outputAudioGain}
                      playbackRate={playbackRate}
                      playerRef={playerRef}
                      aspectRatio={aspectRatio}
                    />
                  }
                  review={
                    <ReviewBar
                      review={comments}
                      currentTime={playbackTime}
                      duration={totalDuration}
                      isPlaying={isPlaying}
                      playbackRate={playbackRate}
                      aspectRatio={aspectRatio}
                      onAspectRatioChange={setAspectRatio}
                      onPlayPause={handlePlayPause}
                      onSeek={handleSeek}
                      onScrubStart={handlePlayheadDragStart}
                      onScrubEnd={handlePlayheadDragEnd}
                      onComment={handleComment}
                      onOpenComment={openComment}
                      onSaveComment={(text) => finishComment(() => comments.save(text))}
                      onCancelComment={() => finishComment(comments.cancel)}
                    />
                  }
                />
              ) : (
              <EditorLayout
                layoutResetSeq={editorLayoutResetSeq}
                onDockApiReady={handleDockApiReady}
                playgroundPanel={
                  <PlaygroundPanel
                    playbackTime={
                      previewTimeline === 'playground' ? playbackTime : playgroundCurrentTime
                    }
                    onSeek={handleSeekPlaygroundTimeline}
                    onActivatePreview={handleActivatePlaygroundPreview}
                    isPlaying={previewTimeline === 'playground' && isPlaying}
                    onDropTimelineClipTransfer={handleTimelineClipTransfer}
                    selectedIds={previewTimeline === 'playground' ? selectedIds : NO_IDS}
                    onSelectionChange={setSelection}
                    snapping={snapping}
                    ripple={ripple}
                    sourceDurationOf={getKnownDuration}
                    onDropClip={(path, timelineStart, trackId) => {
                      void handleAddClip(path, undefined, undefined, trackId, timelineStart, {
                        addImportedToTimeline: true,
                        timelineTarget: 'playground',
                      });
                    }}
                  />
                }
                panelVisibility={panelVisibility}
                chatColumnStyle={{
                  width: chatWidth,
                  minWidth: CHAT_WIDTH_MIN,
                  maxWidth: CHAT_WIDTH_MAX,
                  flexShrink: 0,
                }}
                topRowStyle={{ gridTemplateColumns: `${leftPanelWidth}px 1fr` }}
                onLeftPanelResizeStart={handleLeftPanelResizeStart}
                onChatResizeStart={handleChatResizeStart}
                onTimelineResizeStart={handleTimelineResizeStart}
                bottomAreaStyle={{
                  height: timelineHeight,
                  minHeight: TIMELINE_HEIGHT_MIN,
                  maxHeight: TIMELINE_HEIGHT_MAX,
                }}
                leftPanel={
                  <ClipBin
                    videos={projectPanelMedia}
                    clipsInTimeline={clipsInTimeline}
                    onAddCaption={addCaptionAtPlayhead}
                    onAddTextClip={addTextClipAtPlayhead}
                    onAddTextTemplate={handleAddTextTemplate}
                    assetTags={assetTags}
                    workspaceFolder={workspaceFolder}
                    onLoadFromWorkspace={handleLoadFromWorkspace}
                    isLoadingAssets={isLoadingAssets}
                    projectLibraryActions={projectLibraryActionsAvailable}
                    onAddProjectAssets={handleAddProjectAssets}
                    onIndexProject={handleIndexProject}
                    onRemoveProjectAsset={
                      projectRemoveAssetAvailable ? handleRemoveProjectAsset : undefined
                    }
                    projectLibraryAssetPaths={projectLibraryAssetPathsSet}
                  />
                }
                centerPanel={
                  <>
                    <div className="editor-player-aspect-bar">
                      <span className="editor-player-aspect-label">Aspect</span>
                      <div className="editor-player-aspect-btns" role="group" aria-label="Aspect ratio">
                        {(Object.keys(ASPECT_RATIO_PRESETS) as AspectRatioId[]).map((id) => (
                          <button
                            key={id}
                            type="button"
                            className={`editor-player-aspect-btn ${aspectRatio === id ? 'active' : ''}`}
                            onClick={() => setAspectRatio(id)}
                            title={`${ASPECT_RATIO_PRESETS[id].label} (${ASPECT_RATIO_PRESETS[id].width}×${ASPECT_RATIO_PRESETS[id].height})`}
                          >
                            {ASPECT_RATIO_PRESETS[id].label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <PlayerPanel
                      key={previewTimeline === 'playground' ? 'preview-pg' : 'preview-main'}
                      spec={previewSpec}
                      workspaceFolder={workspaceFolder}
                      outputAudioGain={outputAudioGain}
                      playbackRate={playbackRate}
                      selectedClipId={selectedClipId}
                      onSelectClip={selectOne}
                      onClipChange={handleClipChangeById}
                      playerRef={playerRef}
                      aspectRatio={aspectRatio}
                      currentTime={playbackTime}
                      onTextClipChange={handleTextClipChangeById}
                      onSelectTextClip={selectOne}
                      selectedTextClipId={selectedTextClipId}
                    />
                    {comments.draft && (
                      <CommentEditor
                        key={comments.draft.id ?? 'new'}
                        draft={comments.draft}
                        hint="Mark in and out first to cover a stretch"
                        onSave={(text) => finishComment(() => comments.save(text))}
                        onCancel={() => finishComment(comments.cancel)}
                        onDelete={comments.draft.id ? () => comments.remove(comments.draft!.id!) : undefined}
                      />
                    )}
                  </>
                }
                agentPanel={agentChat}
                propertiesPanel={
                  <PropertiesPanel
                    spec={activeSpec}
                    selectedIds={selectedIds}
                    aspectRatio={aspectRatio}
                    selectedClipId={selectedClipId}
                    selectedAudioClipId={selectedAudioClipId}
                    selectedTextClipId={selectedTextClipId}
                    onTextClipChange={handleTextClipChange}
                    onTextClipChangeById={handleTextClipChangeById}
                    onClipChange={handleClipChangeById}
                    onAudioClipChangeById={handleAudioClipChangeById}
                    onImportSubtitles={handleImportSubtitlesFromVideo}
                    onTranscribeClip={handleTranscribeClip}
                    onRemoveSilence={setSilenceRemovalClip}
                    workspaceFolder={workspaceFolder}
                    onProjectFontImported={handleProjectFontImported}
                  />
                }
                toolbar={null}
                transport={
                  <TransportBar
                    currentTime={currentTime}
                    formatTimeDisplay={formatTimeDisplay}
                    isEditingTimecode={isEditingTimecode}
                    timecodeInput={timecodeInput}
                    onTimecodeChange={handleTimecodeChange}
                    onTimecodeKeyDown={handleTimecodeKeyDown}
                    onTimecodeBlur={handleTimecodeBlur}
                    onTimecodeClick={handleTimecodeClick}
                    isPlaying={isPlaying}
                    onPlayPause={handlePlayPause}
                    onPrevFrame={handlePrevFrame}
                    onNextFrame={handleNextFrame}
                    playbackRate={playbackRate}
                    onSplitAtPlayhead={() => handleSplit(false)}
                    onDuplicateClip={handleDuplicate}
                    canSplitAtPlayhead={canSplitAtPlayhead}
                    onComment={() => handleComment()}
                    selectedClipId={primaryId}
                    onTrimToPlayhead={handleTrimToPlayhead}
                    onDelete={handleDelete}
                    canDelete={selectedIds.size > 0}
                    snapping={snapping}
                    onToggleSnapping={toggleSnapping}
                    ripple={ripple}
                    onToggleRipple={toggleRipple}
                    onShowShortcuts={() => setShowShortcutsHelp(true)}
                    totalDuration={activeTimelineDuration}
                    timelineZoom={timelineZoom}
                    onTimelineZoom={setTimelineZoom}
                    onFitTimeline={handleFitTimeline}
                    timelineZoomMin={TIMELINE_ZOOM_MIN}
                    timelineZoomMax={TIMELINE_ZOOM_MAX}
                    outputAudioGain={outputAudioGain}
                    onOutputAudioGainChange={handleOutputAudioGainChange}
                  />
                }
                timeline={
                  <div
                    className="editor-main-timeline-focus-root"
                    onPointerDownCapture={() => setPreviewTimeline('main')}
                  >
                  <EditorTimelineThrottled
                    spec={spec}
                    onChange={commit}
                    totalDuration={totalDuration}
                    selectedIds={previewTimeline === 'main' ? selectedIds : NO_IDS}
                    onSelectionChange={setSelection}
                    selectedTrackId={selectedTrackId}
                    onSelectTrack={setSelectedTrackId}
                    onAddTrack={handleAddTrack}
                    onDeleteTrack={handleDeleteTrack}
                    playbackTime={previewTimeline === 'main' ? playbackTime : currentTimeState}
                    onSeek={handleSeekMainTimeline}
                    onPlayheadDragStart={handlePlayheadDragStart}
                    onPlayheadDragEnd={handlePlayheadDragEnd}
                    zoom={timelineZoom}
                    onZoomChange={setTimelineZoom}
                    fitSeq={fitSeq}
                    snapping={snapping}
                    ripple={ripple}
                    sourceDurationOf={getKnownDuration}
                    scrollContainerRef={timelineScrollRef}
                    onDropClip={(path, timelineStart, trackId) => {
                      handleAddClip(path, undefined, undefined, trackId, timelineStart, {
                        addImportedToTimeline: true,
                      });
                    }}
                    timelineTransferSource="main"
                    onDropTimelineClipTransfer={handleTimelineClipTransfer}
                    inPoint={inPoint}
                    outPoint={outPoint}
                    isPlaying={previewTimeline === 'main' && isPlaying}
                  />
                  </div>
                }
              />
              )}
            </EditorSelectionProvider>
          </EditorPlaybackProvider>
            )}
          </PlaybackSync>
        </EditorProjectProvider>
        </PlaygroundProjectProvider>
      </AgentChatProvider>
      <SettingsModal
        open={showSettingsModal}
        onClose={closeSettings}
        workspaceFolder={workspaceFolder}
        workspaceId={workspaceId}
        workspaceName={workspaceName}
        onOpenSpec={() => {
          setShowSettingsModal(false);
          setShowSpecPanel(true);
        }}
        onAfterSave={refreshAfterSettings}
      />
      {showExportPreview && hasRenderableMainTimeline && (
        <ExportPreview
          totalDuration={totalDuration}
          range={range}
          aspectRatio={aspectRatio}
          onConfirm={handleExportConfirm}
          onCancel={handleExportCancel}
        />
      )}
      {silenceRemovalClip && (
        <SilenceRemovalDialog
          clip={silenceRemovalClip}
          onApply={(regions: SilenceRegion[], padding: number) => {
            const clip = silenceRemovalClip;
            edit((prev) => applySilenceCuts(prev, clip, regions, padding));
            setSilenceRemovalClip(null);
          }}
          onClose={() => setSilenceRemovalClip(null)}
        />
      )}
      {progress.status !== 'idle' && (
        <ExportProgressDialog
          progress={progress}
          onDismiss={handleDismissExportProgress}
          onCancelRender={handleCancelRender}
        />
      )}
      {showSpecPanel && (
        <div className="editor-spec-overlay" onClick={() => setShowSpecPanel(false)}>
          <div
            className="editor-spec-overlay-content editor-spec-overlay-content--spec"
            role="dialog"
            aria-modal="true"
            aria-labelledby="editor-spec-dialog-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="editor-spec-overlay-header">
              <div className="editor-spec-overlay-title-block">
                <h2 id="editor-spec-dialog-title" className="editor-spec-overlay-title">
                  Project spec
                </h2>
                <p className="editor-spec-overlay-subtitle">
                  Composition summary, editable JSON, and export. Values reflect the current timeline and
                  properties.
                </p>
              </div>
              <button
                type="button"
                className="editor-spec-overlay-dismiss"
                onClick={() => setShowSpecPanel(false)}
                aria-label="Close"
              >
                <IconClose className="editor-spec-overlay-dismiss-icon" />
              </button>
            </header>
            <div className="editor-spec-overlay-body">
              <div className="editor-spec-overlay-panel editor-spec-overlay-panel--main">
                <SpecPanel spec={spec} onChange={commit} />
              </div>
              <div className="editor-spec-overlay-panel editor-spec-overlay-panel--render">
                <RenderPanel
                  spec={spec}
                  progress={progress}
                  onRender={handleExportClick}
                  onCancel={handleCancelRender}
                />
              </div>
            </div>
            <footer className="editor-spec-overlay-footer">
              <button
                type="button"
                className="editor-spec-overlay-done"
                onClick={() => setShowSpecPanel(false)}
              >
                Done
              </button>
            </footer>
          </div>
        </div>
      )}
      {showShortcutsHelp && (
        <div className="editor-spec-overlay" onClick={() => setShowShortcutsHelp(false)}>
          <div
            className="editor-spec-overlay-content editor-spec-overlay-content--shortcuts"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="editor-shortcuts-title">Keyboard shortcuts</h3>
            <div className="editor-shortcuts-grid">
              {(view === 'simple' ? REVIEW_SHORTCUT_HELP : SHORTCUT_HELP).map((group) => (
                <section key={group.title}>
                  <h4>{group.title}</h4>
                  <dl>
                    {group.rows.map(([keys, what]) => (
                      <div key={keys}>
                        <dt>{keys}</dt>
                        <dd>{what}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
            <button
              type="button"
              className="editor-spec-overlay-close"
              onClick={() => setShowShortcutsHelp(false)}
            >
              <IconClose className="editor-spec-overlay-close-icon" />
              Close
            </button>
          </div>
        </div>
      )}
      {showPerfOverlay && (
        <PerformanceOverlay renderCountRef={renderCountRef} />
      )}
    </div>
  );
};