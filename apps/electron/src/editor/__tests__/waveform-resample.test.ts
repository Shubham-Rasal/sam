import { describe, expect, it } from 'vitest';
import { resampleWaveform } from '../AudioWaveform';

describe('resampleWaveform', () => {
  it('upsamples with interpolation instead of repeating one bucket (zoom-in case)', () => {
    const data = [0, 0.5, 1, 0.25];
    const out = resampleWaveform(data, 12);
    expect(out.length).toBe(12);
    const first = out.slice(0, 4);
    const second = out.slice(4, 8);
    expect(Math.max(...first)).not.toBe(Math.min(...second));
    expect(out[0]).toBeCloseTo(0, 5);
    expect(out[out.length - 1]).toBeCloseTo(0.25, 5);
  });

  it('downsamples without throwing', () => {
    const data = Array.from({ length: 200 }, (_, i) => (i % 10) / 10);
    const out = resampleWaveform(data, 20);
    expect(out.length).toBe(20);
  });
});
