import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { EditSpec } from './types';
import {
  getVideoTracks,
  getAudioTracks,
  getTextTracks,
  getClipsForTrack,
  getAudioClipsForTrack,
  getOrCreateAudioTrackForVideoTrack,
  unlinkAudioFromDeletedClips,
} from './spec-utils';
import { getAudioClipWaveformTrimSeconds, isImageClip } from './media-utils';
import { AudioWaveform, computeTimelineWaveformBarCount } from './AudioWaveform';

function getFileUrl(path: string): string {
  if (typeof window !== 'undefined' && (window as unknown as { electronAPI?: { getFileUrl?: (p: string) => string } }).electronAPI?.getFileUrl) {
    return (window as unknown as { electronAPI: { getFileUrl: (p: string) => string } }).electronAPI.getFileUrl(path);
  }
  return path;
}

function ClipVideoThumbnail({
  src,
  seekTo,
  scrollRoot,
}: {
  src: string;
  seekTo: number;
  scrollRoot?: React.RefObject<HTMLDivElement | null>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => setIsVisible(entry?.isIntersecting ?? false),
      { root: scrollRoot?.current ?? null, rootMargin: '100px', threshold: 0 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    if (!isVisible) return;
    const v = videoRef.current;
    if (!v) return;
    const seek = () => {
      v.currentTime = seekTo;
    };
    v.addEventListener('loadeddata', seek);
    if (v.readyState >= 2) seek();
    return () => v.removeEventListener('loadeddata', seek);
  }, [isVisible, src, seekTo]);

  return (
    <div ref={containerRef} style={{ width: '100%', height: '100%', minHeight: 20 }}>
      {isVisible ? (
        <video ref={videoRef} src={src} muted preload="metadata" />
      ) : (
        <div style={{ width: '100%', height: '100%', background: 'rgba(255,255,255,0.1)', borderRadius: 4 }} aria-hidden />
      )}
    </div>
  );
}

const SNAP_THRESHOLD_PX = 4;

function formatTimeMMSS(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getSnapPoints(
  clips: { timelineStart?: number; start: number; end: number }[],
  totalDuration: number,
  playheadTime?: number,
  textClips?: { start: number; end: number }[]
): number[] {
  const points = new Set<number>([0, totalDuration]);
  if (playheadTime != null && playheadTime >= 0 && playheadTime <= totalDuration) {
    points.add(playheadTime);
  }
  for (const c of clips) {
    const ts = c.timelineStart ?? 0;
    const dur = c.end - c.start;
    points.add(ts);
    points.add(ts + dur);
  }
  for (const tc of textClips ?? []) {
    points.add(tc.start);
    points.add(tc.end);
  }
  return [...points].sort((a, b) => a - b);
}

function snapToNearest(
  value: number,
  snapPoints: number[],
  thresholdSeconds: number
): { value: number; snapped: boolean } {
  for (const p of snapPoints) {
    if (Math.abs(value - p) <= thresholdSeconds) {
      return { value: p, snapped: true };
    }
  }
  return { value, snapped: false };
}

interface TimelineProps {
  spec: EditSpec;
  onChange: (spec: EditSpec) => void;
  totalDuration: number;
  selectedClipId?: string | null;
  selectedClipIds?: Set<string>;
  onSelectClip?: (clipId: string | null, shiftKey?: boolean) => void;
  selectedAudioClipId?: string | null;
  onSelectAudioClip?: (audioClipId: string | null) => void;
  /** Clear linkedClipId on audio for this video clip (both stay on the timeline). */
  onUnlinkAudioFromVideo?: (videoClipId: string) => void;
  selectedTextClipId?: string | null;
  selectedTrackId?: string | null;
  onSelectTextClip?: (textClipId: string | null) => void;
  onSelectTrack?: (trackId: string | null) => void;
  onAddVideoTrack?: () => void;
  onAddAudioTrack?: () => void;
  onAddTextTrack?: () => void;
  currentTime?: number;
  onSeek?: (time: number) => void;
  onPlayheadDragStart?: () => void;
  onPlayheadDragEnd?: () => void;
  onSplitClip?: (clipId: string) => void;
  onDuplicateClip?: (clipId: string) => void;
  canSplitClip?: (clipId: string) => boolean;
  pixelsPerSecond?: number;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onWheelToZoom?: (delta: number) => void;
  inPoint?: number | null;
  outPoint?: number | null;
  isPlaying?: boolean;
  /** Called when an asset is dropped from ClipBin onto a video track */
  onDropClip?: (path: string, timelineStart: number, trackId: string) => void;
}

interface DragRef {
  clipId: string;
  trackId: string;
  handle: 'left' | 'right' | 'body';
  startX: number;
  startStart: number;
  startEnd: number;
  startTimelineStart: number;
  currentStart: number;
  currentEnd: number;
  currentTimelineStart: number;
  currentTrackId: string;
  dragKind?: 'clip' | 'textClip';
}

const TimelineInner: React.FC<TimelineProps> = ({
  spec,
  onChange,
  totalDuration,
  selectedClipId = null,
  selectedClipIds,
  onSelectClip,
  selectedAudioClipId = null,
  onSelectAudioClip,
  onUnlinkAudioFromVideo,
  selectedTextClipId = null,
  selectedTrackId = null,
  onSelectTextClip,
  onSelectTrack,
  onAddVideoTrack,
  onAddAudioTrack,
  onAddTextTrack,
  currentTime = 0,
  onSeek,
  onPlayheadDragStart,
  onPlayheadDragEnd,
  onSplitClip,
  onDuplicateClip,
  canSplitClip,
  pixelsPerSecond: pixelsPerSecondProp,
  scrollContainerRef,
  onWheelToZoom,
  inPoint = null,
  outPoint = null,
  isPlaying = false,
  onDropClip,
}) => {
  const rulerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const labelsScrollRef = useRef<HTMLDivElement>(null);
  const scrollSyncLockRef = useRef(false);

  const syncLabelsFromScroll = useCallback(() => {
    if (scrollSyncLockRef.current) return;
    const s = scrollRef.current;
    const l = labelsScrollRef.current;
    if (!s || !l || l.scrollTop === s.scrollTop) return;
    scrollSyncLockRef.current = true;
    l.scrollTop = s.scrollTop;
    scrollSyncLockRef.current = false;
  }, []);

  const syncScrollFromLabels = useCallback(() => {
    if (scrollSyncLockRef.current) return;
    const s = scrollRef.current;
    const l = labelsScrollRef.current;
    if (!s || !l || s.scrollTop === l.scrollTop) return;
    scrollSyncLockRef.current = true;
    s.scrollTop = l.scrollTop;
    scrollSyncLockRef.current = false;
  }, []);
  const [isDragging, setIsDragging] = useState(false);
  const [isPlayheadDragging, setIsPlayheadDragging] = useState(false);
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{ start: number; end: number } | null>(null);
  const [snapLineTime, setSnapLineTime] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<
    | { type: 'video'; x: number; y: number; clipId: string }
    | { type: 'audio'; x: number; y: number; audioClipId: string }
    | null
  >(null);
  const [tooltip, setTooltip] = useState<{ clipId: string; x: number; y: number } | null>(null);
  const [dragOverTrackId, setDragOverTrackId] = useState<string | null>(null);
  const dragRef = useRef<DragRef | null>(null);
  const specRef = useRef(spec);
  const currentTimeRef = useRef(currentTime);
  specRef.current = spec;
  currentTimeRef.current = currentTime;

  const pixelsPerSecond =
    pixelsPerSecondProp ?? (totalDuration > 0 ? 80 / totalDuration : 80);

  const didDragRef = useRef(false);
  const lastMouseUpWasDragRef = useRef(false);
  const tooltipThrottleRef = useRef(0);

  const setTooltipThrottled = useCallback(
    (clipId: string, x: number, y: number) => {
      const now = Date.now();
      if (now - tooltipThrottleRef.current < 100) return;
      tooltipThrottleRef.current = now;
      setTooltip({ clipId, x, y });
    },
    []
  );

  const videoTrackRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const textTrackRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const getVideoTrackUnderPoint = useCallback((clientX: number, clientY: number): string | null => {
    for (const [trackId, el] of videoTrackRefs.current) {
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return trackId;
      }
    }
    return null;
  }, []);

  const getTextTrackUnderPoint = useCallback((clientX: number, clientY: number): string | null => {
    for (const [trackId, el] of textTrackRefs.current) {
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return trackId;
      }
    }
    return null;
  }, []);

  const handleClipMouseDown = useCallback(
    (e: React.MouseEvent, clipId: string, handle: 'left' | 'right' | 'body') => {
      e.preventDefault();
      e.stopPropagation();
      didDragRef.current = false;
      const clip = spec.clips.find((c) => c.id === clipId);
      if (!clip) return;
      dragRef.current = {
        clipId,
        trackId: clip.trackId,
        handle,
        startX: e.clientX,
        startStart: clip.start,
        startEnd: clip.end,
        startTimelineStart: clip.timelineStart,
        currentStart: clip.start,
        currentEnd: clip.end,
        currentTimelineStart: clip.timelineStart,
        currentTrackId: clip.trackId,
        dragKind: 'clip',
      };
      setDragPreview({ start: clip.start, end: clip.end });
      setDraggingClipId(clipId);
      setIsDragging(true);
    },
    [spec.clips]
  );

  const handleTextClipMouseDown = useCallback(
    (e: React.MouseEvent, textClipId: string, handle: 'left' | 'right' | 'body') => {
      e.preventDefault();
      e.stopPropagation();
      didDragRef.current = false;
      const tc = (spec.textClips ?? []).find((t) => t.id === textClipId);
      if (!tc) return;
      dragRef.current = {
        clipId: textClipId,
        trackId: tc.trackId,
        handle,
        startX: e.clientX,
        startStart: tc.start,
        startEnd: tc.end,
        startTimelineStart: tc.start,
        currentStart: tc.start,
        currentEnd: tc.end,
        currentTimelineStart: tc.start,
        currentTrackId: tc.trackId,
        dragKind: 'textClip',
      };
      setDragPreview({ start: tc.start, end: tc.end });
      setDraggingClipId(textClipId);
      setIsDragging(true);
    },
    [spec.textClips]
  );

  React.useEffect(() => {
    const onDragEnd = () => setDragOverTrackId(null);
    document.addEventListener('dragend', onDragEnd);
    return () => document.removeEventListener('dragend', onDragEnd);
  }, []);

  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el || !onWheelToZoom) return;
    const handler = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        onWheelToZoom(-e.deltaY);
      }
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [onWheelToZoom]);

  React.useEffect(() => {
    if (!contextMenu) return;
    const close = () => {
      setContextMenu(null);
      setTooltip(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('contextmenu', close);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu]);

  React.useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      setTooltip(null);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, []);

  React.useEffect(() => {
    if (isPlaying || isDragging || isPlayheadDragging) return;
    const scrollEl = scrollRef.current;
    if (!scrollEl || totalDuration <= 0) return;
    const playheadPx = currentTime * pixelsPerSecond;
    const { scrollLeft, clientWidth } = scrollEl;
    const margin = clientWidth * 0.2;
    if (playheadPx < scrollLeft + margin) {
      scrollEl.scrollLeft = Math.max(0, playheadPx - margin);
    } else if (playheadPx > scrollLeft + clientWidth - margin) {
      scrollEl.scrollLeft = playheadPx - clientWidth + margin;
    }
  }, [currentTime, pixelsPerSecond, isDragging, isPlayheadDragging, isPlaying, totalDuration]);

  React.useEffect(() => {
    if (!isDragging) return;
    if (dragRef.current?.handle === 'body') {
      document.body.style.cursor = 'grabbing';
    }
    return () => {
      document.body.style.cursor = '';
    };
  }, [isDragging]);

  React.useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const s = specRef.current;
      const isTextClip = d.dragKind === 'textClip';
      const textClip = isTextClip ? (s.textClips ?? []).find((t) => t.id === d.clipId) : undefined;
      const clip = !isTextClip ? s.clips.find((c) => c.id === d.clipId) : undefined;
      if (!clip && !textClip) return;

      if (isTextClip && textClip) {
        const deltaSeconds = (e.clientX - d.startX) / pixelsPerSecond;
        if (d.handle === 'body') {
          didDragRef.current = true;
          const scrollEl = scrollRef.current;
          if (!scrollEl) return;
          const targetTrackId =
            getTextTrackUnderPoint(e.clientX, e.clientY) ?? d.currentTrackId;
          d.currentTrackId = targetTrackId;
          setDragOverTrackId(targetTrackId);
          const rect = scrollEl.getBoundingClientRect();
          const xInView = e.clientX - rect.left;
          const contentX = scrollEl.scrollLeft + xInView;
          let time = Math.max(0, Math.min(totalDuration, contentX / pixelsPerSecond));
          const duration = d.startEnd - d.startStart;
          const otherText = (s.textClips ?? []).filter(
            (tc) => tc.trackId === targetTrackId && tc.id !== d.clipId
          );
          const snapPoints = getSnapPoints([], totalDuration, currentTimeRef.current, otherText);
          const thresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;
          const { value: snappedTime, snapped } = snapToNearest(time, snapPoints, thresholdSec);
          if (snapped) setSnapLineTime(snappedTime);
          else setSnapLineTime(null);
          const useTime = snapped ? snappedTime : time;
          let newStart = Math.max(0, Math.min(useTime, totalDuration - duration));
          let newEnd = newStart + duration;
          if (newEnd > totalDuration) {
            newEnd = totalDuration;
            newStart = Math.max(0, newEnd - duration);
          }
          if (newEnd - newStart >= 0.5) {
            d.currentStart = newStart;
            d.currentEnd = newEnd;
            d.currentTimelineStart = newStart;
            setDragPreview({ start: newStart, end: newEnd });
          }
        } else if (d.handle === 'left') {
          const rawStart = Math.max(0, Math.min(d.startStart + deltaSeconds, d.currentEnd - 0.5));
          d.currentStart = rawStart;
          setDragPreview({ start: rawStart, end: d.currentEnd });
        } else {
          const rawEnd = Math.max(d.currentStart + 0.5, Math.min(totalDuration, d.startEnd + deltaSeconds));
          d.currentEnd = rawEnd;
          setDragPreview({ start: d.currentStart, end: rawEnd });
        }
        return;
      }

      if (d.handle === 'body') {
        didDragRef.current = true;
        const scrollEl = scrollRef.current;
        if (!scrollEl) return;
        const targetTrackId = getVideoTrackUnderPoint(e.clientX, e.clientY);
        d.currentTrackId = targetTrackId ?? d.trackId;
        setDragOverTrackId(targetTrackId ?? null);
        const rect = scrollEl.getBoundingClientRect();
        const xInView = e.clientX - rect.left;
        const contentX = scrollEl.scrollLeft + xInView;
        const time = Math.max(
          0,
          Math.min(totalDuration, contentX / pixelsPerSecond)
        );
        const trackClips = spec.clips.filter((c) => c.trackId === d.currentTrackId && c.id !== d.clipId);
        const totalDur = Math.max(...trackClips.map((c) => c.timelineStart + (c.end - c.start)), 0);
        const snapPoints = getSnapPoints(trackClips, totalDur, currentTimeRef.current);
        const thresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;
        const { value: snappedTime, snapped } = snapToNearest(time, snapPoints, thresholdSec);
        if (snapped) setSnapLineTime(snappedTime);
        else setSnapLineTime(null);
        const useTime = snapped ? snappedTime : time;
        d.currentTimelineStart = useTime;
        setDragPreview({ start: d.currentStart, end: d.currentEnd });
      } else {
        const deltaSeconds = (e.clientX - d.startX) / pixelsPerSecond;
        const timelineStart = d.currentTimelineStart;
        const trackClips = spec.clips.filter((c) => c.trackId === d.trackId);
        const totalDur = Math.max(...trackClips.map((c) => c.timelineStart + (c.end - c.start)), 0);
        const thresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;
        const snapPoints = getSnapPoints(trackClips, totalDur, currentTimeRef.current);

        if (d.handle === 'left') {
          let rawStart = d.startStart + deltaSeconds;
          rawStart = Math.max(0, Math.min(rawStart, d.currentEnd - 0.5));
          const rightEdge = timelineStart + (d.currentEnd - rawStart);
          const { value: snappedRight, snapped } = snapToNearest(rightEdge, snapPoints, thresholdSec);
          if (snapped) {
            setSnapLineTime(snappedRight);
            const newDuration = snappedRight - timelineStart;
            const newStart = d.currentEnd - newDuration;
            d.currentStart = Math.max(0, newStart);
            setDragPreview({ start: d.currentStart, end: d.currentEnd });
          } else {
            setSnapLineTime(null);
            d.currentStart = rawStart;
            setDragPreview({ start: rawStart, end: d.currentEnd });
          }
        } else {
          let rawEnd = d.startEnd + deltaSeconds;
          rawEnd = Math.max(d.currentStart + 0.5, Math.min(rawEnd, 99999));
          const rightEdge = timelineStart + (rawEnd - d.currentStart);
          const { value: snappedRight, snapped } = snapToNearest(rightEdge, snapPoints, thresholdSec);
          if (snapped) {
            setSnapLineTime(snappedRight);
            const newDuration = snappedRight - timelineStart;
            const newEnd = d.currentStart + newDuration;
            d.currentEnd = newEnd;
            setDragPreview({ start: d.currentStart, end: newEnd });
          } else {
            setSnapLineTime(null);
            d.currentEnd = rawEnd;
            setDragPreview({ start: d.currentStart, end: rawEnd });
          }
        }
      }
    };

    const handleMouseUp = () => {
      const d = dragRef.current;
      lastMouseUpWasDragRef.current = didDragRef.current;
      didDragRef.current = false;
      setDragOverTrackId(null);
      if (d) {
        const s = specRef.current;
        if (d.dragKind === 'textClip') {
          const trackChanged = d.currentTrackId !== d.trackId;
          const timeChanged = d.currentStart !== d.startStart || d.currentEnd !== d.startEnd;
          if (trackChanged || timeChanged) {
            onChange({
              ...s,
              textClips: (s.textClips ?? []).map((tc) =>
                tc.id === d.clipId
                  ? {
                      ...tc,
                      start: d.currentStart,
                      end: d.currentEnd,
                      trackId: d.currentTrackId,
                    }
                  : tc
              ),
            });
          }
        } else if (d.handle === 'body' && (d.currentTimelineStart !== d.startTimelineStart || d.currentTrackId !== d.trackId)) {
          const delta = d.currentTimelineStart - d.startTimelineStart;
          const trackChanged = d.currentTrackId !== d.trackId;
          const clips = s.clips.map((c) => {
            if (c.id !== d.clipId) return c;
            const next = { ...c, timelineStart: d.currentTimelineStart };
            if (trackChanged) next.trackId = d.currentTrackId;
            return next;
          });
          let audioClips = (s.audioClips ?? []).map((a) =>
            a.linkedClipId === d.clipId ? { ...a, start: a.start + delta, end: a.end + delta } : a
          );
          let tracks = s.tracks ?? [];
          if (trackChanged) {
            const { audioTrackId, tracks: newTracks } = getOrCreateAudioTrackForVideoTrack(s, d.currentTrackId);
            tracks = newTracks;
            audioClips = audioClips.map((a) =>
              a.linkedClipId === d.clipId ? { ...a, trackId: audioTrackId } : a
            );
          }
          onChange({ ...s, tracks, clips, audioClips });
        } else if (d.handle !== 'body' && (d.currentStart !== d.startStart || d.currentEnd !== d.startEnd)) {
          const clipDuration = d.currentEnd - d.currentStart;
          onChange({
            ...s,
            clips: s.clips.map((c) =>
              c.id === d.clipId ? { ...c, start: d.currentStart, end: d.currentEnd } : c
            ),
            audioClips: (s.audioClips ?? []).map((a) => {
              if (a.linkedClipId !== d.clipId) return a;
              return { ...a, trimBefore: d.currentStart, trimAfter: d.currentEnd, end: a.start + clipDuration };
            }),
          });
        }
      }
      dragRef.current = null;
      setDragPreview(null);
      setDraggingClipId(null);
      setSnapLineTime(null);
      setIsDragging(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, onChange, pixelsPerSecond, totalDuration, getVideoTrackUnderPoint, getTextTrackUnderPoint]);

  const removeClip = useCallback(
    (clipId: string) => {
      const s = specRef.current;
      onChange({
        ...s,
        clips: s.clips.filter((c) => c.id !== clipId),
        audioClips: unlinkAudioFromDeletedClips(s.audioClips, new Set([clipId])),
      });
    },
    [onChange]
  );

  const removeAudioClip = useCallback(
    (audioClipId: string) => {
      const s = specRef.current;
      onChange({
        ...s,
        audioClips: (s.audioClips ?? []).filter((a) => a.id !== audioClipId),
      });
    },
    [onChange]
  );

  const removeTextClip = useCallback(
    (textClipId: string) => {
      const s = specRef.current;
      onChange({
        ...s,
        textClips: (s.textClips ?? []).filter((tc) => tc.id !== textClipId),
      });
    },
    [onChange]
  );

  const totalWidth = totalDuration * pixelsPerSecond;

  const handlePlayheadMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!onSeek || totalDuration <= 0) return;
      setIsPlayheadDragging(true);
      onPlayheadDragStart?.();
    },
    [onSeek, totalDuration, onPlayheadDragStart]
  );

  React.useEffect(() => {
    if (!isPlayheadDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const ruler = rulerRef.current;
      const scrollEl = scrollRef.current;
      if (!ruler || !scrollEl || !onSeek || totalDuration <= 0) return;
      const rect = ruler.getBoundingClientRect();
      const xInView = e.clientX - rect.left;
      const contentX = scrollEl.scrollLeft + xInView;
      const time = Math.max(0, Math.min(totalDuration, contentX / pixelsPerSecond));
      onSeek(time);
    };

    const handleMouseUp = () => {
      setIsPlayheadDragging(false);
      onPlayheadDragEnd?.();
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isPlayheadDragging, onSeek, totalDuration, pixelsPerSecond, onPlayheadDragEnd]);

  const computeTimeFromClick = useCallback(
    (clientX: number, rect: DOMRect): number => {
      const scrollEl = scrollRef.current;
      if (!scrollEl || totalDuration <= 0) return 0;
      const xInView = clientX - rect.left;
      const contentX = scrollEl.scrollLeft + xInView;
      return Math.max(0, Math.min(totalDuration, contentX / pixelsPerSecond));
    },
    [totalDuration, pixelsPerSecond]
  );

  const handleRulerClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const scrollEl = scrollRef.current;
      if (!scrollEl || !onSeek || totalDuration <= 0) return;
      const rect = scrollEl.getBoundingClientRect();
      const time = computeTimeFromClick(e.clientX, rect);
      onSeek(time);
    },
    [onSeek, totalDuration, computeTimeFromClick]
  );

  const handleScrubStart = useCallback(
    (e: React.MouseEvent) => {
      const scrollEl = scrollRef.current;
      if (!scrollEl || !onSeek || totalDuration <= 0) return;
      const rect = scrollEl.getBoundingClientRect();
      const time = computeTimeFromClick(e.clientX, rect);
      onSeek(time);
      setIsPlayheadDragging(true);
      onPlayheadDragStart?.();
    },
    [onSeek, totalDuration, computeTimeFromClick, onPlayheadDragStart]
  );

  const handleRulerMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('.editor-timeline-playhead')) return;
      e.preventDefault();
      handleScrubStart(e);
    },
    [handleScrubStart]
  );

  const handleTrackContentMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('.editor-timeline-clip, .editor-timeline-audio, .editor-timeline-caption, .editor-timeline-overlay, .editor-timeline-text-clip, .editor-timeline-clip-remove')) return;
      e.preventDefault();
      handleScrubStart(e);
    },
    [handleScrubStart]
  );

  const handleTrackContentClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!onSeek || totalDuration <= 0) return;
      if ((e.target as HTMLElement).closest('.editor-timeline-clip-remove')) return;
      const scrollEl = scrollRef.current;
      if (!scrollEl) return;
      const rect = scrollEl.getBoundingClientRect();
      const time = computeTimeFromClick(e.clientX, rect);
      onSeek(time);
    },
    [onSeek, totalDuration, computeTimeFromClick]
  );

  const isAssetDrag = useCallback((e: React.DragEvent) => {
    return e.dataTransfer.types.includes('application/x-sam-video-path');
  }, []);

  const handleTrackDragEnter = useCallback(
    (e: React.DragEvent, trackId: string) => {
      if (!onDropClip || !isAssetDrag(e)) return;
      e.preventDefault();
      setDragOverTrackId(trackId);
    },
    [onDropClip, isAssetDrag]
  );

  const handleTrackDragOver = useCallback(
    (e: React.DragEvent, trackId: string) => {
      if (!onDropClip) return;
      if (isAssetDrag(e)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDragOverTrackId(trackId);
      }
    },
    [onDropClip, isAssetDrag]
  );

  const handleTrackDragLeave = useCallback((e: React.DragEvent) => {
    const related = e.relatedTarget as Node | null;
    const current = e.currentTarget;
    if (related && current.contains(related)) return;
    setDragOverTrackId(null);
  }, []);

  const handleTrackDrop = useCallback(
    (e: React.DragEvent, trackId: string) => {
      e.preventDefault();
      setDragOverTrackId(null);
      const path = e.dataTransfer.getData('application/x-sam-video-path');
      if (!path || !onDropClip) return;
      const scrollEl = scrollRef.current;
      if (!scrollEl) return;
      const rect = scrollEl.getBoundingClientRect();
      const timelineStart = computeTimeFromClick(e.clientX, rect);
      onDropClip(path, Math.max(0, timelineStart), trackId);
    },
    [onDropClip, computeTimeFromClick]
  );

  if (totalDuration <= 0) {
    const videoTracks = getVideoTracks(spec);
    const audioTracks = getAudioTracks(spec);
    const textTracks = getTextTracks(spec);
    return (
      <div className="editor-timeline">
        <div className="editor-timeline-container">
          <div className="editor-timeline-labels">
            <div className="editor-timeline-ruler-spacer" />
            <div
              className="editor-timeline-labels-scroll"
              ref={labelsScrollRef}
              onScroll={syncScrollFromLabels}
            >
              {videoTracks.map((t) => (
                <span key={t.id} className="editor-track-label editor-track-label-video">{t.name ?? t.id}</span>
              ))}
              {onAddVideoTrack && <button type="button" className="editor-track-add-btn" onClick={onAddVideoTrack}>+ V</button>}
              {audioTracks.map((t) => (
                <span key={t.id} className="editor-track-label editor-track-label-audio">{t.name ?? t.id}</span>
              ))}
              {onAddAudioTrack && <button type="button" className="editor-track-add-btn" onClick={onAddAudioTrack}>+ A</button>}
              {textTracks.map((t) => (
                <span key={t.id} className="editor-track-label editor-track-label-text">{t.name ?? t.id}</span>
              ))}
              {onAddTextTrack && <button type="button" className="editor-track-add-btn" onClick={onAddTextTrack}>+ T</button>}
            </div>
          </div>
          <div
            ref={(el) => {
              (scrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
              if (scrollContainerRef) (scrollContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            }}
            className="editor-timeline-scroll"
            onScroll={syncLabelsFromScroll}
          >
            <div className="editor-timeline-scroll-inner" style={{ minWidth: 200 }}>
            <div ref={rulerRef} className="editor-timeline-ruler" style={{ minWidth: 200 }}>
              <span>0:00</span>
            </div>
            <div className="editor-timeline-tracks">
              {videoTracks.map((track) => (
                <div key={track.id} className="editor-timeline-track">
                  <div
                    className={`editor-timeline-track-content editor-timeline-track-dropzone ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''}`}
                    style={{ minWidth: 200 }}
                    onDragEnter={(e) => handleTrackDragEnter(e, track.id)}
                    onDragOver={(e) => handleTrackDragOver(e, track.id)}
                    onDragLeave={handleTrackDragLeave}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
                  >
                    <p className="editor-empty-hint">Drag clips here to add them to the track</p>
                  </div>
                </div>
              ))}
              {onAddVideoTrack && (
                <div className="editor-timeline-track editor-timeline-track-add-spacer" aria-hidden />
              )}
              {audioTracks.map((track) => (
                <div key={track.id} className="editor-timeline-track">
                  <div className="editor-timeline-track-content" style={{ minWidth: 200 }} />
                </div>
              ))}
              {onAddAudioTrack && (
                <div className="editor-timeline-track editor-timeline-track-add-spacer" aria-hidden />
              )}
              {textTracks.map((track) => (
                <div key={track.id} className="editor-timeline-track">
                  <div className="editor-timeline-track-content" style={{ minWidth: 200 }} />
                </div>
              ))}
              {onAddTextTrack && (
                <div className="editor-timeline-track editor-timeline-track-add-spacer" aria-hidden />
              )}
            </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const rulerMarks = [];
  const majorInterval =
    totalDuration <= 30 ? 2 : totalDuration <= 60 ? 5 : totalDuration <= 120 ? 10 : Math.max(10, Math.floor(totalDuration / 12));
  const minorInterval = 1;
  for (let t = 0; t <= totalDuration; t += minorInterval) {
    const isMajor = t % majorInterval === 0 || t === totalDuration;
    rulerMarks.push(
      <div
        key={t}
        className={`editor-timeline-mark ${isMajor ? 'editor-timeline-mark-major' : 'editor-timeline-mark-minor'}`}
        style={{ left: `${t * pixelsPerSecond}px` }}
      >
        {isMajor ? formatTimeMMSS(t) : null}
      </div>
    );
  }

  const playheadLeft = currentTime * pixelsPerSecond;

  return (
    <div className="editor-timeline">
      {tooltip && (() => {
        const clip = spec.clips.find((c) => c.id === tooltip.clipId);
        if (!clip) return null;
        const name = clip.videoPath.split(/[/\\]/).pop() ?? '';
        const dur = clip.end - clip.start;
        return (
          <div
            className="editor-timeline-tooltip"
            style={{ left: tooltip.x + 12, top: tooltip.y + 12 }}
          >
            <div className="editor-timeline-tooltip-name">{name}</div>
            <div className="editor-timeline-tooltip-meta">
              In: {clip.start.toFixed(1)}s → Out: {clip.end.toFixed(1)}s · Duration: {dur.toFixed(1)}s
            </div>
          </div>
        );
      })()}
      {contextMenu?.type === 'video' && (
        <div
          className="editor-timeline-context-menu"
          role="menu"
          aria-label="Clip actions"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            disabled={!canSplitClip?.(contextMenu.clipId)}
            onClick={() => {
              onSplitClip?.(contextMenu.clipId);
              setContextMenu(null);
            }}
          >
            Split at playhead
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDuplicateClip?.(contextMenu.clipId);
              setContextMenu(null);
            }}
          >
            Duplicate
          </button>
          {(spec.audioClips ?? []).some((a) => a.linkedClipId === contextMenu.clipId) && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onUnlinkAudioFromVideo?.(contextMenu.clipId);
                setContextMenu(null);
              }}
            >
              Unlink audio
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              removeClip(contextMenu.clipId);
              setContextMenu(null);
            }}
          >
            Remove
          </button>
        </div>
      )}
      {contextMenu?.type === 'audio' && (
        <div
          className="editor-timeline-context-menu"
          role="menu"
          aria-label="Audio clip actions"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {(() => {
            const linkedVid = (spec.audioClips ?? []).find((a) => a.id === contextMenu.audioClipId)?.linkedClipId;
            return linkedVid ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onUnlinkAudioFromVideo?.(linkedVid);
                  setContextMenu(null);
                }}
              >
                Unlink from video
              </button>
            ) : null;
          })()}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              removeAudioClip(contextMenu.audioClipId);
              setContextMenu(null);
            }}
          >
            Remove
          </button>
        </div>
      )}
      <div className="editor-timeline-container">
        <div className="editor-timeline-labels">
          <div className="editor-timeline-ruler-spacer" />
          <div
            className="editor-timeline-labels-scroll"
            ref={labelsScrollRef}
            onScroll={syncScrollFromLabels}
          >
          {getVideoTracks(spec).map((track) => (
            <span
              key={track.id}
              className={`editor-track-label editor-track-label-video ${selectedTrackId === track.id ? 'editor-track-label-selected' : ''}`}
              onClick={() => onSelectTrack?.(selectedTrackId === track.id ? null : track.id)}
              role="button"
              tabIndex={0}
              title={track.name ?? 'Video track'}
            >
              {track.name ?? track.id}
            </span>
          ))}
          {onAddVideoTrack && (
            <button
              type="button"
              className="editor-track-add-btn"
              onClick={onAddVideoTrack}
              title="Add video track"
            >
              + V
            </button>
          )}
          {getAudioTracks(spec).map((track) => {
            const isSelected = selectedTrackId === track.id;
            const vol = track.volume ?? 1;
            return (
              <div
                key={track.id}
                className={`editor-track-label editor-track-label-audio editor-track-label-audio-with-volume ${isSelected ? 'editor-track-label-selected' : ''}`}
                onClick={() => onSelectTrack?.(isSelected ? null : track.id)}
                role="button"
                tabIndex={0}
                title={track.name ?? 'Audio track'}
              >
                <span className="editor-track-label-audio-name">{track.name ?? track.id}</span>
                {isSelected && (
                  <div
                    className="editor-timeline-audio-volume-inline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={vol}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        onChange({
                          ...spec,
                          tracks: (spec.tracks ?? []).map((t) =>
                            t.id === track.id ? { ...t, volume: v } : t
                          ),
                        });
                      }}
                      className="editor-timeline-audio-volume-slider"
                      aria-label={`Volume for ${track.name ?? track.id}`}
                    />
                    <span className="editor-timeline-audio-volume-value">{Math.round(vol * 100)}%</span>
                  </div>
                )}
              </div>
            );
          })}
          {onAddAudioTrack && (
            <button
              type="button"
              className="editor-track-add-btn"
              onClick={onAddAudioTrack}
              title="Add audio track"
            >
              + A
            </button>
          )}
          {getTextTracks(spec).map((track) => (
            <span
              key={track.id}
              className={`editor-track-label editor-track-label-text ${selectedTrackId === track.id ? 'editor-track-label-selected' : ''}`}
              onClick={() => onSelectTrack?.(selectedTrackId === track.id ? null : track.id)}
              role="button"
              tabIndex={0}
              title={track.name ?? 'Text track'}
            >
              {track.name ?? track.id}
            </span>
          ))}
          {onAddTextTrack && (
            <button
              type="button"
              className="editor-track-add-btn"
              onClick={onAddTextTrack}
              title="Add text track"
            >
              + T
            </button>
          )}
          </div>
        </div>
        <div
          ref={(el) => {
            (scrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            if (scrollContainerRef) (scrollContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
          }}
          className="editor-timeline-scroll"
          onScroll={syncLabelsFromScroll}
        >
          <div
            className="editor-timeline-scroll-inner"
            style={{ minWidth: totalWidth }}
          >
            <div
              ref={rulerRef}
              className="editor-timeline-ruler"
              style={{ minWidth: totalWidth }}
              onClick={handleRulerClick}
              onMouseDown={handleRulerMouseDown}
              role="slider"
              tabIndex={0}
              aria-label="Timeline ruler - click or drag to scrub"
              onKeyDown={(e) => {
                if (!onSeek || totalDuration <= 0) return;
                const step = e.shiftKey ? 5 : 1;
                if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - step));
                if (e.key === 'ArrowRight') onSeek(Math.min(totalDuration, currentTime + step));
              }}
            >
              {rulerMarks}
              {inPoint != null && outPoint != null && inPoint < outPoint && (
                <div
                  className="editor-timeline-io-range"
                  style={{
                    left: `${inPoint * pixelsPerSecond}px`,
                    width: `${(outPoint - inPoint) * pixelsPerSecond}px`,
                  }}
                />
              )}
              {inPoint != null && (
                <div
                  className="editor-timeline-io-marker editor-timeline-io-in"
                  style={{ left: `${inPoint * pixelsPerSecond}px` }}
                  title={`In: ${formatTimeMMSS(inPoint)}`}
                />
              )}
              {outPoint != null && (
                <div
                  className="editor-timeline-io-marker editor-timeline-io-out"
                  style={{ left: `${outPoint * pixelsPerSecond}px` }}
                  title={`Out: ${formatTimeMMSS(outPoint)}`}
                />
              )}
            </div>
            {totalDuration > 0 && (
              <div
                className="editor-timeline-playhead"
                style={{ left: `${Math.max(0, Math.min(totalWidth, playheadLeft))}px` }}
              >
                <span
                  className="editor-timeline-playhead-head"
                  onMouseDown={handlePlayheadMouseDown}
                  role="slider"
                  tabIndex={0}
                  aria-label="Playhead - drag to scrub"
                />
              </div>
            )}
            {snapLineTime != null && (
              <div
                className="editor-timeline-snap-line"
                style={{ left: `${snapLineTime * pixelsPerSecond}px` }}
              />
            )}
            {inPoint != null && outPoint != null && inPoint < outPoint && (
              <div
                className="editor-timeline-io-range-overlay"
                style={{
                  left: `${inPoint * pixelsPerSecond}px`,
                  width: `${(outPoint - inPoint) * pixelsPerSecond}px`,
                }}
              />
            )}
            <div className="editor-timeline-tracks">
              {getVideoTracks(spec).map((track) => {
                const trackClips = getClipsForTrack(spec, track.id);
                return (
                  <div
                    key={track.id}
                    ref={(el) => {
                      if (el) videoTrackRefs.current.set(track.id, el);
                      else videoTrackRefs.current.delete(track.id);
                    }}
                    className="editor-timeline-track"
                    data-track-id={track.id}
                    data-track-type="video"
                  >
                    <div
                      className={`editor-timeline-track-content editor-timeline-track-dropzone ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''}`}
                      style={{ minWidth: totalWidth }}
                      onClick={handleTrackContentClick}
                      onMouseDown={handleTrackContentMouseDown}
                      onDragEnter={(e) => handleTrackDragEnter(e, track.id)}
                      onDragOver={(e) => handleTrackDragOver(e, track.id)}
                      onDragLeave={handleTrackDragLeave}
                      onDrop={(e) => handleTrackDrop(e, track.id)}
                    >
                      {trackClips.map((clip) => {
                        const isThisDragging = draggingClipId === clip.id && dragPreview;
                        const isBodyDragging = isThisDragging && dragRef.current?.handle === 'body';
                        const start = isThisDragging ? dragPreview!.start : clip.start;
                        const end = isThisDragging ? dragPreview!.end : clip.end;
                        const clipDuration = end - start;
                        const timelineStart = isBodyDragging
                          ? (dragRef.current?.currentTimelineStart ?? clip.timelineStart)
                          : clip.timelineStart;
                        const leftPx = timelineStart * pixelsPerSecond;
                        const widthPx = Math.max(8, clipDuration * pixelsPerSecond);
                        return (
                          <div
                            key={clip.id}
                            className={`editor-timeline-clip ${isImageClip(clip) ? 'editor-timeline-clip-image' : ''} ${(selectedClipIds ? selectedClipIds.has(clip.id) : selectedClipId === clip.id) ? 'editor-timeline-clip-selected' : ''} ${isBodyDragging ? 'editor-timeline-clip-dragging' : ''}`}
                            style={{
                              left: `${leftPx}px`,
                              width: `${widthPx}px`,
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (lastMouseUpWasDragRef.current) {
                                lastMouseUpWasDragRef.current = false;
                                return;
                              }
                              if (!isDragging) onSelectClip?.(clip.id, e.shiftKey);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setContextMenu({ type: 'video', x: e.clientX, y: e.clientY, clipId: clip.id });
                            }}
                            onMouseEnter={(e) => setTooltip({ clipId: clip.id, x: e.clientX, y: e.clientY })}
                            onMouseMove={(e) => tooltip?.clipId === clip.id && setTooltipThrottled(clip.id, e.clientX, e.clientY)}
                            onMouseLeave={() => setTooltip(null)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => e.key === 'Enter' && onSelectClip?.(clip.id)}
                          >
                            <div
                              className="editor-timeline-clip-handle editor-handle-left"
                              onMouseDown={(e) => handleClipMouseDown(e, clip.id, 'left')}
                            />
                            {widthPx >= 48 && (
                              <div className="editor-timeline-clip-preview" onMouseDown={(e) => handleClipMouseDown(e, clip.id, 'body')}>
                                {isImageClip(clip) ? (
                                  <img src={getFileUrl(clip.videoPath)} alt="" />
                                ) : (
                                  <ClipVideoThumbnail
                                    src={getFileUrl(clip.videoPath)}
                                    seekTo={start}
                                    scrollRoot={scrollRef}
                                  />
                                )}
                              </div>
                            )}
                            <span
                              className="editor-timeline-clip-label"
                              onMouseDown={(e) => handleClipMouseDown(e, clip.id, 'body')}
                            >
                              {clip.videoPath.split(/[/\\]/).pop()}
                            </span>
                            <div
                              className="editor-timeline-clip-handle editor-handle-right"
                              onMouseDown={(e) => handleClipMouseDown(e, clip.id, 'right')}
                            />
                            <button
                              type="button"
                              className="editor-timeline-clip-remove"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeClip(clip.id);
                              }}
                              title="Remove clip"
                            >
                              ×
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {onAddVideoTrack && (
                <div className="editor-timeline-track editor-timeline-track-add-spacer" aria-hidden />
              )}
              {getAudioTracks(spec).map((track) => (
                <div key={track.id} className="editor-timeline-track">
                  <div
                    className={`editor-timeline-track-content ${selectedTrackId === track.id ? 'editor-timeline-track-audio-selected' : ''}`}
                    style={{ minWidth: totalWidth }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('.editor-timeline-clip-remove')) return;
                      if ((e.target as HTMLElement).closest('.editor-timeline-audio')) return;
                      onSelectTrack?.(selectedTrackId === track.id ? null : track.id);
                      handleTrackContentClick(e);
                    }}
                    onMouseDown={handleTrackContentMouseDown}
                  >
                    {getAudioClipsForTrack(spec, track.id).map((audioClip) => {
                const leftPx = audioClip.start * pixelsPerSecond;
                const audioDurationSec = audioClip.end - audioClip.start;
                const widthPx = Math.max(8, audioDurationSec * pixelsPerSecond);
                const { trimStartSec, trimEndSecExclusive } = getAudioClipWaveformTrimSeconds(audioClip);
                const waveformBars = computeTimelineWaveformBarCount(widthPx);
                const isAudioSelected = selectedAudioClipId === audioClip.id;
                const showWaveform = widthPx >= 16;
                return (
                  <div
                    key={audioClip.id}
                    className={`editor-timeline-audio ${showWaveform ? 'editor-timeline-audio-has-waveform' : ''} ${isAudioSelected ? 'editor-timeline-audio-selected' : ''}`}
                    style={{
                      left: `${leftPx}px`,
                      width: `${widthPx}px`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (lastMouseUpWasDragRef.current) {
                        lastMouseUpWasDragRef.current = false;
                        return;
                      }
                      onSelectAudioClip?.(isAudioSelected ? null : audioClip.id);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setContextMenu({ type: 'audio', x: e.clientX, y: e.clientY, audioClipId: audioClip.id });
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && onSelectAudioClip?.(audioClip.id)}
                  >
                    {showWaveform && (
                      <AudioWaveform
                        src={getFileUrl(audioClip.audioPath)}
                        trimStartSec={trimStartSec}
                        trimEndSecExclusive={trimEndSecExclusive}
                        timelineDurationSec={audioDurationSec}
                        barCount={waveformBars}
                        pixelsPerSecond={pixelsPerSecond}
                        className="editor-timeline-audio-waveform"
                        scrollRoot={scrollRef}
                      />
                    )}
                    <span className="editor-timeline-audio-label">
                      {audioClip.audioPath.split(/[/\\]/).pop()}
                    </span>
                      <button
                        type="button"
                        className="editor-timeline-clip-remove"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeAudioClip(audioClip.id);
                        }}
                        title="Remove audio clip"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
                  </div>
                </div>
              ))}
              {onAddAudioTrack && (
                <div className="editor-timeline-track editor-timeline-track-add-spacer" aria-hidden />
              )}
              {getTextTracks(spec).map((track) => (
                <div
                  key={track.id}
                  ref={(el) => {
                    if (el) textTrackRefs.current.set(track.id, el);
                    else textTrackRefs.current.delete(track.id);
                  }}
                  className="editor-timeline-track"
                  data-track-id={track.id}
                  data-track-type="text"
                >
                  <div
                    className={`editor-timeline-track-content editor-timeline-track-dropzone ${selectedTrackId === track.id ? 'editor-timeline-track-audio-selected' : ''} ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''}`}
                    style={{ minWidth: totalWidth }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('.editor-timeline-clip-remove')) return;
                      onSelectTrack?.(selectedTrackId === track.id ? null : track.id);
                      handleTrackContentClick(e);
                    }}
                    onMouseDown={handleTrackContentMouseDown}
                  >
                    {(spec.textClips ?? [])
                      .filter((tc) => {
                        const d = dragRef.current;
                        if (
                          draggingClipId === tc.id &&
                          d?.dragKind === 'textClip' &&
                          d.handle === 'body'
                        ) {
                          return d.currentTrackId === track.id;
                        }
                        return tc.trackId === track.id;
                      })
                      .sort((a, b) => a.start - b.start)
                      .map((tc) => {
                      const isDraggingThis = draggingClipId === tc.id && dragPreview;
                      const isBodyDragging =
                        isDraggingThis && dragRef.current?.handle === 'body';
                      const start = isDraggingThis ? dragPreview!.start : tc.start;
                      const end = isDraggingThis ? dragPreview!.end : tc.end;
                      const leftPx = start * pixelsPerSecond;
                      const widthPx = Math.max(8, (end - start) * pixelsPerSecond);
                      const isSelected = selectedTextClipId === tc.id;
                      const label = tc.mode === 'word_timed' && tc.words?.length
                        ? tc.words.map((w) => w.text).join(' ')
                        : tc.text;
                      return (
                        <div
                          key={tc.id}
                          className={`editor-timeline-text-clip ${isSelected ? 'editor-timeline-text-clip-selected' : ''} ${isBodyDragging ? 'editor-timeline-clip-dragging' : ''}`}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if ((e.target as HTMLElement).closest('.editor-timeline-clip-remove')) return;
                            if ((e.target as HTMLElement).closest('.editor-timeline-clip-handle')) return;
                            onSelectTextClip?.(isSelected ? null : tc.id);
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => e.key === 'Enter' && onSelectTextClip?.(isSelected ? null : tc.id)}
                        >
                          <div
                            className="editor-timeline-clip-handle editor-handle-left"
                            onMouseDown={(e) => handleTextClipMouseDown(e, tc.id, 'left')}
                          />
                          <span
                            className="editor-timeline-text-clip-label"
                            onMouseDown={(e) => handleTextClipMouseDown(e, tc.id, 'body')}
                          >
                            {label.slice(0, 20)}
                            {label.length > 20 ? '…' : ''}
                          </span>
                          <div
                            className="editor-timeline-clip-handle editor-handle-right"
                            onMouseDown={(e) => handleTextClipMouseDown(e, tc.id, 'right')}
                          />
                          <button
                            type="button"
                            className="editor-timeline-clip-remove"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeTextClip(tc.id);
                            }}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {onAddTextTrack && (
                <div className="editor-timeline-track editor-timeline-track-add-spacer" aria-hidden />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const Timeline = React.memo(TimelineInner);
