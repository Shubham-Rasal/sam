import React, { useCallback, useRef, useState } from 'react';
import type { TextClip, TextPosition, TextAlign } from './types';
import { getCaptionStyleProps } from './caption-styles';

/** Local drag state: commit to spec only on mouseup to avoid re-renders per mousemove */
interface DragState {
  id: string;
  x: number;
  y: number;
}

/** Preset position to percentage (x, y) - center of the text */
function presetToPercent(
  position: TextPosition,
  align: TextAlign
): { x: number; y: number } {
  const yMap: Record<TextPosition, number> = {
    top: 8,
    center: 50,
    bottom: 92,
  };
  const xMap: Record<TextAlign, number> = {
    left: 15,
    center: 50,
    right: 85,
  };
  return { x: xMap[align], y: yMap[position] };
}

function getTextClipStyle(item: TextClip, width: number): React.CSSProperties {
  const position = item.position ?? 'bottom';
  const align = item.align ?? 'center';
  const { x, y } =
    item.x != null && item.y != null
      ? { x: item.x, y: item.y }
      : presetToPercent(position, align);

  const fontSize = item.fontSize ?? 24;
  const basePadding = '8px 16px';
  const styleProps = getCaptionStyleProps(item.captionStyle, basePadding, {
    textColor: item.textColor,
    highlightColor: item.highlightColor,
  });

  return {
    position: 'absolute',
    left: `${x}%`,
    top: `${y}%`,
    transform: 'translate(-50%, -50%)',
    ...styleProps,
    fontSize,
    textAlign: align as React.CSSProperties['textAlign'],
    maxWidth: Math.min(width - 80, 400),
    cursor: 'move',
    userSelect: 'none',
    whiteSpace: 'pre-wrap',
  };
}

/** Same layout as visible captions but no paint — Player already renders text in MainComposition. */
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
  };
}

interface DraggableCaptionOverlayProps {
  spec: { textClips?: TextClip[] };
  currentTime: number;
  width: number;
  height: number;
  onTextClipChange: (id: string, updates: Partial<TextClip>) => void;
  onSelectTextClip?: (id: string | null) => void;
  selectedTextClipId?: string | null;
}

export const DraggableCaptionOverlay: React.FC<DraggableCaptionOverlayProps> = ({
  spec,
  currentTime,
  width,
  height,
  onTextClipChange,
  onSelectTextClip,
  selectedTextClipId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragStateRef = useRef<DragState | null>(null);
  dragStateRef.current = dragState;

  const visible = (spec.textClips ?? []).filter(
    (tc) => currentTime >= tc.start && currentTime < tc.end
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent, id: string) => {
      e.preventDefault();
      e.stopPropagation();
      const item = visible.find((v) => v.id === id);
      if (!item) return;
      const x = item.x ?? 50;
      const y = item.y ?? 50;
      const state = { id, x, y };
      setDragState(state);
      onSelectTextClip?.(id);
    },
    [visible, onSelectTextClip]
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
      onTextClipChange(state.id, { x: state.x, y: state.y });
      setDragState(null);
    }
  }, [onTextClipChange]);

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
        const baseStyle = isDragging
          ? getTextClipStyle({ ...item, x: dragState!.x, y: dragState!.y }, width)
          : getTextClipStyle(item, width);
        const selected = item.id === selectedTextClipId;
        const style = getInteractiveHitLayerStyle(baseStyle, selected);
        return (
        <div
          key={item.id}
          style={{
            ...style,
            pointerEvents: 'auto',
          }}
          onMouseDown={(e) => handleMouseDown(e, item.id)}
          title="Drag to reposition"
        >
          {item.mode === 'word_timed' && item.words?.length
            ? item.words.map((w) => w.text).join(' ')
            : item.text}
        </div>
        );
      })}
    </div>
  );
};
