import React, { useCallback, useRef, useState } from 'react';
import type { EditSpec, TextClip } from './types';
import { isTrackHidden, isTrackLocked } from './spec-utils';
import {
  getTextClipAnchorPercent,
  getTextClipAnchorWrapperStyle,
  getTextClipTypographyStyle,
} from './text-clip-layout';

/** Local drag state: commit to spec only on mouseup to avoid re-renders per mousemove */
interface DragState {
  id: string;
  x: number;
  y: number;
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
  width: number;
  onTextClipChange: (id: string, updates: Partial<TextClip>) => void;
  onSelectTextClip?: (id: string | null) => void;
  selectedTextClipId?: string | null;
}

export const DraggableCaptionOverlay: React.FC<DraggableCaptionOverlayProps> = ({
  spec,
  currentTime,
  width,
  onTextClipChange,
  onSelectTextClip,
  selectedTextClipId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  dragStateRef.current = dragState;

  const visible = (spec.textClips ?? []).filter(
    (tc) =>
      currentTime >= tc.start &&
      currentTime < tc.end &&
      !isTrackHidden(spec, tc.trackId)
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.preventDefault();
      e.stopPropagation();
      const item = visible.find((v) => v.id === id);
      if (!item || isTrackLocked(spec, item.trackId)) return;
      const anchor = getTextClipAnchorPercent(item);
      const state = { id, x: anchor.x, y: anchor.y };
      setDragState(state);
      onSelectTextClip?.(id);
    },
    [visible, onSelectTextClip, spec]
  );

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!dragStateRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      const clampedX = Math.max(2, Math.min(98, x));
      const clampedY = Math.max(2, Math.min(98, y));
      setDragState((prev) => (prev ? { ...prev, x: clampedX, y: clampedY } : null));
    },
    []
  );

  const handleMouseUp = useCallback(() => {
    const state = dragStateRef.current;
    if (state) {
      const tc = (spec.textClips ?? []).find((t) => t.id === state.id);
      if (tc && !isTrackLocked(spec, tc.trackId)) {
        onTextClipChange(state.id, { x: state.x, y: state.y });
      }
      setDragState(null);
    }
  }, [onTextClipChange, spec]);

  React.useEffect(() => {
    if (!dragState) return;
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragState, handleMouseMove, handleMouseUp]);

  if (visible.length === 0) return null;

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
      {visible.map((item) => {
        const isDragging = dragState?.id === item.id;
        const merged: TextClip = isDragging
          ? { ...item, x: dragState!.x, y: dragState!.y }
          : item;
        const wrapperStyle = getTextClipAnchorWrapperStyle(merged, width);
        const selected = item.id === selectedTextClipId;
        const hitStyle = getInteractiveHitLayerStyle(
          getTextClipTypographyStyle(merged),
          selected
        );
        const label =
          item.mode === 'word_timed' && item.words?.length
            ? item.words.map((w) => w.text).join(' ')
            : item.text;
        return (
          <div
            key={item.id}
            style={{
              ...wrapperStyle,
              pointerEvents: 'auto',
            }}
            onMouseDown={(e) => handleMouseDown(e, item.id)}
            title="Drag to reposition"
          >
            <div style={hitStyle}>{label}</div>
          </div>
        );
      })}
    </div>
  );
};
