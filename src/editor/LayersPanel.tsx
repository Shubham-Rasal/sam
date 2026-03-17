import React, { useCallback, useMemo, useState } from 'react';
import { IconChevronDown, IconChevronRight } from './EditorIcons';
import type { EditSpec } from './types';

interface LayersPanelProps {
  spec: EditSpec;
  onChange: (spec: EditSpec) => void;
}

type LayerItem =
  | { kind: 'clip'; id: string; label: string }
  | { kind: 'caption'; id: string; label: string }
  | { kind: 'overlay'; id: string; label: string };

function getOrderedItems(spec: EditSpec): LayerItem[] {
  const items: LayerItem[] = [];
  const clipMap = new Map(spec.clips.map((c) => [c.id, c]));
  const captionMap = new Map(spec.captions.map((c) => [c.id, c]));
  const overlayMap = new Map(spec.overlays.map((o) => [o.id, o]));

  if (spec.layerOrder && spec.layerOrder.length > 0) {
    for (const id of spec.layerOrder) {
      const clip = clipMap.get(id);
      if (clip) {
        items.push({
          kind: 'clip',
          id: clip.id,
          label: clip.videoPath.split(/[/\\]/).pop() ?? clip.id,
        });
        continue;
      }
      const caption = captionMap.get(id);
      if (caption) {
        items.push({
          kind: 'caption',
          id: caption.id,
          label: caption.text.slice(0, 20) + (caption.text.length > 20 ? '…' : ''),
        });
        continue;
      }
      const overlay = overlayMap.get(id);
      if (overlay) {
        items.push({
          kind: 'overlay',
          id: overlay.id,
          label: overlay.text.slice(0, 15) + (overlay.text.length > 15 ? '…' : ''),
        });
      }
    }
  }

  const remainingClipIds = spec.clips
    .filter((c) => !spec.layerOrder?.includes(c.id))
    .map((c) => c.id);
  const remainingCaptionIds = spec.captions
    .filter((c) => !spec.layerOrder?.includes(c.id))
    .map((c) => c.id);
  const remainingOverlayIds = spec.overlays
    .filter((o) => !spec.layerOrder?.includes(o.id))
    .map((o) => o.id);

  for (const id of remainingClipIds) {
    const clip = clipMap.get(id);
    if (!clip) continue;
    items.push({
      kind: 'clip',
      id: clip.id,
      label: clip.videoPath.split(/[/\\]/).pop() ?? clip.id,
    });
  }
  for (const id of remainingCaptionIds) {
    const caption = captionMap.get(id);
    if (!caption) continue;
    items.push({
      kind: 'caption',
      id: caption.id,
      label: caption.text.slice(0, 20) + (caption.text.length > 20 ? '…' : ''),
    });
  }
  for (const id of remainingOverlayIds) {
    const overlay = overlayMap.get(id);
    if (!overlay) continue;
    items.push({
      kind: 'overlay',
      id: overlay.id,
      label: overlay.text.slice(0, 15) + (overlay.text.length > 15 ? '…' : ''),
    });
  }

  return items;
}

export const LayersPanel: React.FC<LayersPanelProps> = ({ spec, onChange }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const items = useMemo(() => getOrderedItems(spec), [spec]);

  const updateLayerOrder = useCallback(
    (newOrder: string[]) => {
      onChange({ ...spec, layerOrder: newOrder });
    },
    [spec, onChange]
  );

  const handleDragStart = useCallback((index: number) => {
    setDraggedIndex(index);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    setDragOverIndex(index);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOverIndex(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, dropIndex: number) => {
      e.preventDefault();
      setDraggedIndex(null);
      setDragOverIndex(null);
      if (draggedIndex == null || draggedIndex === dropIndex) return;
      const newItems = [...items];
      const [removed] = newItems.splice(draggedIndex, 1);
      newItems.splice(dropIndex, 0, removed);
      updateLayerOrder(newItems.map((i) => i.id));
    },
    [draggedIndex, items, updateLayerOrder]
  );

  const handleDragEnd = useCallback(() => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="editor-layers-panel">
      <h3
        className="editor-panel-title editor-panel-title-collapsible"
        onClick={() => setCollapsed((c) => !c)}
      >
        <span className="editor-spec-chevron">
          {collapsed ? <IconChevronRight /> : <IconChevronDown />}
        </span>
        Layers ({items.length})
      </h3>
      {!collapsed && (
        <div className="editor-layers-list">
          {items.map((item, index) => (
            <div
              key={`${item.kind}-${item.id}`}
              className={`editor-layer-item editor-layer-${item.kind} ${
                draggedIndex === index ? 'editor-layer-dragging' : ''
              } ${dragOverIndex === index ? 'editor-layer-drag-over' : ''}`}
              draggable
              onDragStart={() => handleDragStart(index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, index)}
              onDragEnd={handleDragEnd}
            >
              <span className="editor-layer-drag-handle" title="Drag to reorder">
                ⋮⋮
              </span>
              <span className="editor-layer-label">{item.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
