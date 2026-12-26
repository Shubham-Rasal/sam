export type Theme = 'system' | 'light' | 'dark';

export const THEMES: ReadonlyArray<readonly [Theme, string]> = [
  ['system', 'Same as the Mac'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

export const isTheme = (value: unknown): value is Theme => value === 'system' || value === 'light' || value === 'dark';
