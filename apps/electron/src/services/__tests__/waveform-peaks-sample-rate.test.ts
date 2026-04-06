/**
 * Verifies that waveform peak extraction uses a lower sample rate for long clips,
 * preventing excessive memory usage and CPU time when processing hour-long footage.
 */
import { describe, it, expect } from 'vitest';

/**
 * Mirror of the sample-rate calculation in waveform-peaks.ts.
 * If this formula changes, update both places.
 */
function computeSampleRate(barCount: number, durationSec: number): number {
  const barsPerSec = barCount / durationSec;
  return Math.min(44100, Math.max(200, Math.ceil(barsPerSec * 8)));
}

/** Mirror of AudioWaveform.tsx extractionBarCount cap logic. */
const MAX_WAVEFORM_DISPLAY_BARS = 12000;
const WAVEFORM_SAMPLES_PER_SECOND = 30;
function computeExtractionBarCount(durationSec: number): number {
  return Math.min(
    MAX_WAVEFORM_DISPLAY_BARS,
    Math.max(96, Math.ceil(durationSec * WAVEFORM_SAMPLES_PER_SECOND))
  );
}

function estimateBufferMB(barCount: number, durationSec: number): number {
  const sr = computeSampleRate(barCount, durationSec);
  return (durationSec * sr * 4) / (1024 * 1024);
}

describe('waveform peak sample-rate optimisation', () => {
  it('uses at least 200 Hz for short clips (accuracy floor)', () => {
    const barCount = computeExtractionBarCount(10);
    const sr = computeSampleRate(barCount, 10);
    // At 30 bars/sec × 8× oversampling = 240 Hz; well above the 200 Hz floor
    expect(sr).toBeGreaterThanOrEqual(200);
    expect(sr).toBeLessThanOrEqual(44100);
  });

  it('reduces sample rate once bar count hits the cap (long clips)', () => {
    // Under 12k-bar cap: bars/sec is constant (WAVEFORM_SAMPLES_PER_SECOND = 30), so sample rate is the same
    const sr30 = computeSampleRate(computeExtractionBarCount(30), 30);
    const sr300 = computeSampleRate(computeExtractionBarCount(300), 300);
    expect(sr30).toBe(sr300); // both uncapped, same bars/sec

    // Once the cap kicks in (3600s → 12k bars instead of 108k), bars/sec drops and so does sample rate
    const sr3600 = computeSampleRate(computeExtractionBarCount(3600), 3600);
    expect(sr3600).toBeLessThan(sr300);
  });

  it('never goes below 200 Hz (minimum accuracy floor)', () => {
    const sr = computeSampleRate(computeExtractionBarCount(3600), 3600);
    expect(sr).toBeGreaterThanOrEqual(200);
  });

  it('never exceeds 44100 Hz', () => {
    const sr = computeSampleRate(computeExtractionBarCount(1), 1);
    expect(sr).toBeLessThanOrEqual(44100);
  });

  it('caps extractionBarCount at MAX_WAVEFORM_DISPLAY_BARS for hour-long clips', () => {
    const bars = computeExtractionBarCount(3600);
    expect(bars).toBe(MAX_WAVEFORM_DISPLAY_BARS);
    // Without the cap it would be 3600 * 30 = 108 000
    expect(bars).toBeLessThan(108_000);
  });

  it('FFmpeg buffer is under 5 MB for a 1-hour clip (was ~635 MB before fix)', () => {
    const barCount = computeExtractionBarCount(3600);
    const mb = estimateBufferMB(barCount, 3600);
    expect(mb).toBeLessThan(5);
    // Sanity-check the old behaviour would have been huge
    const oldMb = (3600 * 44100 * 4) / (1024 * 1024);
    expect(oldMb).toBeGreaterThan(500);
  });

  it('FFmpeg buffer is under 0.5 MB for a 10-minute clip (was ~101 MB before fix)', () => {
    const durationSec = 600;
    const barCount = computeExtractionBarCount(durationSec);
    const mb = estimateBufferMB(barCount, durationSec);
    expect(mb).toBeLessThan(0.5);
  });
});
