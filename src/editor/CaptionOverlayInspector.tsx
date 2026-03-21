import React, { useState } from 'react';
import type { EditSpec, TextClip, TextPosition, TextAlign, CaptionStyle } from './types';
import { CAPTION_STYLE_LABELS } from './types';
import { getCaptionStyleProps } from './caption-styles';
import { getTextTracks } from './spec-utils';

interface CaptionOverlayInspectorProps {
  item: TextClip;
  type: 'textClip';
  onChange: (updates: Partial<TextClip>) => void;
  spec?: EditSpec;
}

export const CaptionOverlayInspector: React.FC<CaptionOverlayInspectorProps> = ({
  item,
  type,
  onChange,
  spec,
}) => {
  const position = item.position ?? 'center';
  const align = item.align ?? 'center';
  const fontSize = item.fontSize ?? 48;
  const captionStyle = item.captionStyle ?? 'default';
  const [showPreview, setShowPreview] = useState(true);

  const textTracks = spec ? getTextTracks(spec) : [];
  const basePadding = '8px 16px';
  const presetOnly = getCaptionStyleProps(captionStyle, basePadding);
  const styleProps = getCaptionStyleProps(captionStyle, basePadding, {
    textColor: item.textColor,
    highlightColor: item.highlightColor,
  });

  const hex6 = (c: string, fallback: string) =>
    /^#[0-9a-fA-F]{6}$/i.test(c) ? c : fallback;
  const presetTextColor =
    presetOnly.color === 'transparent' ? '#ffffff' : presetOnly.color;
  const textColorInput = item.textColor ?? hex6(presetTextColor, '#ffffff');
  const presetBg = presetOnly.backgroundColor;
  const highlightColorInput =
    item.highlightColor ?? (presetBg ? hex6(presetBg, '#333333') : '#333333');

  return (
    <div className="editor-caption-inspector">
      <h4 className="editor-inspector-title">Text Clip Properties</h4>

      <div className="editor-inspector-field">
        <label>Text</label>
        <textarea
          className="editor-inspector-textarea"
          value={item.text}
          onChange={(e) => onChange({ text: e.target.value })}
          rows={3}
          placeholder="Enter text..."
        />
      </div>

      <div className="editor-inspector-field editor-inspector-time-row">
        <div>
          <label>Start (s)</label>
          <input
            type="number"
            min={0}
            step={0.1}
            value={item.start}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (!Number.isNaN(v) && v < item.end) onChange({ start: v });
            }}
          />
        </div>
        <div>
          <label>End (s)</label>
          <input
            type="number"
            min={0}
            step={0.1}
            value={item.end}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (!Number.isNaN(v) && v > item.start) onChange({ end: v });
            }}
          />
        </div>
      </div>

      {textTracks.length > 1 && (
        <div className="editor-inspector-field">
          <label>Track</label>
          <select
            value={item.trackId}
            onChange={(e) => onChange({ trackId: e.target.value })}
          >
            {textTracks.map((t) => (
              <option key={t.id} value={t.id}>{t.name ?? t.id}</option>
            ))}
          </select>
        </div>
      )}

      <div className="editor-inspector-field editor-inspector-preview-toggle">
        <label>
          <input
            type="checkbox"
            checked={showPreview}
            onChange={(e) => setShowPreview(e.target.checked)}
          />
          {' '}Preview
        </label>
      </div>

      {showPreview && (
        <div className="editor-caption-preview">
          <div
            className="editor-caption-preview-inner"
            style={{
              backgroundColor: '#1a1a1a',
              padding: 12,
              borderRadius: 6,
              minHeight: 48,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span
              style={{
                ...styleProps,
                fontSize,
                textAlign: align as React.CSSProperties['textAlign'],
                display: 'inline-block',
                maxWidth: '100%',
              }}
            >
              {item.text || 'Preview text'}
            </span>
          </div>
        </div>
      )}

      <div className="editor-inspector-field">
        <label>Style</label>
        <select
          value={captionStyle}
          onChange={(e) => onChange({ captionStyle: e.target.value as CaptionStyle })}
        >
          {(Object.keys(CAPTION_STYLE_LABELS) as CaptionStyle[]).map((s) => (
            <option key={s} value={s}>{CAPTION_STYLE_LABELS[s]}</option>
          ))}
        </select>
      </div>

      <div className="editor-inspector-field editor-inspector-color-row">
        <label>Text color</label>
        <div className="editor-inspector-color-controls">
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(textColorInput) ? textColorInput : '#ffffff'}
            onChange={(e) => onChange({ textColor: e.target.value })}
            className="editor-inspector-color-input"
            aria-label="Text color"
          />
          {item.textColor != null && (
            <button
              type="button"
              className="editor-inspector-color-reset"
              onClick={() => onChange({ textColor: undefined })}
            >
              Use preset
            </button>
          )}
        </div>
      </div>

      <div className="editor-inspector-field editor-inspector-color-row">
        <label>Highlight / background</label>
        <div className="editor-inspector-color-controls">
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(highlightColorInput) ? highlightColorInput : '#333333'}
            onChange={(e) => onChange({ highlightColor: e.target.value })}
            className="editor-inspector-color-input"
            aria-label="Highlight or background color"
          />
          {item.highlightColor != null && (
            <button
              type="button"
              className="editor-inspector-color-reset"
              onClick={() => onChange({ highlightColor: undefined })}
            >
              Use preset
            </button>
          )}
        </div>
      </div>

      <div className="editor-inspector-field">
        <label>Position</label>
        {item.x != null && item.y != null ? (
          <div className="editor-inspector-position-custom">
            <span>Custom ({Math.round(item.x)}%, {Math.round(item.y)}%)</span>
            <button
              type="button"
              className="editor-inspector-reset-position"
              onClick={() => onChange({ x: undefined, y: undefined })}
              title="Reset to default position"
            >
              Reset
            </button>
          </div>
        ) : (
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
        )}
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
