import React, { useLayoutEffect, useRef, useState } from 'react';
import type {
  EditSpec,
  ProjectFontEntry,
  TextClip,
  TextAlign,
  CaptionStyle,
  AspectRatioId,
  TextAnimationType,
  TextClipAnimation,
} from './types';
import { BUILTIN_FONT_LABELS } from './project-fonts';
import {
  ASPECT_RATIO_PRESETS,
  CAPTION_STYLE_LABELS,
  TEXT_ANIMATION_LABELS,
  TEXT_ANIMATION_ORDER,
} from './types';
import { getCaptionStyleProps } from './caption-styles';
import { getTextTracks } from './spec-utils';
import { parseBracketKaraokeText } from './bracket-karaoke';
import { BracketKaraokeWordRow, KaraokeWordRow } from './KaraokeWordRow';
import { getTextClipInnerLayoutStyle, getTextClipTypographyStyle } from './text-clip-layout';
import { ClipPropertyRow, InspectorSection, clamp, toPixels, toPercent } from './inspector-fields';
import { PreviewFrame } from './preview-frame';
import { PREVIEW_FRAME_HEIGHT, PREVIEW_FRAME_WIDTH } from './preview-constants';

interface CaptionOverlayInspectorProps {
  item: TextClip;
  type: 'textClip';
  onChange: (updates: Partial<TextClip>) => void;
  spec?: EditSpec;
  /** Must match PlayerPanel composition so preview matches video output. */
  aspectRatio?: AspectRatioId;
  workspaceFolder?: string | null;
  /** After a font file is copied into `.sam/fonts/` and registered on the spec. */
  onProjectFontImported?: (entry: ProjectFontEntry) => void;
}

const toCropPercent = (value: number) => clamp(value, 0, 45);

type TextInspectorTab = 'picture' | 'text';

/** Scaled-down frame using the same layout as MainComposition (PreviewFrame + inner flex). */
function CaptionCompositionPreview({
  item,
  compositionWidth,
  compositionHeight,
  spec,
}: {
  item: TextClip;
  compositionWidth: number;
  compositionHeight: number;
  spec?: EditSpec;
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

  const typography = getTextClipTypographyStyle(item, spec);
  const align = item.align ?? 'center';
  const firstWord = item.words?.[0];
  const karaokePreviewTime =
    item.mode === 'word_timed' && firstWord
      ? (firstWord.start + firstWord.end) / 2
      : item.start;
  const bracketParsed = parseBracketKaraokeText(item.text);
  const inner = getTextClipInnerLayoutStyle(item);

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
          <PreviewFrame
            previewX={item.previewX}
            previewY={item.previewY}
            previewScale={item.previewScale}
            crop={item.crop}
          >
            <div style={{ position: 'absolute', inset: 0, ...inner }}>
              {item.mode === 'word_timed' && item.words?.length ? (
                <KaraokeWordRow
                  words={item.words}
                  textStyle={typography}
                  align={align}
                  absoluteCurrentTime={karaokePreviewTime}
                />
              ) : bracketParsed ? (
                <BracketKaraokeWordRow
                  words={bracketParsed.words}
                  highlightStart={bracketParsed.highlightStart}
                  highlightEnd={bracketParsed.highlightEnd}
                  textStyle={typography}
                  align={align}
                />
              ) : (
                <div style={typography}>{label || 'Preview text'}</div>
              )}
            </div>
          </PreviewFrame>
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
  workspaceFolder = null,
  onProjectFontImported,
}) => {
  const { width: compositionWidth, height: compositionHeight } =
    ASPECT_RATIO_PRESETS[aspectRatio];
  const align = item.align ?? 'center';
  const fontSize = item.fontSize ?? 48;
  const captionStyle = item.captionStyle ?? 'default';
  const anim = item.animation;
  const animType = anim?.type ?? '';
  const animDuration = anim?.durationFrames ?? 30;
  const animExit = anim?.exitDurationFrames ?? 0;
  const [showPreview, setShowPreview] = useState(true);
  const [fontImportBusy, setFontImportBusy] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<TextInspectorTab>('picture');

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

  const previewX = item.previewX ?? 50;
  const previewY = item.previewY ?? 50;
  const positionXPx = toPixels(previewX, PREVIEW_FRAME_WIDTH);
  const positionYPx = toPixels(previewY, PREVIEW_FRAME_HEIGHT);
  const scalePercent = Math.round((item.previewScale ?? 1) * 100);
  const crop = {
    left: item.crop?.left ?? 0,
    right: item.crop?.right ?? 0,
    top: item.crop?.top ?? 0,
    bottom: item.crop?.bottom ?? 0,
  };
  const hasCrop = crop.left > 0 || crop.right > 0 || crop.top > 0 || crop.bottom > 0;

  return (
    <div className="editor-caption-inspector">
      <h4 className="editor-inspector-title">Text Clip Properties</h4>

      <div className="editor-inspector-tabs" role="tablist" aria-label="Text clip sections">
        {(['picture', 'text'] as TextInspectorTab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={inspectorTab === t}
            className={`editor-inspector-tab ${inspectorTab === t ? 'active' : ''}`}
            onClick={() => setInspectorTab(t)}
          >
            {t === 'picture' ? 'Picture' : 'Text'}
          </button>
        ))}
      </div>

      {inspectorTab === 'picture' && (
        <>
          <InspectorSection title="Position">
            <ClipPropertyRow
              label="X"
              value={positionXPx}
              unit="px"
              min={0}
              max={PREVIEW_FRAME_WIDTH}
              onChange={(next) => onChange({ previewX: toPercent(next, PREVIEW_FRAME_WIDTH) })}
            />
            <ClipPropertyRow
              label="Y"
              value={positionYPx}
              unit="px"
              min={0}
              max={PREVIEW_FRAME_HEIGHT}
              onChange={(next) => onChange({ previewY: toPercent(next, PREVIEW_FRAME_HEIGHT) })}
            />
          </InspectorSection>

          <InspectorSection title="Scale">
            <ClipPropertyRow
              label="X"
              value={scalePercent}
              unit="%"
              min={15}
              max={400}
              onChange={(next) => onChange({ previewScale: clamp(next, 15, 400) / 100 })}
            />
            <ClipPropertyRow
              label="Y"
              value={scalePercent}
              unit="%"
              min={15}
              max={400}
              onChange={(next) => onChange({ previewScale: clamp(next, 15, 400) / 100 })}
            />
          </InspectorSection>

          <InspectorSection
            title="Crop"
            action={
              hasCrop ? (
                <button
                  type="button"
                  className="editor-inspector-reset-btn"
                  onClick={() => onChange({ crop: { left: 0, right: 0, top: 0, bottom: 0 } })}
                >
                  Reset
                </button>
              ) : null
            }
          >
            <ClipPropertyRow
              label="Left"
              value={crop.left}
              unit="%"
              decimals={1}
              step={0.5}
              min={0}
              max={45}
              onChange={(next) =>
                onChange({
                  crop: {
                    ...crop,
                    left: toCropPercent(next),
                  },
                })
              }
            />
            <ClipPropertyRow
              label="Right"
              value={crop.right}
              unit="%"
              decimals={1}
              step={0.5}
              min={0}
              max={45}
              onChange={(next) =>
                onChange({
                  crop: {
                    ...crop,
                    right: toCropPercent(next),
                  },
                })
              }
            />
            <ClipPropertyRow
              label="Top"
              value={crop.top}
              unit="%"
              decimals={1}
              step={0.5}
              min={0}
              max={45}
              onChange={(next) =>
                onChange({
                  crop: {
                    ...crop,
                    top: toCropPercent(next),
                  },
                })
              }
            />
            <ClipPropertyRow
              label="Bottom"
              value={crop.bottom}
              unit="%"
              decimals={1}
              step={0.5}
              min={0}
              max={45}
              onChange={(next) =>
                onChange({
                  crop: {
                    ...crop,
                    bottom: toCropPercent(next),
                  },
                })
              }
            />
          </InspectorSection>

          <InspectorSection title="Rotation">
            <ClipPropertyRow label="Angle" value={0} unit="°" decimals={1} disabled />
          </InspectorSection>

          <InspectorSection title="Opacity">
            <ClipPropertyRow label="Opacity" value={100} unit="%" disabled />
          </InspectorSection>
        </>
      )}

      {inspectorTab === 'text' && (
        <>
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
                  <option key={t.id} value={t.id}>
                    {t.name ?? t.id}
                  </option>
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
              />{' '}
              Preview
            </label>
          </div>

          {showPreview && (
            <CaptionCompositionPreview
              item={item}
              compositionWidth={compositionWidth}
              compositionHeight={compositionHeight}
              spec={spec}
            />
          )}

          <div className="editor-inspector-field">
            <label>Font</label>
            <div className="editor-inspector-font-row">
              <select
                value={item.fontFamilyId ?? ''}
                onChange={(e) => {
                  const v = e.target.value;
                  onChange({ fontFamilyId: v === '' ? undefined : v });
                }}
              >
                <option value="">Style default</option>
                {(Object.keys(BUILTIN_FONT_LABELS) as string[]).map((id) => (
                  <option key={id} value={id}>
                    {BUILTIN_FONT_LABELS[id]}
                  </option>
                ))}
                {(spec?.projectFonts ?? []).map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="editor-inspector-font-import"
                disabled={!workspaceFolder || fontImportBusy || !onProjectFontImported}
                title={
                  !workspaceFolder
                    ? 'Open a workspace folder to import fonts'
                    : 'Copy a .ttf / .otf / .woff font into this project'
                }
                onClick={async () => {
                  if (!workspaceFolder || !onProjectFontImported || !window.electronAPI?.editor?.importProjectFont)
                    return;
                  setFontImportBusy(true);
                  try {
                    const res = await window.electronAPI.editor.importProjectFont(workspaceFolder);
                    if (res?.entry) onProjectFontImported(res.entry);
                  } finally {
                    setFontImportBusy(false);
                  }
                }}
              >
                {fontImportBusy ? '…' : 'Add font…'}
              </button>
            </div>
          </div>

          <div className="editor-inspector-field">
            <label>Style</label>
            <select
              value={captionStyle}
              onChange={(e) => onChange({ captionStyle: e.target.value as CaptionStyle })}
            >
              {(Object.keys(CAPTION_STYLE_LABELS) as CaptionStyle[]).map((s) => (
                <option key={s} value={s}>
                  {CAPTION_STYLE_LABELS[s]}
                </option>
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

          <InspectorSection title="Animation">
            <div className="editor-inspector-field">
              <label>Entrance</label>
              <select
                value={animType}
                onChange={(e) => {
                  const v = e.target.value as TextAnimationType | '';
                  if (v === '') {
                    onChange({ animation: undefined });
                    return;
                  }
                  const baseDur = animDuration > 0 ? animDuration : v === 'typewriter' ? 45 : 30;
                  onChange({
                    animation: {
                      type: v,
                      durationFrames: baseDur,
                      ...(animExit > 0 ? { exitDurationFrames: animExit } : {}),
                    },
                  });
                }}
              >
                <option value="">None</option>
                {TEXT_ANIMATION_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {TEXT_ANIMATION_LABELS[id]}
                  </option>
                ))}
              </select>
            </div>
            {animType !== '' && anim && (
              <>
                <div className="editor-inspector-field">
                  <label>Duration (frames @ 30fps)</label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={animDuration}
                    onChange={(e) => {
                      const n = parseInt(e.target.value, 10);
                      if (Number.isNaN(n) || n < 1) return;
                      onChange({
                        animation: {
                          ...anim,
                          durationFrames: n,
                        },
                      });
                    }}
                  />
                </div>
                <div className="editor-inspector-field">
                  <label>Exit (frames)</label>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    value={animExit}
                    onChange={(e) => {
                      const n = parseInt(e.target.value, 10);
                      if (Number.isNaN(n) || n < 0) return;
                      const a = item.animation;
                      if (!a) return;
                      const next: TextClipAnimation = {
                        type: a.type,
                        durationFrames: a.durationFrames,
                      };
                      if (n > 0) next.exitDurationFrames = n;
                      onChange({ animation: next });
                    }}
                  />
                </div>
                {animType === 'typewriter' && (
                  <p
                    className="editor-inspector-shell-subtitle"
                    style={{ marginTop: 4, marginBottom: 0 }}
                  >
                    Characters appear one by one over the entrance duration. Word-timed lines switch to
                    karaoke after typing finishes.
                  </p>
                )}
              </>
            )}
          </InspectorSection>
        </>
      )}
    </div>
  );
};
