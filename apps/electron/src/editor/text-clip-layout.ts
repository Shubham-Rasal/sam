import type { CSSProperties } from 'react';
import type { EditSpec, TextClip, TextAlign, TextPosition } from './types';
import { getCaptionStyleProps } from './caption-styles';
import { resolveTextClipFontFamilyCss } from './project-fonts';

/** Preset layout → anchor point (% of composition), used when migrating legacy clips. */
export function presetToPercent(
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

/** Legacy anchor from position / align / x / y only (no previewX / previewY). */
export function legacyTextClipAnchorPercent(tc: TextClip): { x: number; y: number } {
  const position = tc.position ?? 'bottom';
  const align = tc.align ?? 'center';
  if (tc.x != null && tc.y != null) {
    return { x: tc.x, y: tc.y };
  }
  if (tc.x != null && tc.y == null) {
    return { x: tc.x, y: presetToPercent(position, align).y };
  }
  if (tc.x == null && tc.y != null) {
    return { x: presetToPercent(position, align).x, y: tc.y };
  }
  return presetToPercent(position, align);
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
  return { ...tc, previewX: anchor.x, previewY: anchor.y, previewScale: sc };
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
  const fontOverride = resolveTextClipFontFamilyCss(tc, spec);
  const styleProps = getCaptionStyleProps(tc.captionStyle, basePadding, {
    textColor: tc.textColor,
    highlightColor: tc.highlightColor,
  }, fontOverride);
  const base: CSSProperties = {
    ...styleProps,
    fontSize,
    maxWidth: '100%',
    textAlign: (tc.align ?? 'center') as CSSProperties['textAlign'],
  };
  if (tc.captionStyle == null) {
    base.backgroundColor = 'transparent';
  }
  return base;
}
