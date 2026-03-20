import React, { useCallback, useRef, useState } from 'react';
import type { EditSpec } from './types';
import { getVideoTracks, getAudioTracks, getClipsForTrack, getAudioClipsForTrack } from './spec-utils';
import { isImageClip } from './media-utils';

const SNAP_THRESHOLD_PX = 4;

function formatTimeMMSS(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getSnapPoints(
  clips: { timelineStart?: number; start: number; end: number }[],
  totalDuration: number,
  playheadTime?: number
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
  selectedCaptionId?: string | null;
  selectedOverlayId?: string | null;
  selectedTrackId?: string | null;
  onSelectCaption?: (captionId: string | null) => void;
  onSelectOverlay?: (overlayId: string | null) => void;
  onSelectTrack?: (trackId: string | null) => void;
  onAddVideoTrack?: () => void;
  onAddAudioTrack?: () => void;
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
}

const TimelineInner: React.FC<TimelineProps> = ({
  spec,
  onChange,
  totalDuration,
  selectedClipId = null,
  selectedClipIds,
  onSelectClip,
  selectedCaptionId = null,
  selectedOverlayId = null,
  selectedTrackId = null,
  onSelectCaption,
  onSelectOverlay,
  onSelectTrack,
  onAddVideoTrack,
  onAddAudioTrack,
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
  const [isDragging, setIsDragging] = useState(false);
  const [isPlayheadDragging, setIsPlayheadDragging] = useState(false);
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{ start: number; end: number } | null>(null);
  const [snapLineTime, setSnapLineTime] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);
  const [tooltip, setTooltip] = useState<{ clipId: string; x: number; y: number } | null>(null);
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
      };
      setDragPreview({ start: clip.start, end: clip.end });
      setDraggingClipId(clipId);
      setIsDragging(true);
    },
    [spec.clips]
  );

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
      const clips = specRef.current.clips;
      const clip = clips.find((c) => c.id === d.clipId);
      if (!clip) return;

      if (d.handle === 'body') {
        didDragRef.current = true;
        const scrollEl = scrollRef.current;
        if (!scrollEl) return;
        // Same coordinates as ruler / empty-track clicks (trackContentRef was only on track 1, breaking drag on lower tracks)
        const rect = scrollEl.getBoundingClientRect();
        const xInView = e.clientX - rect.left;
        const contentX = scrollEl.scrollLeft + xInView;
        const time = Math.max(
          0,
          Math.min(totalDuration, contentX / pixelsPerSecond)
        );
        const trackClips = clips.filter((c) => c.trackId === d.trackId);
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
        const trackClips = clips.filter((c) => c.trackId === d.trackId);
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
      if (d) {
        const s = specRef.current;
        if (d.handle === 'body' && d.currentTimelineStart !== d.startTimelineStart) {
          onChange({
            ...s,
            clips: s.clips.map((c) =>
              c.id === d.clipId ? { ...c, timelineStart: d.currentTimelineStart } : c
            ),
          });
        } else if (d.handle !== 'body' && (d.currentStart !== d.startStart || d.currentEnd !== d.startEnd)) {
          onChange({
            ...s,
            clips: s.clips.map((c) =>
              c.id === d.clipId ? { ...c, start: d.currentStart, end: d.currentEnd } : c
            ),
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
  }, [isDragging, onChange, pixelsPerSecond, totalDuration]);

  const removeClip = useCallback(
    (clipId: string) => {
      const s = specRef.current;
      onChange({
        ...s,
        clips: s.clips.filter((c) => c.id !== clipId),
      });
    },
    [onChange]
  );

  const removeCaption = useCallback(
    (captionId: string) => {
      const s = specRef.current;
      onChange({
        ...s,
        captions: s.captions.filter((c) => c.id !== captionId),
      });
    },
    [onChange]
  );

  const removeOverlay = useCallback(
    (overlayId: string) => {
      const s = specRef.current;
      onChange({
        ...s,
        overlays: s.overlays.filter((o) => o.id !== overlayId),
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

  const handleTrackDragOver = useCallback((e: React.DragEvent) => {
    if (!onDropClip) return;
    const path = e.dataTransfer.getData('application/x-sam-video-path');
    if (path) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  }, [onDropClip]);

  const handleTrackDrop = useCallback(
    (e: React.DragEvent, trackId: string) => {
      e.preventDefault();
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
    return (
      <div className="editor-timeline">
        <div className="editor-timeline-container">
          <div className="editor-timeline-labels">
            <div className="editor-timeline-ruler-spacer" />
            {videoTracks.map((t) => (
              <span key={t.id} className="editor-track-label editor-track-label-video">{t.name ?? t.id}</span>
            ))}
            {onAddVideoTrack && <button type="button" className="editor-track-add-btn" onClick={onAddVideoTrack}>+ V</button>}
            {audioTracks.map((t) => (
              <span key={t.id} className="editor-track-label editor-track-label-audio">{t.name ?? t.id}</span>
            ))}
            {onAddAudioTrack && <button type="button" className="editor-track-add-btn" onClick={onAddAudioTrack}>+ A</button>}
          </div>
          <div
            ref={(el) => {
              (scrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
              if (scrollContainerRef) (scrollContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            }}
            className="editor-timeline-scroll"
          >
            <div ref={rulerRef} className="editor-timeline-ruler" style={{ minWidth: 200 }}>
              <span>0:00</span>
            </div>
            <div className="editor-timeline-tracks">
              {videoTracks.map((track) => (
                <div key={track.id} className="editor-timeline-track">
                  <div
                    className="editor-timeline-track-content editor-timeline-track-dropzone"
                    style={{ minWidth: 200 }}
                    onDragOver={handleTrackDragOver}
                    onDrop={(e) => handleTrackDrop(e, track.id)}
                  >
                    <p className="editor-empty-hint">Drag clips here to add</p>
                  </div>
                </div>
              ))}
              {audioTracks.map((track) => (
                <div key={track.id} className="editor-timeline-track">
                  <div className="editor-timeline-track-content" style={{ minWidth: 200 }} />
                </div>
              ))}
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
      {contextMenu && (
        <div
          className="editor-timeline-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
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
            onClick={() => {
              onDuplicateClip?.(contextMenu.clipId);
              setContextMenu(null);
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            onClick={() => {
              removeClip(contextMenu.clipId);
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
          {getAudioTracks(spec).map((track) => (
            <span
              key={track.id}
              className={`editor-track-label editor-track-label-audio ${selectedTrackId === track.id ? 'editor-track-label-selected' : ''}`}
              onClick={() => onSelectTrack?.(selectedTrackId === track.id ? null : track.id)}
              role="button"
              tabIndex={0}
              title={track.name ?? 'Audio track'}
            >
              {track.name ?? track.id}
            </span>
          ))}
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
          {spec.captions.length > 0 && (
            <span className="editor-track-label editor-track-label-captions">Captions</span>
          )}
          {spec.overlays.length > 0 && (
            <span className="editor-track-label editor-track-label-overlays">Overlays</span>
          )}
        </div>
        <div
          ref={(el) => {
            (scrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            if (scrollContainerRef) (scrollContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
          }}
          className="editor-timeline-scroll"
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
              role="slider"
              tabIndex={0}
              aria-label="Timeline ruler - click to seek"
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
                  <div key={track.id} className="editor-timeline-track">
                    <div
                      className="editor-timeline-track-content editor-timeline-track-dropzone"
                      style={{ minWidth: totalWidth }}
                      onClick={handleTrackContentClick}
                      onDragOver={handleTrackDragOver}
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
                              setContextMenu({ x: e.clientX, y: e.clientY, clipId: clip.id });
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
              {getAudioTracks(spec).map((track) => (
                <div key={track.id} className="editor-timeline-track">
                  <div
                    className="editor-timeline-track-content"
                    style={{ minWidth: totalWidth }}
                    onClick={handleTrackContentClick}
                  >
                    {getAudioClipsForTrack(spec, track.id).map((audioClip) => {
                const leftPx = audioClip.start * pixelsPerSecond;
                const widthPx = Math.max(8, (audioClip.end - audioClip.start) * pixelsPerSecond);
                return (
                  <div
                    key={audioClip.id}
                    className="editor-timeline-audio"
                    style={{
                      left: `${leftPx}px`,
                      width: `${widthPx}px`,
                    }}
                  >
                    <span className="editor-timeline-audio-label">
                      {audioClip.audioPath.split(/[/\\]/).pop()}
                    </span>
                      <button
                        type="button"
                        className="editor-timeline-clip-remove"
                        onClick={() => {
                          const s = specRef.current;
                          onChange({
                            ...s,
                            audioClips: (s.audioClips ?? []).filter((a) => a.id !== audioClip.id),
                          });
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
        {spec.captions.length > 0 && (
          <div className="editor-timeline-track">
            <div
              className="editor-timeline-track-content"
              style={{ minWidth: totalWidth }}
              onClick={handleTrackContentClick}
            >
              {spec.captions.map((cap) => {
                const leftPx = cap.start * pixelsPerSecond;
                const widthPx = Math.max(8, (cap.end - cap.start) * pixelsPerSecond);
                const isSelected = selectedCaptionId === cap.id;
                return (
                  <div
                    key={cap.id}
                    className={`editor-timeline-caption ${isSelected ? 'editor-timeline-caption-selected' : ''}`}
                    style={{
                      left: `${leftPx}px`,
                      width: `${widthPx}px`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if ((e.target as HTMLElement).closest('.editor-timeline-clip-remove')) return;
                      onSelectCaption?.(isSelected ? null : cap.id);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && onSelectCaption?.(isSelected ? null : cap.id)}
                  >
                    <span className="editor-timeline-caption-text">
                      {cap.text.slice(0, 20)}
                      {cap.text.length > 20 ? '…' : ''}
                    </span>
                    <button
                      type="button"
                      className="editor-timeline-clip-remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeCaption(cap.id);
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {spec.overlays.length > 0 && (
          <div className="editor-timeline-track">
            <div
              className="editor-timeline-track-content"
              style={{ minWidth: totalWidth }}
              onClick={handleTrackContentClick}
            >
              {spec.overlays.map((overlay) => {
                const leftPx = overlay.start * pixelsPerSecond;
                const widthPx = Math.max(8, (overlay.end - overlay.start) * pixelsPerSecond);
                const isSelected = selectedOverlayId === overlay.id;
                return (
                  <div
                    key={overlay.id}
                    className={`editor-timeline-overlay ${isSelected ? 'editor-timeline-overlay-selected' : ''}`}
                    style={{
                      left: `${leftPx}px`,
                      width: `${widthPx}px`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if ((e.target as HTMLElement).closest('.editor-timeline-clip-remove')) return;
                      onSelectOverlay?.(isSelected ? null : overlay.id);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && onSelectOverlay?.(isSelected ? null : overlay.id)}
                  >
                    <span className="editor-timeline-overlay-text">
                      {overlay.text.slice(0, 15)}
                      {overlay.text.length > 15 ? '…' : ''}
                    </span>
                    <button
                      type="button"
                      className="editor-timeline-clip-remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeOverlay(overlay.id);
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const Timeline = React.memo(TimelineInner);
