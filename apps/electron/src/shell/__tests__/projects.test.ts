import { describe, expect, it } from 'vitest';
import { describeAge, nameFor } from '../projects';

describe('a name for a new video', () => {
  it('uses the request, then the first file', () => {
    expect(nameFor({ message: ' cut out the silences. ', files: ['/x/IMG_1.mov'] })).toBe('Cut out the silences');
    expect(nameFor({ message: '', files: ['/x/my_first-talk.mov'] })).toBe('My first talk');
    expect(nameFor({ message: '', files: [] })).toBe('New video');
  });
  it('stops at a whole word and never hides the folder', () => {
    expect(nameFor({ message: 'make a thirty second vertical cut of the best part of this talk', files: [] })).toBe(
      'Make a thirty second vertical cut of the best'
    );
    expect(nameFor({ message: '...hidden', files: [] })).toBe('Hidden');
  });
});

describe('when a video was last opened', () => {
  const now = Date.parse('2026-01-31T12:00:00Z');
  it('reads database times as UTC', () => {
    expect(describeAge('2026-01-31 11:59:40', now)).toBe('Just now');
    expect(describeAge('2026-01-31 11:15:00', now)).toBe('45 min ago');
    expect(describeAge('2026-01-31 09:00:00', now)).toBe('3 h ago');
    expect(describeAge('nonsense', now)).toBe('');
  });
});
