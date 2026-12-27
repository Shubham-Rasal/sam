import { describe, expect, it } from 'vitest';
import { pickSilenceLevel } from '../silence-detection';

const mix = (voice: number, room: number, pauses = 0.3) =>
  Array.from({ length: 200 }, (_, i) => (i < 200 * pauses ? room : voice) + (i % 3) - 1);

describe('pickSilenceLevel', () => {
  it.each([
    ['a clean studio', -8, -90],
    ['a normal room', -8, -45],
    ['a noisy room', -10, -33],
    ['a quiet recording', -30, -60],
  ])('lands between the pauses and the voice in %s', (_name, voice, room) => {
    const level = pickSilenceLevel(mix(voice, room));
    expect(level).toBeGreaterThan(room + 2);
    expect(level).toBeLessThan(voice - 8);
  });

  it('stays well under the voice when nobody pauses', () => {
    expect(pickSilenceLevel(mix(-12, -14, 0.05))).toBeLessThanOrEqual(-23);
  });
});
