import type { CSSProperties } from 'react';
import type { CaptionStyle } from './types';

export interface CaptionStyleProps {
  backgroundColor?: string;
  color: string;
  padding: string;
  borderRadius: number;
  fontFamily: string;
  fontWeight?: CSSProperties['fontWeight'];
  letterSpacing?: string;
  textTransform?: CSSProperties['textTransform'];
  textShadow?: string;
  boxShadow?: string;
  border?: string;
  borderLeft?: string;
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
    case 'cinematic':
      return {
        color: '#f8fafc',
        padding: basePadding,
        borderRadius: 0,
        fontFamily: 'system-ui, sans-serif',
        fontWeight: 300,
        letterSpacing: '0.12em',
        textTransform: 'none',
        textShadow: '0 2px 24px rgba(0,0,0,0.85), 0 1px 2px rgba(0,0,0,0.9)',
      };
    case 'brand-bold':
      return {
        backgroundColor: '#7c3aed',
        color: '#ffffff',
        padding: basePadding,
        borderRadius: 12,
        fontFamily: 'system-ui, sans-serif',
        fontWeight: 800,
        boxShadow: '0 4px 24px rgba(124, 58, 237, 0.45)',
      };
    case 'gold-pop':
      return {
        color: '#fbbf24',
        padding: basePadding,
        borderRadius: 4,
        fontFamily: 'system-ui, sans-serif',
        fontWeight: 900,
        textShadow:
          '0 0 2px #000, 0 2px 4px rgba(0,0,0,0.9), 0 4px 12px rgba(0,0,0,0.75), 0 0 20px rgba(251,191,36,0.35)',
      };
    case 'cta-pill':
      return {
        backgroundColor: '#ffffff',
        color: '#0f172a',
        padding: '6px 14px',
        borderRadius: 999,
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontWeight: 600,
        boxShadow: '0 2px 12px rgba(0,0,0,0.2)',
      };
    case 'vintage':
      return {
        backgroundColor: 'rgba(28, 22, 18, 0.82)',
        color: '#fef3c7',
        padding: basePadding,
        borderRadius: 4,
        fontFamily: 'ui-monospace, "Courier New", monospace',
        fontWeight: 600,
        textShadow: '0 0 8px rgba(251, 191, 36, 0.25)',
        border: '1px solid rgba(180, 140, 80, 0.35)',
        boxShadow: 'inset 0 0 40px rgba(0,0,0,0.35)',
        backgroundImage:
          'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.12) 2px, rgba(0,0,0,0.12) 3px)',
      };
    case 'lower-third':
      return {
        backgroundColor: 'rgba(15, 15, 20, 0.88)',
        color: '#f4f4f5',
        padding: '10px 18px 10px 14px',
        borderRadius: 0,
        fontFamily: 'system-ui, sans-serif',
        fontWeight: 600,
        borderLeft: '4px solid #a855f7',
        boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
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
