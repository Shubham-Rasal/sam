import React, { useCallback, useRef, useState } from 'react';
import type { EditSpec } from './types';
import { getVideoTracks, getAudioTracks, getClipsForTrack, getAudioClipsForTrack } from './spec-utils';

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
  inPoint?: number | null;
  outPoint?: number | null;
  isPlaying?: boolean;
}

interface DragRef {
  clipId: string;
  handle: 'left' | 'right' | 'body';
  startX: number;
  startStart: number;
  startEnd: number;
  currentStart: number;
  currentEnd: number;
  originalIndex?: number;
  currentIndex?: number;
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
  inPoint = null,
  outPoint = null,
  isPlaying = false,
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

  const trackContentRef = useRef<HTMLDivElement>(null);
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
      const idx = spec.clips.findIndex((c) => c.id === clipId);
      if (idx < 0) return;
      dragRef.current = {
        clipId,
        handle,
        startX: e.clientX,
        startStart: clip.start,
        startEnd: clip.end,
        currentStart: clip.start,
        currentEnd: clip.end,
        originalIndex: idx,
        currentIndex: idx,
      };
      setDragPreview({ start: clip.start, end: clip.end });
      setDraggingClipId(clipId);
      setIsDragging(true);
    },
    [spec.clips]
  );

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
        const trackEl = trackContentRef.current;
        const scrollEl = scrollRef.current;
        if (!trackEl || !scrollEl) return;
        const rect = trackEl.getBoundingClientRect();
        const contentX = scrollEl.scrollLeft + (e.clientX - rect.left);
        const time = contentX / pixelsPerSecond;
        const totalDur = clips.reduce((a, c) => a + (c.end - c.start), 0);
        const snapPoints = getSnapPoints(clips, totalDur, currentTimeRef.current);
        const thresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;
        const { value: snappedTime, snapped } = snapToNearest(time, snapPoints, thresholdSec);
        if (snapped) setSnapLineTime(snappedTime);
        else setSnapLineTime(null);
        const useTime = snapped ? snappedTime : time;
        let acc = 0;
        let newIdx = 0;
        for (let i = 0; i < clips.length; i++) {
          const dur = clips[i].end - clips[i].start;
          if (useTime < acc + dur / 2) {
            newIdx = i;
            break;
          }
          acc += dur;
          newIdx = i + 1;
        }
        newIdx = Math.max(0, Math.min(clips.length - 1, newIdx));
        d.currentIndex = newIdx;
        setDragPreview({ start: clip.start, end: clip.end });
      } else {
        const deltaSeconds = (e.clientX - d.startX) / pixelsPerSecond;
        const clipIdx = clips.findIndex((c) => c.id === d.clipId);
        const timelineStart = clips
          .slice(0, clipIdx)
          .reduce((acc, c) => acc + (c.end - c.start), 0);
        const thresholdSec = SNAP_THRESHOLD_PX / pixelsPerSecond;
        const totalDur = clips.reduce((a, c) => a + (c.end - c.start), 0);
        const snapPoints = getSnapPoints(clips, totalDur, currentTimeRef.current);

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
        if (d.handle === 'body' && d.originalIndex != null && d.currentIndex != null && d.originalIndex !== d.currentIndex) {
          const reordered = [...s.clips];
          const [removed] = reordered.splice(d.originalIndex, 1);
          reordered.splice(d.currentIndex, 0, removed);
          onChange({ ...s, clips: reordered });
        } else if (d.handle !== 'body') {
          onChange({
            ...s,
            clips: s.clips.map((c) =>
              c.id === d.clipId
                ? { ...c, start: d.currentStart, end: d.currentEnd }
                : c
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
  }, [isDragging, onChange, pixelsPerSecond]);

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

  const handleRulerClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const ruler = rulerRef.current;
      const scrollEl = scrollRef.current;
      if (!ruler || !scrollEl || !onSeek || totalDuration <= 0) return;
      const rect = ruler.getBoundingClientRect();
      const xInView = e.clientX - rect.left;
      const contentX = scrollEl.scrollLeft + xInView;
      const time = Math.max(0, Math.min(totalDuration, contentX / pixelsPerSecond));
      onSeek(time);
    },
    [onSeek, totalDuration, pixelsPerSecond]
  );

  if (totalDuration <= 0) {
    return (
      <div className="editor-timeline">
        <div className="editor-timeline-container">
          <div className="editor-timeline-labels">
            <div className="editor-timeline-ruler-spacer" />
            <span className="editor-track-label editor-track-label-video">Video</span>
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
              <div className="editor-timeline-track">
                <div className="editor-timeline-track-content" style={{ minWidth: 200 }}>
                  <p className="editor-empty-hint">Add clips to see timeline</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const rulerMarks = [];
  const markInterval = totalDuration <= 60 ? 5 : Math.max(5, Math.floor(totalDuration / 12));
  for (let t = 0; t <= totalDuration; t += markInterval) {
    rulerMarks.push(
      <div
        key={t}
        className="editor-timeline-mark"
        style={{ left: `${t * pixelsPerSecond}px` }}
      >
        {formatTimeMMSS(t)}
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
              <div className="editor-timeline-track">
                <div
                  ref={trackContentRef}
                  className="editor-timeline-track-content"
                  style={{ minWidth: totalWidth }}
                >
            {spec.clips.map((clip, index) => {
              const isThisDragging = draggingClipId === clip.id && dragPreview;
              const isBodyDragging = isThisDragging && dragRef.current?.handle === 'body';
              const start = isThisDragging ? dragPreview.start : clip.start;
              const end = isThisDragging ? dragPreview.end : clip.end;
              const clipDuration = end - start;
              const timelineStart = spec.clips
                .slice(0, index)
                .reduce((acc, c) => acc + (c.end - c.start), 0);
              const leftPx = timelineStart * pixelsPerSecond;
              const widthPx = Math.max(8, clipDuration * pixelsPerSecond);
              const dropIndex = isBodyDragging ? (dragRef.current?.currentIndex ?? index) : index;
              const origIndex = dragRef.current?.originalIndex ?? index;
              const ghostTimelineStart = isBodyDragging
                ? spec.clips
                    .filter((_, i) => i !== origIndex)
                    .slice(0, dropIndex)
                    .reduce((acc, c) => acc + (c.end - c.start), 0)
                : timelineStart;
              const ghostLeftPx = ghostTimelineStart * pixelsPerSecond;
              return (
                <React.Fragment key={clip.id}>
                  {isBodyDragging && (
                    <div
                      className="editor-timeline-clip editor-timeline-clip-ghost"
                      style={{
                        left: `${ghostLeftPx}px`,
                        width: `${widthPx}px`,
                      }}
                    >
                      <span className="editor-timeline-clip-label">
                        {clip.videoPath.split(/[/\\]/).pop()}
                      </span>
                    </div>
                  )}
                  <div
                    className={`editor-timeline-clip ${(selectedClipIds ? selectedClipIds.has(clip.id) : selectedClipId === clip.id) ? 'editor-timeline-clip-selected' : ''} ${isBodyDragging ? 'editor-timeline-clip-dragging' : ''}`}
                    style={{
                      left: `${leftPx}px`,
                      width: `${widthPx}px`,
                    }}
                    onClick={(e) => {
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
                </React.Fragment>
              );
            })}
            {spec.clips.map((clip, index) => {
              const timelineEnd = spec.clips
                .slice(0, index + 1)
                .reduce((acc, c) => acc + (c.end - c.start), 0);
              const nextClipStart = index < spec.clips.length - 1
                ? spec.clips
                    .slice(0, index + 2)
                    .reduce((acc, c) => acc + (c.end - c.start), 0)
                : timelineEnd;
              const gapSize = nextClipStart - timelineEnd;
              if (gapSize <= 0.05) return null;
              return (
                <div
                  key={`gap-${clip.id}`}
                  className="editor-timeline-gap"
                  style={{
                    left: `${timelineEnd * pixelsPerSecond}px`,
                    width: `${gapSize * pixelsPerSecond}px`,
                  }}
                />
              );
            })}
          </div>
        </div>
        {(spec.audioClips?.length ?? 0) > 0 && (
          <div className="editor-timeline-track">
            <div
              className="editor-timeline-track-content"
              style={{ minWidth: totalWidth }}
            >
              {(spec.audioClips ?? []).map((audioClip) => {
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
        )}
        {spec.captions.length > 0 && (
          <div className="editor-timeline-track">
            <div
              className="editor-timeline-track-content"
              style={{ minWidth: totalWidth }}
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
