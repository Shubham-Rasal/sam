import React, { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerRef } from '@remotion/player';
import { ClipBin, type VideoAsset } from './ClipBin';
import { PromptChat } from './PromptChat';
import { PlayerPanel } from './PlayerPanel';
import { Timeline } from './Timeline';
import { StoryboardView } from './StoryboardView';
import { SpecPanel } from './SpecPanel';
import { RenderPanel } from './RenderPanel';
import { ExportPreview } from './ExportPreview';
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
import type { EditSpec, RenderProgress } from './types';

const FPS = 30;
const DEFAULT_CLIP_DURATION = 10;

async function getVideoDuration(path: string): Promise<number> {
  const url =
    typeof window !== 'undefined' && window.electronAPI?.getFileUrl
      ? window.electronAPI.getFileUrl(path)
      : path;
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

function trimSpecToRange(
  spec: EditSpec,
  inPoint: number,
  outPoint: number
): EditSpec {
  const rangeDuration = outPoint - inPoint;
  if (rangeDuration <= 0) return spec;

  let timelinePos = 0;
  const newClips: EditSpec['clips'] = [];

  for (const clip of spec.clips) {
    const clipDuration = clip.end - clip.start;
    const clipEnd = timelinePos + clipDuration;

    if (clipEnd <= inPoint) {
      timelinePos = clipEnd;
      continue;
    }
    if (timelinePos >= outPoint) break;

    const overlapStart = Math.max(0, inPoint - timelinePos);
    const overlapEnd = Math.min(clipDuration, outPoint - timelinePos);
    const overlapDuration = overlapEnd - overlapStart;
    if (overlapDuration <= 0) {
      timelinePos = clipEnd;
      continue;
    }

    newClips.push({
      id: clip.id,
      videoPath: clip.videoPath,
      start: clip.start + overlapStart,
      end: clip.start + overlapEnd,
    });
    timelinePos = clipEnd;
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

  return { clips: newClips, captions: newCaptions, overlays: newOverlays };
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
}

const initialSpec: EditSpec = {
  clips: [],
  captions: [],
  overlays: [],
};

const MAX_HISTORY = 50;

export const VideoEditor: React.FC<VideoEditorProps> = ({ videoAssets, assetTags = {} }) => {
  const [spec, setSpecState] = useState<EditSpec>(initialSpec);
  const historyRef = useRef<EditSpec[]>([initialSpec]);
  const historyIndexRef = useRef(0);

  const commitSpec = useCallback((updater: EditSpec | ((prev: EditSpec) => EditSpec)) => {
    setSpecState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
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
  const [currentTimeState, setCurrentTimeState] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [showSpecPanel, setShowSpecPanel] = useState(false);
  const [showExportPreview, setShowExportPreview] = useState(false);
  const [isEditingTimecode, setIsEditingTimecode] = useState(false);
  const [timecodeInput, setTimecodeInput] = useState('');
  const [activeTab, setActiveTab] = useState<'timeline' | 'storyboard'>('timeline');
  const [inPoint, setInPoint] = useState<number | null>(null);
  const [outPoint, setOutPoint] = useState<number | null>(null);
  const playerRef = useRef<PlayerRef>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  const hasPlayer = spec.clips.length > 0 && !selectedClipId;
  const [playbackTick, setPlaybackTick] = useState(0);

  const playerFrame = useSyncExternalStore(
    useCallback(
      (onStoreChange: () => void) => {
        const p = playerRef.current;
        if (!p) return () => undefined;
        const handler = () => onStoreChange();
        p.addEventListener('frameupdate', handler);
        p.addEventListener('play', handler);
        return () => {
          p.removeEventListener('frameupdate', handler);
          p.removeEventListener('play', handler);
        };
      },
      [hasPlayer]
    ),
    () => (hasPlayer ? (playerRef.current?.getCurrentFrame() ?? 0) : 0),
    () => 0
  );

  React.useEffect(() => {
    if (!hasPlayer || !isPlaying) return;
    let rafId: number;
    const tick = () => {
      setPlaybackTick((t) => t + 1);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasPlayer, isPlaying]);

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
  const shuttleIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const handleRippleDelete = useCallback(() => {
    const ids = selectedClipIds.size > 0 ? selectedClipIds : (selectedClipId ? new Set([selectedClipId]) : new Set());
    if (ids.size === 0) return;
    const toRemove = spec.clips.filter((c) => ids.has(c.id));
    if (toRemove.length === 0) return;
    const firstIdx = Math.min(...toRemove.map((c) => spec.clips.findIndex((x) => x.id === c.id)));
    const removalStart = spec.clips.slice(0, firstIdx).reduce((a, c) => a + (c.end - c.start), 0);
    const totalRemovedDuration = toRemove.reduce((a, c) => a + (c.end - c.start), 0);
    const removalEnd = removalStart + totalRemovedDuration;
    setSpec((prev) => {
      const newClips = prev.clips.filter((c) => !ids.has(c.id));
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
      return { ...prev, clips: newClips, captions: newCaptions, overlays: newOverlays };
    });
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
  }, [selectedClipIds, selectedClipId, spec.clips]);

  const totalDuration = useMemo(
    () =>
      spec.clips.reduce((acc, clip) => acc + (clip.end - clip.start), 0),
    [spec.clips]
  );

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

  const handlePlayPause = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (isPlaying) {
      p.pause();
    } else {
      const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
      if (hasRange && (currentTime < inPoint || currentTime >= outPoint)) {
        p.seekTo(Math.round(inPoint * FPS));
      }
      p.play();
    }
    setIsPlaying((prev) => !prev);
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
    let acc = 0;
    for (let i = 0; i < spec.clips.length; i++) {
      const clip = spec.clips[i];
      const dur = clip.end - clip.start;
      const timelineEnd = acc + dur;
      if (currentTime > acc && currentTime < timelineEnd) {
        return { clip, clipIdx: i, timelineStart: acc };
      }
      acc = timelineEnd;
    }
    return null;
  }, [spec.clips, currentTime]);

  const handleSplitClip = useCallback((clipId?: string) => {
    const id = clipId ?? selectedClipId;
    if (!id) return;
    const clip = spec.clips.find((c) => c.id === id);
    if (!clip) return;
    const clipIdx = spec.clips.findIndex((c) => c.id === id);
    const timelineStart = spec.clips
      .slice(0, clipIdx)
      .reduce((acc, c) => acc + (c.end - c.start), 0);
    const timelineEnd = timelineStart + (clip.end - clip.start);
    if (currentTime <= timelineStart || currentTime >= timelineEnd) return;
    const splitPoint = clip.start + (currentTime - timelineStart);
    const first: typeof clip = {
      id: generateId(),
      videoPath: clip.videoPath,
      start: clip.start,
      end: splitPoint,
    };
    const second: typeof clip = {
      id: generateId(),
      videoPath: clip.videoPath,
      start: splitPoint,
      end: clip.end,
    };
    setSpec((prev) => ({
      ...prev,
      clips: [
        ...prev.clips.slice(0, clipIdx),
        first,
        second,
        ...prev.clips.slice(clipIdx + 1),
      ],
    }));
    setSelectedClipId(second.id);
  }, [spec.clips, selectedClipId, currentTime]);

  const handleSplitAtPlayhead = useCallback((allTracks = false) => {
    if (allTracks) {
      const clipSplits: { clip: typeof spec.clips[0]; clipIdx: number; timelineStart: number }[] = [];
      let acc = 0;
      for (let i = 0; i < spec.clips.length; i++) {
        const clip = spec.clips[i];
        const dur = clip.end - clip.start;
        const timelineEnd = acc + dur;
        if (currentTime > acc && currentTime < timelineEnd) {
          clipSplits.push({ clip, clipIdx: i, timelineStart: acc });
        }
        acc = timelineEnd;
      }
      const captionSplits = spec.captions
        .map((cap, i) => ({ cap, i }))
        .filter(({ cap }) => currentTime > cap.start && currentTime < cap.end);
      const overlaySplits = spec.overlays
        .map((o, i) => ({ o, i }))
        .filter(({ o }) => currentTime > o.start && currentTime < o.end);
      if (clipSplits.length === 0 && captionSplits.length === 0 && overlaySplits.length === 0) return;
      clipSplits.sort((a, b) => b.clipIdx - a.clipIdx);
      captionSplits.sort((a, b) => b.i - a.i);
      overlaySplits.sort((a, b) => b.i - a.i);
      setSpec((prev) => {
        const next = { ...prev, clips: [...prev.clips], captions: [...prev.captions], overlays: [...prev.overlays] };
        for (const { clip, clipIdx, timelineStart } of clipSplits) {
          const splitPoint = clip.start + (currentTime - timelineStart);
          const first = { id: generateId(), videoPath: clip.videoPath, start: clip.start, end: splitPoint };
          const second = { id: generateId(), videoPath: clip.videoPath, start: splitPoint, end: clip.end };
          next.clips.splice(clipIdx, 1, first, second);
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
      const { clip, clipIdx, timelineStart } = found;
      const splitPoint = clip.start + (currentTime - timelineStart);
      const first = { id: generateId(), videoPath: clip.videoPath, start: clip.start, end: splitPoint };
      const second = { id: generateId(), videoPath: clip.videoPath, start: splitPoint, end: clip.end };
      setSpec((prev) => ({
        ...prev,
        clips: [
          ...prev.clips.slice(0, clipIdx),
          first,
          second,
          ...prev.clips.slice(clipIdx + 1),
        ],
      }));
      setSelectedClipId(second.id);
    }
  }, [spec.clips, currentTime, getClipUnderPlayhead]);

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
      const clipIdx = spec.clips.findIndex((c) => c.id === clipId);
      const timelineStart = spec.clips
        .slice(0, clipIdx)
        .reduce((acc, c) => acc + (c.end - c.start), 0);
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
    const duplicate: typeof clip = {
      id: generateId(),
      videoPath: clip.videoPath,
      start: clip.start,
      end: clip.end,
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
    setTimelineZoom(Math.max(0.25, Math.min(2, targetZoom)));
  }, [totalDuration]);

  const handleAddClip = useCallback(async (path: string) => {
    const duration = await getVideoDuration(path);
    setSpec((prev) => ({
      ...prev,
      clips: [
        ...prev.clips,
        {
          id: generateId(),
          videoPath: path,
          start: 0,
          end: duration,
        },
      ],
    }));
  }, []);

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
      await window.electronAPI.editor.render(exportSpec, outputPath);
    } catch (err) {
      setProgress({
        status: 'failed',
        progress: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, [spec, inPoint, outPoint]);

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
    const p = playerRef.current;
    if (!p) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    p.addEventListener('play', onPlay);
    p.addEventListener('pause', onPause);
    return () => {
      p.removeEventListener('play', onPlay);
      p.removeEventListener('pause', onPause);
    };
  }, [spec.clips.length]);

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
          setTimelineZoom((z) => Math.min(2, z + 0.25));
          return;
        } else if (e.key === '-') {
          e.preventDefault();
          setTimelineZoom((z) => Math.max(0.25, z - 0.25));
          return;
        } else if (e.key === ',') {
          e.preventDefault();
          setShowSpecPanel((s) => !s);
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
    handleDuplicateClip,
    handleExportClick,
    handleFitTimeline,
    handleSetInPoint,
    handleSetOutPoint,
    handleClearInOut,
    isPlaying,
  ]);

  return (
    <div className="editor-layout">
      <div className="editor-top-bar">
        <span className="editor-project-title">Golden River 15 Feb</span>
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
      </div>
      {activeTab === 'timeline' ? (
        <>
          <div className="editor-top-row">
            <div className="editor-left-panel">
              <ClipBin
                videos={videoAssets}
                clipsInTimeline={clipsInTimeline}
                onAddClip={handleAddClip}
                assetTags={assetTags}
              />
            </div>
            <div className="editor-center-panel">
              <PlayerPanel
                spec={spec}
                selectedClip={spec.clips.find((c) => c.id === selectedClipId) ?? undefined}
                onClearSelection={handleClearSelection}
                playerRef={playerRef}
              />
            </div>
            <div className="editor-right-panel">
              <PromptChat onAddClip={handleAddClip} />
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
              <button type="button" className="editor-toolbar-btn" title="Save">
                <IconHeart className="editor-toolbar-icon" />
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
                  title="Split clip at playhead (S)"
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
                  title="Fit timeline to view (Ctrl+0)"
                >
                  <IconMaximize2 />
                </button>
                <button
                  type="button"
                  className="editor-zoom-btn"
                  onClick={() => setTimelineZoom((z) => Math.max(0.25, z - 0.25))}
                  title="Zoom out (Ctrl+-)"
                >
                  <IconZoomOut />
                </button>
                <input
                  type="range"
                  className="editor-zoom-slider"
                  min={0.25}
                  max={2}
                  step={0.1}
                  value={timelineZoom}
                  onChange={(e) => setTimelineZoom(parseFloat(e.target.value))}
                />
                <button
                  type="button"
                  className="editor-zoom-btn"
                  onClick={() => setTimelineZoom((z) => Math.min(2, z + 0.25))}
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
              currentTime={currentTime}
              onSeek={handleSeek}
              onPlayheadDragStart={handlePlayheadDragStart}
              onPlayheadDragEnd={handlePlayheadDragEnd}
              onSplitClip={handleSplitClip}
              onDuplicateClip={handleDuplicateClip}
              canSplitClip={canSplitClip}
              pixelsPerSecond={80 * timelineZoom}
              scrollContainerRef={timelineScrollRef}
              inPoint={inPoint}
              outPoint={outPoint}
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
    </div>
  );
};
