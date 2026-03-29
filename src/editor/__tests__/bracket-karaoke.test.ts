import { describe, expect, it } from 'vitest';
import { parseBracketKaraokeText, stripBracketKaraokeMarkup } from '../bracket-karaoke';

describe('parseBracketKaraokeText', () => {
  it('parses leading bracket word', () => {
    const r = parseBracketKaraokeText('[A] script to caption videos with style.');
    expect(r).not.toBeNull();
    expect(r!.words[0]).toBe('A');
    expect(r!.words[1]).toBe('script');
    expect(r!.highlightStart).toBe(0);
    expect(r!.highlightEnd).toBe(1);
  });

  it('parses middle bracket word', () => {
    const r = parseBracketKaraokeText('A [script] to caption videos with style.');
    expect(r!.highlightStart).toBe(1);
    expect(r!.highlightEnd).toBe(2);
    expect(r!.words.join(' ')).toBe('A script to caption videos with style.');
  });

  it('parses multi-word bracket span', () => {
    const r = parseBracketKaraokeText('A [script to] caption videos with style.');
    expect(r!.highlightStart).toBe(1);
    expect(r!.highlightEnd).toBe(3);
  });

  it('returns null when no brackets', () => {
    expect(parseBracketKaraokeText('A script to caption videos with style.')).toBeNull();
  });
});

describe('stripBracketKaraokeMarkup', () => {
  it('removes first bracket segment and joins words', () => {
    expect(stripBracketKaraokeMarkup('[A] script to caption videos with style.')).toBe(
      'A script to caption videos with style.'
    );
  });

  it('leaves plain text unchanged', () => {
    expect(stripBracketKaraokeMarkup('Hello world')).toBe('Hello world');
  });
});
