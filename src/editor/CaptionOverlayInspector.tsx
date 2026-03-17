import React from 'react';
import type { Caption, Overlay, TextPosition, TextAlign } from './types';

interface CaptionOverlayInspectorProps {
  item: Caption | Overlay;
  type: 'caption' | 'overlay';
  onChange: (updates: Partial<Caption> | Partial<Overlay>) => void;
}

export const CaptionOverlayInspector: React.FC<CaptionOverlayInspectorProps> = ({
  item,
  type,
  onChange,
}) => {
  const position = item.position ?? (type === 'overlay' && (item as Overlay).type === 'lower-third' ? 'bottom' : type === 'overlay' ? 'center' : 'bottom');
  const align = item.align ?? 'center';
  const fontSize = item.fontSize ?? (type === 'caption' ? 24 : (item as Overlay).type === 'lower-third' ? 20 : 36);

  return (
    <div className="editor-caption-inspector">
      <h4 className="editor-inspector-title">
        {type === 'caption' ? 'Caption' : 'Overlay'} Properties
      </h4>
      <div className="editor-inspector-field">
        <label>Position</label>
        <select
          value={position}
          onChange={(e) =>
            onChange({ position: e.target.value as TextPosition })
          }
        >
          <option value="top">Top</option>
          <option value="center">Center</option>
          <option value="bottom">Bottom</option>
        </select>
      </div>
      <div className="editor-inspector-field">
        <label>Align</label>
        <select
          value={align}
          onChange={(e) => onChange({ align: e.target.value as TextAlign })}
        >
          <option value="left">Left</option>
          <option value="center">Center</option>
          <option value="right">Right</option>
        </select>
      </div>
      <div className="editor-inspector-field">
        <label>Font size</label>
        <input
          type="number"
          min={8}
          max={120}
          value={fontSize}
          onChange={(e) => {
            const v = parseInt(e.target.value, 10);
            if (!Number.isNaN(v)) onChange({ fontSize: v });
          }}
        />
      </div>
    </div>
  );
};
