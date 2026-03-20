import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { PlayerRef } from '@remotion/player';
import { ClipBin, type VideoAsset } from './ClipBin';
import { AgentChat } from './AgentChat';
import { PlayerPanel } from './PlayerPanel';
import { Timeline } from './Timeline';
import { StoryboardView } from './StoryboardView';
import { SpecPanel } from './SpecPanel';
import { RenderPanel } from './RenderPanel';
import { ExportPreview } from './ExportPreview';
import { PerformanceOverlay, shouldShowPerformanceOverlay } from './PerformanceOverlay';
import {
  IconUndo,
  IconRedo,
  IconLayers,
  IconHeart,
  IconHome,
  IconSettings,
  IconPlay,
  IconPause,
  IconStepBack,
  IconStepForward,
  IconScissors,
  IconCopy,
  IconZoomIn,
  IconZoomOut,
  IconMaximize2,
  IconExport,
  IconClose,
} from './EditorIcons';
import { CaptionOverlayInspector } from './CaptionOverlayInspector';
import {
  normalizeSpec,
  createDefaultTracks,
  getVideoTracks,
  getAudioTracks,
  getClipsForTrack,
} from './spec-utils';
import type {
  EditSpec,
  RenderProgress,
  Caption,
  Overlay,
  Clip,
  AspectRatioId,
} from './types';
import { ASPECT_RATIO_PRESETS } from './types';
import { isImageClip, isImageMediaPath } from './media-utils';

const AGENT_UNDO_STACK_MAX = 40;

const FPS = 30;
const DEFAULT_CLIP_DURATION = 10;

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

  for (const clip of spec.clips) {
    const clipDuration = clip.end - clip.start;
    const clipTimelineEnd = clip.timelineStart + clipDuration;

    if (clipTimelineEnd <= inPoint || clip.timelineStart >= outPoint) continue;

    const overlapStart = Math.max(0, inPoint - clip.timelineStart);
    const overlapEnd = Math.min(clipDuration, outPoint - clip.timelineStart);
    const overlapDuration = overlapEnd - overlapStart;
    if (overlapDuration <= 0) continue;

    const newTimelineStart = Math.max(0, clip.timelineStart - inPoint);

    newClips.push({
      ...clip,
      id: generateId(),
      start: clip.start + overlapStart,
      end: clip.start + overlapEnd,
      timelineStart: newTimelineStart,
    });
  }

  const newCaptions = spec.captions
    .filter((c) => c.end > inPoint && c.start < outPoint)
    .map((c) => ({
      ...c,
      id: generateId(),
      start: Math.max(0, c.start - inPoint),
      end: Math.min(rangeDuration, c.end - inPoint),
    }));

  const newOverlays = spec.overlays
    .filter((o) => o.end > inPoint && o.start < outPoint)
    .map((o) => ({
      ...o,
      id: generateId(),
      start: Math.max(0, o.start - inPoint),
      end: Math.min(rangeDuration, o.end - inPoint),
    }));

  const newAudioClips = (spec.audioClips ?? [])
    .filter((a) => a.end > inPoint && a.start < outPoint)
    .map((a) => ({
      ...a,
      id: generateId(),
      start: Math.max(0, a.start - inPoint),
      end: Math.min(rangeDuration, a.end - inPoint),
    }));

  return {
    ...spec,
    tracks: spec.tracks ?? createDefaultTracks(),
    clips: newClips,
    captions: newCaptions,
    overlays: newOverlays,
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
}

const initialSpec: EditSpec = {
  tracks: createDefaultTracks(),
  clips: [],
  captions: [],
  overlays: [],
  defaultTransition: { type: 'crossfade', durationSeconds: 0.5 },
};

const MAX_HISTORY = 50;

const SAVED_STATE_VERSION = 1;

interface SavedProjectState {
  version: number;
  savedAt: string;
  spec: EditSpec;
  videoAssets: VideoAsset[];
  currentTime?: number;
  timelineZoom?: number;
  activeTab?: 'timeline' | 'storyboard';
  inPoint?: number | null;
  outPoint?: number | null;
  aspectRatio?: AspectRatioId;
}

export const VideoEditor: React.FC<VideoEditorProps> = ({ videoAssets: initialVideoAssets, assetTags = {}, workspaceFolder = null, workspaceName = null }) => {
  const [videoAssets, setVideoAssets] = useState<VideoAsset[]>(initialVideoAssets);
  const [isLoadingAssets, setIsLoadingAssets] = useState(false);
  const [spec, setSpecState] = useState<EditSpec>(initialSpec);
  const historyRef = useRef<EditSpec[]>([initialSpec]);
  const historyIndexRef = useRef(0);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);

  const commitSpec = useCallback((updater: EditSpec | ((prev: EditSpec) => EditSpec)) => {
    setSpecState((prev) => {
      const raw = typeof updater === 'function' ? updater(prev) : updater;
      const next = normalizeSpec(raw);
      const hist = historyRef.current;
      const idx = historyIndexRef.current;
      const newHist = [...hist.slice(0, idx + 1), next].slice(-MAX_HISTORY);
      historyRef.current = newHist;
      historyIndexRef.current = newHist.length - 1;
      return next;
    });
  }, []);

  const setSpecDirect = useCallback((s: EditSpec) => setSpecState(s), []);

  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const updateHistoryButtons = useCallback(() => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
  }, []);

  const setSpec = commitSpec;

  React.useEffect(() => {
    updateHistoryButtons();
  }, [spec, updateHistoryButtons]);

  // Load saved project on mount
  React.useEffect(() => {
    if (!workspaceFolder || !window.electronAPI?.editor?.loadProject) return;
    window.electronAPI.editor.loadProject(workspaceFolder).then((data: unknown) => {
      if (!data || typeof data !== 'object') return;
      const saved = data as Partial<SavedProjectState>;
      if (saved.spec && typeof saved.spec === 'object') {
        const loadedSpec = normalizeSpec(saved.spec as EditSpec);
        setSpecState(loadedSpec);
        historyRef.current = [loadedSpec];
        historyIndexRef.current = 0;
      }
      if (Array.isArray(saved.videoAssets)) {
        setVideoAssets(saved.videoAssets);
      }
      if (typeof saved.currentTime === 'number' && saved.currentTime >= 0) {
        setCurrentTimeState(saved.currentTime);
      }
      if (typeof saved.timelineZoom === 'number' && saved.timelineZoom >= 0.1) {
        setTimelineZoom(saved.timelineZoom);
      }
      if (saved.activeTab === 'timeline' || saved.activeTab === 'storyboard') {
        setActiveTab(saved.activeTab);
      }
      if (saved.inPoint != null) setInPoint(saved.inPoint);
      if (saved.outPoint != null) setOutPoint(saved.outPoint);
      if (saved.aspectRatio && ['16:9', '9:16', '1:1'].includes(saved.aspectRatio)) {
        setAspectRatio(saved.aspectRatio as AspectRatioId);
      }
    });
  }, [workspaceFolder]);

  const handleUndo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current--;
    setSpecDirect(historyRef.current[historyIndexRef.current]);
  }, []);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current++;
    setSpecDirect(historyRef.current[historyIndexRef.current]);
  }, []);

  const [progress, setProgress] = useState<RenderProgress>({
    status: 'idle',
    progress: 0,
  });
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  const [selectedCaptionId, setSelectedCaptionId] = useState<string | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [currentTimeState, setCurrentTimeState] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const TIMELINE_ZOOM_MIN = 0.1;
  const TIMELINE_ZOOM_MAX = 8;
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [showSpecPanel, setShowSpecPanel] = useState(false);
  const [showExportPreview, setShowExportPreview] = useState(false);
  const [isEditingTimecode, setIsEditingTimecode] = useState(false);
  const [timecodeInput, setTimecodeInput] = useState('');
  const [activeTab, setActiveTab] = useState<'timeline' | 'storyboard'>('timeline');
  const [inPoint, setInPoint] = useState<number | null>(null);
  const [outPoint, setOutPoint] = useState<number | null>(null);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('16:9');
  const [activityBanner, setActivityBanner] = useState<{ text: string; kind: 'info' | 'success' } | null>(null);
  const activityBannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerRef = useRef<PlayerRef>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  const hasPlayer = spec.clips.length > 0 && !selectedClipId;
  const renderCountRef = useRef(0);
  const showPerfOverlay = shouldShowPerformanceOverlay();

  useEffect(() => {
    return () => {
      if (activityBannerTimeoutRef.current) {
        clearTimeout(activityBannerTimeoutRef.current);
        activityBannerTimeoutRef.current = null;
      }
    };
  }, []);

  const playerFrame = useSyncExternalStore(
    useCallback(
      (onStoreChange: () => void) => {
        const p = playerRef.current;
        if (!p) return () => undefined;
        let rafId: number | null = null;
        const throttledHandler = () => {
          if (rafId != null) return;
          rafId = requestAnimationFrame(() => {
            rafId = null;
            onStoreChange();
          });
        };
        const immediateHandler = () => onStoreChange();
        p.addEventListener('frameupdate', throttledHandler);
        p.addEventListener('play', immediateHandler);
        p.addEventListener('pause', immediateHandler);
        return () => {
          if (rafId != null) cancelAnimationFrame(rafId);
          p.removeEventListener('frameupdate', throttledHandler);
          p.removeEventListener('play', immediateHandler);
          p.removeEventListener('pause', immediateHandler);
        };
      },
      [hasPlayer]
    ),
    () => (hasPlayer ? (playerRef.current?.getCurrentFrame() ?? 0) : 0),
    () => 0
  );

  React.useEffect(() => {
    const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
    if (!hasPlayer || !isPlaying || !hasRange) return;
    const t = playerFrame / FPS;
    if (t >= outPoint!) {
      playerRef.current?.pause();
      setIsPlaying(false);
      playerRef.current?.seekTo(Math.round(outPoint * FPS));
    }
  }, [hasPlayer, isPlaying, inPoint, outPoint, playerFrame]);

  const currentTime =
    spec.clips.length > 0 && !selectedClipId
      ? playerFrame / FPS
      : currentTimeState;

  const handleSave = useCallback(async () => {
    if (!workspaceFolder || !window.electronAPI?.editor?.saveProject) return;
    setIsSaving(true);
    try {
      const state: SavedProjectState = {
        version: SAVED_STATE_VERSION,
        savedAt: new Date().toISOString(),
        spec,
        videoAssets,
        currentTime,
        timelineZoom,
        activeTab,
        inPoint,
        outPoint,
        aspectRatio,
      };
      const result = await window.electronAPI.editor.saveProject(workspaceFolder, state);
      if (result?.success) {
        setLastSavedAt(new Date());
      }
    } catch (err) {
      console.warn('[VideoEditor] Save failed:', err);
    } finally {
      setIsSaving(false);
    }
  }, [workspaceFolder, spec, videoAssets, currentTime, timelineZoom, activeTab, inPoint, outPoint, aspectRatio]);

  const setCurrentTime = useCallback((t: number | ((prev: number) => number)) => {
    setCurrentTimeState(t);
  }, []);

  const handleSelectClip = useCallback((clipId: string | null, shiftKey?: boolean) => {
    if (!clipId) {
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
      return;
    }
    setCurrentTimeState(playerFrame / FPS);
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
  }, [playerFrame]);

  const handleClearSelection = useCallback(() => {
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
    setSelectedCaptionId(null);
    setSelectedOverlayId(null);
    setInPoint(null);
    setOutPoint(null);
    playerRef.current?.seekTo(Math.round(currentTime * FPS));
  }, [currentTime]);

  const handleSetInPoint = useCallback(() => {
    const t = Math.max(0, Math.min(currentTime, totalDurationRef.current));
    setInPoint(t);
    if (outPoint != null && t >= outPoint) setOutPoint(null);
  }, [currentTime, outPoint]);

  const handleSetOutPoint = useCallback(() => {
    const t = Math.max(0, Math.min(currentTime, totalDurationRef.current));
    setOutPoint(t);
    if (inPoint != null && t <= inPoint) setInPoint(null);
  }, [currentTime, inPoint]);

  const handleSetInPointAt = useCallback((time: number) => {
    const t = Math.max(0, Math.min(time, totalDurationRef.current));
    setInPoint(t);
    setOutPoint((prev) => (prev != null && t >= prev ? null : prev));
  }, []);

  const handleSetOutPointAt = useCallback((time: number) => {
    const t = Math.max(0, Math.min(time, totalDurationRef.current));
    setOutPoint(t);
    setInPoint((prev) => (prev != null && t <= prev ? null : prev));
  }, []);

  const handleClearInOut = useCallback(() => {
    setInPoint(null);
    setOutPoint(null);
  }, []);

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedClipIds.size > 0 ? selectedClipIds : (selectedClipId ? new Set([selectedClipId]) : new Set());
    if (ids.size === 0) return;
    setSpec((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => !ids.has(c.id)),
    }));
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
  }, [selectedClipIds, selectedClipId]);

  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const specRef = useRef(spec);
  specRef.current = spec;
  const agentUndoStackRef = useRef<EditSpec[]>([]);
  const shuttleIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const handleRippleDelete = useCallback(() => {
    const ids = selectedClipIds.size > 0 ? selectedClipIds : (selectedClipId ? new Set([selectedClipId]) : new Set());
    if (ids.size === 0) return;
    const toRemove = spec.clips.filter((c) => ids.has(c.id));
    if (toRemove.length === 0) return;
    const removalStart = Math.min(...toRemove.map((c) => c.timelineStart));
    const removalEnd = Math.max(...toRemove.map((c) => c.timelineStart + (c.end - c.start)));
    const totalRemovedDuration = removalEnd - removalStart;
    setSpec((prev) => {
      const newClips = prev.clips
        .filter((c) => !ids.has(c.id))
        .map((c) => {
          if (c.timelineStart >= removalEnd) {
            return { ...c, timelineStart: c.timelineStart - totalRemovedDuration };
          }
          return c;
        });
      const newCaptions = prev.captions
        .filter((cap) => !(cap.start >= removalStart && cap.end <= removalEnd))
        .map((cap) => {
          if (cap.start >= removalEnd) {
            return { ...cap, start: cap.start - totalRemovedDuration, end: cap.end - totalRemovedDuration };
          }
          if (cap.start < removalStart && cap.end > removalEnd) {
            return { ...cap, end: cap.end - totalRemovedDuration };
          }
          if (cap.start < removalEnd && cap.end > removalEnd) {
            return { ...cap, start: cap.start, end: cap.end - totalRemovedDuration };
          }
          return cap;
        });
      const newOverlays = prev.overlays
        .filter((o) => !(o.start >= removalStart && o.end <= removalEnd))
        .map((o) => {
          if (o.start >= removalEnd) {
            return { ...o, start: o.start - totalRemovedDuration, end: o.end - totalRemovedDuration };
          }
          if (o.start < removalStart && o.end > removalEnd) {
            return { ...o, end: o.end - totalRemovedDuration };
          }
          if (o.start < removalEnd && o.end > removalEnd) {
            return { ...o, start: o.start, end: o.end - totalRemovedDuration };
          }
          return o;
        });
      const newAudioClips = (prev.audioClips ?? [])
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
      return { ...prev, clips: newClips, captions: newCaptions, overlays: newOverlays, audioClips: newAudioClips };
    });
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
  }, [selectedClipIds, selectedClipId, spec.clips]);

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
    return Math.max(maxEnd, 0.001);
  }, [spec.clips, spec.audioClips]);

  const totalDurationRef = useRef(totalDuration);
  totalDurationRef.current = totalDuration;

  const clipsInTimeline = useMemo(
    () => spec.clips.map((c) => c.videoPath),
    [spec.clips]
  );

  const pendingSeekRef = useRef<number | null>(null);

  const handleSeek = useCallback((time: number) => {
    if (selectedClipId) {
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
      pendingSeekRef.current = Math.max(0, Math.min(time, totalDuration));
    } else {
      const frame = Math.round(Math.max(0, Math.min(time, totalDuration)) * FPS);
      playerRef.current?.seekTo(frame);
    }
  }, [totalDuration, selectedClipId]);

  React.useEffect(() => {
    if (pendingSeekRef.current !== null && !selectedClipId && spec.clips.length > 0) {
      const time = pendingSeekRef.current;
      pendingSeekRef.current = null;
      const frame = Math.round(time * FPS);
      playerRef.current?.seekTo(frame);
    }
  }, [selectedClipId, spec.clips.length]);

  const cutPoints = useMemo(() => {
    const points = new Set<number>([0, totalDuration]);
    for (const c of spec.clips) {
      const ts = c.timelineStart ?? 0;
      points.add(ts);
      points.add(ts + (c.end - c.start));
    }
    for (const a of spec.audioClips ?? []) {
      points.add(a.start);
      points.add(a.end);
    }
    for (const cap of spec.captions) {
      points.add(cap.start);
      points.add(cap.end);
    }
    for (const o of spec.overlays) {
      points.add(o.start);
      points.add(o.end);
    }
    return [...points].sort((a, b) => a - b);
  }, [spec.clips, spec.audioClips, spec.captions, spec.overlays, totalDuration]);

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
      setIsPlaying(false);
    } else {
      const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
      if (hasRange && (currentTime < inPoint || currentTime >= outPoint)) {
        p.seekTo(Math.round(inPoint * FPS));
      }
      p.play();
      setIsPlaying(true);
    }
  }, [isPlaying, inPoint, outPoint, currentTime]);

  const handlePrevFrame = useCallback(() => {
    const frame = Math.max(0, Math.round(currentTime * FPS) - 1);
    playerRef.current?.seekTo(frame);
  }, [currentTime]);

  const handleNextFrame = useCallback(() => {
    const frame = Math.min(
      Math.round(totalDuration * FPS),
      Math.round(currentTime * FPS) + 1
    );
    playerRef.current?.seekTo(frame);
  }, [currentTime, totalDuration]);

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
    for (let i = 0; i < spec.clips.length; i++) {
      const clip = spec.clips[i];
      const dur = clip.end - clip.start;
      const timelineEnd = clip.timelineStart + dur;
      if (currentTime >= clip.timelineStart && currentTime < timelineEnd) {
        return { clip, clipIdx: i, timelineStart: clip.timelineStart };
      }
    }
    return null;
  }, [spec.clips, currentTime]);

  const handleSplitClip = useCallback((clipId?: string) => {
    const id = clipId ?? selectedClipId;
    if (!id) return;
    pendingSeekRef.current = currentTime;
    const clip = spec.clips.find((c) => c.id === id);
    if (!clip) return;
    const clipIdx = spec.clips.findIndex((c) => c.id === id);
    const timelineStart = clip.timelineStart;
    const timelineEnd = timelineStart + (clip.end - clip.start);
    if (currentTime <= timelineStart || currentTime >= timelineEnd) return;
    pendingSeekRef.current = currentTime;
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
    const pair = splitClipAtTimeline(clip, timelineStart, currentTime);
    if (!pair) return;
    const [first, second] = pair;
    setSpec((prev) => ({
      ...prev,
      clips: [
        ...prev.clips.slice(0, clipIdx),
        first,
        second,
        ...prev.clips.slice(clipIdx + 1),
      ],
    }));
  }, [spec.clips, selectedClipId, currentTime]);

  const handleSplitAtPlayhead = useCallback((allTracks = false) => {
    if (allTracks) {
      const clipSplits: { clip: Clip; clipIdx: number; timelineStart: number }[] = [];
      for (let i = 0; i < spec.clips.length; i++) {
        const clip = spec.clips[i];
        const dur = clip.end - clip.start;
        const timelineEnd = clip.timelineStart + dur;
        if (currentTime > clip.timelineStart && currentTime < timelineEnd) {
          clipSplits.push({ clip, clipIdx: i, timelineStart: clip.timelineStart });
        }
      }
      const captionSplits = spec.captions
        .map((cap, i) => ({ cap, i }))
        .filter(({ cap }) => currentTime > cap.start && currentTime < cap.end);
      const overlaySplits = spec.overlays
        .map((o, i) => ({ o, i }))
        .filter(({ o }) => currentTime > o.start && currentTime < o.end);
      if (clipSplits.length === 0 && captionSplits.length === 0 && overlaySplits.length === 0) return;
      pendingSeekRef.current = currentTime;
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
      clipSplits.sort((a, b) => b.clipIdx - a.clipIdx);
      captionSplits.sort((a, b) => b.i - a.i);
      overlaySplits.sort((a, b) => b.i - a.i);
      setSpec((prev) => {
        const next = { ...prev, clips: [...prev.clips], captions: [...prev.captions], overlays: [...prev.overlays] };
        for (const { clip, clipIdx, timelineStart } of clipSplits) {
          const pair = splitClipAtTimeline(clip, timelineStart, currentTime);
          if (!pair) continue;
          next.clips.splice(clipIdx, 1, pair[0], pair[1]);
        }
        for (const { cap, i } of captionSplits) {
          const first = { id: generateId(), text: cap.text, start: cap.start, end: currentTime };
          const second = { id: generateId(), text: cap.text, start: currentTime, end: cap.end };
          next.captions.splice(i, 1, first, second);
        }
        for (const { o, i } of overlaySplits) {
          const first = { id: generateId(), type: o.type, text: o.text, start: o.start, end: currentTime };
          const second = { id: generateId(), type: o.type, text: o.text, start: currentTime, end: o.end };
          next.overlays.splice(i, 1, first, second);
        }
        return next;
      });
    } else {
      const found = getClipUnderPlayhead();
      if (!found) return;
      pendingSeekRef.current = currentTime;
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
      const { clip, clipIdx, timelineStart } = found;
      const pair = splitClipAtTimeline(clip, timelineStart, currentTime);
      if (!pair) return;
      const [first, second] = pair;
      setSpec((prev) => ({
        ...prev,
        clips: [
          ...prev.clips.slice(0, clipIdx),
          first,
          second,
          ...prev.clips.slice(clipIdx + 1),
        ],
      }));
    }
  }, [spec.clips, currentTime, getClipUnderPlayhead]);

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
          setSpec((prev) => ({
            ...prev,
            clips: [
              ...prev.clips.slice(0, i),
              first,
              second,
              ...prev.clips.slice(i + 1),
            ],
          }));
          setSelectedClipId(second.id);
          return;
        }
      }
    },
    [spec.clips]
  );

  const handleAddCaption = useCallback((text: string, start: number, end: number) => {
    setSpec((prev) => ({
      ...prev,
      captions: [...prev.captions, { id: generateId(), text, start, end }],
    }));
  }, []);

  const handleAddOverlay = useCallback(
    (type: 'title' | 'lower-third', text: string, start: number, end: number) => {
      setSpec((prev) => ({
        ...prev,
        overlays: [...prev.overlays, { id: generateId(), type, text, start, end }],
      }));
    },
    []
  );

  const handleSelectCaption = useCallback((captionId: string | null) => {
    setSelectedCaptionId(captionId);
    setSelectedOverlayId(null);
  }, []);

  const handleSelectOverlay = useCallback((overlayId: string | null) => {
    setSelectedOverlayId(overlayId);
    setSelectedCaptionId(null);
  }, []);

  const handleCaptionOverlayChange = useCallback(
    (updates: Partial<Caption> | Partial<Overlay>) => {
      if (selectedCaptionId) {
        setSpec((prev) => ({
          ...prev,
          captions: prev.captions.map((c) =>
            c.id === selectedCaptionId ? { ...c, ...updates } : c
          ),
        }));
      } else if (selectedOverlayId) {
        setSpec((prev) => ({
          ...prev,
          overlays: prev.overlays.map((o) =>
            o.id === selectedOverlayId ? { ...o, ...updates } : o
          ),
        }));
      }
    },
    [selectedCaptionId, selectedOverlayId]
  );

  const handleAddVideoTrack = useCallback(() => {
    const tracks = spec.tracks?.length ? spec.tracks : createDefaultTracks();
    const videoTracks = getVideoTracks({ ...spec, tracks });
    const maxOrder = Math.max(-1, ...videoTracks.map((t) => t.order));
    const newTrack = {
      id: `track_video_${Date.now()}`,
      type: 'video' as const,
      name: `Video ${videoTracks.length + 1}`,
      order: maxOrder + 1,
    };
    setSpec((prev) => ({
      ...prev,
      tracks: [...(prev.tracks ?? createDefaultTracks()), newTrack],
    }));
    setSelectedTrackId(newTrack.id);
  }, [spec]);

  const handleAddAudioTrack = useCallback(() => {
    const tracks = spec.tracks?.length ? spec.tracks : createDefaultTracks();
    const audioTracks = getAudioTracks({ ...spec, tracks });
    const maxOrder = Math.max(-1, ...audioTracks.map((t) => t.order));
    const newTrack = {
      id: `track_audio_${Date.now()}`,
      type: 'audio' as const,
      name: `Audio ${audioTracks.length + 1}`,
      order: maxOrder + 1,
    };
    setSpec((prev) => ({
      ...prev,
      tracks: [...(prev.tracks ?? createDefaultTracks()), newTrack],
    }));
    setSelectedTrackId(newTrack.id);
  }, [spec]);

  const handleAddAudioClip = useCallback(
    async (targetTrackId?: string) => {
      const path = await window.electronAPI?.editor?.selectAudioFile?.();
      if (!path) return;
      let duration = 10;
      try {
        if (window.electronAPI?.getVideoDuration) {
          const d = await window.electronAPI.getVideoDuration(path);
          if (d != null && d > 0) duration = d;
        }
      } catch {
        /* use default */
      }
      const audioTracks = getAudioTracks(spec);
      const trackId =
        targetTrackId ?? selectedTrackId ?? audioTracks[0]?.id ?? 'track_audio_0';
      const start = currentTimeRef.current;
      const end = start + duration;
      setSpec((prev) => ({
        ...prev,
        audioClips: [
          ...(prev.audioClips ?? []),
          {
            id: generateId(),
            trackId,
            audioPath: path,
            start,
            end,
            volume: 1,
          },
        ],
      }));
    },
    [spec, selectedTrackId]
  );

  const handleDeleteClip = useCallback((clipId: string) => {
    setSpec((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.id !== clipId),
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
        const name = videoPath.split(/[/\\]/).pop() ?? videoPath;
        return [...prev, { path: videoPath, name, size: undefined }];
      });
      setSpec((prev) => {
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
    []
  );

  const canSplitAtPlayhead = useMemo(() => {
    let acc = 0;
    for (let i = 0; i < spec.clips.length; i++) {
      const clip = spec.clips[i];
      const dur = clip.end - clip.start;
      const timelineEnd = acc + dur;
      if (currentTime > acc && currentTime < timelineEnd) return true;
      acc = timelineEnd;
    }
    return false;
  }, [spec.clips, currentTime]);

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
    const clipIdx = spec.clips.findIndex((c) => c.id === id);
    const clipDuration = clip.end - clip.start;
    const duplicate: Clip = {
      ...clip,
      id: generateId(),
      timelineStart: clip.timelineStart + clipDuration,
    };
    setSpec((prev) => ({
      ...prev,
      clips: [
        ...prev.clips.slice(0, clipIdx + 1),
        duplicate,
        ...prev.clips.slice(clipIdx + 1),
      ],
    }));
    setSelectedClipId(duplicate.id);
  }, [spec.clips, selectedClipId]);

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
          handleSeek(Math.min(time, totalDuration));
          setIsEditingTimecode(false);
        }
      } else if (e.key === 'Escape') {
        setIsEditingTimecode(false);
        setTimecodeInput('');
      }
    },
    [timecodeInput, parseTimecode, handleSeek, totalDuration]
  );

  const handleTimecodeBlur = useCallback(() => {
    const time = parseTimecode(timecodeInput);
    if (time != null) {
      handleSeek(Math.min(time, totalDuration));
    }
    setIsEditingTimecode(false);
  }, [timecodeInput, parseTimecode, handleSeek, totalDuration]);

  const handleFitTimeline = useCallback(() => {
    const el = timelineScrollRef.current;
    if (!el || totalDuration <= 0) return;
    const visibleWidth = el.clientWidth;
    if (visibleWidth <= 0) return;
    const targetPps = visibleWidth / totalDuration;
    const targetZoom = targetPps / 80;
    setTimelineZoom(Math.max(TIMELINE_ZOOM_MIN, Math.min(TIMELINE_ZOOM_MAX, targetZoom)));
  }, [totalDuration]);

  const handleLoadFromWorkspace = useCallback(async () => {
    if (!workspaceFolder || !window.electronAPI?.readDirectoryRecursive) return;
    setIsLoadingAssets(true);
    try {
      const allFiles = await window.electronAPI.readDirectoryRecursive(workspaceFolder);
      const videos = allFiles
        .filter(
          (f) =>
            !f.isDirectory &&
            (window.electronAPI.isVideo(f.name) || window.electronAPI.isImage(f.name))
        )
        .map((f) => ({ path: f.path, name: f.name, size: f.size }));
      setVideoAssets(videos);
    } catch (err) {
      console.warn('[VideoEditor] Failed to load workspace assets:', err);
    } finally {
      setIsLoadingAssets(false);
    }
  }, [workspaceFolder]);

  const handleAddClip = useCallback(
    async (path: string, start?: number, end?: number, trackId?: string, timelineStartOverride?: number) => {
      if (!path || typeof path !== 'string') return;
      const baseName = path.split(/[/\\]/).pop() ?? path;
      const isImage =
        (typeof window.electronAPI?.isImage === 'function' && window.electronAPI.isImage(baseName)) ||
        isImageMediaPath(path);
      setVideoAssets((prev) => {
        if (prev.some((v) => v.path === path)) return prev;
        const name = baseName;
        return [...prev, { path, name, size: undefined }];
      });
      const videoTracks = getVideoTracks(spec);
      const targetTrackId =
        trackId ?? selectedTrackId ?? videoTracks[0]?.id ?? 'track_video_0';
      const trackClips = getClipsForTrack(spec, targetTrackId);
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

      setSpec((prev) => ({
        ...prev,
        clips: [
          ...prev.clips,
          {
            id: clipId,
            trackId: targetTrackId,
            videoPath: path,
            mediaType: isImage ? 'image' : 'video',
            start: start ?? 0,
            end: end ?? DEFAULT_CLIP_DURATION,
            timelineStart,
          },
        ],
      }));
      if (isImage) return;
      try {
        const duration = await getVideoDuration(path);
        const clipStart = start ?? 0;
        const clipEnd = end ?? duration;
        setSpec((prev) => {
          const idx = prev.clips.findIndex((c) => c.id === clipId);
          if (idx < 0) return prev;
          const updated = [...prev.clips];
          updated[idx] = {
            ...updated[idx],
            start: clipStart,
            end: Math.min(clipEnd, duration),
          };
          return { ...prev, clips: updated };
        });
      } catch (err) {
        console.warn('[VideoEditor] getVideoDuration failed, clip added with default duration:', err);
      }
    }, [spec, selectedTrackId]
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

  // Apply edits from OpenCode tools (agent:apply_edit)
  useEffect(() => {
    const unsub = window.electronAPI?.agent?.onApplyEdit?.((data: { type: string; params: unknown }) => {
      const { type, params } = data;
      const p = params as Record<string, unknown>;
      if (type !== 'undo') {
        const snap = JSON.parse(JSON.stringify(specRef.current)) as EditSpec;
        agentUndoStackRef.current.push(snap);
        if (agentUndoStackRef.current.length > AGENT_UNDO_STACK_MAX) {
          agentUndoStackRef.current.shift();
        }
      }
      switch (type) {
        case 'undo': {
          const prev = agentUndoStackRef.current.pop();
          if (prev) setSpec(prev);
          break;
        }
        case 'add_clip':
          handleAddClip(
            p.path as string,
            p.start as number | undefined,
            p.end as number | undefined,
            p.trackId as string | undefined
          );
          break;
        case 'split_at_time':
          handleSplitAtTime(p.time as number);
          break;
        case 'add_caption':
          handleAddCaption(p.text as string, p.start as number, p.end as number);
          break;
        case 'add_overlay':
          handleAddOverlay(
            p.type as 'title' | 'lower-third',
            p.text as string,
            p.start as number,
            p.end as number
          );
          break;
        case 'add_audio_clip':
          if (typeof p.path === 'string') {
            const start = (p.start as number) ?? currentTimeRef.current;
            const end = (p.end as number) ?? start + 10;
            const audioTracks = getAudioTracks(specRef.current);
            const trackId = (p.trackId as string) ?? audioTracks[0]?.id ?? 'track_audio_0';
            setSpec((prev) => ({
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
        case 'seek_to':
          handleSeek(p.time as number);
          break;
        case 'set_in_point':
          handleSetInPointAt(p.time as number);
          break;
        case 'set_out_point':
          handleSetOutPointAt(p.time as number);
          break;
        case 'set_rough_cut':
          handleSetRoughCut(
            p.videoPath as string,
            (p.segments as Array<{ start: number; end: number }>) ?? []
          );
          break;
      }
    });
    return () => unsub?.();
  }, [
    handleAddClip,
    handleSplitAtTime,
    handleAddCaption,
    handleAddOverlay,
    handleDeleteClip,
    handleSeek,
    handleSetInPointAt,
    handleSetOutPointAt,
    handleSetRoughCut,
  ]);

  const handleExportClick = useCallback(() => {
    if (spec.clips.length === 0) return;
    setShowExportPreview(true);
  }, [spec.clips.length]);

  const handleExportConfirm = useCallback(async () => {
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
      const preset = ASPECT_RATIO_PRESETS[aspectRatio];
      await window.electronAPI.editor.render(exportSpec, outputPath, {
        width: preset.width,
        height: preset.height,
      });
    } catch (err) {
      setProgress({
        status: 'failed',
        progress: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, [spec, inPoint, outPoint, aspectRatio]);

  const handleExportCancel = useCallback(() => {
    setShowExportPreview(false);
  }, []);

  const handleCancelRender = useCallback(() => {
    window.electronAPI?.editor?.cancelRender?.();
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
      const onPause = () => setIsPlaying(false);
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
  }, [hasPlayer]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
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
        handleSeek(totalDurationRef.current);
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
            handleSeek(Math.min(totalDurationRef.current, t + 0.5));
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
        handleSplitAtPlayhead(e.shiftKey);
        return;
      }
      if ((e.key === 'c' || e.key === 'C') && !(e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        handleSplitAtPlayhead(e.shiftKey);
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
        handlePrevFrame();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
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
          handleSave();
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
    isPlaying,
  ]);

  renderCountRef.current += 1;

  const projectTitle = workspaceName ?? (workspaceFolder ? (workspaceFolder.split(/[/\\]/).filter(Boolean).pop() ?? 'Untitled') : 'Untitled');

  const editorTopBar = (
    <>
      <span className="editor-project-title">{projectTitle}</span>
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
          className={`editor-mode-tab ${activeTab === 'storyboard' ? 'active' : ''}`}
          onClick={() => setActiveTab('storyboard')}
        >
          Storyboard
        </button>
      </div>
      <button
        type="button"
        className="editor-export-btn"
        onClick={handleExportClick}
        title="Export (Ctrl+E)"
        disabled={
          spec.clips.length === 0 ||
          (progress.status !== 'idle' &&
            progress.status !== 'completed' &&
            progress.status !== 'failed' &&
            progress.status !== 'cancelled')
        }
      >
        <IconExport className="editor-export-btn-icon" />
        Export
      </button>
    </>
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
        <>
          <div className="editor-top-row">
            <div className="editor-left-panel">
              <ClipBin
                videos={videoAssets}
                clipsInTimeline={clipsInTimeline}
                onAddAudio={handleAddAudioClip}
                assetTags={assetTags}
                workspaceFolder={workspaceFolder}
                onLoadFromWorkspace={handleLoadFromWorkspace}
                isLoadingAssets={isLoadingAssets}
              />
            </div>
            <div className="editor-center-panel">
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
                spec={spec}
                selectedClip={spec.clips.find((c) => c.id === selectedClipId) ?? undefined}
                onClearSelection={handleClearSelection}
                playerRef={playerRef}
                aspectRatio={aspectRatio}
              />
            </div>
            <div className="editor-right-panel">
              {(selectedCaptionId || selectedOverlayId) && (() => {
                const item = selectedCaptionId
                  ? spec.captions.find((c) => c.id === selectedCaptionId)
                  : spec.overlays.find((o) => o.id === selectedOverlayId);
                if (!item) return null;
                return (
                  <div className="editor-inspector-panel">
                    <CaptionOverlayInspector
                      item={item}
                      type={selectedCaptionId ? 'caption' : 'overlay'}
                      onChange={handleCaptionOverlayChange}
                    />
                  </div>
                );
              })()}
              <AgentChat
                workspaceFolder={workspaceFolder}
                spec={spec}
                currentTime={currentTime}
              />
            </div>
          </div>
          <div className="editor-bottom-area">
            <div className="editor-toolbar">
              <button
                type="button"
                className="editor-toolbar-btn"
                title="Undo (Ctrl+Z)"
                disabled={!canUndo}
                onClick={handleUndo}
              >
                <IconUndo className="editor-toolbar-icon" />
              </button>
              <button
                type="button"
                className="editor-toolbar-btn"
                title="Redo (Ctrl+Shift+Z)"
                disabled={!canRedo}
                onClick={handleRedo}
              >
                <IconRedo className="editor-toolbar-icon" />
              </button>
              <button type="button" className="editor-toolbar-btn" title="Composition">
                <IconLayers className="editor-toolbar-icon" />
              </button>
              <button
                type="button"
                className="editor-toolbar-btn"
                title={workspaceFolder ? `Save (Ctrl+S)${lastSavedAt ? ` — Saved ${lastSavedAt.toLocaleTimeString()}` : ''}` : 'Save (requires workspace)'}
                disabled={!workspaceFolder || isSaving}
                onClick={handleSave}
              >
                <IconHeart className={`editor-toolbar-icon ${lastSavedAt ? 'editor-toolbar-icon-saved' : ''}`} />
              </button>
              <button type="button" className="editor-toolbar-btn" title="Home">
                <IconHome className="editor-toolbar-icon" />
              </button>
              <button
                type="button"
                className="editor-toolbar-btn"
                title="Settings (Ctrl+,)"
                onClick={() => setShowSpecPanel((s) => !s)}
              >
                <IconSettings className="editor-toolbar-icon" />
              </button>
            </div>
            <div className="editor-transport">
              <div className="editor-time-display">
                {isEditingTimecode ? (
                  <input
                    type="text"
                    className="editor-timecode-input"
                    value={timecodeInput}
                    onChange={handleTimecodeChange}
                    onKeyDown={handleTimecodeKeyDown}
                    onBlur={handleTimecodeBlur}
                    autoFocus
                    spellCheck={false}
                  />
                ) : (
                  <button
                    type="button"
                    className="editor-timecode-btn"
                    onClick={handleTimecodeClick}
                    title="Click to enter timecode"
                  >
                    {formatTimeDisplay(currentTime)}
                  </button>
                )}
              </div>
              <div className="editor-playback-controls">
                <button
                  type="button"
                  className="editor-transport-btn"
                  onClick={handlePrevFrame}
                  title="Previous frame (←)"
                >
                  <IconStepBack />
                </button>
                <button
                  type="button"
                  className="editor-transport-btn editor-transport-play"
                  onClick={handlePlayPause}
                  title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                >
                  {isPlaying ? <IconPause /> : <IconPlay />}
                </button>
                <button
                  type="button"
                  className="editor-transport-btn"
                  onClick={handleNextFrame}
                  title="Next frame (→)"
                >
                  <IconStepForward />
                </button>
                <button
                  type="button"
                  className="editor-transport-btn"
                  onClick={() => handleSplitAtPlayhead(false)}
                  disabled={!canSplitAtPlayhead}
                  title="Split clip at playhead (S or C)"
                >
                  <IconScissors />
                </button>
                <button
                  type="button"
                  className="editor-transport-btn"
                  onClick={() => handleDuplicateClip()}
                  disabled={!selectedClipId}
                  title="Duplicate selected clip (Ctrl+D)"
                >
                  <IconCopy />
                </button>
              </div>
              <div className="editor-zoom-controls">
                <button
                  type="button"
                  className="editor-zoom-btn"
                  onClick={handleFitTimeline}
                  disabled={totalDuration <= 0}
                  title="Fit timeline to view (Ctrl+0). Ctrl+scroll or pinch to zoom."
                >
                  <IconMaximize2 />
                </button>
                <button
                  type="button"
                  className="editor-zoom-btn"
                  onClick={() => setTimelineZoom((z) => Math.max(TIMELINE_ZOOM_MIN, z - 0.25))}
                  title="Zoom out (Ctrl+-)"
                >
                  <IconZoomOut />
                </button>
                <input
                  type="range"
                  className="editor-zoom-slider"
                  min={TIMELINE_ZOOM_MIN}
                  max={TIMELINE_ZOOM_MAX}
                  step={0.1}
                  value={timelineZoom}
                  onChange={(e) => setTimelineZoom(parseFloat(e.target.value))}
                />
                <button
                  type="button"
                  className="editor-zoom-btn"
                  onClick={() => setTimelineZoom((z) => Math.min(TIMELINE_ZOOM_MAX, z + 0.25))}
                  title="Zoom in (Ctrl++)"
                >
                  <IconZoomIn />
                </button>
              </div>
            </div>
            <Timeline
              spec={spec}
              onChange={setSpec}
              totalDuration={totalDuration}
              selectedClipId={selectedClipId}
              selectedClipIds={selectedClipIds.size > 0 ? selectedClipIds : undefined}
              onSelectClip={handleSelectClip}
              selectedCaptionId={selectedCaptionId}
              selectedOverlayId={selectedOverlayId}
              selectedTrackId={selectedTrackId}
              onSelectCaption={handleSelectCaption}
              onSelectOverlay={handleSelectOverlay}
              onSelectTrack={setSelectedTrackId}
              onAddVideoTrack={handleAddVideoTrack}
              onAddAudioTrack={handleAddAudioTrack}
              currentTime={currentTime}
              onSeek={handleSeek}
              onPlayheadDragStart={handlePlayheadDragStart}
              onPlayheadDragEnd={handlePlayheadDragEnd}
              onSplitClip={handleSplitClip}
              onDuplicateClip={handleDuplicateClip}
              canSplitClip={canSplitClip}
              pixelsPerSecond={80 * timelineZoom}
              scrollContainerRef={timelineScrollRef}
              onDropClip={(path, timelineStart, trackId) => {
                handleAddClip(path, undefined, undefined, trackId, timelineStart);
              }}
              onWheelToZoom={(delta) => {
                const step = (delta > 0 ? 1 : -1) * 0.15;
                setTimelineZoom((z) =>
                  Math.max(TIMELINE_ZOOM_MIN, Math.min(TIMELINE_ZOOM_MAX, z + step))
                );
              }}
              inPoint={inPoint}
              outPoint={outPoint}
              isPlaying={isPlaying}
            />
          </div>
        </>
      ) : (
        <div className="editor-storyboard-full">
          <StoryboardView />
        </div>
      )}
      {showExportPreview && spec.clips.length > 0 && (
        <ExportPreview
          spec={spec}
          totalDuration={totalDuration}
          inPoint={inPoint}
          outPoint={outPoint}
          aspectRatio={aspectRatio}
          onConfirm={handleExportConfirm}
          onCancel={handleExportCancel}
        />
      )}
      {showSpecPanel && (
        <div className="editor-spec-overlay">
          <div className="editor-spec-overlay-content">
            <SpecPanel spec={spec} onChange={setSpec} />
            <RenderPanel
              spec={spec}
              progress={progress}
              onRender={handleExportClick}
              onCancel={handleCancelRender}
            />
            <button
              type="button"
              className="editor-spec-overlay-close"
              onClick={() => setShowSpecPanel(false)}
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
