/**
 * Unit tests for the local transcription service.
 *
 * Tests focus on pure logic (output parsing, model path resolution) that can
 * run in Vitest without Electron or the native addon. The addon itself and
 * `app.getPath` are mocked at the module level.
 */

import { describe, it, expect, vi } from 'vitest';

// Mock electron before any service import resolves it.
vi.mock('electron', () => ({
  app: {
    getPath: (name: string) =>
      name === 'userData' ? '/tmp/test-userdata' : '/tmp',
  },
}));

// Mock the addon so `getAddon()` never loads a native .node file.
vi.mock('@kutalia/whisper-node-addon', () => ({
  transcribe: vi.fn(),
}));

import {
  parseRawTranscription,
  getModelPath,
  DEFAULT_MODEL_NAME,
} from '../local-transcription-service';

// ---------------------------------------------------------------------------
// Model path helpers
// ---------------------------------------------------------------------------

describe('getModelPath', () => {
  it('returns a path containing models/whisper', () => {
    const p = getModelPath(DEFAULT_MODEL_NAME);
    expect(p).toContain('models');
    expect(p).toContain('whisper');
    expect(p).toMatch(/\.bin$/);
  });

  it('defaults to ggml-base.en.bin', () => {
    expect(getModelPath()).toContain('ggml-base.en');
  });
});

// ---------------------------------------------------------------------------
// parseRawTranscription — 3-element [start, end, text] (actual addon format)
// ---------------------------------------------------------------------------

describe('parseRawTranscription — 3-element SRT mode (actual addon output)', () => {
  it('parses [startTime, endTime, text] arrays with SRT comma timestamps', () => {
    const segs = parseRawTranscription(
      [
        ['00:00:00,000', '00:00:03,500', '  Hello world.'],
        ['00:00:03,500', '00:00:06,000', '  How are you?'],
      ],
      0
    );
    expect(segs).toHaveLength(2);
    expect(segs[0]).toMatchObject({ text: 'Hello world.', start: 0, end: 3.5 });
    expect(segs[1]).toMatchObject({ text: 'How are you?', start: 3.5, end: 6.0 });
  });

  it('also parses dot-separator timestamps', () => {
    const segs = parseRawTranscription(
      [['00:00:00.000', '00:00:05.000', '  Test.']],
      0
    );
    expect(segs[0].start).toBeCloseTo(0);
    expect(segs[0].end).toBeCloseTo(5);
  });

  it('offsets all timestamps by segmentStartSec', () => {
    const segs = parseRawTranscription(
      [['00:00:00,000', '00:00:05,000', '  Test.']],
      60
    );
    expect(segs[0].start).toBeCloseTo(60);
    expect(segs[0].end).toBeCloseTo(65);
  });

  it('handles hour-level timestamps correctly', () => {
    const segs = parseRawTranscription(
      [['01:02:03,000', '01:02:05,000', '  Long file.']],
      0
    );
    // 1h 2m 3s = 3723s
    expect(segs[0].start).toBeCloseTo(3723);
    expect(segs[0].end).toBeCloseTo(3725);
  });

  it('filters out blank segments', () => {
    const segs = parseRawTranscription(
      [
        ['00:00:00,000', '00:00:01,000', '   '],
        ['00:00:01,000', '00:00:03,000', '  Valid.'],
      ],
      0
    );
    expect(segs).toHaveLength(1);
    expect(segs[0].text).toBe('Valid.');
  });
});

// ---------------------------------------------------------------------------
// parseRawTranscription — legacy 2-element [timestampRange, text] format
// ---------------------------------------------------------------------------

describe('parseRawTranscription — 2-element legacy format', () => {
  it('parses [timestampRange, text] with arrow notation', () => {
    const segs = parseRawTranscription(
      [
        ['[00:00:00.000 --> 00:00:03.500]', '  Hello world.'],
        ['[00:00:03.500 --> 00:00:06.000]', '  How are you?'],
      ],
      0
    );
    expect(segs).toHaveLength(2);
    expect(segs[0]).toMatchObject({ text: 'Hello world.', start: 0, end: 3.5 });
    expect(segs[1]).toMatchObject({ text: 'How are you?', start: 3.5, end: 6.0 });
  });
});

// ---------------------------------------------------------------------------
// parseRawTranscription — no timestamps (string[])
// ---------------------------------------------------------------------------

describe('parseRawTranscription — string[] mode', () => {
  it('joins text chunks into a single segment at segmentStartSec', () => {
    const segs = parseRawTranscription(
      ['  First sentence.', '  Second sentence.'],
      120
    );
    expect(segs).toHaveLength(1);
    expect(segs[0].start).toBe(120);
    expect(segs[0].end).toBe(120);
    expect(segs[0].text).toBe('First sentence. Second sentence.');
  });

  it('filters blank strings', () => {
    const segs = parseRawTranscription(['   ', '  Hello.'], 0);
    expect(segs).toHaveLength(1);
    expect(segs[0].text).toBe('Hello.');
  });
});

// ---------------------------------------------------------------------------
// parseRawTranscription — edge cases
// ---------------------------------------------------------------------------

describe('parseRawTranscription — edge cases', () => {
  it('returns empty array for empty input', () => {
    expect(parseRawTranscription([], 0)).toHaveLength(0);
  });

  it('returns empty array when all segments are blank', () => {
    const segs = parseRawTranscription(
      [
        ['[00:00:00.000 --> 00:00:01.000]', ''],
        ['[00:00:01.000 --> 00:00:02.000]', '   '],
      ],
      0
    );
    expect(segs).toHaveLength(0);
  });
});
