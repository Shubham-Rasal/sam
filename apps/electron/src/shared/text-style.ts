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

/** What every text clip has, so an update can change these but not take them away. */
const REQUIRED_FIELDS = ['trackId', 'start', 'end', 'mode', 'text'];

const oneOf = (values: readonly string[]) => (v: unknown) => (values.includes(v as string) ? null : `must be one of ${values.join(', ')}`);
const number = (min: number, max: number) => (v: unknown) =>
  typeof v === 'number' && v >= min && v <= max ? null : `must be a number from ${min} to ${max}`;
const string = (what: string) => (v: unknown) => (typeof v === 'string' ? null : `must be ${what}`);
const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? null : 'must be a time in seconds, 0 or later');
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const CROP_SIDES = ['left', 'right', 'top', 'bottom'];

const CHECKS: Record<string, (value: unknown) => string | null> = {
  text: string('text'),
  trackId: string('the id of a text track'),
  start: time,
  end: time,
  words: (v) =>
    Array.isArray(v) && v.every((w) => isObject(w) && typeof w.text === 'string' && !time(w.start) && !time(w.end))
      ? null
      : 'must be a list of { text, start, end }, with times in seconds',
  position: oneOf(['top', 'center', 'bottom']),
  align: oneOf(['left', 'center', 'right']),
  mode: oneOf(['block', 'word_timed']),
  captionStyle: oneOf(CAPTION_STYLE_IDS),
  fontFamilyId: string('the name of a font'),
  textColor: string('a color'),
  highlightColor: string('a color'),
  // Text may sit partly or wholly outside the picture, e.g. to slide in.
  previewX: number(-1000, 1000),
  previewY: number(-1000, 1000),
  previewScale: number(0.01, 100),
  crop: (v) =>
    isObject(v) && Object.entries(v).every(([side, n]) => CROP_SIDES.includes(side) && !number(0, 100)(n))
      ? null
      : `must be an object with any of ${CROP_SIDES.join(', ')}, each a number from 0 to 100`,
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
  return timesProblem(fields);
}

/** What is wrong with the changes to a text clip, or null. */
export function textUpdateProblem(updates: Record<string, unknown>): string | null {
  const unknown = Object.keys(updates).filter((key) => !TEXT_UPDATE_FIELDS.includes(key));
  if (unknown.length) return `text has no ${unknown.join(', ')}. It has ${TEXT_UPDATE_FIELDS.join(', ')}`;
  const cleared = REQUIRED_FIELDS.find((key) => updates[key] === null);
  return cleared ? `${cleared} cannot be null: every text clip needs one` : textStyleProblem(updates);
}

/** Also for a clip after an update that moves only one of its ends. */
export function timesProblem({ start, end }: { start?: unknown; end?: unknown }): string | null {
  return typeof start === 'number' && typeof end === 'number' && end <= start ? `end (${end}) must be after start (${start})` : null;
}
