import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { Timeline } from '../Timeline';
import type { EditSpec } from '../types';
import { normalizeSpec, DEFAULT_VIDEO_TRACK_ID } from '../spec-utils';

function createSpec(clipCount: number): EditSpec {
  const clips = Array.from({ length: clipCount }, (_, i) => ({
    id: `clip-${i}`,
    videoPath: `/path/to/video-${i}.mp4`,
    start: i * 10,
    end: (i + 1) * 10,
    trackId: DEFAULT_VIDEO_TRACK_ID,
    timelineStart: i * 10,
  }));
  return normalizeSpec({ clips, captions: [], overlays: [] });
}

describe('Performance Benchmarks', () => {
  beforeAll(() => {
    global.IntersectionObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Initial render', () => {
    it('measures Timeline mount time with 5 clips', () => {
      const spec = createSpec(5);
      const totalDuration = 50;
      const onChange = vi.fn();

      performance.mark('timeline-render-start');
      render(
        <Timeline
          spec={spec}
          onChange={onChange}
          totalDuration={totalDuration}
          currentTime={0}
        />
      );
      performance.mark('timeline-render-end');
      performance.measure(
        'timeline-initial-render',
        'timeline-render-start',
        'timeline-render-end'
      );

      const measure = performance.getEntriesByName('timeline-initial-render')[0];
      expect(measure.duration).toBeLessThan(100);
      performance.clearMarks();
      performance.clearMeasures();
    });

    it('measures Timeline mount time with 20 clips', () => {
      const spec = createSpec(20);
      const totalDuration = 200;
      const onChange = vi.fn();

      performance.mark('timeline-render-start');
      render(
        <Timeline
          spec={spec}
          onChange={onChange}
          totalDuration={totalDuration}
          currentTime={0}
        />
      );
      performance.mark('timeline-render-end');
      performance.measure(
        'timeline-initial-render-20',
        'timeline-render-start',
        'timeline-render-end'
      );

      const measure = performance.getEntriesByName(
        'timeline-initial-render-20'
      )[0];
      expect(measure.duration).toBeLessThan(200);
      performance.clearMarks();
      performance.clearMeasures();
    });

    it('keeps ruler tick count bounded for multi-hour totalDuration (viewport-based ticks)', () => {
      const spec = createSpec(3);
      const totalDuration = 6 * 3600;
      const onChange = vi.fn();
      const { container } = render(
        <Timeline
          spec={spec}
          onChange={onChange}
          totalDuration={totalDuration}
          currentTime={0}
          pixelsPerSecond={80}
        />
      );
      const marks = container.querySelectorAll('.editor-timeline-mark');
      expect(marks.length).toBeGreaterThan(0);
      expect(marks.length).toBeLessThan(450);
    });
  });

  describe('Re-render count', () => {
    it('Timeline renders clips correctly', () => {
      const spec = createSpec(3);
      const totalDuration = 30;
      const onChange = vi.fn();

      const { rerender } = render(
        <Timeline
          spec={spec}
          onChange={onChange}
          totalDuration={totalDuration}
          currentTime={0}
        />
      );

      expect(screen.getByText('0:00')).toBeInTheDocument();

      rerender(
        <Timeline
          spec={spec}
          onChange={onChange}
          totalDuration={totalDuration}
          currentTime={5}
        />
      );

      expect(screen.getByText('0:00')).toBeInTheDocument();
    });
  });
});
