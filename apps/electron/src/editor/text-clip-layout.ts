import type { CSSProperties } from 'react';
import { ASPECT_RATIO_PRESETS, type EditSpec, type TextClip, type TextPosition } from './types';
import { getCaptionStyleProps } from './caption-styles';
import { resolveFontFamilyCss } from './project-fonts';

/** Preset layout → anchor point (% of composition), used when migrating legacy clips. */
export function presetToPercent(
  position: TextPosition
): { x: number; y: number } {
  const yMap: Record<TextPosition, number> = {
    top: 8,
    center: 50,
    bottom: 92,
  };
  // The frame is as wide as the video and lines its text up inside itself. Moving it as well would push the text out of the picture.
  return { x: 50, y: yMap[position] };
}

/** Legacy anchor from position / align / x / y only (no previewX / previewY). */
function legacyTextClipAnchorPercent(tc: TextClip): { x: number; y: number } {
  const position = tc.position ?? 'bottom';
  if (tc.x != null && tc.y != null) {
    return { x: tc.x, y: tc.y };
  }
  if (tc.x != null && tc.y == null) {
    return { x: tc.x, y: presetToPercent(position).y };
  }
  if (tc.x == null && tc.y != null) {
    return { x: presetToPercent(position).x, y: tc.y };
  }
  return presetToPercent(position);
}

/**
 * How much larger than the preview a video of this size is. Text is measured in pixels of the preview,
 * so a larger export has to enlarge it by this much to look the same.
 */
export function getTextScale(width: number, height: number): number {
  const shape = Object.values(ASPECT_RATIO_PRESETS).find((p) => Math.abs(p.width / p.height - width / height) < 0.01);
  return shape ? width / shape.width : 1;
}

/** Resolved anchor for editor overlay and migration (prefers previewX / previewY). */
export function getTextClipAnchorPercent(tc: TextClip): { x: number; y: number } {
  if (tc.previewX != null && tc.previewY != null) {
    return { x: tc.previewX, y: tc.previewY };
  }
  return legacyTextClipAnchorPercent(tc);
}

/** Ensures picture-style fields; derives previewX/Y from legacy layout when missing. */
export function migrateTextClipToPreviewLayout(tc: TextClip): TextClip {
  const has =
    tc.previewX != null &&
    tc.previewY != null &&
    Number.isFinite(tc.previewX) &&
    Number.isFinite(tc.previewY);
  const sc = tc.previewScale != null && tc.previewScale > 0 ? tc.previewScale : 1;
  if (has) {
    return tc.previewScale === sc ? tc : { ...tc, previewScale: sc };
  }
  const anchor = legacyTextClipAnchorPercent(tc);
  const given = (n: number | undefined, otherwise: number) => (n != null && Number.isFinite(n) ? n : otherwise);
  return { ...tc, previewX: given(tc.previewX, anchor.x), previewY: given(tc.previewY, anchor.y), previewScale: sc };
}

/**
 * Inner flex layout inside {@link PreviewFrame} (typography + horizontal align only).
 * Frame position, scale, and crop come from PreviewFrame like video clips.
 */
export function getTextClipInnerLayoutStyle(tc: TextClip): CSSProperties {
  const align = tc.align ?? 'center';
  const alignItems =
    align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
  return {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems,
    paddingLeft: 40,
    paddingRight: 40,
    maxWidth: '100%',
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
  };
}

/** Typography + caption preset; must match MainComposition text rendering. */
export function getTextClipTypographyStyle(tc: TextClip, spec?: EditSpec): CSSProperties {
  const fontSize = tc.fontSize ?? 48;
  const basePadding = '8px 16px';
  const fontOverride = resolveFontFamilyCss(tc.fontFamilyId, spec);
  const styleProps = getCaptionStyleProps(tc.captionStyle, basePadding, {
    textColor: tc.textColor,
    highlightColor: tc.highlightColor,
  }, fontOverride);
  const base: CSSProperties = {
    ...styleProps,
    fontSize,
    maxWidth: '100%',
    textAlign: (tc.align ?? 'center') as CSSProperties['textAlign'],
    // Lines of about the same length, instead of a single word left over on the last one.
    textWrap: 'balance',
  };
  if (tc.captionStyle == null && !tc.highlightColor) {
    base.backgroundColor = 'transparent';
  }
  if (tc.fontWeight) base.fontWeight = tc.fontWeight;
  if (tc.italic) base.fontStyle = 'italic';
  if (tc.letterSpacing != null) base.letterSpacing = `${tc.letterSpacing}em`;
  if (tc.lineHeight) base.lineHeight = tc.lineHeight;
  return base;
}
