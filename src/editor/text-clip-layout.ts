import type { CSSProperties } from 'react';
import type { TextClip, TextAlign, TextPosition } from './types';
import { getCaptionStyleProps } from './caption-styles';

/** Preset layout → anchor point (% of composition), same as interactive overlay. */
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

/** Resolved anchor for preview + editor overlay (must match MainComposition). */
export function getTextClipAnchorPercent(tc: TextClip): { x: number; y: number } {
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

/** Match MainComposition / Remotion: usable width inside horizontal padding. */
export function getTextClipMaxWidthPx(compositionWidth: number): number {
  return Math.max(120, compositionWidth - 80);
}

/**
 * Same layout as MainComposition text layers (flex presets or absolute custom anchor).
 * Must stay in sync with Remotion output.
 */
export function getTextClipContainerStyle(tc: TextClip, width: number): CSSProperties {
  const position = tc.position ?? 'center';
  const align = tc.align ?? 'center';
  const justifyContent =
    position === 'top' ? 'flex-start' : position === 'center' ? 'center' : 'flex-end';
  const alignItems =
    align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';

  const style: CSSProperties = {
    justifyContent,
    alignItems,
    paddingTop: position === 'top' ? 80 : 0,
    paddingBottom: position === 'bottom' ? 80 : 0,
    paddingLeft: 40,
    paddingRight: 40,
    maxWidth: width - 80,
  };

  if (tc.x != null && tc.y != null) {
    const scale = tc.previewScale != null && tc.previewScale > 0 ? tc.previewScale : 1;
    return {
      ...style,
      justifyContent: 'center',
      alignItems: 'center',
      paddingTop: 0,
      paddingBottom: 0,
      paddingLeft: 0,
      paddingRight: 0,
      position: 'absolute',
      left: `${tc.x}%`,
      top: `${tc.y}%`,
      transform: `translate(-50%, -50%) scale(${scale})`,
      transformOrigin: 'center center',
    };
  }
  return style;
}

/**
 * Wrapper around caption text: centered at (x,y) in the frame, like video preview positioning.
 * Use inside a full-size parent (e.g. AbsoluteFill).
 */
export function getTextClipAnchorWrapperStyle(
  tc: TextClip,
  compositionWidth: number
): CSSProperties {
  const { x, y } = getTextClipAnchorPercent(tc);
  const scale = tc.previewScale != null && tc.previewScale > 0 ? tc.previewScale : 1;
  return {
    position: 'absolute',
    left: `${x}%`,
    top: `${y}%`,
    transform: `translate(-50%, -50%) scale(${scale})`,
    transformOrigin: 'center center',
    maxWidth: getTextClipMaxWidthPx(compositionWidth),
    width: 'max-content',
    boxSizing: 'border-box' as const,
  };
}

/** Typography + caption preset; must match MainComposition text rendering. */
export function getTextClipTypographyStyle(tc: TextClip): CSSProperties {
  const fontSize = tc.fontSize ?? 48;
  const basePadding = '8px 16px';
  const styleProps = getCaptionStyleProps(tc.captionStyle, basePadding, {
    textColor: tc.textColor,
    highlightColor: tc.highlightColor,
  });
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
