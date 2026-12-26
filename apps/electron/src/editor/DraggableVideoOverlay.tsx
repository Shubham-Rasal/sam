import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Clip, ClipCrop, EditSpec } from './types';
import {
  getVideoTracksCompositionOrder,
  getClipsForTrack,
  isTrackHidden,
  isTrackLocked,
} from './spec-utils';
import { getClipTimelineDurationSec } from './media-utils';

const HANDLE = 11;
const MIN_VISIBLE_PCT = 5;
/** Match MainComposition timing tolerance so the overlay stays interactive at clip edges. */
const TIME_COVER_EPS = 1e-3;

function clipCoversTime(clip: Clip, t: number): boolean {
  const dur = getClipTimelineDurationSec(clip);
  const start = clip.timelineStart;
  const end = start + dur;
  return t >= start - TIME_COVER_EPS && t <= end + TIME_COVER_EPS;
}

/** Topmost video clip at time (same stacking as MainComposition). */
export function getFrontmostVideoClipAtTime(spec: EditSpec, t: number): Clip | null {
  const tracks = getVideoTracksCompositionOrder(spec);
  for (let ti = tracks.length - 1; ti >= 0; ti--) {
    const track = tracks[ti]!;
    if (isTrackHidden(spec, track.id)) continue;
    for (const clip of getClipsForTrack(spec, track.id)) {
      if (clipCoversTime(clip, t)) return clip;
    }
  }
  return null;
}

type DragMode = 'move' | 'scale' | 'crop-left' | 'crop-right' | 'crop-top' | 'crop-bottom';

interface DragState {
  mode: DragMode;
  clipId: string;
  startClientX: number;
  startClientY: number;
  initialX: number;
  initialY: number;
  initialScale: number;
  initialCrop: Required<ClipCrop>;
}

interface DraggableVideoOverlayProps {
  spec: EditSpec;
  currentTime: number;
  selectedClipId: string | null;
  onSelectClip: (clipId: string | null) => void;
  onClipChange: (clipId: string, updates: Partial<Clip>) => void;
  /** Hide move/crop/scale chrome while a text clip is selected (avoids overlapping overlays). */
  hideSelectionChrome?: boolean;
}

export const DraggableVideoOverlay = React.memo(function DraggableVideoOverlay({
  spec,
  currentTime,
  selectedClipId,
  onSelectClip,
  onClipChange,
  hideSelectionChrome,
}: DraggableVideoOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const selectedClip = selectedClipId ? spec.clips.find((c) => c.id === selectedClipId) : undefined;
  const selectedVisible =
    selectedClip != null &&
    clipCoversTime(selectedClip, currentTime) &&
    !isTrackHidden(spec, selectedClip.trackId);

  const commitDrag = useCallback(
    (state: DragState, clientX: number, clientY: number) => {
      const clip = spec.clips.find((c) => c.id === state.clipId);
      if (!clip || isTrackLocked(spec, clip.trackId)) return;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dxPct = ((clientX - state.startClientX) / rect.width) * 100;
      const dyPct = ((clientY - state.startClientY) / rect.height) * 100;

      if (state.mode === 'move') {
        const nx = Math.max(0, Math.min(100, state.initialX + dxPct));
        const ny = Math.max(0, Math.min(100, state.initialY + dyPct));
        onClipChange(state.clipId, { previewX: nx, previewY: ny });
        return;
      }
      if (state.mode === 'scale') {
        const delta = (dxPct + dyPct) / 2;
        const s = Math.max(0.08, Math.min(8, state.initialScale + delta / 80));
        onClipChange(state.clipId, { previewScale: s });
        return;
      }

      if (state.mode.startsWith('crop-')) {
        // Selection uses transform scale(previewScale); map screen deltas to crop % of the unscaled frame.
        const sc = Math.max(0.08, state.initialScale);
        const nextCrop = { ...state.initialCrop };
        if (state.mode === 'crop-left') {
          const d = ((clientX - state.startClientX) / rect.width) * 100 / sc;
          nextCrop.left = Math.max(0, Math.min(100 - state.initialCrop.right - MIN_VISIBLE_PCT, state.initialCrop.left + d));
        } else if (state.mode === 'crop-right') {
          const d = ((clientX - state.startClientX) / rect.width) * 100 / sc;
          nextCrop.right = Math.max(0, Math.min(100 - state.initialCrop.left - MIN_VISIBLE_PCT, state.initialCrop.right - d));
        } else if (state.mode === 'crop-top') {
          const d = ((clientY - state.startClientY) / rect.height) * 100 / sc;
          nextCrop.top = Math.max(0, Math.min(100 - state.initialCrop.bottom - MIN_VISIBLE_PCT, state.initialCrop.top + d));
        } else if (state.mode === 'crop-bottom') {
          const d = ((clientY - state.startClientY) / rect.height) * 100 / sc;
          nextCrop.bottom = Math.max(0, Math.min(100 - state.initialCrop.top - MIN_VISIBLE_PCT, state.initialCrop.bottom - d));
        }
        onClipChange(state.clipId, { crop: nextCrop });
        return;
      }
    },
    [onClipChange, spec.clips, spec]
  );

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: MouseEvent) => {
      const st = dragRef.current;
      if (!st) return;
      commitDrag(st, e.clientX, e.clientY);
    };
    const onUp = () => setDrag(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [drag, commitDrag]);

  const onBackgroundMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      const top = getFrontmostVideoClipAtTime(spec, currentTime);
      if (top) onSelectClip(top.id);
      else onSelectClip(null);
    },
    [spec, currentTime, onSelectClip]
  );

  const startDrag = (
    e: React.MouseEvent,
    mode: DragMode,
    clip: Clip
  ) => {
    if (isTrackLocked(spec, clip.trackId)) return;
    e.preventDefault();
    e.stopPropagation();
    const st: DragState = {
      mode,
      clipId: clip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialX: clip.previewX ?? 50,
      initialY: clip.previewY ?? 50,
      initialScale: clip.previewScale != null && clip.previewScale > 0 ? clip.previewScale : 1,
      initialCrop: {
        left: clip.crop?.left ?? 0,
        right: clip.crop?.right ?? 0,
        top: clip.crop?.top ?? 0,
        bottom: clip.crop?.bottom ?? 0,
      },
    };
    setDrag(st);
  };

  if (spec.clips.length === 0) return null;

  const px = selectedClip && selectedVisible ? (selectedClip.previewX ?? 50) : 0;
  const py = selectedClip && selectedVisible ? (selectedClip.previewY ?? 50) : 0;
  const sc = selectedClip && selectedVisible ? (selectedClip.previewScale != null && selectedClip.previewScale > 0 ? selectedClip.previewScale : 1) : 1;
  const crop = selectedClip && selectedVisible
    ? {
        left: selectedClip.crop?.left ?? 0,
        right: selectedClip.crop?.right ?? 0,
        top: selectedClip.crop?.top ?? 0,
        bottom: selectedClip.crop?.bottom ?? 0,
      }
    : { left: 0, right: 0, top: 0, bottom: 0 };
  return (
    <div
      ref={containerRef}
      className="editor-draggable-video-overlay"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
      }}
    >
      <div
        className="editor-draggable-video-overlay-bg"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'auto',
          cursor: 'default',
        }}
        onMouseDown={onBackgroundMouseDown}
        aria-hidden
      />

      {selectedClip && selectedVisible && !hideSelectionChrome && (
        <div
          className="editor-draggable-video-selection"
          style={{
            position: 'absolute',
            left: `${px}%`,
            top: `${py}%`,
            width: '100%',
            height: '100%',
            transform: `translate(-50%, -50%) scale(${sc}) rotate(${selectedClip.rotation ?? 0}deg)`,
            transformOrigin: 'center center',
            pointerEvents: 'none',
          }}
        >
          <div
            role="presentation"
            className="editor-draggable-video-frame"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'auto',
              border: '2px solid var(--editor-accent, #6366f1)',
              borderRadius: 2,
              boxSizing: 'border-box',
              cursor: 'move',
            }}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              startDrag(e, 'move', selectedClip);
            }}
          />

          <div
            className="editor-draggable-video-crop-mask"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 2,
              pointerEvents: 'none',
            }}
          >
            {/*
              Cropped-out (letterboxed) regions must capture pointer events. Otherwise hits fall through
              to .editor-draggable-video-frame (full inset) and start a *move* drag — feels like the
              video is sliding inside the frame instead of cropping.
            */}
            <div
              className="editor-draggable-video-crop-mask-segment"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 0,
                height: `${crop.top}%`,
                pointerEvents: 'auto',
                cursor: 'default',
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
            />
            <div
              className="editor-draggable-video-crop-mask-segment"
              style={{
                position: 'absolute',
                left: 0,
                width: `${crop.left}%`,
                top: `${crop.top}%`,
                bottom: `${crop.bottom}%`,
                pointerEvents: 'auto',
                cursor: 'default',
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
            />
            <div
              className="editor-draggable-video-crop-mask-segment"
              style={{
                position: 'absolute',
                right: 0,
                width: `${crop.right}%`,
                top: `${crop.top}%`,
                bottom: `${crop.bottom}%`,
                pointerEvents: 'auto',
                cursor: 'default',
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
            />
            <div
              className="editor-draggable-video-crop-mask-segment"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: `${crop.bottom}%`,
                pointerEvents: 'auto',
                cursor: 'default',
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
            />
          </div>

          <div
            className="editor-draggable-video-crop-box"
            style={{
              position: 'absolute',
              left: `${crop.left}%`,
              right: `${crop.right}%`,
              top: `${crop.top}%`,
              bottom: `${crop.bottom}%`,
              pointerEvents: 'none',
              border: '1px solid rgba(255, 255, 255, 0.92)',
              boxSizing: 'border-box',
            }}
          >
            <div
              className="editor-preview-video-handle editor-preview-video-handle-crop editor-preview-video-handle-crop-left"
              style={{
                position: 'absolute',
                left: 2,
                top: '50%',
                width: 10,
                height: 24,
                transform: 'translateY(-50%)',
                pointerEvents: 'auto',
                cursor: 'ew-resize',
              }}
              title="Crop left"
              onMouseDown={(e) => startDrag(e, 'crop-left', selectedClip)}
            />
            <div
              className="editor-preview-video-handle editor-preview-video-handle-crop editor-preview-video-handle-crop-right"
              style={{
                position: 'absolute',
                right: 2,
                top: '50%',
                width: 10,
                height: 24,
                transform: 'translateY(-50%)',
                pointerEvents: 'auto',
                cursor: 'ew-resize',
              }}
              title="Crop right"
              onMouseDown={(e) => startDrag(e, 'crop-right', selectedClip)}
            />
            <div
              className="editor-preview-video-handle editor-preview-video-handle-crop editor-preview-video-handle-crop-top"
              style={{
                position: 'absolute',
                left: '50%',
                top: 2,
                width: 24,
                height: 10,
                transform: 'translateX(-50%)',
                pointerEvents: 'auto',
                cursor: 'ns-resize',
              }}
              title="Crop top"
              onMouseDown={(e) => startDrag(e, 'crop-top', selectedClip)}
            />
            <div
              className="editor-preview-video-handle editor-preview-video-handle-crop editor-preview-video-handle-crop-bottom"
              style={{
                position: 'absolute',
                left: '50%',
                bottom: 2,
                width: 24,
                height: 10,
                transform: 'translateX(-50%)',
                pointerEvents: 'auto',
                cursor: 'ns-resize',
              }}
              title="Crop bottom"
              onMouseDown={(e) => startDrag(e, 'crop-bottom', selectedClip)}
            />
          </div>

          <div
            className="editor-preview-video-handle editor-preview-video-handle-scale"
            style={{
              position: 'absolute',
              right: -HANDLE / 2,
              bottom: -HANDLE / 2,
              width: HANDLE,
              height: HANDLE,
              pointerEvents: 'auto',
              cursor: 'nwse-resize',
            }}
            title="Scale"
            onMouseDown={(e) => startDrag(e, 'scale', selectedClip)}
          />
        </div>
      )}
    </div>
  );
});
