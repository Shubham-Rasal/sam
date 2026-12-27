/** The look of a text clip as agents set it: which fields there are, and what is wrong with a value. */
import { CAPTION_STYLE_LABELS, TEXT_ANIMATION_ORDER, type TextClip } from '../editor/types';

export const CAPTION_STYLE_IDS = Object.keys(CAPTION_STYLE_LABELS);

const STYLE_FIELDS = [
  'position',
  'align',
  'fontSize',
  'fontFamilyId',
  'fontWeight',
  'italic',
  'letterSpacing',
  'lineHeight',
  'captionStyle',
  'textColor',
  'highlightColor',
  'previewX',
  'previewY',
  'previewScale',
  'crop',
  'animation',
] as const satisfies readonly (keyof TextClip)[];

export const TEXT_UPDATE_FIELDS: readonly string[] = [...STYLE_FIELDS, 'trackId', 'start', 'end', 'mode', 'text', 'words'];

/** Only the style fields that were given, so the rest keep their defaults. */
export function pickTextStyle(params: Record<string, unknown>): Partial<Pick<TextClip, (typeof STYLE_FIELDS)[number]>> {
  return Object.fromEntries(STYLE_FIELDS.filter((key) => params[key] != null).map((key) => [key, params[key]]));
}

const oneOf = (values: readonly string[]) => (v: unknown) => (values.includes(v as string) ? null : `must be one of ${values.join(', ')}`);
const number = (min: number, max: number) => (v: unknown) =>
  typeof v === 'number' && v >= min && v <= max ? null : `must be a number from ${min} to ${max}`;

const CHECKS: Record<string, (value: unknown) => string | null> = {
  position: oneOf(['top', 'center', 'bottom']),
  align: oneOf(['left', 'center', 'right']),
  mode: oneOf(['block', 'word_timed']),
  captionStyle: oneOf(CAPTION_STYLE_IDS),
  fontFamilyId: (v) => (typeof v === 'string' ? null : 'must be the name of a font'),
  fontSize: number(1, 2000),
  fontWeight: number(1, 1000),
  italic: (v) => (typeof v === 'boolean' ? null : 'must be true or false'),
  letterSpacing: number(-1, 5),
  lineHeight: number(0.1, 10),
  animation: (v) => {
    const { type, durationFrames } = (v ?? {}) as { type?: unknown; durationFrames?: unknown };
    const problem = oneOf(TEXT_ANIMATION_ORDER)(type);
    if (problem) return `type ${problem}`;
    return typeof durationFrames === 'number' && durationFrames > 0 ? null : 'needs durationFrames, a number above 0';
  },
};

/** What is wrong with these fields, or null. Without this a misspelt field or style is stored and changes nothing. */
export function textStyleProblem(fields: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(fields)) {
    // Null takes a setting away again.
    const problem = value == null ? null : CHECKS[key]?.(value);
    if (problem) return `${key} ${problem}`;
  }
  return null;
}
