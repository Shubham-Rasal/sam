import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { AudioClip, Clip, EditSpec, TextClip, Track, TrackType } from './types';
import {
  TIMELINE_CLIP_TRANSFER_MIME,
  parseTimelineClipTransfer,
  serializeTimelineClipTransfer,
  type TimelineClipTransferPayload,
  type TimelineTransferSource,
} from './timeline-transfer';
import { playheadState } from './playheadState';
import { IconEye, IconEyeOff, IconLock, IconTrash, IconVolume2, IconVolumeX } from './EditorIcons';
import {
  getVideoTracks,
  getAudioTracks,
  getTextTracks,
  getClipsForTrack,
  getAudioClipsForTrack,
  getOrCreateAudioTrackForVideoTrack,
  unlinkAudioFromDeletedClips,
  isTrackLocked,
  canDeleteTrack as specCanDeleteTrack,
} from './spec-utils';
import { getAudioClipWaveformTrimSeconds, isImageClip } from './media-utils';
import { AudioWaveform } from './AudioWaveform';

function getFileUrl(path: string): string {
  if (typeof window !== 'undefined' && (window as unknown as { electronAPI?: { getFileUrl?: (p: string) => string } }).electronAPI?.getFileUrl) {
    return (window as unknown as { electronAPI: { getFileUrl: (p: string) => string } }).electronAPI.getFileUrl(path);
  }
  return path;
}

/** Clip-bin drag uses a custom MIME; OS (Finder) drops expose `Files` + path via Electron `getPathForFile`. */
function resolveDroppedAssetPath(e: React.DragEvent): string | null {
  const custom = e.dataTransfer.getData('application/x-sam-video-path');
  if (custom) return custom;
  const files = e.dataTransfer.files;
  if (files?.length) {
    const f = files[0];
    const api = (typeof window !== 'undefined'
      ? (window as unknown as { electronAPI?: { getPathForFile?: (file: File) => string } }).electronAPI
      : undefined);
    if (typeof api?.getPathForFile === 'function') {
      const p = api.getPathForFile(f);
      if (p) return p;
    }
    const path = (f as File & { path?: string }).path;
    if (typeof path === 'string' && path.length > 0) return path;
  }
  return null;
}

function ClipVideoThumbnail({
  src,
  seekTo,
  scrollRootElement,
  className,
  style,
}: {
  src: string;
  seekTo: number;
  scrollRootElement?: HTMLElement | null;
  className?: string;
  style?: React.CSSProperties;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => setIsVisible(entry?.isIntersecting ?? false),
      { root: scrollRootElement ?? null, rootMargin: '100px', threshold: 0 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRootElement]);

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
    <div
      ref={containerRef}
      className={className}
      style={{ width: '100%', height: '100%', minHeight: 20, ...(style ?? {}) }}
    >
      {isVisible ? (
        <video ref={videoRef} src={src} muted preload="metadata" />
      ) : (
        <div style={{ width: '100%', height: '100%', background: 'rgba(255,255,255,0.1)', borderRadius: 4 }} aria-hidden />
      )}
    </div>
  );
}

const MAX_PREVIEW_TILES = 48;

function ClipVideoPreviewStrip({
  src,
  sourceStartSec,
  sourceEndSec,
  pixelsPerSecond,
  scrollRootElement,
  clipWidthPx,
}: {
  src: string;
  sourceStartSec: number;
  sourceEndSec: number;
  pixelsPerSecond: number;
  scrollRootElement?: HTMLElement | null;
  /** Timeline width of the clip in px — caps tile count for long sources. */
  clipWidthPx: number;
}) {
  const sourceDuration = Math.max(0, sourceEndSec - sourceStartSec);
  const tileBudget = Math.max(1, Math.min(MAX_PREVIEW_TILES, Math.floor(clipWidthPx / 18)));
  const previewCount = Math.min(tileBudget, Math.max(1, Math.floor(sourceDuration) + 1));
  const tileWidth = Math.max(16, pixelsPerSecond);
  const step =
    previewCount <= 1 ? 0 : Math.min(sourceDuration, sourceDuration / Math.max(1, previewCount - 1));

  return (
    <div className="editor-timeline-clip-preview-strip" aria-hidden>
      {Array.from({ length: previewCount }).map((_, i) => {
        const seekTo =
          previewCount <= 1
            ? Math.min(sourceEndSec, sourceStartSec)
            : Math.min(sourceEndSec, sourceStartSec + i * step);
        return (
          <ClipVideoThumbnail
            key={`${seekTo.toFixed(3)}-${i}`}
            className="editor-timeline-clip-preview-tile"
            style={{ width: tileWidth }}
            src={src}
            seekTo={seekTo}
            scrollRootElement={scrollRootElement}
          />
        );
      })}
    </div>
  );
}

const SNAP_THRESHOLD_PX = 4;

function IconGrip() {
  return (
    <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden>
      <circle cx="3" cy="2.5" r="1.2"/><circle cx="7" cy="2.5" r="1.2"/>
      <circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/>
      <circle cx="3" cy="11.5" r="1.2"/><circle cx="7" cy="11.5" r="1.2"/>
    </svg>
  );
}

function TrackLabel({
  kind,
  index,
  name,
  selected,
  onClick,
  title,
  hidden,
  muted,
  locked,
  onToggleHidden,
  onToggleMute,
  onToggleLock,
  onDeleteTrack,
  trackDeletable,
  trackId,
  onDragStart,
  onDragEnterTrack,
  onDragEnd,
  isDragOver,
}: {
  kind: 'video' | 'audio' | 'text';
  index: number;
  name: string;
  selected?: boolean;
  onClick?: () => void;
  title?: string;
  hidden?: boolean;
  muted?: boolean;
  locked?: boolean;
  onToggleHidden?: () => void;
  onToggleMute?: () => void;
  onToggleLock?: () => void;
  /** Remove this track row (video / text). */
  onDeleteTrack?: () => void;
  /** False when last track of this type or locked. */
  trackDeletable?: boolean;
  trackId?: string;
  onDragStart?: (trackId: string) => void;
  onDragEnterTrack?: (trackId: string) => void;
  onDragEnd?: () => void;
  isDragOver?: boolean;
}) {
  const stop = (e: React.MouseEvent) => {
    e.stopPropagation();
  };
  return (
    <div
      className={`editor-track-label editor-track-label-${kind} ${selected ? 'editor-track-label-selected' : ''} ${isDragOver ? 'editor-track-label-drag-over' : ''}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={title ?? name}
      draggable={!!trackId}
      onDragStart={trackId ? (e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart?.(trackId); } : undefined}
      onDragEnter={trackId ? (e) => { e.preventDefault(); onDragEnterTrack?.(trackId); } : undefined}
      onDragOver={(e) => e.preventDefault()}
      onDragEnd={trackId ? () => onDragEnd?.() : undefined}
    >
      {trackId && (
        <span className="editor-track-drag-handle" title="Drag to reorder">
          <IconGrip />
        </span>
      )}
      <div className="editor-track-label-main">
        <span className="editor-track-label-name">
          {kind === 'text' ? 'Text' : kind === 'audio' ? 'Audio' : 'Video'} {index}
        </span>
      </div>
      <div className="editor-track-label-controls">
        {kind === 'audio' ? (
          <>
            <button
              type="button"
              className={`editor-track-label-control-btn ${muted ? 'editor-track-label-control-btn--active' : ''}`}
              title={muted ? 'Unmute track' : 'Mute track'}
              onClick={(e) => {
                stop(e);
                onToggleMute?.();
              }}
            >
              {muted ? <IconVolumeX /> : <IconVolume2 />}
            </button>
            <button
              type="button"
              className={`editor-track-label-control-btn ${locked ? 'editor-track-label-control-btn--active' : ''}`}
              title={locked ? 'Unlock track' : 'Lock track'}
              onClick={(e) => {
                stop(e);
                onToggleLock?.();
              }}
            >
              <IconLock />
            </button>
            {onDeleteTrack ? (
              <button
                type="button"
                className="editor-track-label-control-btn editor-track-label-control-btn--danger"
                disabled={locked || trackDeletable === false}
                title={
                  locked
                    ? 'Unlock the track to delete it'
                    : trackDeletable === false
                      ? 'Cannot delete the last track of this type'
                      : 'Delete track'
                }
                onClick={(e) => {
                  stop(e);
                  if (locked || trackDeletable === false) return;
                  onDeleteTrack();
                }}
                aria-label="Delete track"
              >
                <IconTrash />
              </button>
            ) : null}
          </>
        ) : (
          <>
            <button
              type="button"
              className={`editor-track-label-control-btn ${hidden ? 'editor-track-label-control-btn--active' : ''}`}
              title={hidden ? 'Show track' : 'Hide track'}
              onClick={(e) => {
                stop(e);
                onToggleHidden?.();
              }}
            >
              {hidden ? <IconEyeOff /> : <IconEye />}
            </button>
            <button
              type="button"
              className={`editor-track-label-control-btn ${locked ? 'editor-track-label-control-btn--active' : ''}`}
              title={locked ? 'Unlock track' : 'Lock track'}
              onClick={(e) => {
                stop(e);
                onToggleLock?.();
              }}
            >
              <IconLock />
            </button>
            {onDeleteTrack ? (
              <button
                type="button"
                className="editor-track-label-control-btn editor-track-label-control-btn--danger"
                disabled={locked || trackDeletable === false}
                title={
                  locked
                    ? 'Unlock the track to delete it'
                    : trackDeletable === false
                      ? 'Cannot delete the last track of this type'
                      : 'Delete track'
                }
                onClick={(e) => {
                  stop(e);
                  if (locked || trackDeletable === false) return;
                  onDeleteTrack();
                }}
                aria-label="Delete track"
              >
                <IconTrash />
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function formatTimeMMSS(seconds: number): string {
  if (seconds < 1) {
    return `${(seconds * 1000).toFixed(0)}ms`;
  }
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const frac = seconds % 1;
  if (seconds < 10 && frac > 0.01) {
    return `${m > 0 ? `${m}:` : ''}${s}.${Math.round(frac * 10)}`;
  }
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

export interface TimelineProps {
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
  onAddTrack?: (type: TrackType) => void;
  /** Remove track and all clips on it (at least one video / audio / text track remains). */
  onDeleteTrack?: (trackId: string) => void;
  currentTime?: number;
  onSeek?: (time: number) => void;
  onPlayheadDragStart?: () => void;
  onPlayheadDragEnd?: () => void;
  onSplitClip?: (clipId: string) => void;
  onDuplicateClip?: (clipId: string) => void;
  canSplitClip?: (clipId: string) => boolean;
  pixelsPerSecond?: number;
  zoom?: number;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onWheelToZoom?: (delta: number, mouseX: number) => void;
  inPoint?: number | null;
  outPoint?: number | null;
  isPlaying?: boolean;
  /** Called when an asset is dropped from ClipBin onto a video track */
  onDropClip?: (path: string, timelineStart: number, trackId: string) => void;
  /** When set, clips show a handle to drag to the other timeline (Main ↔ Playground). */
  timelineTransferSource?: TimelineTransferSource;
  /** Drop a clip payload from the other timeline (see {@link TIMELINE_CLIP_TRANSFER_MIME}). */
  onDropTimelineClipTransfer?: (
    payload: TimelineClipTransferPayload,
    timelineStart: number,
    trackId: string
  ) => void;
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
  dragKind?: 'clip' | 'textClip' | 'audioClip';
  /** Timeline duration (seconds) for audioClip body drags */
  audioDurSec?: number;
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
  onAddTrack,
  onDeleteTrack,
  currentTime = 0,
  onSeek,
  onPlayheadDragStart,
  onPlayheadDragEnd,
  onSplitClip,
  onDuplicateClip,
  canSplitClip,
  pixelsPerSecond: pixelsPerSecondProp,
  zoom = 1,
  scrollContainerRef,
  onWheelToZoom,
  inPoint = null,
  outPoint = null,
  isPlaying = false,
  onDropClip,
  timelineTransferSource,
  onDropTimelineClipTransfer,
}) => {
  const patchTrack = useCallback(
    (trackId: string, patch: Partial<Pick<Track, 'hidden' | 'muted' | 'locked'>>) => {
      onChange({
        ...spec,
        tracks: (spec.tracks ?? []).map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
      });
    },
    [spec, onChange]
  );

  const [trackDragId, setTrackDragId] = useState<string | null>(null);
  const [trackDropId, setTrackDropId] = useState<string | null>(null);

  const handleTrackLabelDragStart = useCallback((id: string) => {
    setTrackDragId(id);
    setTrackDropId(null);
  }, []);

  const handleTrackLabelDragEnter = useCallback((id: string) => {
    setTrackDropId(id);
  }, []);

  const handleTrackLabelDragEnd = useCallback(() => {
    const dragId = trackDragId;
    const dropId = trackDropId;
    setTrackDragId(null);
    setTrackDropId(null);
    if (!dragId || !dropId || dragId === dropId) return;
    onChange({
      ...spec,
      tracks: (spec.tracks ?? []).map((t) => {
        const dragTrack = (spec.tracks ?? []).find((x) => x.id === dragId);
        const dropTrack = (spec.tracks ?? []).find((x) => x.id === dropId);
        if (!dragTrack || !dropTrack) return t;
        if (t.id === dragId) return { ...t, order: dropTrack.order };
        if (t.id === dropId) return { ...t, order: dragTrack.order };
        return t;
      }),
    });
  }, [trackDragId, trackDropId, spec, onChange]);

  const [addTrackMenuOpen, setAddTrackMenuOpen] = useState(false);
  const addTrackBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!addTrackMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (addTrackBtnRef.current && !addTrackBtnRef.current.contains(e.target as Node)) {
        setAddTrackMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [addTrackMenuOpen]);

  const rulerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  /** Scrollport node for IntersectionObserver roots (ref.current does not trigger re-subscribe). */
  const [scrollPortEl, setScrollPortEl] = useState<HTMLDivElement | null>(null);
  const labelsScrollRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const scrollSyncLockRef = useRef(false);
  /** Horizontal scroll viewport — drives visible ruler ticks and clip content culling. */
  const [hScroll, setHScroll] = useState({ left: 0, width: 0 });

  const syncLabelsFromScroll = useCallback(() => {
    const s = scrollRef.current;
    if (s) {
      setHScroll({ left: s.scrollLeft, width: s.clientWidth });
    }
    if (scrollSyncLockRef.current) return;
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
  const [dragExtentDuration, setDragExtentDuration] = useState<number>(0);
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

  const [containerWidth, setContainerWidth] = useState(0);
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      setContainerWidth(entries[0]?.contentRect.width ?? el.clientWidth);
    });
    ro.observe(el);
    setContainerWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const pixelsPerSecond = pixelsPerSecondProp ?? (() => {
    const w = containerWidth > 0 ? containerWidth : 800;
    const fitPPS = totalDuration > 0 ? (w - 8) / totalDuration : 100;
    return Math.max(1, fitPPS) * zoom;
  })();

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
  const audioTrackRefs = useRef<Map<string, HTMLDivElement>>(new Map());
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

  const getAudioTrackUnderPoint = useCallback((clientX: number, clientY: number): string | null => {
    for (const [trackId, el] of audioTrackRefs.current) {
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
      if ((e.target as HTMLElement).closest('.editor-timeline-clip-transfer-handle')) return;
      e.preventDefault();
      e.stopPropagation();
      didDragRef.current = false;
      const clip = spec.clips.find((c) => c.id === clipId);
      if (!clip || isTrackLocked(spec, clip.trackId)) return;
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
      /* flushSync so window mouseup listeners attach before mouseup of the same click (avoids stuck drag + stray moves). */
      flushSync(() => {
        setDragPreview({ start: clip.start, end: clip.end });
        setDraggingClipId(clipId);
        setIsDragging(true);
      });
    },
    [spec.clips, spec]
  );

  const handleTextClipMouseDown = useCallback(
    (e: React.MouseEvent, textClipId: string, handle: 'left' | 'right' | 'body') => {
      if ((e.target as HTMLElement).closest('.editor-timeline-clip-transfer-handle')) return;
      e.preventDefault();
      e.stopPropagation();
      didDragRef.current = false;
      const tc = (spec.textClips ?? []).find((t) => t.id === textClipId);
      if (!tc || isTrackLocked(spec, tc.trackId)) return;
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
      flushSync(() => {
        setDragPreview({ start: tc.start, end: tc.end });
        setDraggingClipId(textClipId);
        setIsDragging(true);
      });
    },
    [spec.textClips, spec]
  );

  const handleAudioClipMouseDown = useCallback(
    (e: React.MouseEvent, audioClipId: string) => {
      if ((e.target as HTMLElement).closest('.editor-timeline-clip-transfer-handle')) return;
      e.preventDefault();
      e.stopPropagation();
      didDragRef.current = false;
      const ac = (spec.audioClips ?? []).find((a) => a.id === audioClipId);
      if (!ac || isTrackLocked(spec, ac.trackId)) return;
      const dur = Math.max(0.001, ac.end - ac.start);
      dragRef.current = {
        clipId: audioClipId,
        trackId: ac.trackId,
        handle: 'body',
        startX: e.clientX,
        startStart: 0,
        startEnd: 0,
        startTimelineStart: ac.start,
        currentStart: ac.start,
        currentEnd: ac.end,
        currentTimelineStart: ac.start,
        currentTrackId: ac.trackId,
        dragKind: 'audioClip',
        audioDurSec: dur,
      };
      flushSync(() => {
        setDragPreview({ start: ac.start, end: ac.end });
        setDraggingClipId(audioClipId);
        setIsDragging(true);
      });
    },
    [spec.audioClips, spec]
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
        const rect = el.getBoundingClientRect();
        onWheelToZoom(-e.deltaY, e.clientX - rect.left + el.scrollLeft);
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
    if (!isPlaying || isDragging || isPlayheadDragging) return;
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

  useLayoutEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const s = specRef.current;
      const isTextClip = d.dragKind === 'textClip';
      const isAudioClip = d.dragKind === 'audioClip';
      const textClip = isTextClip ? (s.textClips ?? []).find((t) => t.id === d.clipId) : undefined;
      const clip = !isTextClip && !isAudioClip ? s.clips.find((c) => c.id === d.clipId) : undefined;
      const audioClip =
        isAudioClip ? (s.audioClips ?? []).find((a) => a.id === d.clipId) : undefined;
      if (!clip && !textClip && !audioClip) return;

      if (isTextClip && textClip) {
        const deltaSeconds = (e.clientX - d.startX) / pixelsPerSecond;
        if (d.handle === 'body') {
          const rawTextTarget = getTextTrackUnderPoint(e.clientX, e.clientY);
          const targetTrackId =
            rawTextTarget && !isTrackLocked(s, rawTextTarget)
              ? rawTextTarget
              : d.currentTrackId;
          d.currentTrackId = targetTrackId;
          setDragOverTrackId(targetTrackId);
          const duration = d.startEnd - d.startStart;
          /* Move by delta from grab point — not absolute time under cursor (that jumped the clip to the click). */
          let rawStart = Math.max(0, d.startStart + deltaSeconds);
          const otherText = (s.textClips ?? []).filter(
            (tc) => tc.trackId === targetTrackId && tc.id !== d.clipId
          );
          const snapPoints = getSnapPoints([], totalDuration, currentTimeRef.current, otherText);
          const thresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;
          const movedPx = Math.abs(deltaSeconds) * pixelsPerSecond;
          let useStart = rawStart;
          if (movedPx >= 2) {
            const { value: snappedTime, snapped } = snapToNearest(rawStart, snapPoints, thresholdSec);
            if (snapped) setSnapLineTime(snappedTime);
            else setSnapLineTime(null);
            useStart = snapped ? snappedTime : rawStart;
          } else {
            setSnapLineTime(null);
          }
          const newStart = useStart;
          const newEnd = newStart + duration;
          if (newEnd - newStart >= 0.5) {
            if (Math.abs(deltaSeconds) * pixelsPerSecond >= 2) didDragRef.current = true;
            d.currentStart = newStart;
            d.currentEnd = newEnd;
            d.currentTimelineStart = newStart;
            setDragExtentDuration((prev) => Math.max(prev, newEnd + 5));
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

      if (isAudioClip && audioClip && d.handle === 'body') {
        const deltaSeconds = (e.clientX - d.startX) / pixelsPerSecond;
        const rawAudioTarget = getAudioTrackUnderPoint(e.clientX, e.clientY);
        const targetTrackId =
          rawAudioTarget && !isTrackLocked(s, rawAudioTarget) ? rawAudioTarget : d.currentTrackId;
        d.currentTrackId = targetTrackId;
        setDragOverTrackId(targetTrackId);
        const dur = d.audioDurSec ?? audioClip.end - audioClip.start;
        let rawStart = Math.max(0, d.startTimelineStart + deltaSeconds);
        const otherAudio = getAudioClipsForTrack(s, targetTrackId).filter((a) => a.id !== d.clipId);
        const snapPoints = getSnapPoints(
          otherAudio.map((a) => ({
            timelineStart: a.start,
            start: 0,
            end: a.end - a.start,
          })),
          totalDuration,
          currentTimeRef.current
        );
        const thresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;
        const movedPxAudio = Math.abs(deltaSeconds) * pixelsPerSecond;
        let newStart = rawStart;
        if (movedPxAudio >= 2) {
          const { value: snappedTime, snapped } = snapToNearest(rawStart, snapPoints, thresholdSec);
          if (snapped) setSnapLineTime(snappedTime);
          else setSnapLineTime(null);
          newStart = Math.max(0, snapped ? snappedTime : rawStart);
        } else {
          setSnapLineTime(null);
        }
        const newEnd = newStart + dur;
        if (movedPxAudio >= 2) didDragRef.current = true;
        d.currentTimelineStart = newStart;
        d.currentStart = newStart;
        d.currentEnd = newEnd;
        setDragExtentDuration((prev) => Math.max(prev, newEnd + 5));
        setDragPreview({ start: newStart, end: newEnd });
        return;
      }

      if (d.handle === 'body') {
        const deltaSeconds = (e.clientX - d.startX) / pixelsPerSecond;
        const rawVideoTarget = getVideoTrackUnderPoint(e.clientX, e.clientY);
        if (rawVideoTarget && !isTrackLocked(s, rawVideoTarget)) {
          d.currentTrackId = rawVideoTarget;
        } else if (!rawVideoTarget) {
          d.currentTrackId = d.trackId;
        }
        setDragOverTrackId(
          rawVideoTarget && !isTrackLocked(s, rawVideoTarget) ? rawVideoTarget : null
        );
        /* Move by delta from grab — not absolute time under cursor (that snapped the clip start to the click). */
        let rawTimelineStart = Math.max(0, d.startTimelineStart + deltaSeconds);
        const trackClips = spec.clips.filter((c) => c.trackId === d.currentTrackId && c.id !== d.clipId);
        const totalDur = Math.max(...trackClips.map((c) => c.timelineStart + (c.end - c.start)), 0);
        const snapPoints = getSnapPoints(trackClips, totalDur, currentTimeRef.current);
        const thresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;
        const movedPxVideo = Math.abs(deltaSeconds) * pixelsPerSecond;
        let useTime = rawTimelineStart;
        if (movedPxVideo >= 2) {
          const { value: snappedTime, snapped } = snapToNearest(rawTimelineStart, snapPoints, thresholdSec);
          if (snapped) setSnapLineTime(snappedTime);
          else setSnapLineTime(null);
          useTime = snapped ? snappedTime : rawTimelineStart;
        } else {
          setSnapLineTime(null);
        }
        if (movedPxVideo >= 2) didDragRef.current = true;
        d.currentTimelineStart = useTime;
        const clipDur = d.currentEnd - d.currentStart;
        setDragExtentDuration((prev) => Math.max(prev, useTime + clipDur + 5));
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
      setDragExtentDuration(0);
      if (d) {
        const s = specRef.current;
        if (d.dragKind === 'textClip') {
          const trackChanged = d.currentTrackId !== d.trackId;
          const timeChanged = d.currentStart !== d.startStart || d.currentEnd !== d.startEnd;
          if (
            (trackChanged || timeChanged) &&
            !isTrackLocked(s, d.currentTrackId)
          ) {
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
        } else if (d.dragKind === 'audioClip') {
          const ac = (s.audioClips ?? []).find((a) => a.id === d.clipId);
          const moved =
            ac != null &&
            (d.currentTimelineStart !== d.startTimelineStart || d.currentTrackId !== d.trackId);
          if (moved && ac && !isTrackLocked(s, d.currentTrackId)) {
            const delta = d.currentTimelineStart - d.startTimelineStart;
            const dur = d.audioDurSec ?? (ac.end - ac.start);
            const newStart = d.currentTimelineStart;
            const newEnd = newStart + dur;
            let clips = s.clips;
            if (ac.linkedClipId) {
              clips = clips.map((c) =>
                c.id === ac.linkedClipId ? { ...c, timelineStart: c.timelineStart + delta } : c
              );
            }
            const audioClips = (s.audioClips ?? []).map((a) =>
              a.id === d.clipId ? { ...a, start: newStart, end: newEnd, trackId: d.currentTrackId } : a
            );
            onChange({ ...s, clips, audioClips });
          }
        } else if (d.handle === 'body' && (d.currentTimelineStart !== d.startTimelineStart || d.currentTrackId !== d.trackId)) {
          if (isTrackLocked(s, d.currentTrackId)) {
            /* noop */
          } else {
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
          }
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
  }, [
    isDragging,
    onChange,
    pixelsPerSecond,
    totalDuration,
    getVideoTrackUnderPoint,
    getTextTrackUnderPoint,
    getAudioTrackUnderPoint,
  ]);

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

  const effectiveDuration = Math.max(totalDuration, dragExtentDuration);
  const totalWidth = effectiveDuration * pixelsPerSecond;

  useLayoutEffect(() => {
    const s = scrollRef.current;
    if (s) setHScroll({ left: s.scrollLeft, width: s.clientWidth });
  }, [totalWidth, totalDuration]);

  const visibleTimeRange = useMemo(() => {
    const pps = Math.max(0.01, pixelsPerSecond);
    const vw = hScroll.width > 0 ? hScroll.width : 1200;
    const sl = hScroll.left;
    const padSec = 5;
    return {
      start: Math.max(0, sl / pps - padSec),
      end: Math.min(totalDuration, (sl + vw) / pps + padSec),
    };
  }, [hScroll.left, hScroll.width, pixelsPerSecond, totalDuration]);

  const rulerMarks = useMemo(() => {
    const marks: React.ReactNode[] = [];
    const vw = hScroll.width > 0 ? hScroll.width : 1200;
    const sl = hScroll.left;
    const pps = Math.max(0.01, pixelsPerSecond);
    const visibleStart = Math.max(0, sl / pps - 1);
    const visibleEnd = (sl + vw) / pps + 1;

    // Choose interval so major labels are ~80–160px apart (DaVinci-style density)
    const MIN_LABEL_PX = 80;
    // Candidate intervals in seconds: sub-second, seconds, minutes
    const CANDIDATES = [
      1/30, 1/10, 1/5, 1/2, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600,
    ];
    const majorInterval = CANDIDATES.find((c) => c * pps >= MIN_LABEL_PX) ?? 3600;
    // Minor ticks: 4–5 divisions per major interval
    const MINOR_DIVS = [4, 5, 2, 10];
    let minorInterval = majorInterval;
    for (const div of MINOR_DIVS) {
      const candidate = majorInterval / div;
      if (candidate * pps >= 8) { minorInterval = candidate; break; }
    }

    // Emit ticks
    const tStart = Math.floor(visibleStart / minorInterval) * minorInterval;
    for (let t = tStart; t <= visibleEnd + 1e-9; t += minorInterval) {
      const rounded = Math.round(t * 1e6) / 1e6;
      if (rounded < 0) continue;
      const isMajor = Math.abs(Math.round(rounded / majorInterval) * majorInterval - rounded) < minorInterval * 0.01;
      marks.push(
        <div
          key={rounded}
          className={`editor-timeline-mark ${isMajor ? 'editor-timeline-mark-major' : 'editor-timeline-mark-minor'}`}
          style={{ left: `${rounded * pps}px` }}
        >
          {isMajor ? formatTimeMMSS(rounded) : null}
        </div>
      );
    }
    return marks;
  }, [totalDuration, pixelsPerSecond, hScroll.left, hScroll.width]);

  useEffect(() => {
    const el = playheadRef.current;
    if (!el) return;
    if (isPlaying) return; // While playing, the RAF loop below handles this
    const left = Math.max(0, Math.min(totalWidth, currentTime * pixelsPerSecond));
    el.style.transform = `translateX(${left}px)`;
  }, [isPlaying, currentTime, pixelsPerSecond, totalWidth]);

  useEffect(() => {
    const el = playheadRef.current;
    if (!el || !isPlaying) return;
    let raf = 0;
    const tick = () => {
      // Read from module-level state — no React involvement, no playerRef read
      const t = playheadState.position;
      const left = Math.max(0, Math.min(totalWidth, t * pixelsPerSecond));
      el.style.transform = `translateX(${left}px)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, pixelsPerSecond, totalWidth]);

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

  /** Move the playhead DOM element immediately (bypasses React/throttle delay). */
  const movePlayheadTo = useCallback(
    (time: number) => {
      const el = playheadRef.current;
      if (!el) return;
      const left = Math.max(0, Math.min(totalWidth, time * pixelsPerSecond));
      el.style.transform = `translateX(${left}px)`;
      // Keep module-level state in sync so any other RAF reader sees the right position
      playheadState.position = time;
    },
    [totalWidth, pixelsPerSecond]
  );

  const handleRulerClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const scrollEl = scrollRef.current;
      if (!scrollEl || !onSeek || totalDuration <= 0) return;
      const rect = scrollEl.getBoundingClientRect();
      const time = computeTimeFromClick(e.clientX, rect);
      movePlayheadTo(time);
      onSeek(time);
    },
    [onSeek, totalDuration, computeTimeFromClick, movePlayheadTo]
  );

  const handleScrubStart = useCallback(
    (e: React.MouseEvent) => {
      const scrollEl = scrollRef.current;
      if (!scrollEl || !onSeek || totalDuration <= 0) return;
      const rect = scrollEl.getBoundingClientRect();
      const time = computeTimeFromClick(e.clientX, rect);
      movePlayheadTo(time);
      onSeek(time);
      setIsPlayheadDragging(true);
      onPlayheadDragStart?.();
    },
    [onSeek, totalDuration, computeTimeFromClick, onPlayheadDragStart, movePlayheadTo]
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
      if ((e.target as HTMLElement).closest('.editor-timeline-clip, .editor-timeline-audio, .editor-timeline-caption, .editor-timeline-overlay, .editor-timeline-text-clip')) return;
      e.preventDefault();
      handleScrubStart(e);
    },
    [handleScrubStart]
  );

  const handleTrackContentClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!onSeek || totalDuration <= 0) return;
      const scrollEl = scrollRef.current;
      if (!scrollEl) return;
      const rect = scrollEl.getBoundingClientRect();
      const time = computeTimeFromClick(e.clientX, rect);
      movePlayheadTo(time);
      onSeek(time);
    },
    [onSeek, totalDuration, computeTimeFromClick, movePlayheadTo]
  );

  const onVideoClipTransferDragStart = useCallback(
    (e: React.DragEvent, clip: Clip) => {
      if (!timelineTransferSource) return;
      e.stopPropagation();
      const linked = (spec.audioClips ?? []).find((a) => a.linkedClipId === clip.id);
      const payload: TimelineClipTransferPayload = linked
        ? { source: timelineTransferSource, kind: 'video', clip, linkedAudio: linked }
        : { source: timelineTransferSource, kind: 'video', clip };
      e.dataTransfer.setData(TIMELINE_CLIP_TRANSFER_MIME, serializeTimelineClipTransfer(payload));
      e.dataTransfer.effectAllowed = 'copyMove';
    },
    [spec.audioClips, timelineTransferSource]
  );

  const onAudioClipTransferDragStart = useCallback(
    (e: React.DragEvent, audioClip: AudioClip) => {
      if (!timelineTransferSource || audioClip.linkedClipId) return;
      e.stopPropagation();
      const payload: TimelineClipTransferPayload = {
        source: timelineTransferSource,
        kind: 'audio',
        clip: audioClip,
      };
      e.dataTransfer.setData(TIMELINE_CLIP_TRANSFER_MIME, serializeTimelineClipTransfer(payload));
      e.dataTransfer.effectAllowed = 'copyMove';
    },
    [timelineTransferSource]
  );

  const onTextClipTransferDragStart = useCallback(
    (e: React.DragEvent, tc: TextClip) => {
      if (!timelineTransferSource) return;
      e.stopPropagation();
      const payload: TimelineClipTransferPayload = {
        source: timelineTransferSource,
        kind: 'text',
        clip: tc,
      };
      e.dataTransfer.setData(TIMELINE_CLIP_TRANSFER_MIME, serializeTimelineClipTransfer(payload));
      e.dataTransfer.effectAllowed = 'copyMove';
    },
    [timelineTransferSource]
  );

  const isAssetDrag = useCallback((e: React.DragEvent) => {
    const types = e.dataTransfer.types;
    return types.includes('application/x-sam-video-path') || types.includes('Files');
  }, []);

  const isTimelineTransferDrag = useCallback((e: React.DragEvent) => {
    return e.dataTransfer.types.includes(TIMELINE_CLIP_TRANSFER_MIME);
  }, []);

  const handleTrackDragEnter = useCallback(
    (e: React.DragEvent, trackId: string) => {
      if (isTrackLocked(spec, trackId)) return;
      if (
        timelineTransferSource &&
        onDropTimelineClipTransfer &&
        isTimelineTransferDrag(e)
      ) {
        e.preventDefault();
        setDragOverTrackId(trackId);
        return;
      }
      if (!onDropClip || !isAssetDrag(e)) return;
      e.preventDefault();
      setDragOverTrackId(trackId);
    },
    [onDropClip, isAssetDrag, isTimelineTransferDrag, isTrackLocked, onDropTimelineClipTransfer, spec, timelineTransferSource]
  );

  const handleTrackDragOver = useCallback(
    (e: React.DragEvent, trackId: string) => {
      if (isTrackLocked(spec, trackId)) return;
      if (
        timelineTransferSource &&
        onDropTimelineClipTransfer &&
        isTimelineTransferDrag(e)
      ) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDragOverTrackId(trackId);
        return;
      }
      if (!onDropClip) return;
      if (isAssetDrag(e)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDragOverTrackId(trackId);
      }
    },
    [onDropClip, isAssetDrag, isTimelineTransferDrag, isTrackLocked, onDropTimelineClipTransfer, spec, timelineTransferSource]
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
      if (isTrackLocked(spec, trackId)) return;

      const transferRaw = e.dataTransfer.getData(TIMELINE_CLIP_TRANSFER_MIME);
      if (transferRaw && onDropTimelineClipTransfer && timelineTransferSource) {
        const payload = parseTimelineClipTransfer(transferRaw);
        if (payload && payload.source !== timelineTransferSource) {
          const tr = spec.tracks?.find((t) => t.id === trackId);
          if (payload.kind === 'video' && tr?.type !== 'video') return;
          if (payload.kind === 'audio' && tr?.type !== 'audio') return;
          if (payload.kind === 'text' && tr?.type !== 'text') return;
          const scrollEl = scrollRef.current;
          if (!scrollEl) return;
          const rect = scrollEl.getBoundingClientRect();
          const timelineStart = computeTimeFromClick(e.clientX, rect);
          onDropTimelineClipTransfer(payload, Math.max(0, timelineStart), trackId);
        }
        return;
      }

      const path = resolveDroppedAssetPath(e);
      if (!path || !onDropClip) return;
      const scrollEl = scrollRef.current;
      if (!scrollEl) return;
      const rect = scrollEl.getBoundingClientRect();
      const timelineStart = computeTimeFromClick(e.clientX, rect);
      onDropClip(path, Math.max(0, timelineStart), trackId);
    },
    [computeTimeFromClick, isTrackLocked, onDropClip, onDropTimelineClipTransfer, spec, timelineTransferSource]
  );

  if (totalDuration <= 0) {
    const videoTracks = getVideoTracks(spec);
    const audioTracks = getAudioTracks(spec);
    const textTracks = getTextTracks(spec);
    return (
      <div className="editor-timeline">
        <div className="editor-timeline-container">
          <div className="editor-timeline-labels">
            <div className="editor-timeline-ruler-spacer">
              {onAddTrack && (
                <div className="editor-track-add-wrap" ref={addTrackBtnRef}>
                  <button
                    type="button"
                    className="editor-track-add-btn editor-track-add-btn--top"
                    onClick={() => setAddTrackMenuOpen((o) => !o)}
                    title="Add track"
                  >
                    + Track
                  </button>
                  {addTrackMenuOpen && (
                    <div className="editor-track-type-menu">
                      {(['video', 'audio', 'text'] as TrackType[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className="editor-track-type-item"
                          onClick={() => { onAddTrack(t); setAddTrackMenuOpen(false); }}
                        >
                          {t === 'video' ? '🎬' : t === 'audio' ? '🎵' : '📝'}{' '}
                          {t.charAt(0).toUpperCase() + t.slice(1)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div
              className="editor-timeline-labels-scroll"
              ref={labelsScrollRef}
              onScroll={syncScrollFromLabels}
            >
              {videoTracks.map((t, idx) => (
                <TrackLabel
                  key={t.id}
                  kind="video"
                  index={idx + 1}
                  name={t.name ?? t.id}
                  hidden={t.hidden}
                  locked={t.locked}
                  onToggleHidden={() => patchTrack(t.id, { hidden: !t.hidden })}
                  onToggleLock={() => patchTrack(t.id, { locked: !t.locked })}
                  onDeleteTrack={onDeleteTrack ? () => onDeleteTrack(t.id) : undefined}
                  trackDeletable={specCanDeleteTrack(spec, t.id)}
                />
              ))}
              {audioTracks.map((t, idx) => (
                <TrackLabel
                  key={t.id}
                  kind="audio"
                  index={idx + 1}
                  name={t.name ?? t.id}
                  muted={t.muted}
                  locked={t.locked}
                  onToggleMute={() => patchTrack(t.id, { muted: !t.muted })}
                  onToggleLock={() => patchTrack(t.id, { locked: !t.locked })}
                  onDeleteTrack={onDeleteTrack ? () => onDeleteTrack(t.id) : undefined}
                  trackDeletable={specCanDeleteTrack(spec, t.id)}
                />
              ))}
              {textTracks.map((t, idx) => (
                <TrackLabel
                  key={t.id}
                  kind="text"
                  index={idx + 1}
                  name={t.name ?? t.id}
                  hidden={t.hidden}
                  locked={t.locked}
                  onToggleHidden={() => patchTrack(t.id, { hidden: !t.hidden })}
                  onToggleLock={() => patchTrack(t.id, { locked: !t.locked })}
                  onDeleteTrack={onDeleteTrack ? () => onDeleteTrack(t.id) : undefined}
                  trackDeletable={specCanDeleteTrack(spec, t.id)}
                />
              ))}
            </div>
          </div>
          <div
            ref={(el) => {
              (scrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
              if (scrollContainerRef) (scrollContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
              setScrollPortEl(el);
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
                    className={`editor-timeline-track-content editor-timeline-track-dropzone ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''} ${isTrackLocked(spec, track.id) ? 'editor-timeline-track-content--locked' : ''}`}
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
              {audioTracks.map((track) => (
                <div
                  key={track.id}
                  ref={(el) => {
                    if (el) audioTrackRefs.current.set(track.id, el);
                    else audioTrackRefs.current.delete(track.id);
                  }}
                  className="editor-timeline-track"
                  data-track-id={track.id}
                  data-track-type="audio"
                >
                  <div
                    className={`editor-timeline-track-content editor-timeline-track-dropzone ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''} ${isTrackLocked(spec, track.id) ? 'editor-timeline-track-content--locked' : ''}`}
                    style={{ minWidth: 200 }}
                    onDragEnter={(e) => handleTrackDragEnter(e, track.id)}
                    onDragOver={(e) => handleTrackDragOver(e, track.id)}
                    onDragLeave={handleTrackDragLeave}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
                  >
                    <p className="editor-empty-hint">Drag audio or media here</p>
                  </div>
                </div>
              ))}
              {textTracks.map((track) => (
                <div key={track.id} className="editor-timeline-track">
                  <div
                    className={`editor-timeline-track-content editor-timeline-track-dropzone ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''}`}
                    style={{ minWidth: 200 }}
                    onDragEnter={(e) => handleTrackDragEnter(e, track.id)}
                    onDragOver={(e) => handleTrackDragOver(e, track.id)}
                    onDragLeave={handleTrackDragLeave}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
                  />
                </div>
              ))}
            </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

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
          <div className="editor-timeline-ruler-spacer">
            {onAddTrack && (
              <div className="editor-track-add-wrap" ref={addTrackBtnRef}>
                <button
                  type="button"
                  className="editor-track-add-btn editor-track-add-btn--top"
                  onClick={() => setAddTrackMenuOpen((o) => !o)}
                  title="Add track"
                >
                  + Track
                </button>
                {addTrackMenuOpen && (
                  <div className="editor-track-type-menu">
                    {(['video', 'audio', 'text'] as TrackType[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        className="editor-track-type-item"
                        onClick={() => { onAddTrack(t); setAddTrackMenuOpen(false); }}
                      >
                        {t === 'video' ? '🎬' : t === 'audio' ? '🎵' : '📝'}{' '}
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div
            className="editor-timeline-labels-scroll"
            ref={labelsScrollRef}
            onScroll={syncScrollFromLabels}
          >
          {getVideoTracks(spec).map((track, idx) => (
            <TrackLabel
              key={track.id}
              kind="video"
              index={idx + 1}
              name={track.name ?? track.id}
              selected={selectedTrackId === track.id}
              onClick={() => onSelectTrack?.(selectedTrackId === track.id ? null : track.id)}
              title={track.name ?? 'Video track'}
              hidden={track.hidden}
              locked={track.locked}
              onToggleHidden={() => patchTrack(track.id, { hidden: !track.hidden })}
              onToggleLock={() => patchTrack(track.id, { locked: !track.locked })}
              onDeleteTrack={onDeleteTrack ? () => onDeleteTrack(track.id) : undefined}
              trackDeletable={specCanDeleteTrack(spec, track.id)}
              trackId={track.id}
              onDragStart={handleTrackLabelDragStart}
              onDragEnterTrack={handleTrackLabelDragEnter}
              onDragEnd={handleTrackLabelDragEnd}
              isDragOver={trackDropId === track.id && trackDragId !== track.id}
            />
          ))}
          {getAudioTracks(spec).map((track, idx) => {
            const isSelected = selectedTrackId === track.id;
            const vol = track.volume ?? 1;
            const muted = track.muted;
            const locked = track.locked;
            const isAudioDragOver = trackDropId === track.id && trackDragId !== track.id;
            return (
              <div
                key={track.id}
                className={`editor-track-label editor-track-label-audio editor-track-label-audio-with-volume ${isSelected ? 'editor-track-label-selected' : ''} ${isAudioDragOver ? 'editor-track-label-drag-over' : ''}`}
                onClick={() => onSelectTrack?.(isSelected ? null : track.id)}
                role="button"
                tabIndex={0}
                title={track.name ?? 'Audio track'}
                draggable
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; handleTrackLabelDragStart(track.id); }}
                onDragEnter={(e) => { e.preventDefault(); handleTrackLabelDragEnter(track.id); }}
                onDragOver={(e) => e.preventDefault()}
                onDragEnd={handleTrackLabelDragEnd}
              >
                <span className="editor-track-drag-handle" title="Drag to reorder">
                  <IconGrip />
                </span>
                <div className="editor-track-label-main">
                  <span className="editor-track-label-name">
                    Audio {idx + 1}
                  </span>
                </div>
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
                <div className="editor-track-label-controls">
                  <button
                    type="button"
                    className={`editor-track-label-control-btn ${muted ? 'editor-track-label-control-btn--active' : ''}`}
                    title={muted ? 'Unmute track' : 'Mute track'}
                    onClick={(e) => {
                      e.stopPropagation();
                      patchTrack(track.id, { muted: !muted });
                    }}
                  >
                    {muted ? <IconVolumeX /> : <IconVolume2 />}
                  </button>
                  <button
                    type="button"
                    className={`editor-track-label-control-btn ${locked ? 'editor-track-label-control-btn--active' : ''}`}
                    title={locked ? 'Unlock track' : 'Lock track'}
                    onClick={(e) => {
                      e.stopPropagation();
                      patchTrack(track.id, { locked: !locked });
                    }}
                  >
                    <IconLock />
                  </button>
                  {onDeleteTrack ? (
                    <button
                      type="button"
                      className="editor-track-label-control-btn editor-track-label-control-btn--danger"
                      disabled={locked || !specCanDeleteTrack(spec, track.id)}
                      title={
                        locked
                          ? 'Unlock the track to delete it'
                          : !specCanDeleteTrack(spec, track.id)
                            ? 'Cannot delete the last track of this type'
                            : 'Delete track'
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        if (locked || !specCanDeleteTrack(spec, track.id)) return;
                        onDeleteTrack(track.id);
                      }}
                      aria-label="Delete track"
                    >
                      <IconTrash />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
          {getTextTracks(spec).map((track, idx) => (
            <TrackLabel
              key={track.id}
              kind="text"
              index={idx + 1}
              name={track.name ?? track.id}
              selected={selectedTrackId === track.id}
              onClick={() => onSelectTrack?.(selectedTrackId === track.id ? null : track.id)}
              title={track.name ?? 'Text track'}
              hidden={track.hidden}
              locked={track.locked}
              onToggleHidden={() => patchTrack(track.id, { hidden: !track.hidden })}
              onToggleLock={() => patchTrack(track.id, { locked: !track.locked })}
              onDeleteTrack={onDeleteTrack ? () => onDeleteTrack(track.id) : undefined}
              trackDeletable={specCanDeleteTrack(spec, track.id)}
              trackId={track.id}
              onDragStart={handleTrackLabelDragStart}
              onDragEnterTrack={handleTrackLabelDragEnter}
              onDragEnd={handleTrackLabelDragEnd}
              isDragOver={trackDropId === track.id && trackDragId !== track.id}
            />
          ))}
          </div>
        </div>
        <div
          ref={(el) => {
            (scrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            if (scrollContainerRef) (scrollContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            setScrollPortEl(el);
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
                ref={playheadRef}
                className="editor-timeline-playhead"
                style={{ transform: 'translateX(0px)' }}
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
                      className={`editor-timeline-track-content editor-timeline-track-dropzone ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''} ${isTrackLocked(spec, track.id) ? 'editor-timeline-track-content--locked' : ''}`}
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
                        const timelineEnd = timelineStart + clipDuration;
                        const clipInViewport =
                          timelineEnd >= visibleTimeRange.start && timelineStart <= visibleTimeRange.end;
                        return (
                          <div
                            key={clip.id}
                            className={`editor-timeline-clip ${isImageClip(clip) ? 'editor-timeline-clip-image' : ''} ${(selectedClipIds ? selectedClipIds.has(clip.id) : selectedClipId === clip.id) ? 'editor-timeline-clip-selected' : ''} ${isBodyDragging ? 'editor-timeline-clip-dragging' : ''}`}
                            style={{
                              left: `${leftPx}px`,
                              width: `${widthPx}px`,
                            }}
                            onMouseDown={(e) => {
                              if ((e.target as HTMLElement).closest('.editor-timeline-clip-handle')) return;
                              handleClipMouseDown(e, clip.id, 'body');
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              (e.currentTarget as HTMLElement).focus();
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
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') { onSelectClip?.(clip.id); return; }
                              if ((e.key === 'Delete' || e.key === 'Backspace') && !isTrackLocked(spec, clip.trackId)) {
                                e.preventDefault();
                                e.stopPropagation();
                                removeClip(clip.id);
                              }
                            }}
                          >
                            {timelineTransferSource && widthPx >= 18 && (
                              <button
                                type="button"
                                className="editor-timeline-clip-transfer-handle"
                                draggable
                                title="Drag to the other timeline"
                                aria-label="Drag clip to the other timeline"
                                onMouseDown={(e) => e.stopPropagation()}
                                onDragStart={(e) => onVideoClipTransferDragStart(e, clip)}
                              >
                                <span aria-hidden>↔</span>
                              </button>
                            )}
                            <div
                              className="editor-timeline-clip-handle editor-handle-left"
                              onMouseDown={(e) => handleClipMouseDown(e, clip.id, 'left')}
                            />
                            {widthPx >= 24 &&
                              clipInViewport &&
                              (isImageClip(clip) ? (
                                <div className="editor-timeline-clip-preview editor-timeline-clip-preview-image">
                                  <img src={getFileUrl(clip.videoPath)} alt="" />
                                </div>
                              ) : (
                                <div>
                                  <ClipVideoPreviewStrip
                                    src={getFileUrl(clip.videoPath)}
                                    sourceStartSec={start}
                                    sourceEndSec={end}
                                    pixelsPerSecond={pixelsPerSecond}
                                    scrollRootElement={scrollPortEl}
                                    clipWidthPx={widthPx}
                                  />
                                </div>
                              ))}
                            <span className="editor-timeline-clip-label">
                              {clip.videoPath.split(/[/\\]/).pop()}
                            </span>
                            <div
                              className="editor-timeline-clip-handle editor-handle-right"
                              onMouseDown={(e) => handleClipMouseDown(e, clip.id, 'right')}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {getAudioTracks(spec).map((track) => (
                <div
                  key={track.id}
                  ref={(el) => {
                    if (el) audioTrackRefs.current.set(track.id, el);
                    else audioTrackRefs.current.delete(track.id);
                  }}
                  className="editor-timeline-track"
                  data-track-id={track.id}
                  data-track-type="audio"
                >
                  <div
                    className={`editor-timeline-track-content editor-timeline-track-dropzone ${selectedTrackId === track.id ? 'editor-timeline-track-audio-selected' : ''} ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''} ${isTrackLocked(spec, track.id) ? 'editor-timeline-track-content--locked' : ''}`}
                    style={{ minWidth: totalWidth }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('.editor-timeline-audio')) return;
                      onSelectTrack?.(selectedTrackId === track.id ? null : track.id);
                      handleTrackContentClick(e);
                    }}
                    onMouseDown={handleTrackContentMouseDown}
                    onDragEnter={(e) => handleTrackDragEnter(e, track.id)}
                    onDragOver={(e) => handleTrackDragOver(e, track.id)}
                    onDragLeave={handleTrackDragLeave}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
                  >
                    {getAudioClipsForTrack(spec, track.id).map((audioClip) => {
                const isThisAudioDragging =
                  draggingClipId === audioClip.id && dragPreview != null;
                const timelineStart = isThisAudioDragging ? dragPreview!.start : audioClip.start;
                const timelineEnd = isThisAudioDragging ? dragPreview!.end : audioClip.end;
                const leftPx = timelineStart * pixelsPerSecond;
                const audioDurationSec = timelineEnd - timelineStart;
                const widthPx = Math.max(8, audioDurationSec * pixelsPerSecond);
                const { trimStartSec, trimEndSecExclusive } = getAudioClipWaveformTrimSeconds(audioClip);
                const isAudioSelected = selectedAudioClipId === audioClip.id;
                const showWaveform = widthPx >= 16;
                const audioInViewport =
                  timelineEnd >= visibleTimeRange.start && timelineStart <= visibleTimeRange.end;
                return (
                  <div
                    key={audioClip.id}
                    className={`editor-timeline-audio ${showWaveform && audioInViewport ? 'editor-timeline-audio-has-waveform' : ''} ${isAudioSelected ? 'editor-timeline-audio-selected' : ''} ${isThisAudioDragging ? 'editor-timeline-audio-dragging' : ''}`}
                    style={{
                      left: `${leftPx}px`,
                      width: `${widthPx}px`,
                    }}
                    onMouseDown={(e) => handleAudioClipMouseDown(e, audioClip.id)}
                    onClick={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as HTMLElement).focus();
                      if (isTrackLocked(spec, track.id)) return;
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
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { onSelectAudioClip?.(audioClip.id); return; }
                      if ((e.key === 'Delete' || e.key === 'Backspace') && !isTrackLocked(spec, track.id)) {
                        e.preventDefault();
                        e.stopPropagation();
                        removeAudioClip(audioClip.id);
                      }
                    }}
                  >
                    {timelineTransferSource && !audioClip.linkedClipId && widthPx >= 18 && (
                      <button
                        type="button"
                        className="editor-timeline-clip-transfer-handle editor-timeline-clip-transfer-handle--audio"
                        draggable
                        title="Drag to the other timeline"
                        aria-label="Drag audio clip to the other timeline"
                        onMouseDown={(e) => e.stopPropagation()}
                        onDragStart={(e) => onAudioClipTransferDragStart(e, audioClip)}
                      >
                        <span aria-hidden>↔</span>
                      </button>
                    )}
                    {showWaveform && audioInViewport && (
                      <AudioWaveform
                        src={getFileUrl(audioClip.audioPath)}
                        filePath={audioClip.audioPath}
                        trimStartSec={trimStartSec}
                        trimEndSecExclusive={trimEndSecExclusive}
                        className="editor-timeline-audio-waveform"
                        scrollRootElement={scrollPortEl}
                        layoutWidthPx={widthPx}
                      />
                    )}
                    <span className="editor-timeline-audio-label">
                      {audioClip.audioPath.split(/[/\\]/).pop()}
                    </span>
                    </div>
                  );
                })}
                  </div>
                </div>
              ))}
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
                    className={`editor-timeline-track-content editor-timeline-track-dropzone ${selectedTrackId === track.id ? 'editor-timeline-track-audio-selected' : ''} ${dragOverTrackId === track.id ? 'editor-timeline-track-dropzone--active' : ''} ${isTrackLocked(spec, track.id) ? 'editor-timeline-track-content--locked' : ''}`}
                    style={{ minWidth: totalWidth }}
                    onClick={(e) => {
                      onSelectTrack?.(selectedTrackId === track.id ? null : track.id);
                      handleTrackContentClick(e);
                    }}
                    onMouseDown={handleTrackContentMouseDown}
                    onDragEnter={(e) => handleTrackDragEnter(e, track.id)}
                    onDragOver={(e) => handleTrackDragOver(e, track.id)}
                    onDragLeave={handleTrackDragLeave}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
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
                          onMouseDown={(e) => {
                            if ((e.target as HTMLElement).closest('.editor-timeline-clip-handle')) return;
                            if ((e.target as HTMLElement).closest('.editor-timeline-clip-transfer-handle')) return;
                            handleTextClipMouseDown(e, tc.id, 'body');
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            (e.currentTarget as HTMLElement).focus();
                            if ((e.target as HTMLElement).closest('.editor-timeline-clip-handle')) return;
                            onSelectTextClip?.(isSelected ? null : tc.id);
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { onSelectTextClip?.(isSelected ? null : tc.id); return; }
                            if ((e.key === 'Delete' || e.key === 'Backspace') && !isTrackLocked(spec, tc.trackId)) {
                              e.preventDefault();
                              e.stopPropagation();
                              removeTextClip(tc.id);
                            }
                          }}
                        >
                          {timelineTransferSource && widthPx >= 18 && (
                            <button
                              type="button"
                              className="editor-timeline-clip-transfer-handle"
                              draggable
                              title="Drag to the other timeline"
                              aria-label="Drag text clip to the other timeline"
                              onMouseDown={(e) => e.stopPropagation()}
                              onDragStart={(e) => onTextClipTransferDragStart(e, tc)}
                            >
                              <span aria-hidden>↔</span>
                            </button>
                          )}
                          <div
                            className="editor-timeline-clip-handle editor-handle-left"
                            onMouseDown={(e) => handleTextClipMouseDown(e, tc.id, 'left')}
                          />
                          <span className="editor-timeline-text-clip-label">
                            {label.slice(0, 20)}
                            {label.length > 20 ? '…' : ''}
                          </span>
                          <div
                            className="editor-timeline-clip-handle editor-handle-right"
                            onMouseDown={(e) => handleTextClipMouseDown(e, tc.id, 'right')}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const Timeline = React.memo(TimelineInner);
