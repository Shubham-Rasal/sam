import type { CSSProperties } from 'react';
import type { CaptionStyle } from './types';

export interface CaptionStyleProps {
  backgroundColor?: string;
  color: string;
  padding: string;
  borderRadius: number;
  fontFamily: string;
  fontWeight?: CSSProperties['fontWeight'];
  textShadow?: string;
  boxShadow?: string;
  border?: string;
  backgroundImage?: string;
  WebkitBackgroundClip?: string;
  WebkitTextFillColor?: string;
  backgroundClip?: string;
  backdropFilter?: string;
  borderBottom?: string;
}

export interface CaptionStyleOptions {
  textColor?: string;
  highlightColor?: string;
}

function baseCaptionStyleProps(
  style: CaptionStyle | undefined,
  basePadding: string
): CaptionStyleProps {
  const s = style ?? 'default';
  switch (s) {
    case 'subtitles':
      return {
        backgroundColor: 'rgba(0,0,0,0.75)',
        color: 'white',
        padding: basePadding,
        borderRadius: 2,
        fontFamily: 'sans-serif',
      };
    case 'bubble':
      return {
        backgroundColor: 'rgba(255,255,255,0.95)',
        color: '#1a1a1a',
        padding: basePadding,
        borderRadius: 20,
        fontFamily: 'sans-serif',
        fontWeight: 500,
      };
    case 'minimal':
      return {
        color: 'white',
        padding: basePadding,
        borderRadius: 0,
        fontFamily: 'sans-serif',
        textShadow: '0 1px 2px rgba(0,0,0,0.9), 0 0 4px rgba(0,0,0,0.8)',
      };
    case 'outline':
      return {
        color: 'white',
        padding: basePadding,
        borderRadius: 4,
        fontFamily: 'sans-serif',
        textShadow:
          '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 4px #000',
      };
    case 'karaoke':
      return {
        backgroundColor: 'rgba(255,200,0,0.9)',
        color: '#1a1a1a',
        padding: basePadding,
        borderRadius: 6,
        fontFamily: 'sans-serif',
        fontWeight: 600,
      };
    case 'neon':
      return {
        backgroundColor: 'rgba(0, 24, 48, 0.65)',
        color: '#7df9ff',
        padding: basePadding,
        borderRadius: 10,
        fontFamily: 'sans-serif',
        fontWeight: 700,
        textShadow:
          '0 0 6px #00ffff, 0 0 14px #00aaff, 0 0 22px #0066ff',
        boxShadow: 'inset 0 0 20px rgba(0, 255, 255, 0.08)',
      };
    case 'marker':
      return {
        backgroundColor: 'rgba(255, 255, 0, 0.42)',
        color: '#111827',
        padding: '6px 12px',
        borderRadius: 4,
        fontFamily: 'sans-serif',
        fontWeight: 700,
        boxShadow: '0 1px 0 rgba(0,0,0,0.12)',
      };
    case 'gradient':
      return {
        color: 'transparent',
        backgroundImage: 'linear-gradient(105deg, #ff006e 0%, #8338ec 45%, #3a86ff 100%)',
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        backgroundClip: 'text',
        padding: basePadding,
        borderRadius: 4,
        fontFamily: 'sans-serif',
        fontWeight: 800,
      };
    case 'glass':
      return {
        backgroundColor: 'rgba(255, 255, 255, 0.12)',
        color: '#f8fafc',
        padding: basePadding,
        borderRadius: 14,
        fontFamily: 'sans-serif',
        fontWeight: 500,
        border: '1px solid rgba(255, 255, 255, 0.35)',
        backdropFilter: 'blur(12px)',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25)',
      };
    case 'sticker':
      return {
        backgroundColor: '#ffffff',
        color: '#0f172a',
        padding: basePadding,
        borderRadius: 10,
        fontFamily: 'sans-serif',
        fontWeight: 700,
        border: '3px solid #0f172a',
        boxShadow: '5px 5px 0 #0f172a',
      };
    case 'comic':
      return {
        backgroundColor: '#e63946',
        color: '#ffffff',
        padding: basePadding,
        borderRadius: 10,
        fontFamily: 'system-ui, "Comic Sans MS", sans-serif',
        fontWeight: 800,
        border: '3px solid #000000',
        textShadow: '2px 2px 0 #000000',
        boxShadow: '4px 4px 0 #000000',
      };
    case 'default':
    default:
      return {
        backgroundColor: 'rgba(0,0,0,0.8)',
        color: 'white',
        padding: basePadding,
        borderRadius: 4,
        fontFamily: 'sans-serif',
      };
  }
}

function applyCaptionOverrides(
  props: CaptionStyleProps,
  style: CaptionStyle | undefined,
  options?: CaptionStyleOptions
): CaptionStyleProps {
  if (!options?.textColor && !options?.highlightColor) return props;
  const s = style ?? 'default';
  const out: CaptionStyleProps = { ...props };

  if (options.textColor) {
    if (s === 'gradient' && props.backgroundImage) {
      delete out.backgroundImage;
      delete out.WebkitBackgroundClip;
      delete out.backgroundClip;
      delete out.WebkitTextFillColor;
      out.color = options.textColor;
    } else {
      out.color = options.textColor;
      if (s === 'neon') {
        const c = options.textColor;
        out.textShadow = `0 0 6px ${c}, 0 0 16px ${c}, 0 0 26px ${c}`;
      }
    }
  }

  if (options.highlightColor) {
    if (out.backgroundColor !== undefined) {
      out.backgroundColor = options.highlightColor;
    } else {
      out.backgroundColor = options.highlightColor;
    }
  }

  return out;
}

export function getCaptionStyleProps(
  style: CaptionStyle | undefined,
  basePadding = '8px 16px',
  options?: CaptionStyleOptions,
  /** When set, replaces the preset’s `fontFamily` (custom / built-in stacks). */
  fontFamilyOverride?: string
): CaptionStyleProps {
  const base = baseCaptionStyleProps(style, basePadding);
  const withOpts = applyCaptionOverrides(base, style, options);
  if (fontFamilyOverride) {
    return { ...withOpts, fontFamily: fontFamilyOverride };
  }
  return withOpts;
}
