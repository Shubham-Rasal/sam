import { describe, expect, it } from 'vitest';
import { validateBridgeEditBody } from '../../shared/edit-commands';
import { pickTextStyle, timesProblem } from '../../shared/text-style';
import { buildProjectFontFaceRules, findFontId, resolveFontFamilyCss } from '../project-fonts';
import { createDefaultTracks, normalizeSpec } from '../spec-utils';
import { getTextClipTypographyStyle, getTextScale } from '../text-clip-layout';
import { applyTextClipUpdates } from '../text-clip-sync';
import type { EditSpec, ProjectFontEntry, TextClip } from '../types';

const text = (more: Partial<TextClip> = {}): TextClip => ({ id: 't', trackId: 'track_text_0', start: 0, end: 3, mode: 'block', text: 'Icarus', ...more });
const own: ProjectFontEntry = { id: 'font_1', label: 'Cinzel', fontFamilyName: 'SamFont_1', relativePath: '.sam/fonts/Cinzel.ttf', weights: '400 900' };
const placed = (more: Partial<TextClip>) => {
  const spec: EditSpec = { tracks: createDefaultTracks(), clips: [], captions: [], overlays: [], textClips: [text(more)] };
  return normalizeSpec(spec).textClips![0]!;
};

describe('fonts', () => {
  const installed = ['Didot', 'Avenir Next', 'Serif'];
  it('finds a font by the name a person would use', () => {
    expect(findFontId('didot', [], installed)).toBe('system:Didot');
    expect(findFontId('system:Avenir Next', [], installed)).toBe('system:Avenir Next');
    expect(findFontId('Cinzel', [own], installed)).toBe('font_1');
    expect(findFontId('font_1', [own], installed)).toBe('font_1');
    expect(findFontId('monospace', [], installed)).toBe('__builtin_mono__');
    expect(findFontId('__builtin_serif__', [], installed)).toBe('__builtin_serif__');
    expect(findFontId('Nope Sans', [own], installed)).toBeNull();
  });

  it('falls back to the same kind of font on a computer without it', () => {
    expect(resolveFontFamilyCss('system:Didot', undefined)).toBe('"Didot", serif');
    expect(resolveFontFamilyCss('system:Some "Font"', undefined)).toBe('"Some \\"Font\\"", sans-serif');
  });

  it('loads fonts of the project through the media server when exporting', () => {
    const css = buildProjectFontFaceRules('/w', [own], 'http://127.0.0.1:5');
    expect(css).toContain(`http://127.0.0.1:5/media?path=${encodeURIComponent('/w/.sam/fonts/Cinzel.ttf')}`);
    expect(css).toContain('font-weight:400 900;');
  });
});

describe('the look of text', () => {
  it('puts weight, slant and spacing over the preset', () => {
    const style = getTextClipTypographyStyle(text({ captionStyle: 'cinematic', fontWeight: 600, italic: true, letterSpacing: 0, lineHeight: 1.1 }));
    expect(style).toMatchObject({ fontWeight: 600, fontStyle: 'italic', letterSpacing: '0em', lineHeight: 1.1 });
    expect(getTextClipTypographyStyle(text({ captionStyle: 'cinematic' }))).toMatchObject({ fontWeight: 300, letterSpacing: '0.12em' });
  });

  it('leaves no single word on the last line', () => {
    expect(getTextClipTypographyStyle(text()).textWrap).toBe('balance');
  });

  it('shows a highlight without a preset', () => {
    expect(getTextClipTypographyStyle(text({ highlightColor: '#123456' })).backgroundColor).toBe('#123456');
    expect(getTextClipTypographyStyle(text()).backgroundColor).toBe('transparent');
  });

  it('keeps left and right aligned text inside the picture', () => {
    expect(placed({ align: 'left', position: 'bottom' })).toMatchObject({ previewX: 50, previewY: 92 });
    expect(placed({ align: 'right', position: 'top' })).toMatchObject({ previewX: 50, previewY: 8 });
  });

  it('keeps a position given for one direction only', () => {
    expect(placed({ previewY: 31 })).toMatchObject({ previewX: 50, previewY: 31 });
  });

  it('moves text that already has a place when its position changes', () => {
    const before = text({ previewX: 50, previewY: 50 });
    expect(applyTextClipUpdates(before, { position: 'top' }).previewY).toBe(8);
    expect(applyTextClipUpdates(before, { position: 'top', previewY: 20 }).previewY).toBe(20);
  });

  it('is as large in an export as in the preview', () => {
    expect(getTextScale(1280, 720)).toBe(1);
    expect(getTextScale(1920, 1080)).toBe(1.5);
    expect(getTextScale(1080, 1920)).toBe(1.5);
    expect(getTextScale(720, 720)).toBeCloseTo(2 / 3);
  });
});

describe('text edits from an agent', () => {
  const update = (updates: object) => validateBridgeEditBody('/api/update-text-clip', JSON.stringify({ textClipId: 't', updates }));
  it('refuses fields and values that would change nothing', () => {
    expect(update({ fontFamily: 'Didot' })).toMatchObject({ ok: false, error: expect.stringContaining('text has no fontFamily') });
    expect(update({ captionStyle: 'elegant' })).toMatchObject({ ok: false, error: expect.stringContaining('captionStyle must be one of') });
    expect(update({ animation: { type: 'zoom', durationFrames: 10 } }).ok).toBe(false);
    expect(update({ fontWeight: 'bold' }).ok).toBe(false);
  });
  it('takes good ones, and null to clear a setting', () => {
    expect(update({ fontFamilyId: 'Didot', fontWeight: 700, italic: true, letterSpacing: null, animation: null }).ok).toBe(true);
  });
  it('refuses to take away what every text clip needs', () => {
    for (const key of ['text', 'start', 'end', 'mode', 'trackId']) {
      expect(update({ [key]: null })).toMatchObject({ ok: false, error: expect.stringContaining(`${key} cannot be null`) });
    }
  });
  it('refuses values the preview and the export cannot draw', () => {
    const bad = [
      { text: 5 }, { trackId: 3 }, { start: '5' }, { end: -1 }, { start: 4, end: 2 }, { textColor: 7 }, { highlightColor: {} },
      { previewX: 'left' }, { previewScale: 0 }, { crop: 10 }, { crop: { left: '10' } }, { crop: { middle: 1 } },
      { words: 'hi' }, { words: [{ text: 'hi', start: 0 }] }, { words: [null] },
    ];
    for (const updates of bad) expect(update(updates), JSON.stringify(updates)).toMatchObject({ ok: false });
    const add = (more: object) => validateBridgeEditBody('/api/add-text-clip', JSON.stringify({ text: 'x', start: 1, end: 2, ...more })).ok;
    expect(add({})).toBe(true);
    expect(add({ end: 1 })).toBe(false);
    expect(add({ words: 'x' })).toBe(false);
  });
  it('takes every field in the right form', () => {
    const good = {
      text: '', trackId: 'track_text_0', start: 0, end: 2.5, mode: 'word_timed', words: [{ text: 'hi', start: 0, end: 0.4 }],
      textColor: '#fff', highlightColor: 'red', previewX: -20, previewY: 130, previewScale: 1.5, crop: { left: 10, bottom: 0 },
    };
    expect(update(good).ok).toBe(true);
    expect(update({ words: null, crop: null, textColor: null, previewX: null }).ok).toBe(true);
  });
  it('sees an end that comes before the start the clip already has', () => {
    expect(timesProblem({ ...text({ start: 1, end: 3 }), end: 0 })).toContain('must be after');
    expect(timesProblem(text({ start: 1, end: 3 }))).toBeNull();
  });
  it('passes on only the style that was given', () => {
    expect(pickTextStyle({ text: 'x', start: 0, italic: false, fontSize: 90, textColor: undefined })).toEqual({ italic: false, fontSize: 90 });
  });
});
