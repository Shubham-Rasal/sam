import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DockviewApi } from 'dockview';
import { createPortal } from 'react-dom';
import type { PlayerRef } from '@remotion/player';
import { ClipBin, type TextTemplateInsertPayload, type VideoAsset } from './ClipBin';
import { AgentChat, type AgentTodoItem } from './AgentChat';
import { PlayerPanel } from './PlayerPanel';
import { EditorTimelineThrottled } from './EditorTimelineThrottled';
import { PlaybackSync } from './PlaybackSync';
import { clearWaveformRendererCache } from './AudioWaveform';
import { perfMark } from './perf-hooks';
import { StudioComingSoon } from './StudioComingSoon';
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
import { useThrottledValue } from './useThrottledValue';
import { useEditStore } from './useEditStore';
import { createEditStore } from './edit-store';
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
  getClipsForTrack,
  getOrCreateAudioTrackForVideoTrack,
  CAPTIONS_TRACK_ID,
  isTrackLocked,
  unlinkAudioFromDeletedClips,
  unlinkAudioForVideoClip,
  deleteTrackFromSpec,
  applySilenceCuts,
} from './spec-utils';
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
  getClipTimelineDurationSec,
  splitAudioClipAtTimeline,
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

const DEFAULT_CLIP_DURATION = 10;
/** Still images / static assets on the timeline (no intrinsic duration). */
const DEFAULT_STATIC_TIMELINE_DURATION_SEC = 5;

async function getVideoDuration(videoPath: string): Promise<number> {
  if (typeof window !== 'undefined' && window.electronAPI?.getVideoDuration) {
    try {
      const duration = await window.electronAPI.getVideoDuration(videoPath);
      if (duration != null && duration > 0) return duration;
    } catch {
      /* fall through to video element */
    }
  }
  const url =
    typeof window !== 'undefined' && window.electronAPI?.getFileUrl
      ? window.electronAPI.getFileUrl(videoPath)
      : videoPath;
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const cleanup = () => {
      video.remove();
      video.src = '';
    };
    const done = (dur: number) => {
      clearTimeout(timeout);
      cleanup();
      resolve(Number.isFinite(dur) && dur > 0 ? dur : DEFAULT_CLIP_DURATION);
    };
    const timeout = setTimeout(() => done(DEFAULT_CLIP_DURATION), 5000);
    video.onloadedmetadata = () => done(video.duration);
    video.onerror = () => done(DEFAULT_CLIP_DURATION);
    video.src = url;
  });
}

function generateId(): string {
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Split a clip at a timeline time `splitAt` (seconds). Returns null if split invalid. */
function splitClipAtTimeline(clip: Clip, timelineStart: number, splitAt: number): [Clip, Clip] | null {
  const dur = clip.end - clip.start;
  const timelineEnd = timelineStart + dur;
  if (splitAt <= timelineStart || splitAt >= timelineEnd) return null;
  const id1 = generateId();
  const id2 = generateId();
  if (isImageClip(clip)) {
    const firstLen = splitAt - timelineStart;
    const secondLen = dur - firstLen;
    return [
      { ...clip, id: id1, start: 0, end: firstLen, timelineStart },
      { ...clip, id: id2, start: 0, end: secondLen, timelineStart: splitAt },
    ];
  }
  const splitPoint = clip.start + (splitAt - timelineStart);
  return [
    { ...clip, id: id1, start: clip.start, end: splitPoint, timelineStart },
    { ...clip, id: id2, start: splitPoint, end: clip.end, timelineStart: splitAt },
  ];
}

function trimSpecToRange(
  spec: EditSpec,
  inPoint: number,
  outPoint: number
): EditSpec {
  const rangeDuration = outPoint - inPoint;
  if (rangeDuration <= 0) return spec;

  const newClips: EditSpec['clips'] = [];
  const clipIdMap: Record<string, string> = {};

  for (const clip of spec.clips) {
    const clipDuration = clip.end - clip.start;
    const clipTimelineEnd = clip.timelineStart + clipDuration;

    if (clipTimelineEnd <= inPoint || clip.timelineStart >= outPoint) continue;

    const overlapStart = Math.max(0, inPoint - clip.timelineStart);
    const overlapEnd = Math.min(clipDuration, outPoint - clip.timelineStart);
    const overlapDuration = overlapEnd - overlapStart;
    if (overlapDuration <= 0) continue;

    const newTimelineStart = Math.max(0, clip.timelineStart - inPoint);
    const newId = generateId();
    clipIdMap[clip.id] = newId;

    newClips.push({
      ...clip,
      id: newId,
      start: clip.start + overlapStart,
      end: clip.start + overlapEnd,
      timelineStart: newTimelineStart,
    });
  }

  const newTextClips = (spec.textClips ?? [])
    .filter((tc) => tc.end > inPoint && tc.start < outPoint)
    .map((tc) => ({
      ...tc,
      id: generateId(),
      start: Math.max(0, tc.start - inPoint),
      end: Math.min(rangeDuration, tc.end - inPoint),
      words: tc.words?.map((w) => ({
        ...w,
        start: Math.max(0, w.start - inPoint),
        end: Math.min(rangeDuration, w.end - inPoint),
      })),
    }));

  const newClipsById = Object.fromEntries(newClips.map((c) => [c.id, c]));
  const newAudioClips = (spec.audioClips ?? [])
    .filter((a) => a.end > inPoint && a.start < outPoint)
    .map((a) => {
      const newStart = Math.max(0, a.start - inPoint);
      const newEnd = Math.min(rangeDuration, a.end - inPoint);
      const updated = {
        ...a,
        id: generateId(),
        start: newStart,
        end: newEnd,
      };
      if (a.linkedClipId && clipIdMap[a.linkedClipId]) {
        updated.linkedClipId = clipIdMap[a.linkedClipId];
        const newClip = newClipsById[updated.linkedClipId];
        if (newClip) {
          updated.trimBefore = newClip.start;
          updated.trimAfter = newClip.end;
        }
      }
      return updated;
    });

  return {
    ...spec,
    tracks: spec.tracks ?? createDefaultTracks(),
    clips: newClips,
    captions: [],
    overlays: [],
    textClips: newTextClips,
    audioClips: newAudioClips,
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
}

const initialSpec: EditSpec = {
  tracks: createDefaultTracks(),
  clips: [],
  captions: [],
  overlays: [],
  textClips: [],
  defaultTransition: { type: 'crossfade', durationSeconds: 0.5 },
};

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
}) => {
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
    (updater: EditSpec | ((prev: EditSpec) => EditSpec)) => {
      playgroundStore.commit(updater);
    },
    [playgroundStore]
  );

  const handleTimelineClipTransfer = useCallback(
    (payload: TimelineClipTransferPayload, timelineStart: number, trackId: string) => {
      const from = payload.source;
      const fromCommit = from === 'main' ? commit : playgroundCommit;
      const toCommit = from === 'main' ? playgroundCommit : commit;
      fromCommit((prev) => removeTransferPayloadFromSpec(prev, payload));
      toCommit((prev) => insertTransferPayloadIntoSpec(prev, payload, trackId, timelineStart));
    },
    [commit, playgroundCommit]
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
  }, [workspaceFolder]);

  const [silenceRemovalClip, setSilenceRemovalClip] = useState<Clip | null>(null);

  const [progress, setProgress] = useState<RenderProgress>({
    status: 'idle',
    progress: 0,
  });
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  const [selectedTextClipId, setSelectedTextClipId] = useState<string | null>(null);
  const [selectedAudioClipId, setSelectedAudioClipId] = useState<string | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [currentTimeState, setCurrentTimeState] = useState(0);
  /** Playhead time for the playground timeline (independent of main `currentTimeState`). */
  const [playgroundCurrentTime, setPlaygroundCurrentTime] = useState(0);
  /** Which timeline the preview player and transport follow (main vs playground scratch pad). */
  const [previewTimeline, setPreviewTimeline] = useState<'main' | 'playground'>('main');
  const [isPlaying, setIsPlaying] = useState(false);
  const TIMELINE_ZOOM_MIN = 0.05;
  const TIMELINE_ZOOM_MAX = 50;
  const TIMELINE_ZOOM_FACTOR = 1.12; // multiplicative step per scroll tick (DaVinci-style)
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [showSpecPanel, setShowSpecPanel] = useState(false);
  const [showExportPreview, setShowExportPreview] = useState(false);
  const [isEditingTimecode, setIsEditingTimecode] = useState(false);
  const [timecodeInput, setTimecodeInput] = useState('');
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const [activeTab, setActiveTab] = useState<'timeline' | 'studio'>('timeline');
  const [agentMode, setAgentMode] = useState<'explore' | 'edit'>('explore');
  /** OpenCode native todos — streamed from main; ref kept in sync for AgentChat onDone snapshot. */
  const [agentStreamingTodos, setAgentStreamingTodos] = useState<AgentTodoItem[]>([]);
  const [agentLastTodos, setAgentLastTodos] = useState<AgentTodoItem[] | null>(null);
  const agentStreamingTodosRef = useRef<AgentTodoItem[]>([]);
  const [inPoint, setInPoint] = useState<number | null>(null);
  const [outPoint, setOutPoint] = useState<number | null>(null);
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
  const [copiedClip, setCopiedClip] = useState<{
    clip: Clip;
    linkedAudio: AudioClip | null;
  } | null>(null);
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

  useEffect(() => {
    agentStreamingTodosRef.current = agentStreamingTodos;
  }, [agentStreamingTodos]);

  const handleAgentTodoTurnComplete = useCallback((todos: AgentTodoItem[]) => {
    setAgentLastTodos(todos.length ? todos : null);
  }, []);

  const handleAgentTurnStart = useCallback(() => {
    setAgentLastTodos(null);
  }, []);

  const handleAgentChatClear = useCallback(() => {
    setAgentLastTodos(null);
    setAgentStreamingTodos([]);
    agentStreamingTodosRef.current = [];
  }, []);

  useEffect(() => {
    const api = window.electronAPI?.agent;
    if (!api?.onTodo) return;
    return api.onTodo((data: { items?: AgentTodoItem[] }) => {
      if (data.items?.length) {
        agentStreamingTodosRef.current = data.items;
        setAgentStreamingTodos(data.items);
      }
    });
  }, []);

  const layoutPrefsInitial = useMemo(() => loadEditorLayoutFromGlobal(), []);
  const [timelineHeight, setTimelineHeight] = useState(layoutPrefsInitial.timelineHeight);
  const [chatWidth, setChatWidth] = useState(layoutPrefsInitial.chatWidth);
  const [leftPanelWidth, setLeftPanelWidth] = useState(layoutPrefsInitial.leftPanelWidth);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<string | undefined>(undefined);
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
        if (ws.defaultActiveTab) setActiveTab(ws.defaultActiveTab);
        playgroundStore.loadProject(normalizeSpec(initialSpec));
        setProjectHydrationVersion((v) => v + 1);
        return;
      }
      const saved = data as Partial<SavedProjectState>;
      if (saved.spec && typeof saved.spec === 'object') {
        const loadedSpec = normalizeSpec(saved.spec as EditSpec);
        loadEditProject(loadedSpec);
      }
      if (saved.playgroundSpec && typeof saved.playgroundSpec === 'object') {
        playgroundStore.loadProject(normalizeSpec(saved.playgroundSpec as EditSpec));
      } else {
        playgroundStore.loadProject(normalizeSpec(initialSpec));
      }
      if (typeof saved.currentTime === 'number' && saved.currentTime >= 0) {
        setCurrentTimeState(saved.currentTime);
      }
      if (typeof saved.timelineZoom === 'number' && saved.timelineZoom >= 0.1) {
        setTimelineZoom(saved.timelineZoom);
      }
      if (saved.activeTab === 'timeline' || saved.activeTab === 'studio') {
        setActiveTab(saved.activeTab);
      } else if (ws.defaultActiveTab) {
        setActiveTab(ws.defaultActiveTab);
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

  useEffect(() => {
    const api = window.electronAPI?.apiKeys;
    if (!api?.onOpenSettings) return;
    const unsub = api.onOpenSettings((data) => {
      setSettingsInitialTab(data.tab);
      setShowSettingsModal(true);
    });
    return unsub;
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
    if (!hasRenderableMainTimeline && hasRenderablePlayground && previewTimeline === 'main') {
      setPreviewTimeline('playground');
    }
  }, [hasRenderableMainTimeline, hasRenderablePlayground, previewTimeline]);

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

  /** Clear stale audio selection when the clip is removed (e.g. from timeline × button). */
  useEffect(() => {
    if (!selectedAudioClipId) return;
    if (!(spec.audioClips ?? []).some((a) => a.id === selectedAudioClipId)) {
      setSelectedAudioClipId(null);
    }
  }, [spec.audioClips, selectedAudioClipId]);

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
    const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
    if (!hasPlayer || !isPlaying || !hasRange || previewTimeline !== 'main') return;
    const id = window.setInterval(() => {
      const t = playbackTimeRef.current;
      if (t >= outPoint!) {
        const pl = playerRef.current;
        pl?.pause();
        pl?.seekTo(Math.round(outPoint * FPS));
        playbackTimeRef.current = outPoint;
        setLivePlaybackForHooks(outPoint);
        setCurrentTimeState(outPoint);
        setIsPlaying(false);
      }
    }, 50);
    return () => clearInterval(id);
  }, [hasPlayer, isPlaying, inPoint, outPoint, previewTimeline]);

  const activeScrubTime = previewTimeline === 'playground' ? playgroundCurrentTime : currentTimeState;
  const currentTime = hasPlayer && isPlaying ? livePlaybackForHooks : activeScrubTime;

  const chatPlayheadTime = previewTimeline === 'playground' ? currentTimeState : currentTime;
  const throttledCurrentTimeForChat = useThrottledValue(chatPlayheadTime, 250);

  useLayoutEffect(() => {
    projectDigestInputsRef.current = {
      spec,
      playgroundSpec,
      videoAssets,
      timelineZoom,
      activeTab,
      inPoint,
      outPoint,
      aspectRatio,
      outputAudioGain,
    };
  }, [spec, playgroundSpec, videoAssets, timelineZoom, activeTab, inPoint, outPoint, aspectRatio, outputAudioGain]);

  const currentRestDigest = useMemo(
    () =>
      computeRestDigest({
        spec,
        playgroundSpec,
        timelineZoom,
        activeTab,
        inPoint,
        outPoint,
        aspectRatio,
        outputAudioGain,
      }),
    [spec, playgroundSpec, timelineZoom, activeTab, inPoint, outPoint, aspectRatio, outputAudioGain]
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

  const handleSave = useCallback(async () => {
    if (!workspaceFolder || !window.electronAPI?.editor?.saveProject) return;
    if (lastSavedDigest === null) return;
    const digestNow = computeProjectDigest(projectDigestInputsRef.current);
    if (digestNow === lastSavedDigest) return;
    setIsSaving(true);
    try {
      const timeSnapshot = hasPlayer && isPlaying ? playbackTimeRef.current : currentTimeState;
      const state: SavedProjectState = {
        version: SAVED_STATE_VERSION,
        savedAt: new Date().toISOString(),
        spec,
        playgroundSpec: playgroundStore.getSpec(),
        videoAssets,
        currentTime: timeSnapshot,
        timelineZoom,
        activeTab,
        inPoint,
        outPoint,
        aspectRatio,
        outputAudioGain,
      };
      const result = await window.electronAPI.editor.saveProject(workspaceFolder, state);
      if (result?.success) {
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
      }
    } catch (err) {
      console.warn('[VideoEditor] Save failed:', err);
    } finally {
      setIsSaving(false);
    }
  }, [
    workspaceFolder,
    spec,
    playgroundStore,
    videoAssets,
    hasPlayer,
    isPlaying,
    currentTimeState,
    timelineZoom,
    activeTab,
    inPoint,
    outPoint,
    aspectRatio,
    outputAudioGain,
    lastSavedDigest,
  ]);

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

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

  /** Debounced autosave: project library list only (timeline/spec require explicit Save). */
  useEffect(() => {
    if (!workspaceFolder || !hasUnsavedAssetChanges) return;
    const t = window.setTimeout(() => {
      void handleSaveAssetsOnlyRef.current();
    }, 2000);
    return () => clearTimeout(t);
  }, [workspaceFolder, hasUnsavedAssetChanges, currentAssetsDigest]);

  const handleSelectClip = useCallback((clipId: string | null, shiftKey?: boolean) => {
    setSelectedAudioClipId(null);
    if (!clipId) {
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
      return;
    }
    const clip = spec.clips.find((c) => c.id === clipId);
    if (clip) setSelectedTrackId(clip.trackId);
    setSelectedTextClipId(null);
    const fr = playerRef.current?.getCurrentFrame() ?? 0;
    setCurrentTimeState(fr / FPS);
    setSelectedClipId(clipId);
    if (shiftKey) {
      setSelectedClipIds((prev) => {
        const next = new Set(prev);
        if (next.has(clipId)) next.delete(clipId);
        else next.add(clipId);
        return next;
      });
    } else {
      setSelectedClipIds(new Set([clipId]));
    }
  }, [spec.clips]);

  const handleSelectTrack = useCallback(
    (trackId: string | null) => {
      if (trackId) {
        const isVideo = getVideoTracks(spec).some((tr) => tr.id === trackId);
        const isAudio = getAudioTracks(spec).some((tr) => tr.id === trackId);
        const isText = getTextTracks(spec).some((tr) => tr.id === trackId);
        if (isVideo) setSelectedAudioClipId(null);
        if (isAudio) {
          setSelectedClipId(null);
          setSelectedClipIds(new Set());
          setSelectedTextClipId(null);
        }
        if (isText) {
          setSelectedAudioClipId(null);
          setSelectedClipId(null);
          setSelectedClipIds(new Set());
        }
      }
      setSelectedTrackId(trackId);
    },
    [spec]
  );

  const handleClearSelection = useCallback(() => {
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
    setSelectedTextClipId(null);
    setSelectedAudioClipId(null);
    setInPoint(null);
    setOutPoint(null);
    playerRef.current?.seekTo(Math.round(currentTime * FPS));
  }, [currentTime]);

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

  const handleDeleteSelected = useCallback(() => {
    if (selectedTextClipId) {
      const tc = (spec.textClips ?? []).find((t) => t.id === selectedTextClipId);
      if (tc && isTrackLocked(spec, tc.trackId)) return;
      commit((prev) => ({
        ...prev,
        textClips: (prev.textClips ?? []).filter((tc) => tc.id !== selectedTextClipId),
      }));
      setSelectedTextClipId(null);
      return;
    }
    if (selectedAudioClipId) {
      const ac = (spec.audioClips ?? []).find((a) => a.id === selectedAudioClipId);
      if (ac && isTrackLocked(spec, ac.trackId)) return;
      commit((prev) => ({
        ...prev,
        audioClips: (prev.audioClips ?? []).filter((a) => a.id !== selectedAudioClipId),
      }));
      setSelectedAudioClipId(null);
      return;
    }
    const ids: Set<string> =
      selectedClipIds.size > 0
        ? selectedClipIds
        : selectedClipId
          ? new Set<string>([selectedClipId])
          : new Set<string>();
    if (ids.size === 0) return;
    const hasLocked = spec.clips.some((c) => ids.has(c.id) && isTrackLocked(spec, c.trackId));
    if (hasLocked) return;
    commit((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => !ids.has(c.id)),
      audioClips: unlinkAudioFromDeletedClips(prev.audioClips, ids),
    }));
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
  }, [selectedClipIds, selectedClipId, selectedTextClipId, selectedAudioClipId, spec]);

  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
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
  const shuttleIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const handleRippleDelete = useCallback(() => {
    if (selectedAudioClipId) {
      const ac = (spec.audioClips ?? []).find((a) => a.id === selectedAudioClipId);
      if (ac && isTrackLocked(spec, ac.trackId)) return;
      commit((prev) => ({
        ...prev,
        audioClips: (prev.audioClips ?? []).filter((a) => a.id !== selectedAudioClipId),
      }));
      setSelectedAudioClipId(null);
      return;
    }
    const ids: Set<string> =
      selectedClipIds.size > 0
        ? selectedClipIds
        : selectedClipId
          ? new Set<string>([selectedClipId])
          : new Set<string>();
    if (ids.size === 0) return;
    const hasLocked = spec.clips.some((c) => ids.has(c.id) && isTrackLocked(spec, c.trackId));
    if (hasLocked) return;
    const toRemove = spec.clips.filter((c) => ids.has(c.id));
    if (toRemove.length === 0) return;
    const removalStart = Math.min(...toRemove.map((c) => c.timelineStart));
    const removalEnd = Math.max(...toRemove.map((c) => c.timelineStart + (c.end - c.start)));
    const totalRemovedDuration = removalEnd - removalStart;
    commit((prev) => {
      const prevAudio = prev.audioClips ?? [];
      const audioAfterRemove = unlinkAudioFromDeletedClips(prevAudio, ids) ?? [];

      const newClips = prev.clips
        .filter((c) => !ids.has(c.id))
        .map((c) => {
          if (c.timelineStart >= removalEnd) {
            return { ...c, timelineStart: c.timelineStart - totalRemovedDuration };
          }
          return c;
        });
      const newTextClips = (prev.textClips ?? [])
        .filter((tc) => !(tc.start >= removalStart && tc.end <= removalEnd))
        .map((tc) => {
          if (tc.start >= removalEnd) {
            return { ...tc, start: tc.start - totalRemovedDuration, end: tc.end - totalRemovedDuration };
          }
          if (tc.start < removalStart && tc.end > removalEnd) {
            return { ...tc, end: tc.end - totalRemovedDuration };
          }
          if (tc.start < removalEnd && tc.end > removalEnd) {
            return { ...tc, start: tc.start, end: tc.end - totalRemovedDuration };
          }
          return tc;
        });
      const newAudioClips = audioAfterRemove
        .filter((a) => !(a.start >= removalStart && a.end <= removalEnd))
        .map((a) => {
          if (a.start >= removalEnd) {
            return { ...a, start: a.start - totalRemovedDuration, end: a.end - totalRemovedDuration };
          }
          if (a.start < removalStart && a.end > removalEnd) {
            return { ...a, end: a.end - totalRemovedDuration };
          }
          if (a.start < removalEnd && a.end > removalEnd) {
            return { ...a, start: a.start, end: a.end - totalRemovedDuration };
          }
          return a;
        });
      return { ...prev, clips: newClips, textClips: newTextClips, audioClips: newAudioClips };
    });
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
  }, [selectedClipIds, selectedClipId, selectedAudioClipId, spec]);

  const totalDuration = useMemo(() => {
    let maxEnd = 0;
    for (const clip of spec.clips) {
      const clipEnd = clip.timelineStart + (clip.end - clip.start);
      maxEnd = Math.max(maxEnd, clipEnd);
    }
    const audioClips = spec.audioClips ?? [];
    for (const a of audioClips) {
      maxEnd = Math.max(maxEnd, a.end);
    }
    const textClips = spec.textClips ?? [];
    for (const tc of textClips) {
      maxEnd = Math.max(maxEnd, tc.end);
    }
    return Math.max(maxEnd, 0.001);
  }, [spec.clips, spec.audioClips, spec.textClips]);

  const playgroundTotalDuration = useMemo(() => {
    let maxEnd = 0;
    for (const clip of playgroundSpec.clips) {
      const clipEnd = clip.timelineStart + (clip.end - clip.start);
      maxEnd = Math.max(maxEnd, clipEnd);
    }
    const audioClips = playgroundSpec.audioClips ?? [];
    for (const a of audioClips) {
      maxEnd = Math.max(maxEnd, a.end);
    }
    const textClips = playgroundSpec.textClips ?? [];
    for (const tc of textClips) {
      maxEnd = Math.max(maxEnd, tc.end);
    }
    return Math.max(maxEnd, 0.001);
  }, [playgroundSpec.clips, playgroundSpec.audioClips, playgroundSpec.textClips]);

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

  const handleSeek = useCallback(
    (time: number) => {
      const t = Math.max(0, Math.min(time, activeTimelineDuration));
      const frame = Math.round(t * FPS);
      if (previewTimeline === 'playground') {
        setPlaygroundCurrentTime(t);
      } else {
        setCurrentTimeState(t);
      }
      playbackTimeRef.current = t;
      setLivePlaybackForHooks(t);
      playerRef.current?.seekTo(frame);
    },
    [activeTimelineDuration, previewTimeline]
  );

  const handleSeekMainTimeline = useCallback(
    (time: number) => {
      setPreviewTimeline('main');
      const t = Math.max(0, Math.min(time, totalDuration));
      const frame = Math.round(t * FPS);
      setCurrentTimeState(t);
      playbackTimeRef.current = t;
      setLivePlaybackForHooks(t);
      playerRef.current?.seekTo(frame);
    },
    [totalDuration]
  );

  const handleSeekPlaygroundTimeline = useCallback(
    (time: number) => {
      setPreviewTimeline('playground');
      const t = Math.max(0, Math.min(time, playgroundTotalDuration));
      const frame = Math.round(t * FPS);
      setPlaygroundCurrentTime(t);
      playbackTimeRef.current = t;
      setLivePlaybackForHooks(t);
      playerRef.current?.seekTo(frame);
    },
    [playgroundTotalDuration]
  );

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

  /** Razor / split at the real playhead time. While playing, use the player ref (frame-accurate). When paused, use timeline state — ref is still 0 after load until seek/sync. */
  const getSplitTime = useCallback(() => {
    const raw =
      hasPlayer && isPlaying
        ? playbackTimeRef.current
        : previewTimeline === 'playground'
          ? playgroundCurrentTime
          : currentTimeState;
    return Math.max(0, Math.min(raw, activeTimelineDuration));
  }, [
    hasPlayer,
    isPlaying,
    previewTimeline,
    playgroundCurrentTime,
    currentTimeState,
    activeTimelineDuration,
  ]);

  const cutPoints = useMemo(() => {
    const s = previewTimeline === 'playground' ? playgroundSpec : spec;
    const dur = previewTimeline === 'playground' ? playgroundTotalDuration : totalDuration;
    const points = new Set<number>([0, dur]);
    for (const c of s.clips) {
      const ts = c.timelineStart ?? 0;
      points.add(ts);
      points.add(ts + (c.end - c.start));
    }
    for (const a of s.audioClips ?? []) {
      points.add(a.start);
      points.add(a.end);
    }
    for (const cap of s.captions) {
      points.add(cap.start);
      points.add(cap.end);
    }
    for (const o of s.overlays) {
      points.add(o.start);
      points.add(o.end);
    }
    for (const tc of s.textClips ?? []) {
      points.add(tc.start);
      points.add(tc.end);
    }
    return [...points].sort((a, b) => a - b);
  }, [
    previewTimeline,
    playgroundSpec,
    spec,
    playgroundTotalDuration,
    totalDuration,
  ]);

  const handlePrevCut = useCallback(() => {
    const t = currentTime;
    const prev = cutPoints.filter((p) => p < t - 0.001).pop();
    if (prev != null) handleSeek(prev);
  }, [cutPoints, currentTime, handleSeek]);

  const handleNextCut = useCallback(() => {
    const t = currentTime;
    const next = cutPoints.find((p) => p > t + 0.001);
    if (next != null) handleSeek(next);
  }, [cutPoints, currentTime, handleSeek]);

  const handlePlayPause = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (isPlaying) {
      p.pause();
      syncScrubTimeFromPlayer();
      setIsPlaying(false);
    } else {
      const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
      if (
        previewTimeline === 'main' &&
        hasRange &&
        (currentTime < inPoint || currentTime >= outPoint)
      ) {
        p.seekTo(Math.round(inPoint * FPS));
      }
      p.play();
      setIsPlaying(true);
    }
  }, [isPlaying, inPoint, outPoint, currentTime, syncScrubTimeFromPlayer, previewTimeline]);

  const handlePrevFrame = useCallback(() => {
    const frame = Math.max(0, Math.round(currentTime * FPS) - 1);
    playerRef.current?.seekTo(frame);
  }, [currentTime]);

  const handleNextFrame = useCallback(() => {
    const frame = Math.min(
      Math.round(activeTimelineDuration * FPS),
      Math.round(currentTime * FPS) + 1
    );
    playerRef.current?.seekTo(frame);
  }, [currentTime, activeTimelineDuration]);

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

  const getClipUnderPlayhead = useCallback(() => {
    const t = getSplitTime();
    for (let i = 0; i < spec.clips.length; i++) {
      const clip = spec.clips[i];
      const dur = clip.end - clip.start;
      const timelineEnd = clip.timelineStart + dur;
      if (t >= clip.timelineStart && t < timelineEnd) {
        return { clip, clipIdx: i, timelineStart: clip.timelineStart };
      }
    }
    return null;
  }, [spec.clips, getSplitTime]);

  const getClipUnderPlayheadOnTrack = useCallback(
    (trackId: string) => {
      const t = getSplitTime();
      for (let i = 0; i < spec.clips.length; i++) {
        const clip = spec.clips[i];
        if (clip.trackId !== trackId) continue;
        const dur = clip.end - clip.start;
        const timelineEnd = clip.timelineStart + dur;
        if (t >= clip.timelineStart && t < timelineEnd) {
          return { clip, clipIdx: i, timelineStart: clip.timelineStart };
        }
      }
      return null;
    },
    [spec.clips, getSplitTime]
  );

  const handleSplitClip = useCallback((clipId?: string) => {
    const id = clipId ?? selectedClipId;
    if (!id) return;
    const clip = spec.clips.find((c) => c.id === id);
    if (!clip) return;
    if (isTrackLocked(spec, clip.trackId)) return;
    const clipIdx = spec.clips.findIndex((c) => c.id === id);
    const timelineStart = clip.timelineStart;
    const timelineEnd = timelineStart + (clip.end - clip.start);
    const t = getSplitTime();
    if (t <= timelineStart || t >= timelineEnd) return;
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
    const pair = splitClipAtTimeline(clip, timelineStart, t);
    if (!pair) return;
    const [first, second] = pair;
    commit((prev) => {
      const newClips = [
        ...prev.clips.slice(0, clipIdx),
        first,
        second,
        ...prev.clips.slice(clipIdx + 1),
      ];
      const linkedAudio = (prev.audioClips ?? []).find((a) => a.linkedClipId === id);
      if (!linkedAudio || isImageClip(clip)) {
        return { ...prev, clips: newClips };
      }
      const audioTracks = getAudioTracks(prev);
      const trackId = linkedAudio.trackId ?? audioTracks[0]?.id ?? 'track_audio_0';
      const firstDur = first.end - first.start;
      const secondDur = second.end - second.start;
      const newAudioClips = (prev.audioClips ?? []).filter((a) => a.linkedClipId !== id);
      newAudioClips.push(
        { ...linkedAudio, id: `audio_${first.id}`, trackId, start: first.timelineStart, end: first.timelineStart + firstDur, trimBefore: first.start, trimAfter: first.end, linkedClipId: first.id },
        { ...linkedAudio, id: `audio_${second.id}`, trackId, start: second.timelineStart, end: second.timelineStart + secondDur, trimBefore: second.start, trimAfter: second.end, linkedClipId: second.id }
      );
      return { ...prev, clips: newClips, audioClips: newAudioClips };
    });
  }, [spec, selectedClipId, getSplitTime]);

  const handleSplitAtPlayhead = useCallback(
    (allTracks = false) => {
      const t = getSplitTime();
      if (allTracks) {
        const clipSplits: { clip: Clip; clipIdx: number; timelineStart: number }[] = [];
        for (let i = 0; i < spec.clips.length; i++) {
          const clip = spec.clips[i];
          const dur = clip.end - clip.start;
          const timelineEnd = clip.timelineStart + dur;
          if (t > clip.timelineStart && t < timelineEnd && !isTrackLocked(spec, clip.trackId)) {
            clipSplits.push({ clip, clipIdx: i, timelineStart: clip.timelineStart });
          }
        }
        const captionSplits = spec.captions
          .map((cap, i) => ({ cap, i }))
          .filter(({ cap }) => t > cap.start && t < cap.end);
        const overlaySplits = spec.overlays
          .map((o, i) => ({ o, i }))
          .filter(({ o }) => t > o.start && t < o.end);
        const textClipSplits = (spec.textClips ?? [])
          .map((tc, i) => ({ tc, i }))
          .filter(({ tc }) => t > tc.start && t < tc.end && !isTrackLocked(spec, tc.trackId));
        if (clipSplits.length === 0 && captionSplits.length === 0 && overlaySplits.length === 0 && textClipSplits.length === 0)
          return;
        setSelectedClipId(null);
        setSelectedClipIds(new Set());
        clipSplits.sort((a, b) => b.clipIdx - a.clipIdx);
        captionSplits.sort((a, b) => b.i - a.i);
        overlaySplits.sort((a, b) => b.i - a.i);
        textClipSplits.sort((a, b) => b.i - a.i);
        commit((prev) => {
          const next = {
            ...prev,
            clips: [...prev.clips],
            captions: [...prev.captions],
            overlays: [...prev.overlays],
            textClips: [...(prev.textClips ?? [])],
            audioClips: [...(prev.audioClips ?? [])],
          };
          for (const { clip, clipIdx, timelineStart } of clipSplits) {
            const pair = splitClipAtTimeline(clip, timelineStart, t);
            if (!pair) continue;
            next.clips.splice(clipIdx, 1, pair[0], pair[1]);
            const linkedAudio = next.audioClips!.find((a) => a.linkedClipId === clip.id);
            if (linkedAudio && !isImageClip(clip)) {
              const [first, second] = pair;
              next.audioClips = next.audioClips!.filter((a) => a.linkedClipId !== clip.id);
              const trackId = linkedAudio.trackId ?? getAudioTracks(prev)[0]?.id ?? 'track_audio_0';
              const firstDur = first.end - first.start;
              const secondDur = second.end - second.start;
              next.audioClips.push(
                { ...linkedAudio, id: `audio_${first.id}`, trackId, start: first.timelineStart, end: first.timelineStart + firstDur, trimBefore: first.start, trimAfter: first.end, linkedClipId: first.id },
                { ...linkedAudio, id: `audio_${second.id}`, trackId, start: second.timelineStart, end: second.timelineStart + secondDur, trimBefore: second.start, trimAfter: second.end, linkedClipId: second.id }
              );
            }
          }
          for (const { cap, i } of captionSplits) {
            const first = { id: generateId(), text: cap.text, start: cap.start, end: t };
            const second = { id: generateId(), text: cap.text, start: t, end: cap.end };
            next.captions.splice(i, 1, first, second);
          }
          for (const { o, i } of overlaySplits) {
            const first = { id: generateId(), type: o.type, text: o.text, start: o.start, end: t };
            const second = { id: generateId(), type: o.type, text: o.text, start: t, end: o.end };
            next.overlays.splice(i, 1, first, second);
          }
          for (const { tc, i } of textClipSplits) {
            const first = { ...tc, id: generateId(), start: tc.start, end: t };
            const second = { ...tc, id: generateId(), start: t, end: tc.end };
            if (tc.mode === 'word_timed' && tc.words?.length) {
              const splitWords = tc.words.filter((w) => w.end <= t);
              const secondWords = tc.words.filter((w) => w.start >= t);
              first.words = splitWords.map((w) => ({ ...w, start: w.start, end: Math.min(w.end, t) }));
              second.words = secondWords.map((w) => ({ ...w, start: Math.max(w.start, t), end: w.end }));
            }
            next.textClips!.splice(i, 1, first, second);
          }
          return next;
        });
      } else {
        const videoTracks = getVideoTracks(spec);
        const audioTracks = getAudioTracks(spec);
        const selIsVideoTrack =
          selectedTrackId != null && videoTracks.some((tr) => tr.id === selectedTrackId);
        const selIsAudioTrack =
          selectedTrackId != null && audioTracks.some((tr) => tr.id === selectedTrackId);

        const commitSplitVideoClip = (found: {
          clip: Clip;
          clipIdx: number;
          timelineStart: number;
        }) => {
          if (isTrackLocked(spec, found.clip.trackId)) return;
          const { clip, clipIdx, timelineStart } = found;
          const pair = splitClipAtTimeline(clip, timelineStart, t);
          if (!pair) return;
          const [first, second] = pair;
          setSelectedClipId(null);
          setSelectedClipIds(new Set());
          commit((prev) => {
            const newClips = [...prev.clips.slice(0, clipIdx), first, second, ...prev.clips.slice(clipIdx + 1)];
            const linkedAudio = (prev.audioClips ?? []).find((a) => a.linkedClipId === clip.id);
            if (!linkedAudio || isImageClip(clip)) {
              return { ...prev, clips: newClips };
            }
            const at = getAudioTracks(prev);
            const trackId = linkedAudio.trackId ?? at[0]?.id ?? 'track_audio_0';
            const firstDur = first.end - first.start;
            const secondDur = second.end - second.start;
            const newAudioClips = (prev.audioClips ?? []).filter((a) => a.linkedClipId !== clip.id);
            newAudioClips.push(
              { ...linkedAudio, id: `audio_${first.id}`, trackId, start: first.timelineStart, end: first.timelineStart + firstDur, trimBefore: first.start, trimAfter: first.end, linkedClipId: first.id },
              { ...linkedAudio, id: `audio_${second.id}`, trackId, start: second.timelineStart, end: second.timelineStart + secondDur, trimBefore: second.start, trimAfter: second.end, linkedClipId: second.id }
            );
            return { ...prev, clips: newClips, audioClips: newAudioClips };
          });
        };

        const trySplitAudioAtPlayhead = (selectedAudio: AudioClip): boolean => {
          if (!selectedAudio || isTrackLocked(spec, selectedAudio.trackId)) return false;
          if (selectedAudio.linkedClipId) {
            const linkedClip = spec.clips.find((c) => c.id === selectedAudio.linkedClipId);
            if (linkedClip && !isTrackLocked(spec, linkedClip.trackId)) {
              const dur = linkedClip.end - linkedClip.start;
              const vEnd = linkedClip.timelineStart + dur;
              if (t > linkedClip.timelineStart && t < vEnd) {
                handleSplitClip(selectedAudio.linkedClipId);
                return true;
              }
            }
          }
          if (t > selectedAudio.start && t < selectedAudio.end) {
            const pair = splitAudioClipAtTimeline(selectedAudio, t);
            if (!pair) return false;
            const [first, second] = pair;
            commit((prev) => ({
              ...prev,
              audioClips: (prev.audioClips ?? []).flatMap((a) =>
                a.id === selectedAudio.id ? [first, second] : [a]
              ),
            }));
            setSelectedAudioClipId(second.id);
            return true;
          }
          return false;
        };

        if (selIsVideoTrack && selectedTrackId) {
          const found = getClipUnderPlayheadOnTrack(selectedTrackId);
          if (found) {
            commitSplitVideoClip(found);
          }
          return;
        }

        if (selIsAudioTrack && selectedTrackId) {
          const onTrack = (spec.audioClips ?? []).find(
            (a) =>
              a.trackId === selectedTrackId &&
              t > a.start &&
              t < a.end &&
              !isTrackLocked(spec, a.trackId)
          );
          if (onTrack && trySplitAudioAtPlayhead(onTrack)) {
            return;
          }
          return;
        }

        if (selectedAudioClipId) {
          const selectedAudio = (spec.audioClips ?? []).find((a) => a.id === selectedAudioClipId);
          if (selectedAudio && trySplitAudioAtPlayhead(selectedAudio)) {
            return;
          }
        }

        if (selectedClipId) {
          const clip = spec.clips.find((c) => c.id === selectedClipId);
          if (clip && !isTrackLocked(spec, clip.trackId)) {
            const dur = clip.end - clip.start;
            const timelineEnd = clip.timelineStart + dur;
            if (t > clip.timelineStart && t < timelineEnd) {
              const clipIdx = spec.clips.findIndex((c) => c.id === selectedClipId);
              if (clipIdx >= 0) {
                commitSplitVideoClip({ clip, clipIdx, timelineStart: clip.timelineStart });
                return;
              }
            }
          }
        }

        const found = getClipUnderPlayhead();
        if (!found) return;
        commitSplitVideoClip(found);
      }
    },
    [
      spec,
      getSplitTime,
      getClipUnderPlayhead,
      getClipUnderPlayheadOnTrack,
      selectedAudioClipId,
      selectedTrackId,
      selectedClipId,
      handleSplitClip,
    ]
  );

  const handleSplitAtTime = useCallback(
    (time: number) => {
      for (let i = 0; i < spec.clips.length; i++) {
        const clip = spec.clips[i];
        const dur = clip.end - clip.start;
        const timelineEnd = clip.timelineStart + dur;
        if (time > clip.timelineStart && time < timelineEnd) {
          const pair = splitClipAtTimeline(clip, clip.timelineStart, time);
          if (!pair) return;
          const [first, second] = pair;
          commit((prev) => {
            const newClips = [...prev.clips.slice(0, i), first, second, ...prev.clips.slice(i + 1)];
            const linkedAudio = (prev.audioClips ?? []).find((a) => a.linkedClipId === clip.id);
            if (!linkedAudio || isImageClip(clip)) {
              return { ...prev, clips: newClips };
            }
            const audioTracks = getAudioTracks(prev);
            const trackId = linkedAudio.trackId ?? audioTracks[0]?.id ?? 'track_audio_0';
            const firstDur = first.end - first.start;
            const secondDur = second.end - second.start;
            const newAudioClips = (prev.audioClips ?? []).filter((a) => a.linkedClipId !== clip.id);
            newAudioClips.push(
              { ...linkedAudio, id: `audio_${first.id}`, trackId, start: first.timelineStart, end: first.timelineStart + firstDur, trimBefore: first.start, trimAfter: first.end, linkedClipId: first.id },
              { ...linkedAudio, id: `audio_${second.id}`, trackId, start: second.timelineStart, end: second.timelineStart + secondDur, trimBefore: second.start, trimAfter: second.end, linkedClipId: second.id }
            );
            return { ...prev, clips: newClips, audioClips: newAudioClips };
          });
          setSelectedClipId(second.id);
          return;
        }
      }
    },
    [spec.clips]
  );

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
  }, []);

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
    []
  );

  const handleSelectTextClip = useCallback((textClipId: string | null) => {
    setSelectedAudioClipId(null);
    if (textClipId) {
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
      const tc = (spec.textClips ?? []).find((x) => x.id === textClipId);
      if (tc) setSelectedTrackId(tc.trackId);
    }
    setSelectedTextClipId(textClipId);
  }, [spec.textClips]);

  const handleSelectAudioClip = useCallback((audioClipId: string | null) => {
    if (!audioClipId) {
      setSelectedAudioClipId(null);
      return;
    }
    const ac = (spec.audioClips ?? []).find((a) => a.id === audioClipId);
    if (ac) setSelectedTrackId(ac.trackId);
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
    setSelectedTextClipId(null);
    setSelectedAudioClipId(audioClipId);
  }, [spec.audioClips]);

  const handleUnlinkAudioForVideoClip = useCallback((videoClipId: string) => {
    commit((prev) => unlinkAudioForVideoClip(prev, videoClipId));
  }, []);

  const handleTextClipChangeById = useCallback((id: string, updates: Partial<TextClip>) => {
    commit((prev) => ({
      ...prev,
      textClips: (prev.textClips ?? []).map((tc) =>
        tc.id === id ? applyTextClipUpdates(tc, updates) : tc
      ),
    }));
    playerRef.current?.seekTo(Math.round(currentTimeRef.current * FPS));
  }, []);

  const handleProjectFontImported = useCallback(
    (entry: ProjectFontEntry) => {
      commit((prev) => {
        const projectFonts = [...(prev.projectFonts ?? []), entry];
        const textClips = selectedTextClipId
          ? (prev.textClips ?? []).map((tc) =>
              tc.id === selectedTextClipId ? { ...tc, fontFamilyId: entry.id } : tc
            )
          : (prev.textClips ?? []);
        return { ...prev, projectFonts, textClips };
      });
      playerRef.current?.seekTo(Math.round(currentTimeRef.current * FPS));
    },
    [commit, selectedTextClipId]
  );

  const handleClipChangeById = useCallback(
    (id: string, updates: Partial<Clip>) => {
      commit((prev) => {
        const nextClips = prev.clips.map((c) => (c.id === id ? { ...c, ...updates } : c));
        const updated = nextClips.find((c) => c.id === id);
        if (!updated) return { ...prev, clips: nextClips };
        let audioClips = prev.audioClips ?? [];
        const linked = audioClips.find((a) => a.linkedClipId === id);
        if (linked && (updates.start !== undefined || updates.end !== undefined)) {
          const dur = getClipTimelineDurationSec(updated);
          audioClips = audioClips.map((a) =>
            a.linkedClipId === id
              ? {
                  ...a,
                  trimBefore: updated.start,
                  trimAfter: updated.end,
                  end: a.start + dur,
                }
              : a
          );
        }
        return { ...prev, clips: nextClips, audioClips };
      });
    },
    [commit]
  );

  const handleAudioClipChangeById = useCallback((id: string, updates: Partial<AudioClip>) => {
    commit((prev) => ({
      ...prev,
      audioClips: (prev.audioClips ?? []).map((a) => (a.id === id ? { ...a, ...updates } : a)),
    }));
  }, []);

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
    []
  );

  const handleTextClipChange = useCallback(
    (updates: Partial<TextClip>) => {
      if (!selectedTextClipId) return;
      commit((prev) => ({
        ...prev,
        textClips: (prev.textClips ?? []).map((tc) =>
          tc.id === selectedTextClipId ? applyTextClipUpdates(tc, updates) : tc
        ),
      }));
      playerRef.current?.seekTo(Math.round(currentTimeRef.current * FPS));
    },
    [selectedTextClipId]
  );

  const addCaptionAtPlayhead = useCallback(() => {
    const id = generateId();
    const start = currentTime;
    const end = currentTime + 5;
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
          {
            id,
            trackId,
            mode: 'block',
            text: 'New caption',
            start,
            end,
            previewX: 50,
            previewY: 92,
            previewScale: 1,
          },
        ],
      };
    });
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
    setSelectedAudioClipId(null);
    setSelectedTextClipId(id);
    const tc = store.getSpec().textClips?.find((t) => t.id === id);
    if (tc) setSelectedTrackId(tc.trackId);
  }, [currentTime, store]);

  const addTextClipAtPlayhead = useCallback(() => {
    const id = generateId();
    const start = currentTime;
    const end = currentTime + 5;
    commit((prev) => {
      const textTracks = getTextTracks(prev);
      const trackId = textTracks[0]?.id ?? 'track_text_0';
      return {
        ...prev,
        textClips: [
          ...(prev.textClips ?? []),
          {
            id,
            trackId,
            mode: 'block',
            text: 'New text',
            start,
            end,
            previewX: 50,
            previewY: 50,
            previewScale: 1,
          },
        ],
      };
    });
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
    setSelectedAudioClipId(null);
    setSelectedTextClipId(id);
    const tc = store.getSpec().textClips?.find((t) => t.id === id);
    if (tc) setSelectedTrackId(tc.trackId);
  }, [currentTime, store]);

  const handleAddTextTemplate = useCallback(
    ({ config, durationSec, defaultText }: TextTemplateInsertPayload) => {
      const id = generateId();
      const start = currentTime;
      const dur = durationSec ?? 5;
      const end = start + dur;
      commit((prev) => {
        const textTracks = getTextTracks(prev);
        const trackId = textTracks[0]?.id ?? 'track_text_0';
        return {
          ...prev,
          textClips: [
            ...(prev.textClips ?? []),
            {
              id,
              trackId,
              mode: 'block' as const,
              text: defaultText ?? 'Your text here',
              start,
              end,
              previewX: 50,
              previewY: 50,
              previewScale: 1,
              ...config,
            },
          ],
        };
      });
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
      setSelectedAudioClipId(null);
      setSelectedTextClipId(id);
      const tc = store.getSpec().textClips?.find((t) => t.id === id);
      if (tc) setSelectedTrackId(tc.trackId);
    },
    [currentTime, store]
  );

  const handleAddTrack = useCallback((type: TrackType) => {
    const tracks = spec.tracks?.length ? spec.tracks : createDefaultTracks();
    const specLike = { ...spec, tracks };
    let newTrack: Track;
    if (type === 'audio') {
      const audioTracks = getAudioTracks(specLike);
      const maxOrder = Math.max(-1, ...audioTracks.map((t) => t.order));
      newTrack = {
        id: `track_audio_${Date.now()}`,
        type: 'audio',
        name: `Audio ${audioTracks.length + 1}`,
        order: maxOrder + 1,
      };
    } else if (type === 'text') {
      const textTracks = getTextTracks(specLike);
      const maxOrder = Math.max(-1, ...textTracks.map((t) => t.order));
      newTrack = {
        id: `track_text_${Date.now()}`,
        type: 'text',
        name: `Text ${textTracks.length + 1}`,
        order: maxOrder + 1,
      };
    } else {
      const videoTracks = getVideoTracks(specLike);
      const maxOrder = Math.max(-1, ...videoTracks.map((t) => t.order));
      newTrack = {
        id: `track_video_${Date.now()}`,
        type: 'video',
        name: `Video ${videoTracks.length + 1}`,
        order: maxOrder + 1,
      };
    }
    commit((prev) => ({
      ...prev,
      tracks: [...(prev.tracks ?? createDefaultTracks()), newTrack],
    }));
    setSelectedTrackId(newTrack.id);
  }, [spec]);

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
      setSelectedClipId((cid) => (cid && next.clips.some((c) => c.id === cid) ? cid : null));
      setSelectedClipIds((prevIds) => {
        const n = new Set<string>();
        for (const id of prevIds) {
          if (next.clips.some((c) => c.id === id)) n.add(id);
        }
        return n;
      });
      setSelectedAudioClipId((aid) =>
        aid && (next.audioClips ?? []).some((a) => a.id === aid) ? aid : null
      );
      setSelectedTextClipId((tid) =>
        tid && (next.textClips ?? []).some((tc) => tc.id === tid) ? tid : null
      );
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

        const timelineOffset = (clip.timelineStart ?? 0) - clipStart;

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
          start: s.start + timelineOffset,
          end: s.end > s.start ? s.end + timelineOffset : s.start + timelineOffset + 2,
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

  const handleDeleteClip = useCallback((clipId: string) => {
    commit((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.id !== clipId),
      audioClips: unlinkAudioFromDeletedClips(prev.audioClips, new Set([clipId])),
    }));
    if (selectedClipId === clipId) {
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
    }
  }, [selectedClipId]);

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
        const videoTracks = getVideoTracks(prev);
        const trackId = videoTracks[0]?.id ?? 'track_video_0';
        let timelineStart = 0;
        const newClips: Clip[] = segments.map((seg) => {
          const clip: Clip = {
            id: generateId(),
            trackId,
            videoPath,
            start: seg.start,
            end: seg.end,
            timelineStart,
          };
          timelineStart += seg.end - seg.start;
          return clip;
        });
        return {
          ...prev,
          clips: newClips,
        };
      });
    },
    [workspaceFolder]
  );

  // Precompute splittable intervals from spec — only re-runs when spec/selection changes, not on every time tick.
  const splittableIntervals = useMemo(() => {
    const videoTracks = getVideoTracks(spec);
    const audioTracks = getAudioTracks(spec);
    const intervals: Array<{ start: number; end: number }> = [];

    if (selectedTrackId && videoTracks.some((tr) => tr.id === selectedTrackId)) {
      for (const clip of spec.clips) {
        if (clip.trackId !== selectedTrackId || isTrackLocked(spec, clip.trackId)) continue;
        intervals.push({ start: clip.timelineStart, end: clip.timelineStart + (clip.end - clip.start) });
      }
      return { intervals, exclusive: true };
    }
    if (selectedTrackId && audioTracks.some((tr) => tr.id === selectedTrackId)) {
      for (const a of spec.audioClips ?? []) {
        if (a.trackId !== selectedTrackId || isTrackLocked(spec, a.trackId)) continue;
        intervals.push({ start: a.start, end: a.end });
      }
      return { intervals, exclusive: true };
    }
    if (selectedAudioClipId) {
      const selectedAudio = (spec.audioClips ?? []).find((a) => a.id === selectedAudioClipId);
      if (selectedAudio && !isTrackLocked(spec, selectedAudio.trackId)) {
        intervals.push({ start: selectedAudio.start, end: selectedAudio.end });
      }
    }
    for (const clip of spec.clips) {
      intervals.push({ start: clip.timelineStart, end: clip.timelineStart + (clip.end - clip.start) });
    }
    return { intervals, exclusive: false };
  }, [spec, selectedAudioClipId, selectedTrackId]);

  const canSplitAtPlayhead = useMemo(() => {
    if (previewTimeline === 'playground') return false;
    const t = currentTime;
    const { intervals, exclusive } = splittableIntervals;
    if (exclusive && intervals.length === 0) return false;
    return intervals.some((iv) => t > iv.start && t < iv.end);
  }, [splittableIntervals, currentTime, previewTimeline]);

  const canSplitClip = useCallback(
    (clipId: string) => {
      const clip = spec.clips.find((c) => c.id === clipId);
      if (!clip) return false;
      const timelineStart = clip.timelineStart;
      const timelineEnd = timelineStart + (clip.end - clip.start);
      return currentTime > timelineStart && currentTime < timelineEnd;
    },
    [spec.clips, currentTime]
  );

  const handleDuplicateClip = useCallback((clipId?: string) => {
    const id = clipId ?? selectedClipId;
    if (!id) return;
    const clip = spec.clips.find((c) => c.id === id);
    if (!clip) return;
    if (isTrackLocked(spec, clip.trackId)) return;
    const clipIdx = spec.clips.findIndex((c) => c.id === id);
    const clipDuration = clip.end - clip.start;
    const newClipId = generateId();
    const duplicate: Clip = {
      ...clip,
      id: newClipId,
      timelineStart: clip.timelineStart + clipDuration,
    };
    commit((prev) => {
      const newClips = [
        ...prev.clips.slice(0, clipIdx + 1),
        duplicate,
        ...prev.clips.slice(clipIdx + 1),
      ];
      const linkedAudio = (prev.audioClips ?? []).find((a) => a.linkedClipId === id);
      if (!linkedAudio || isImageClip(clip)) {
        return { ...prev, clips: newClips };
      }
      const { audioTrackId, tracks } = getOrCreateAudioTrackForVideoTrack(prev, clip.trackId);
      const linkedDuplicate = {
        ...linkedAudio,
        id: `audio_${newClipId}`,
        trackId: audioTrackId,
        start: duplicate.timelineStart,
        end: duplicate.timelineStart + clipDuration,
        trimBefore: clip.start,
        trimAfter: clip.end,
        linkedClipId: newClipId,
      };
      return {
        ...prev,
        tracks,
        clips: newClips,
        audioClips: [...(prev.audioClips ?? []), linkedDuplicate],
      };
    });
    setSelectedClipId(duplicate.id);
  }, [spec, selectedClipId]);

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

  const handleSplitAtPlayheadTransport = useCallback(() => handleSplitAtPlayhead(false), [handleSplitAtPlayhead]);
  const handleDuplicateSelectedClip = useCallback(() => handleDuplicateClip(), [handleDuplicateClip]);

  const handleFitTimeline = useCallback(() => {
    const el = timelineScrollRef.current;
    if (!el || totalDuration <= 0) return;
    const visibleWidth = el.clientWidth;
    if (visibleWidth <= 0) return;
    const targetPps = visibleWidth / totalDuration;
    const targetZoom = targetPps / 80;
    setTimelineZoom(Math.max(TIMELINE_ZOOM_MIN, Math.min(TIMELINE_ZOOM_MAX, targetZoom)));
  }, [totalDuration]);

  const handleNudgeSelectedClip = useCallback(
    (deltaSec: number) => {
      if (selectedAudioClipId) {
        const selectedAudio = (spec.audioClips ?? []).find((a) => a.id === selectedAudioClipId);
        if (!selectedAudio || isTrackLocked(spec, selectedAudio.trackId)) return;
        commit((prev) => ({
          ...prev,
          audioClips: (prev.audioClips ?? []).map((a) =>
            a.id === selectedAudioClipId
              ? {
                  ...a,
                  start: Math.max(0, a.start + deltaSec),
                  end: Math.max(0.01, a.end + deltaSec),
                }
              : a
          ),
        }));
        return;
      }
      const id = selectedClipId;
      if (!id) return;
      const clip = spec.clips.find((c) => c.id === id);
      if (!clip || isTrackLocked(spec, clip.trackId)) return;
      commit((prev) => ({
        ...prev,
        clips: prev.clips.map((c) =>
          c.id === id ? { ...c, timelineStart: Math.max(0, c.timelineStart + deltaSec) } : c
        ),
      }));
    },
    [selectedClipId, selectedAudioClipId, spec, commit]
  );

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
        const removedVideoIds = new Set(
          spec.clips.filter((c) => mediaPathsEqual(c.videoPath, assetPath)).map((c) => c.id)
        );
        const removedAudioIds = new Set(
          (spec.audioClips ?? []).filter((a) => mediaPathsEqual(a.audioPath, assetPath)).map((a) => a.id)
        );
        commit((prev) => ({
          ...prev,
          clips: prev.clips.filter((c) => !mediaPathsEqual(c.videoPath, assetPath)),
          audioClips: (prev.audioClips ?? []).filter((a) => !mediaPathsEqual(a.audioPath, assetPath)),
        }));
        if (selectedClipId && removedVideoIds.has(selectedClipId)) {
          setSelectedClipId(null);
        }
        setSelectedClipIds((prev) => {
          const next = new Set([...prev].filter((id) => !removedVideoIds.has(id)));
          return next.size === prev.size ? prev : next;
        });
        if (selectedAudioClipId && removedAudioIds.has(selectedAudioClipId)) {
          setSelectedAudioClipId(null);
        }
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
      spec.clips,
      spec.audioClips,
      commit,
      handleLoadFromWorkspace,
      projectLibraryAssetPathsSet,
      selectedClipId,
      selectedAudioClipId,
    ]
  );

  const handleAddClip = useCallback(
    async (
      path: string,
      start?: number,
      end?: number,
      trackId?: string,
      timelineStartOverride?: number,
      options?: { addImportedToTimeline?: boolean; timelineTarget?: 'main' | 'playground' }
    ) => {
      if (!path || typeof path !== 'string') return;
      const usePlayground = options?.timelineTarget === 'playground';
      const activeCommit = usePlayground ? playgroundCommit : commit;
      const readSpec = () => (usePlayground ? playgroundStore.getSpec() : spec);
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
            if (activityBannerTimeoutRef.current) {
              clearTimeout(activityBannerTimeoutRef.current);
              activityBannerTimeoutRef.current = null;
            }
            setActivityBanner({
              text: res.error ?? 'Could not import file into project',
              kind: 'info',
            });
            activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 6000);
            return;
          }
          if (res.imported?.length) {
            mediaPath = res.imported[0]!.path;
            refreshedLibraryFromDb = true;
          }
        } catch (e) {
          if (activityBannerTimeoutRef.current) {
            clearTimeout(activityBannerTimeoutRef.current);
            activityBannerTimeoutRef.current = null;
          }
          setActivityBanner({
            text: e instanceof Error ? e.message : String(e),
            kind: 'info',
          });
          activityBannerTimeoutRef.current = setTimeout(() => setActivityBanner(null), 6000);
          return;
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
        if (activityBannerTimeoutRef.current) {
          clearTimeout(activityBannerTimeoutRef.current);
          activityBannerTimeoutRef.current = null;
        }
        const shortLabel = baseName.length > 52 ? `${baseName.slice(0, 49)}…` : baseName;
        setActivityBanner({
          text: `Added to project library — ${shortLabel}. Drag it to the timeline when you're ready.`,
          kind: 'success',
        });
        activityBannerTimeoutRef.current = setTimeout(() => {
          setActivityBanner(null);
          activityBannerTimeoutRef.current = null;
        }, 6000);
        return;
      }

      if (!canTimeline) {
        if (activityBannerTimeoutRef.current) {
          clearTimeout(activityBannerTimeoutRef.current);
          activityBannerTimeoutRef.current = null;
        }
        const shortErr = baseName.length > 52 ? `${baseName.slice(0, 49)}…` : baseName;
        setActivityBanner({
          text: `This file type can't be added to the timeline — ${shortErr}`,
          kind: 'info',
        });
        activityBannerTimeoutRef.current = setTimeout(() => {
          setActivityBanner(null);
          activityBannerTimeoutRef.current = null;
        }, 5000);
        return;
      }

      // Treat video files dropped onto an audio track as audio-only (no orphaned video clip)
      const droppedOnAudioTrack = trackId
        ? (readSpec().tracks ?? []).some((t) => t.id === trackId && t.type === 'audio')
        : false;

      if (isAudio || (isVideo && droppedOnAudioTrack)) {
        const shortLabel = baseName.length > 52 ? `${baseName.slice(0, 49)}…` : baseName;
        let duration = 10;
        try {
          const d = await window.electronAPI?.getVideoDuration?.(mediaPath);
          if (d != null && d > 0) duration = d;
        } catch {
          /* use default */
        }
        const audioTracks = getAudioTracks(readSpec());
        const droppedTrack = trackId ? readSpec().tracks?.find((t) => t.id === trackId) : undefined;
        const audioTrackId =
          droppedTrack?.type === 'audio' && trackId
            ? trackId
            : audioTracks[0]?.id ?? 'track_audio_0';
        const timelineStart =
          timelineStartOverride != null
            ? Math.max(0, timelineStartOverride)
            : currentTimeRef.current;
        const end = timelineStart + duration;
        if (activityBannerTimeoutRef.current) {
          clearTimeout(activityBannerTimeoutRef.current);
          activityBannerTimeoutRef.current = null;
        }
        setActivityBanner({
          text: `Audio added to timeline — ${shortLabel}`,
          kind: 'success',
        });
        activityBannerTimeoutRef.current = setTimeout(() => {
          setActivityBanner(null);
          activityBannerTimeoutRef.current = null;
        }, 6500);
        activeCommit((prev) => ({
          ...prev,
          audioClips: [
            ...(prev.audioClips ?? []),
            {
              id: generateId(),
              trackId: audioTrackId,
              audioPath: mediaPath,
              start: timelineStart,
              end,
              volume: 1,
            },
          ],
        }));
        return;
      }

      const videoTracks = getVideoTracks(readSpec());
      const firstVideoTrackId = videoTracks[0]?.id ?? 'track_video_0';
      /** Video/image clips must use a video track. Drop/selection can point at an audio row — remap. */
      const targetTrackId = (() => {
        const s = readSpec();
        if (trackId) {
          const dropped = s.tracks?.find((t) => t.id === trackId);
          if (dropped?.type === 'video') return trackId;
        }
        if (activeSelectedTrackId) {
          const sel = s.tracks?.find((t) => t.id === activeSelectedTrackId);
          if (sel?.type === 'video') return activeSelectedTrackId;
        }
        return firstVideoTrackId;
      })();
      const trackClips = getClipsForTrack(readSpec(), targetTrackId);
      const timelineStart =
        timelineStartOverride != null
          ? Math.max(0, timelineStartOverride)
          : trackClips.length > 0
            ? Math.max(
                ...trackClips.map((c) => c.timelineStart + (c.end - c.start))
              )
            : 0;
      const clipId = generateId();
      const shortLabel =
        baseName.length > 52 ? `${baseName.slice(0, 49)}…` : baseName;
      if (activityBannerTimeoutRef.current) {
        clearTimeout(activityBannerTimeoutRef.current);
        activityBannerTimeoutRef.current = null;
      }
      setActivityBanner({
        text: `${isImage ? 'Image' : 'Clip'} added to timeline — ${shortLabel}`,
        kind: 'success',
      });
      activityBannerTimeoutRef.current = setTimeout(() => {
        setActivityBanner(null);
        activityBannerTimeoutRef.current = null;
      }, 6500);

      const clipStart = start ?? 0;
      const clipEnd =
        end ??
        (isImage ? DEFAULT_STATIC_TIMELINE_DURATION_SEC : DEFAULT_CLIP_DURATION);
      const clipDuration = clipEnd - clipStart;

      activeCommit((prev) => {
        const newClip = {
          id: clipId,
          trackId: targetTrackId,
          videoPath: mediaPath,
          mediaType: (isImage ? 'image' : 'video') as 'image' | 'video',
          start: clipStart,
          end: clipEnd,
          timelineStart,
        };
        const { audioTrackId, tracks } = getOrCreateAudioTrackForVideoTrack(prev, targetTrackId);

        if (isImage) {
          return { ...prev, clips: [...prev.clips, newClip] };
        }

        // Video + embedded audio: same source file on the paired audio track (unlink via timeline context menu).
        const linkedAudioClip = {
          id: `audio_${clipId}`,
          trackId: audioTrackId,
          audioPath: mediaPath,
          start: timelineStart,
          end: timelineStart + clipDuration,
          trimBefore: clipStart,
          trimAfter: clipEnd,
          volume: 1,
          linkedClipId: clipId,
        };

        return {
          ...prev,
          tracks,
          clips: [...prev.clips, newClip],
          audioClips: [...(prev.audioClips ?? []), linkedAudioClip],
        };
      });
      if (isImage) return;
      try {
        const duration = await getVideoDuration(mediaPath);
        const clipStart = start ?? 0;
        const clipEnd = end ?? duration;
        const finalEnd = Math.min(clipEnd, duration);
        const clipDuration = finalEnd - clipStart;

        activeCommit((prev) => {
          const idx = prev.clips.findIndex((c) => c.id === clipId);
          if (idx < 0) return prev;
          const clip = prev.clips[idx];
          const updatedClips = [...prev.clips];
          updatedClips[idx] = {
            ...clip,
            start: clipStart,
            end: finalEnd,
          };

          const linkedAudioId = `audio_${clipId}`;
          const audioIdx = (prev.audioClips ?? []).findIndex((a) => a.id === linkedAudioId);
          if (audioIdx >= 0) {
            const audioClips = [...(prev.audioClips ?? [])];
            const timelineStart = clip.timelineStart;
            audioClips[audioIdx] = {
              ...audioClips[audioIdx],
              end: timelineStart + clipDuration,
              trimBefore: clipStart,
              trimAfter: finalEnd,
            };
            return { ...prev, clips: updatedClips, audioClips };
          }
          return { ...prev, clips: updatedClips };
        });
      } catch (err) {
        console.warn('[VideoEditor] getVideoDuration failed, clip added with default duration:', err);
      }
    }, [spec, selectedTrackId, workspaceFolder, workspaceId, handleLoadFromWorkspace, commit, playgroundCommit, playgroundStore]
  );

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
  }, [spec, currentTime, workspaceFolder, selectedClipId, selectedTrackId, selectedClipIds]);

  // Apply edits from OpenCode tools (agent:apply_edit); optional requestId → sync + metrics ack to main
  useEffect(() => {
    const unsub = window.electronAPI?.agent?.onApplyEdit?.(
      (data: { requestId?: string; type: string; params: unknown }) => {
        const { type, params, requestId } = data;
        const p = params as Record<string, unknown>;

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
            case 'add_clip':
              handleAddClip(
                p.path as string,
                p.start as number | undefined,
                p.end as number | undefined,
                p.trackId as string | undefined,
                p.timelineStart as number | undefined,
                { addImportedToTimeline: true }
              );
              break;
            case 'split_at_time':
              handleSplitAtTime(p.time as number);
              break;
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
                const end = (p.end as number) ?? start + 10;
                const audioTracks = getAudioTracks(specRef.current);
                const trackId = (p.trackId as string) ?? audioTracks[0]?.id ?? 'track_audio_0';
                commit((prev) => ({
                  ...prev,
                  audioClips: [
                    ...(prev.audioClips ?? []),
                    {
                      id: generateId(),
                      trackId,
                      audioPath: p.path as string,
                      start,
                      end,
                      volume: 1,
                    },
                  ],
                }));
              }
              break;
            case 'delete_clip':
              handleDeleteClip(p.clipId as string);
              break;
            case 'delete_text_clip':
              if (typeof p.textClipId === 'string') {
                commit((prev) => ({
                  ...prev,
                  textClips: (prev.textClips ?? []).filter((tc) => tc.id !== p.textClipId),
                }));
                setSelectedTextClipId(null);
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
                playerRef.current?.seekTo(Math.round(currentTimeRef.current * FPS));
              }
              break;
            case 'seek_to':
              handleSeek(p.time as number);
              break;
            case 'set_in_point':
              handleSetInPointAt(p.time as number);
              break;
            case 'set_out_point':
              handleSetOutPointAt(p.time as number);
              break;
            case 'trim_clip': {
              const clipId = p.clipId as string;
              const start = p.start as number;
              const end = p.end as number;
              commit((prev) => ({
                ...prev,
                clips: prev.clips.map((c) => (c.id === clipId ? { ...c, start, end } : c)),
              }));
              break;
            }
            case 'move_clip': {
              const clipId = p.clipId as string;
              const timelineStart = p.timelineStart as number;
              commit((prev) => ({
                ...prev,
                clips: prev.clips.map((c) => (c.id === clipId ? { ...c, timelineStart } : c)),
              }));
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
              commit((prev) => ({
                ...prev,
                clips: prev.clips.map((c) => (c.id === clipId ? { ...c, speed } : c)),
              }));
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
                  return next;
                }),
              }));
              break;
            }
            case 'update_clip': {
              const clipId = p.clipId as string;
              const updates = p.updates as Partial<Clip>;
              const cur = store.getSpec().clips.find((c) => c.id === clipId);
              if (!cur) throw new Error('clip not found');
              commit((prev) => ({
                ...prev,
                clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...updates } : c)),
              }));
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
              const trackType = p.type as 'video' | 'audio' | 'text';
              const customName = typeof p.name === 'string' ? p.name : undefined;
              const baseTracks = specRef.current.tracks?.length
                ? specRef.current.tracks
                : createDefaultTracks();
              const specLike = { ...specRef.current, tracks: baseTracks };
              let newTrack: Track;
              if (trackType === 'video') {
                const videoTracks = getVideoTracks(specLike);
                const maxOrder = Math.max(-1, ...videoTracks.map((t) => t.order));
                newTrack = {
                  id: `track_video_${Date.now()}`,
                  type: 'video',
                  name: customName ?? `Video ${videoTracks.length + 1}`,
                  order: maxOrder + 1,
                };
              } else if (trackType === 'audio') {
                const audioTracks = getAudioTracks(specLike);
                const maxOrder = Math.max(-1, ...audioTracks.map((t) => t.order));
                newTrack = {
                  id: `track_audio_${Date.now()}`,
                  type: 'audio',
                  name: customName ?? `Audio ${audioTracks.length + 1}`,
                  order: maxOrder + 1,
                };
              } else {
                const textTracks = getTextTracks(specLike);
                const maxOrder = Math.max(-1, ...textTracks.map((t) => t.order));
                newTrack = {
                  id: `track_text_${Date.now()}`,
                  type: 'text',
                  name: customName ?? `Text ${textTracks.length + 1}`,
                  order: maxOrder + 1,
                };
              }
              commit((prev) => ({
                ...prev,
                tracks: [...(prev.tracks ?? createDefaultTracks()), newTrack],
              }));
              setSelectedTrackId(newTrack.id);
              agentEditExtras = { trackId: newTrack.id };
              break;
            }
            case 'delete_track': {
              const trackId = p.trackId as string;
              const r = deleteTrackFromSpec(store.getSpec(), trackId);
              if (!r.ok) throw new Error(r.reason);
              const next = r.spec;
              commit(next);
              setSelectedTrackId((id) => (id === trackId ? null : id));
              setSelectedClipId((cid) => (cid && next.clips.some((c) => c.id === cid) ? cid : null));
              setSelectedClipIds((prevIds) => {
                const n = new Set<string>();
                for (const id of prevIds) {
                  if (next.clips.some((c) => c.id === id)) n.add(id);
                }
                return n;
              });
              setSelectedAudioClipId((aid) =>
                aid && (next.audioClips ?? []).some((a) => a.id === aid) ? aid : null
              );
              setSelectedTextClipId((tid) =>
                tid && (next.textClips ?? []).some((tc) => tc.id === tid) ? tid : null
              );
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
    handleSplitAtTime,
    handleAddCaption,
    handleAddOverlay,
    handleAddTextClip,
    handleDeleteClip,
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
      if (payload.kind === 'timeline-xml') {
        setShowExportPreview(false);
        const api = window.electronAPI?.editor?.exportFCPXML;
        if (!api) return;
        try {
          const result = await api(spec, {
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
        const outputPath = await window.electronAPI.editor.selectOutputPath();
        if (!outputPath) {
          setProgress({ status: 'idle', progress: 0 });
          return;
        }
        const exportSpec =
          inPoint != null && outPoint != null && inPoint < outPoint
            ? trimSpecToRange(spec, inPoint, outPoint)
            : spec;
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
    [spec, inPoint, outPoint, workspaceFolder, outputAudioGain]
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
    let cancelled = false;
    let innerCleanup: (() => void) | void;
    const rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      const p = playerRef.current;
      if (!p) return;
      const onPlay = () => setIsPlaying(true);
      const onPause = () => {
        syncScrubTimeFromPlayer();
        setIsPlaying(false);
      };
      p.addEventListener('play', onPlay);
      p.addEventListener('pause', onPause);
      innerCleanup = () => {
        p.removeEventListener('play', onPlay);
        p.removeEventListener('pause', onPause);
      };
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (typeof innerCleanup === 'function') innerCleanup();
    };
  }, [hasPlayer, syncScrubTimeFromPlayer]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      if ((e.key === '?' || (e.key === '/' && e.shiftKey)) && !(e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setShowShortcutsHelp((v) => !v);
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        handlePlayPause();
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        handleSeek(0);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        handleSeek(activeTimelineDurationRef.current);
        return;
      }
      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        if (!shuttleIntervalRef.current) {
          shuttleIntervalRef.current = setInterval(() => {
            const t = currentTimeRef.current;
            handleSeek(Math.max(0, t - 0.5));
          }, 50);
        }
        return;
      }
      if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        if (shuttleIntervalRef.current) {
          clearInterval(shuttleIntervalRef.current);
          shuttleIntervalRef.current = null;
        }
        if (isPlaying) handlePlayPause();
        return;
      }
      if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        if (!shuttleIntervalRef.current) {
          shuttleIntervalRef.current = setInterval(() => {
            const t = currentTimeRef.current;
            handleSeek(Math.min(activeTimelineDurationRef.current, t + 0.5));
          }, 50);
        }
        return;
      }
      if (e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        if (e.shiftKey) handleClearInOut();
        else handleSetInPoint();
        return;
      }
      if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        if (e.shiftKey) handleClearInOut();
        else handleSetOutPoint();
        return;
      }
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        handleSplitAtPlayhead(Boolean(e.altKey));
        return;
      }
      if ((e.key === 'c' || e.key === 'C') && !(e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSplitAtPlayhead(Boolean(e.altKey));
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        handleSplitAtPlayhead(false);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClearSelection();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.altKey) {
          handleNudgeSelectedClip(-1 / FPS);
          return;
        }
        handlePrevFrame();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.altKey) {
          handleNudgeSelectedClip(1 / FPS);
          return;
        }
        handleNextFrame();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevCut();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNextCut();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRippleDelete();
        } else {
          handleDeleteSelected();
        }
        return;
      }
      if (e.metaKey || e.ctrlKey) {
        if (e.key === 'z') {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        } else if (e.key === 'y') {
          e.preventDefault();
          handleRedo();
        } else if (e.key === 'd') {
          e.preventDefault();
          handleDuplicateClip();
          return;
        } else if (e.key === 'c') {
          e.preventDefault();
          if (!selectedClipId) return;
          const clip = spec.clips.find((c) => c.id === selectedClipId);
          if (!clip || isTrackLocked(spec, clip.trackId)) return;
          const linkedAudio = (spec.audioClips ?? []).find((a) => a.linkedClipId === clip.id) ?? null;
          setCopiedClip({ clip: { ...clip }, linkedAudio: linkedAudio ? { ...linkedAudio } : null });
          return;
        } else if (e.key === 'v') {
          e.preventDefault();
          if (!copiedClip || isTrackLocked(spec, copiedClip.clip.trackId)) return;
          const newClipId = generateId();
          const base = copiedClip.clip;
          const duration = base.end - base.start;
          const pastedClip: Clip = {
            ...base,
            id: newClipId,
            timelineStart: currentTimeRef.current,
          };
          commit((prev) => {
            let nextAudio = prev.audioClips ?? [];
            if (copiedClip.linkedAudio) {
              const linked = copiedClip.linkedAudio;
              const newLinkedAudio: AudioClip = {
                ...linked,
                id: `audio_${newClipId}`,
                linkedClipId: newClipId,
                start: currentTimeRef.current,
                end: currentTimeRef.current + duration,
                trimBefore: pastedClip.start,
                trimAfter: pastedClip.end,
              };
              nextAudio = [...nextAudio, newLinkedAudio];
            }
            return { ...prev, clips: [...prev.clips, pastedClip], audioClips: nextAudio };
          });
          setSelectedClipId(newClipId);
          setSelectedClipIds(new Set([newClipId]));
          return;
        } else if (e.key === 'e') {
          e.preventDefault();
          handleExportClick();
          return;
        } else if (e.key === '0') {
          e.preventDefault();
          handleFitTimeline();
          return;
        } else if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          setTimelineZoom((z) => Math.min(TIMELINE_ZOOM_MAX, z + 0.25));
          return;
        } else if (e.key === '-') {
          e.preventDefault();
          setTimelineZoom((z) => Math.max(TIMELINE_ZOOM_MIN, z - 0.25));
          return;
        } else if (e.key === ',') {
          e.preventDefault();
          setShowSpecPanel((s) => !s);
          return;
        } else if (e.key === 's') {
          e.preventDefault();
          if (!hasUnsavedChanges) return;
          void handleSave();
          return;
        }
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'j' || e.key === 'J' || e.key === 'l' || e.key === 'L') {
        if (shuttleIntervalRef.current) {
          clearInterval(shuttleIntervalRef.current);
          shuttleIntervalRef.current = null;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      if (shuttleIntervalRef.current) clearInterval(shuttleIntervalRef.current);
    };
  }, [
    handleDeleteSelected,
    handleUndo,
    handleRedo,
    handlePlayPause,
    handleSeek,
    handleSplitAtPlayhead,
    handleRippleDelete,
    handleClearSelection,
    handlePrevFrame,
    handleNextFrame,
    handlePrevCut,
    handleNextCut,
    handleDuplicateClip,
    handleExportClick,
    handleFitTimeline,
    handleSetInPoint,
    handleSetOutPoint,
    handleClearInOut,
    handleSave,
    handleNudgeSelectedClip,
    isPlaying,
    selectedClipId,
    spec,
    copiedClip,
    hasUnsavedChanges,
  ]);

  renderCountRef.current += 1;

  const projectTitle = workspaceName ?? (workspaceFolder ? (workspaceFolder.split(/[/\\]/).filter(Boolean).pop() ?? 'Untitled') : 'Untitled');

  const editorTopBar = (
    <div className="editor-nav-shell">
      <div className="editor-nav-meta">
        <span className="editor-project-title">{projectTitle}</span>
      </div>
      <div className="editor-nav-controls">
        <div className="editor-mode-tabs">
          <button
            type="button"
            className={`editor-mode-tab ${activeTab === 'timeline' ? 'active' : ''}`}
            onClick={() => setActiveTab('timeline')}
          >
            Timeline
          </button>
          <button
            type="button"
            className={`editor-mode-tab ${activeTab === 'studio' ? 'active' : ''}`}
            onClick={() => setActiveTab('studio')}
          >
            Studio
          </button>
        </div>
        <div className="editor-nav-tools">
          <button
            type="button"
            className="editor-nav-icon-btn"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            disabled={!canUndo}
            onClick={handleUndo}
          >
            <IconUndo className="editor-nav-icon" />
          </button>
          <button
            type="button"
            className="editor-nav-icon-btn"
            title="Redo (Ctrl+Shift+Z)"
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
              title={isSaving ? 'Saving…' : hasUnsavedChanges ? 'Save (Ctrl+S)' : 'All changes saved'}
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
            title="Settings (Ctrl+,)"
            aria-label="Settings"
            onClick={() => setShowSettingsModal(true)}
          >
            <IconSettings className="editor-nav-icon" />
          </button>
          <button
            type="button"
            className="editor-export-btn editor-export-btn-nav"
            onClick={handleExportClick}
            title="Export (Ctrl+E)"
            disabled={
              !hasRenderableMainTimeline ||
              (progress.status !== 'idle' &&
                progress.status !== 'completed' &&
                progress.status !== 'failed' &&
                progress.status !== 'cancelled')
            }
          >
            <IconExport className="editor-export-btn-icon" />
            Export
          </button>
        </div>
      </div>
    </div>
  );

  const editorNavSlot = typeof document !== 'undefined' ? document.getElementById('editor-nav-slot') : null;

  return (
    <div className="editor-layout">
      {activityBanner && (
        <div
          className={`editor-activity-banner editor-activity-banner-${activityBanner.kind}`}
          role="status"
          aria-live="polite"
        >
          {activityBanner.text}
        </div>
      )}
      {editorNavSlot ? createPortal(editorTopBar, editorNavSlot) : <div className="editor-top-bar">{editorTopBar}</div>}
      {activeTab === 'timeline' ? (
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
                      selectedClipId={previewTimeline === 'main' ? selectedClipId : null}
                      onSelectClip={previewTimeline === 'main' ? handleSelectClip : undefined}
                      onClipChange={previewTimeline === 'main' ? handleClipChangeById : undefined}
                      playerRef={playerRef}
                      aspectRatio={aspectRatio}
                      currentTime={playbackTime}
                      onTextClipChange={
                        previewTimeline === 'main' ? handleTextClipChangeById : undefined
                      }
                      onSelectTextClip={previewTimeline === 'main' ? handleSelectTextClip : undefined}
                      selectedTextClipId={previewTimeline === 'main' ? selectedTextClipId : null}
                    />
                  </>
                }
                agentPanel={
                  <AgentChat
                    workspaceFolder={workspaceFolder}
                    spec={spec}
                    currentTime={throttledCurrentTimeForChat}
                    agentMode={agentMode}
                    onAgentModeChange={setAgentMode}
                    onWorkspaceMediaImport={handleLoadFromWorkspace}
                    streamingTodos={agentStreamingTodos}
                    setStreamingTodos={setAgentStreamingTodos}
                    streamingTodosRef={agentStreamingTodosRef}
                    onTodoTurnComplete={handleAgentTodoTurnComplete}
                    onAgentTurnStart={handleAgentTurnStart}
                    onAgentChatClear={handleAgentChatClear}
                  />
                }
                propertiesPanel={
                  <PropertiesPanel
                    spec={spec}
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
                    onSplitAtPlayhead={handleSplitAtPlayheadTransport}
                    onDuplicateClip={handleDuplicateSelectedClip}
                    canSplitAtPlayhead={canSplitAtPlayhead}
                    selectedClipId={selectedClipId}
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
                    selectedClipId={selectedClipId}
                    selectedClipIds={selectedClipIds.size > 0 ? selectedClipIds : undefined}
                    onSelectClip={handleSelectClip}
                    selectedAudioClipId={selectedAudioClipId}
                    onSelectAudioClip={handleSelectAudioClip}
                    onUnlinkAudioFromVideo={handleUnlinkAudioForVideoClip}
                    selectedTextClipId={selectedTextClipId}
                    selectedTrackId={selectedTrackId}
                    onSelectTextClip={handleSelectTextClip}
                    onSelectTrack={handleSelectTrack}
                    onAddTrack={handleAddTrack}
                    onDeleteTrack={handleDeleteTrack}
                    playbackTime={previewTimeline === 'main' ? playbackTime : currentTimeState}
                    onSeek={handleSeekMainTimeline}
                    onPlayheadDragStart={handlePlayheadDragStart}
                    onPlayheadDragEnd={handlePlayheadDragEnd}
                    onSplitClip={handleSplitClip}
                    onDuplicateClip={handleDuplicateClip}
                    canSplitClip={canSplitClip}
                    zoom={timelineZoom}
                    scrollContainerRef={timelineScrollRef}
                    onDropClip={(path, timelineStart, trackId) => {
                      handleAddClip(path, undefined, undefined, trackId, timelineStart, {
                        addImportedToTimeline: true,
                      });
                    }}
                    onWheelToZoom={(delta, mouseContentX) => {
                      setTimelineZoom((z) => {
                        const factor = delta > 0 ? TIMELINE_ZOOM_FACTOR : 1 / TIMELINE_ZOOM_FACTOR;
                        const nextZ = Math.max(TIMELINE_ZOOM_MIN, Math.min(TIMELINE_ZOOM_MAX, z * factor));
                        // Anchor scroll so the time under the cursor stays stationary
                        const scroll = timelineScrollRef.current;
                        if (scroll && nextZ !== z) {
                          const fitPPS = totalDuration > 0
                            ? (scroll.clientWidth - 8) / totalDuration
                            : 100;
                          const curPPS = Math.max(1, fitPPS) * z;
                          const nextPPS = Math.max(1, fitPPS) * nextZ;
                          const timeAtCursor = mouseContentX / curPPS;
                          const newScrollLeft = timeAtCursor * nextPPS - (mouseContentX - scroll.scrollLeft);
                          requestAnimationFrame(() => {
                            if (scroll) scroll.scrollLeft = Math.max(0, newScrollLeft);
                          });
                        }
                        return nextZ;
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
            </EditorSelectionProvider>
          </EditorPlaybackProvider>
            )}
          </PlaybackSync>
        </EditorProjectProvider>
        </PlaygroundProjectProvider>
      ) : (
        <StudioComingSoon />
      )}
      <SettingsModal
        open={showSettingsModal}
        onClose={() => { setShowSettingsModal(false); setSettingsInitialTab(undefined); }}
        workspaceFolder={workspaceFolder}
        workspaceId={workspaceId}
        workspaceName={workspaceName}
        initialTab={settingsInitialTab}
        onOpenSpec={() => {
          setShowSettingsModal(false);
          setShowSpecPanel(true);
        }}
        onAfterSave={refreshAfterSettings}
      />
      {showExportPreview && hasRenderableMainTimeline && (
        <ExportPreview
          spec={spec}
          totalDuration={totalDuration}
          inPoint={inPoint}
          outPoint={outPoint}
          aspectRatio={aspectRatio}
          outputAudioGain={outputAudioGain}
          onConfirm={handleExportConfirm}
          onCancel={handleExportCancel}
        />
      )}
      {silenceRemovalClip && (
        <SilenceRemovalDialog
          clip={silenceRemovalClip}
          onApply={(regions: SilenceRegion[], padding: number) => {
            const clip = silenceRemovalClip;
            commit((prev) => applySilenceCuts(prev, clip, regions, padding));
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
            <h3 style={{ marginTop: 0 }}>Keyboard Shortcuts</h3>
            <pre className="editor-cursor-tool-call__expand-pre" style={{ whiteSpace: 'pre-wrap' }}>
{`Space: Play/Pause
J / K / L: Shuttle backward / stop / forward
I / O: Set in / out point
Shift+I / Shift+O: Clear in/out range
S (or C): Split at playhead (single track)
Alt+S (or Alt+C): Split all tracks at playhead
Cmd/Ctrl+K: Split selected clip
Delete / Backspace: Delete selection
Shift+Delete: Ripple delete
Cmd/Ctrl+D: Duplicate selected clip
Cmd/Ctrl+C / Cmd/Ctrl+V: Copy and paste selected clip at playhead
Alt+Left / Alt+Right: Nudge selected clip/audio by 1 frame
Arrow Left / Right: Step one frame
Arrow Up / Down: Jump to previous/next cut
Cmd/Ctrl+E: Export
Cmd/Ctrl+S: Save
Cmd/Ctrl+0: Fit timeline
Cmd/Ctrl++ / Cmd/Ctrl+-: Zoom timeline
?: Toggle this shortcuts panel`}
            </pre>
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
