import type { EditSpec, ProjectFontEntry, TextClip } from './types';
import { joinWorkspacePath } from './workspace-path-utils';

/** Built-in stacks (no font file; FFmpeg uses default system font). */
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
  const entry = spec?.projectFonts?.find((f) => f.id === fontFamilyId);
  if (entry) {
    return `"${entry.fontFamilyName}", sans-serif`;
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
      const name = f.fontFamilyName.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `@font-face{font-family:"${name}";src:url("${url}") format("${fmt}");font-display:swap;}`;
    })
    .join('');
}

/** Typography helper: same as {@link resolveFontFamilyCss} for `TextClip`. */
export function resolveTextClipFontFamilyCss(tc: TextClip, spec: EditSpec | undefined): string | undefined {
  return resolveFontFamilyCss(tc.fontFamilyId, spec);
}
