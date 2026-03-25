import React, { useLayoutEffect, useRef, useState } from 'react';
import type { EditSpec, TextClip, TextPosition, TextAlign, CaptionStyle, AspectRatioId } from './types';
import { ASPECT_RATIO_PRESETS, CAPTION_STYLE_LABELS } from './types';
import { getCaptionStyleProps } from './caption-styles';
import { getTextTracks } from './spec-utils';
import { getTextClipContainerStyle, getTextClipTypographyStyle } from './text-clip-layout';

interface CaptionOverlayInspectorProps {
  item: TextClip;
  type: 'textClip';
  onChange: (updates: Partial<TextClip>) => void;
  spec?: EditSpec;
  /** Must match PlayerPanel composition so preview matches video output. */
  aspectRatio?: AspectRatioId;
}

/** Scaled-down frame using the same layout as MainComposition (no sidebar width wrapping). */
function CaptionCompositionPreview({
  item,
  compositionWidth,
  compositionHeight,
}: {
  item: TextClip;
  compositionWidth: number;
  compositionHeight: number;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.2);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(w / compositionWidth);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [compositionWidth]);

  const label =
    item.mode === 'word_timed' && item.words?.length
      ? item.words.map((w) => w.text).join(' ')
      : item.text;

  return (
    <div ref={stageRef} className="editor-caption-preview" style={{ width: '100%' }}>
      <div
        className="editor-caption-preview-inner"
        style={{
          position: 'relative',
          width: '100%',
          height: compositionHeight * scale,
          overflow: 'hidden',
          borderRadius: 6,
          backgroundColor: '#000',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: compositionWidth,
            height: compositionHeight,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              ...getTextClipContainerStyle(item, compositionWidth),
            }}
          >
            <div style={getTextClipTypographyStyle(item)}>{label || 'Preview text'}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export const CaptionOverlayInspector: React.FC<CaptionOverlayInspectorProps> = ({
  item,
  onChange,
  spec,
  aspectRatio = '16:9',
}) => {
  const { width: compositionWidth, height: compositionHeight } =
    ASPECT_RATIO_PRESETS[aspectRatio];
  const position = item.position ?? 'center';
  const align = item.align ?? 'center';
  const fontSize = item.fontSize ?? 48;
  const captionStyle = item.captionStyle ?? 'default';
  const [showPreview, setShowPreview] = useState(true);

  const textTracks = spec ? getTextTracks(spec) : [];
  const basePadding = '8px 16px';
  const presetOnly = getCaptionStyleProps(captionStyle, basePadding);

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
        <CaptionCompositionPreview
          item={item}
          compositionWidth={compositionWidth}
          compositionHeight={compositionHeight}
        />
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
