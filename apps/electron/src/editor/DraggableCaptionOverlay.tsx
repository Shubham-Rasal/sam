import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClipCrop, EditSpec, TextClip } from './types';
import { getTextTracks, isTrackHidden, isTrackLocked } from './spec-utils';
import { parseBracketKaraokeText, stripBracketKaraokeMarkup } from './bracket-karaoke';
import {
  getTextClipAnchorPercent,
  getTextClipInnerLayoutStyle,
  getTextClipTypographyStyle,
} from './text-clip-layout';
import { PreviewFrame } from './preview-frame';

const HANDLE = 11;
const MIN_VISIBLE_PCT = 5;

/** Hit + drag for non-selected clips (same as previous overlay). */
interface MoveDragState {
  id: string;
  previewX: number;
  previewY: number;
}

type TextChromeDragMode = 'move' | 'scale' | 'crop-left' | 'crop-right' | 'crop-top' | 'crop-bottom';

interface TextChromeDragState {
  mode: TextChromeDragMode;
  textClipId: string;
  startClientX: number;
  startClientY: number;
  initialX: number;
  initialY: number;
  initialScale: number;
  initialCrop: Required<ClipCrop>;
}

/** Same layout as MainComposition text; invisible paint — Player already renders text. */
function getInteractiveHitLayerStyle(
  base: React.CSSProperties,
  selected: boolean
): React.CSSProperties {
  return {
    ...base,
    backgroundColor: 'transparent',
    color: 'transparent',
    textShadow: 'none',
    boxShadow: 'none',
    border: selected
      ? '2px solid var(--editor-accent, #6366f1)'
      : '2px solid transparent',
    outline: 'none',
    userSelect: 'none',
    cursor: 'move',
  };
}

interface DraggableCaptionOverlayProps {
  spec: EditSpec;
  currentTime: number;
  onTextClipChange: (id: string, updates: Partial<TextClip>) => void;
  onSelectTextClip?: (id: string | null) => void;
  selectedTextClipId?: string | null;
}

export const DraggableCaptionOverlay = React.memo(function DraggableCaptionOverlay({
  spec,
  currentTime,
  onTextClipChange,
  onSelectTextClip,
  selectedTextClipId,
}: DraggableCaptionOverlayProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [moveDrag, setMoveDrag] = useState<MoveDragState | null>(null);
  const moveDragRef = useRef<MoveDragState | null>(null);
  moveDragRef.current = moveDrag;

  const [chromeDrag, setChromeDrag] = useState<TextChromeDragState | null>(null);
  const chromeDragRef = useRef<TextChromeDragState | null>(null);
  chromeDragRef.current = chromeDrag;

  const textTracksOrdered = useMemo(() => getTextTracks(spec), [spec.tracks]);
  // Build a stable sorted array keyed only on clip/track data, not currentTime.
  // The filter by currentTime is cheap (O(n)) and runs separately below.
  const sortedTextClips = useMemo(() => {
    const trackIndex = new Map(textTracksOrdered.map((t, i) => [t.id, i]));
    return [...(spec.textClips ?? [])].sort((a, b) => {
      const ia = trackIndex.get(a.trackId) ?? 0;
      const ib = trackIndex.get(b.trackId) ?? 0;
      if (ia !== ib) return ia - ib;
      return a.start - b.start || a.id.localeCompare(b.id);
    });
  }, [spec.textClips, textTracksOrdered]);
  const visible = sortedTextClips.filter(
    (tc) =>
      currentTime >= tc.start &&
      currentTime < tc.end &&
      !isTrackHidden(spec, tc.trackId)
  );

  const selectedClip =
    selectedTextClipId != null
      ? (spec.textClips ?? []).find((t) => t.id === selectedTextClipId)
      : undefined;
  const selectedVisible =
    selectedClip != null &&
    currentTime >= selectedClip.start &&
    currentTime < selectedClip.end &&
    !isTrackHidden(spec, selectedClip.trackId);

  const commitChromeDrag = useCallback(
    (state: TextChromeDragState, clientX: number, clientY: number) => {
      const clip = (spec.textClips ?? []).find((t) => t.id === state.textClipId);
      if (!clip || isTrackLocked(spec, clip.trackId)) return;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dxPct = ((clientX - state.startClientX) / rect.width) * 100;
      const dyPct = ((clientY - state.startClientY) / rect.height) * 100;

      if (state.mode === 'move') {
        const nx = Math.max(0, Math.min(100, state.initialX + dxPct));
        const ny = Math.max(0, Math.min(100, state.initialY + dyPct));
        onTextClipChange(state.textClipId, { previewX: nx, previewY: ny });
        return;
      }
      if (state.mode === 'scale') {
        const delta = (dxPct + dyPct) / 2;
        const s = Math.max(0.08, Math.min(8, state.initialScale + delta / 80));
        onTextClipChange(state.textClipId, { previewScale: s });
        return;
      }

      if (state.mode.startsWith('crop-')) {
        const nextCrop = { ...state.initialCrop };
        if (state.mode === 'crop-left') {
          nextCrop.left = Math.max(
            0,
            Math.min(100 - state.initialCrop.right - MIN_VISIBLE_PCT, state.initialCrop.left + dxPct)
          );
        } else if (state.mode === 'crop-right') {
          nextCrop.right = Math.max(
            0,
            Math.min(100 - state.initialCrop.left - MIN_VISIBLE_PCT, state.initialCrop.right - dxPct)
          );
        } else if (state.mode === 'crop-top') {
          nextCrop.top = Math.max(
            0,
            Math.min(100 - state.initialCrop.bottom - MIN_VISIBLE_PCT, state.initialCrop.top + dyPct)
          );
        } else if (state.mode === 'crop-bottom') {
          nextCrop.bottom = Math.max(
            0,
            Math.min(100 - state.initialCrop.top - MIN_VISIBLE_PCT, state.initialCrop.bottom - dyPct)
          );
        }
        onTextClipChange(state.textClipId, { crop: nextCrop });
      }
    },
    [onTextClipChange, spec]
  );

  const startChromeDrag = useCallback(
    (e: React.MouseEvent, mode: TextChromeDragMode, clip: TextClip) => {
      if (isTrackLocked(spec, clip.trackId)) return;
      e.preventDefault();
      e.stopPropagation();
      onSelectTextClip?.(clip.id);
      const st: TextChromeDragState = {
        mode,
        textClipId: clip.id,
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
      setChromeDrag(st);
    },
    [onSelectTextClip, spec]
  );

  useEffect(() => {
    if (!chromeDrag) return;
    const onMove = (e: MouseEvent) => {
      const st = chromeDragRef.current;
      if (!st) return;
      commitChromeDrag(st, e.clientX, e.clientY);
    };
    const onUp = () => setChromeDrag(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [chromeDrag, commitChromeDrag]);

  const handleHitMouseDown = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.preventDefault();
      e.stopPropagation();
      const item = visible.find((v) => v.id === id);
      if (!item || isTrackLocked(spec, item.trackId)) return;
      const anchor = getTextClipAnchorPercent(item);
      setMoveDrag({ id, previewX: anchor.x, previewY: anchor.y });
      onSelectTextClip?.(id);
    },
    [visible, onSelectTextClip, spec]
  );

  const handleHitMouseMove = useCallback((e: MouseEvent) => {
    if (!moveDragRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    const clampedX = Math.max(2, Math.min(98, x));
    const clampedY = Math.max(2, Math.min(98, y));
    setMoveDrag((prev) =>
      prev ? { ...prev, previewX: clampedX, previewY: clampedY } : null
    );
  }, []);

  const handleHitMouseUp = useCallback(() => {
    const state = moveDragRef.current;
    if (state) {
      const tc = (spec.textClips ?? []).find((t) => t.id === state.id);
      if (tc && !isTrackLocked(spec, tc.trackId)) {
        onTextClipChange(state.id, {
          previewX: state.previewX,
          previewY: state.previewY,
        });
      }
      setMoveDrag(null);
    }
  }, [onTextClipChange, spec]);

  useEffect(() => {
    if (!moveDrag) return;
    window.addEventListener('mousemove', handleHitMouseMove);
    window.addEventListener('mouseup', handleHitMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleHitMouseMove);
      window.removeEventListener('mouseup', handleHitMouseUp);
    };
  }, [moveDrag, handleHitMouseMove, handleHitMouseUp]);

  if (visible.length === 0) return null;

  const unselectedVisible = visible.filter((v) => v.id !== selectedTextClipId);

  const px = selectedClip && selectedVisible ? (selectedClip.previewX ?? 50) : 0;
  const py = selectedClip && selectedVisible ? (selectedClip.previewY ?? 50) : 0;
  const sc =
    selectedClip && selectedVisible
      ? selectedClip.previewScale != null && selectedClip.previewScale > 0
        ? selectedClip.previewScale
        : 1
      : 1;
  const crop =
    selectedClip && selectedVisible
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
      className="editor-draggable-caption-overlay"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
      }}
    >
      {unselectedVisible.map((item, stackIndex) => {
        const merged: TextClip =
          moveDrag?.id === item.id
            ? {
                ...item,
                previewX: moveDrag.previewX,
                previewY: moveDrag.previewY,
              }
            : item;
        const hitStyle = getInteractiveHitLayerStyle(
          getTextClipTypographyStyle(merged, spec),
          false
        );
        const label =
          item.mode === 'word_timed' && item.words?.length
            ? item.words.map((w) => w.text).join(' ')
            : parseBracketKaraokeText(item.text)
              ? stripBracketKaraokeMarkup(item.text)
              : item.text;
        return (
          <div
            key={item.id}
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              zIndex: 20 + stackIndex,
            }}
          >
            <PreviewFrame
              previewX={merged.previewX}
              previewY={merged.previewY}
              previewScale={merged.previewScale}
              crop={merged.crop}
            >
              <div
                style={{
                  ...getTextClipInnerLayoutStyle(merged),
                  pointerEvents: 'none',
                }}
              >
                <div
                  style={{ ...hitStyle, pointerEvents: 'auto', cursor: 'move' }}
                  onMouseDown={(e) => handleHitMouseDown(e, item.id)}
                  title="Drag to reposition · click to select"
                >
                  {label}
                </div>
              </div>
            </PreviewFrame>
          </div>
        );
      })}

      {selectedClip && selectedVisible && (
        <div
          className="editor-draggable-text-selection editor-draggable-video-selection"
          style={{
            position: 'absolute',
            left: `${px}%`,
            top: `${py}%`,
            width: '100%',
            height: '100%',
            transform: `translate(-50%, -50%) scale(${sc})`,
            transformOrigin: 'center center',
            pointerEvents: 'none',
            zIndex: 90,
          }}
        >
          <div
            className="editor-draggable-video-crop-mask"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
            }}
          >
            <div
              className="editor-draggable-video-crop-mask-segment"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 0,
                height: `${crop.top}%`,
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
              pointerEvents: 'auto',
              border: '2px solid var(--editor-accent, #6366f1)',
              borderRadius: 2,
              boxSizing: 'border-box',
              cursor: 'move',
            }}
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).closest('.editor-preview-video-handle')) return;
              startChromeDrag(e, 'move', selectedClip);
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
              onMouseDown={(e) => startChromeDrag(e, 'crop-left', selectedClip)}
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
              onMouseDown={(e) => startChromeDrag(e, 'crop-right', selectedClip)}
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
              onMouseDown={(e) => startChromeDrag(e, 'crop-top', selectedClip)}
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
              onMouseDown={(e) => startChromeDrag(e, 'crop-bottom', selectedClip)}
            />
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
              onMouseDown={(e) => startChromeDrag(e, 'scale', selectedClip)}
            />
          </div>
        </div>
      )}
    </div>
  );
});
