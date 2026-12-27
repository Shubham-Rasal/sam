import type { EditSpec, ProjectFontEntry, } from './types';
import { joinWorkspacePath } from './workspace-path-utils';

/** Built-in stacks (no font file). */
export const BUILTIN_FONT_IDS = {
  system: '__builtin_system__',
  serif: '__builtin_serif__',
  mono: '__builtin_mono__',
} as const;

export const BUILTIN_FONT_LABELS: Record<string, string> = {
  [BUILTIN_FONT_IDS.system]: 'System UI',
  [BUILTIN_FONT_IDS.serif]: 'Serif',
  [BUILTIN_FONT_IDS.mono]: 'Monospace',
};

const SYSTEM_STACK =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const SERIF_STACK = 'Georgia, "Times New Roman", serif';
const MONO_STACK = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

/** A font installed on this computer: this prefix, then its family name. */
export const INSTALLED_FONT_PREFIX = 'system:';

/** Fonts every Mac has that hold up in a title, with what they are good for. */
export const FONT_NOTES: Record<string, { kind: 'serif' | 'sans-serif' | 'monospace' | 'cursive'; note: string }> = {
  Didot: { kind: 'serif', note: 'high contrast, fashion and luxury titles; large sizes only' },
  'Bodoni 72': { kind: 'serif', note: 'high contrast, editorial headlines; large sizes only' },
  'Big Caslon': { kind: 'serif', note: 'literary, book-cover titles; large sizes only' },
  Baskerville: { kind: 'serif', note: 'classic storybook and historical titles' },
  Cochin: { kind: 'serif', note: 'delicate, old-world and romantic' },
  'Hoefler Text': { kind: 'serif', note: 'refined, mythic and literary; readable small too' },
  Palatino: { kind: 'serif', note: 'warm, calligraphic, readable' },
  Charter: { kind: 'serif', note: 'sturdy, good for longer text' },
  Optima: { kind: 'sans-serif', note: 'elegant, between serif and sans; calm and timeless' },
  Futura: { kind: 'sans-serif', note: 'geometric, film titles' },
  'Avenir Next': { kind: 'sans-serif', note: 'modern, clean, many weights; captions and titles' },
  'Gill Sans': { kind: 'sans-serif', note: 'friendly, British documentary' },
  'Helvetica Neue': { kind: 'sans-serif', note: 'neutral, many weights' },
  'DIN Condensed': { kind: 'sans-serif', note: 'tall and narrow, sports and trailers' },
  Impact: { kind: 'sans-serif', note: 'loud, memes and thumbnails' },
  Phosphate: { kind: 'sans-serif', note: 'bold poster lettering' },
  Copperplate: { kind: 'serif', note: 'engraved capitals, formal' },
  Rockwell: { kind: 'serif', note: 'slab serif, vintage posters' },
  'American Typewriter': { kind: 'serif', note: 'typewritten, retro' },
  Luminari: { kind: 'serif', note: 'medieval manuscript, fantasy' },
  'Snell Roundhand': { kind: 'cursive', note: 'formal script, invitations; short text only' },
  SignPainter: { kind: 'cursive', note: 'brush script, casual' },
  'Marker Felt': { kind: 'cursive', note: 'handwritten, playful' },
  Chalkduster: { kind: 'cursive', note: 'chalkboard' },
  Menlo: { kind: 'monospace', note: 'code' },
};

const quoteFamily = (name: string) => `"${name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

const BUILTIN_NAMES: Record<string, string> = {
  system: BUILTIN_FONT_IDS.system,
  'system ui': BUILTIN_FONT_IDS.system,
  'system-ui': BUILTIN_FONT_IDS.system,
  'sans-serif': BUILTIN_FONT_IDS.system,
  serif: BUILTIN_FONT_IDS.serif,
  mono: BUILTIN_FONT_IDS.mono,
  monospace: BUILTIN_FONT_IDS.mono,
};

/** The id to store for a font someone names in their own words: an id, a font of the project, or an installed family. */
export function findFontId(
  name: string,
  projectFonts: ProjectFontEntry[] | undefined,
  installed: string[]
): string | null {
  const wanted = name.trim();
  const lower = wanted.toLowerCase();
  if ((Object.values(BUILTIN_FONT_IDS) as string[]).includes(wanted)) return wanted;
  const own = projectFonts?.find((f) => f.id === wanted) ?? projectFonts?.find((f) => f.label.toLowerCase() === lower);
  if (own) return own.id;
  const family = lower.startsWith(INSTALLED_FONT_PREFIX) ? lower.slice(INSTALLED_FONT_PREFIX.length).trim() : lower;
  const match = installed.find((f) => f.toLowerCase() === family);
  if (match) return `${INSTALLED_FONT_PREFIX}${match}`;
  return BUILTIN_NAMES[lower] ?? null;
}

/**
 * Resolves optional `fontFamilyId` on a text clip to a CSS `font-family` value.
 * Returns `undefined` to keep the caption style preset’s font.
 */
export function resolveFontFamilyCss(
  fontFamilyId: string | undefined,
  spec: EditSpec | undefined
): string | undefined {
  if (!fontFamilyId) return undefined;
  if (fontFamilyId === BUILTIN_FONT_IDS.system) return SYSTEM_STACK;
  if (fontFamilyId === BUILTIN_FONT_IDS.serif) return SERIF_STACK;
  if (fontFamilyId === BUILTIN_FONT_IDS.mono) return MONO_STACK;
  if (fontFamilyId.startsWith(INSTALLED_FONT_PREFIX)) {
    const family = fontFamilyId.slice(INSTALLED_FONT_PREFIX.length);
    return `${quoteFamily(family)}, ${FONT_NOTES[family]?.kind ?? 'sans-serif'}`;
  }
  const entry = spec?.projectFonts?.find((f) => f.id === fontFamilyId);
  if (entry) {
    return `${quoteFamily(entry.fontFamilyName)}, sans-serif`;
  }
  return undefined;
}

function fontFormatFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.woff2')) return 'woff2';
  if (lower.endsWith('.woff')) return 'woff';
  if (lower.endsWith('.otf')) return 'opentype';
  return 'truetype';
}

/**
 * Inline `@font-face` rules for Remotion / browser preview. Requires `workspaceFolder` to resolve paths.
 */
export function buildProjectFontFaceRules(
  workspaceFolder: string | null | undefined,
  fonts: ProjectFontEntry[] | undefined,
  /** When set (Remotion headless export), serve fonts over HTTP — file:// fails from http:// bundle origin. */
  mediaBaseUrl?: string | null
): string {
  if (!workspaceFolder?.trim() || !fonts?.length) return '';
  const getUrl = (abs: string): string => {
    if (typeof window !== 'undefined' && window.electronAPI?.getFileUrl) {
      return window.electronAPI.getFileUrl(abs);
    }
    if (mediaBaseUrl && (abs.startsWith('/') || /^[A-Za-z]:[\\/]/.test(abs))) {
      return `${mediaBaseUrl.replace(/\/$/, '')}/media?path=${encodeURIComponent(abs)}`;
    }
    return abs;
  };

  return fonts
    .map((f) => {
      const abs = joinWorkspacePath(workspaceFolder, f.relativePath);
      const url = getUrl(abs);
      const fmt = fontFormatFromPath(f.relativePath);
      const weights = f.weights ? `font-weight:${f.weights};` : '';
      return `@font-face{font-family:${quoteFamily(f.fontFamilyName)};src:url("${url}") format("${fmt}");${weights}font-display:swap;}`;
    })
    .join('');
}

