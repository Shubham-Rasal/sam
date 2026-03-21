import React, { useEffect, useId, useState } from 'react';

const waveformCache = new Map<string, number[]>();
const CACHE_VERSION = 5;
const MAX_CONCURRENT_DECODES = 2;

let activeDecodes = 0;
const decodeQueue: Array<() => void> = [];

function runNextInQueue() {
  while (activeDecodes < MAX_CONCURRENT_DECODES && decodeQueue.length > 0) {
    const next = decodeQueue.shift();
    next?.();
  }
}

async function decodeWaveform(
  url: string,
  trimStartSec: number,
  trimEndSecExclusive: number,
  /** Clip length on the timeline (seconds) — bars map linearly to this so peaks line up with the playhead. */
  timelineDurationSec: number,
  barCount: number
): Promise<number[]> {
  const cacheKey = `v${CACHE_VERSION}:${url}:${trimStartSec.toFixed(5)}:${trimEndSecExclusive.toFixed(5)}:${timelineDurationSec.toFixed(5)}:${barCount}`;
  const cached = waveformCache.get(cacheKey);
  if (cached) return cached;

  await new Promise<void>((resolve) => {
    if (activeDecodes < MAX_CONCURRENT_DECODES) {
      activeDecodes += 1;
      resolve();
    } else {
      decodeQueue.push(() => {
        activeDecodes += 1;
        resolve();
      });
    }
  });

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch: ${res.status}`);
    const arrayBuffer = await res.arrayBuffer();

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const buffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    await ctx.close();

    const sampleRate = buffer.sampleRate;
    const channel = buffer.getChannelData(0);
    const D_source = Math.max(0, trimEndSecExclusive - trimStartSec);
    const D_timeline = Math.max(timelineDurationSec, 1e-9);

    if (D_source <= 0) {
      const flat = Array(barCount).fill(0);
      waveformCache.set(cacheKey, flat);
      return flat;
    }

    const bars: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const u0 = (i / barCount) * D_timeline;
      const u1 = ((i + 1) / barCount) * D_timeline;
      const s0 = trimStartSec + (u0 / D_timeline) * D_source;
      const s1 = trimStartSec + (u1 / D_timeline) * D_source;
      let barStart = Math.floor(s0 * sampleRate);
      let barEnd = Math.min(Math.floor(s1 * sampleRate), channel.length);
      if (barEnd <= barStart && barStart < channel.length) {
        barEnd = Math.min(barStart + 1, channel.length);
      }
      let max = 0;
      for (let j = barStart; j < barEnd; j++) {
        const v = Math.abs(channel[j] ?? 0);
        if (v > max) max = v;
      }
      bars.push(max);
    }

    const sorted = [...bars].sort((a, b) => a - b);
    const p95Idx = Math.floor(sorted.length * 0.95);
    const p95 = Math.max(sorted[p95Idx] ?? sorted[0] ?? 0.001, 0.001);
    const normalized = bars.map((b) => Math.min(1, b / p95));
    waveformCache.set(cacheKey, normalized);
    return normalized;
  } finally {
    activeDecodes = Math.max(0, activeDecodes - 1);
    runNextInQueue();
  }
}

function buildWaveformPath(heights: number[]): string {
  if (heights.length === 0) return '';
  const n = heights.length;
  const mid = 50;
  const amp = 42;
  const topPts: [number, number][] = [];
  const botPts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : (i / (n - 1)) * 100;
    const h = Math.pow(Math.max(0, heights[i] ?? 0), 0.55);
    topPts.push([x, mid - h * amp]);
    botPts.unshift([x, mid + h * amp]);
  }
  const fmt = (p: [number, number]) => `${p[0]},${p[1]}`;
  return `M ${fmt(topPts[0])} ${topPts
    .slice(1)
    .map((p) => `L ${fmt(p)}`)
    .join(' ')} ${botPts.map((p) => `L ${fmt(p)}`).join(' ')} Z`;
}

export interface AudioWaveformProps {
  src: string;
  trimStartSec: number;
  /** Exclusive end in source file (seconds), same as Remotion Audio trim. */
  trimEndSecExclusive: number;
  /** Same as clip end − start on the timeline (seconds). */
  timelineDurationSec: number;
  barCount: number;
  className?: string;
  scrollRoot?: React.RefObject<HTMLElement | null>;
  /** Timeline zoom (px per second) — used for stroke/detail hints only; barCount should already scale with zoom. */
  pixelsPerSecond?: number;
}

export function AudioWaveform({
  src,
  trimStartSec,
  trimEndSecExclusive,
  timelineDurationSec,
  barCount,
  className,
  scrollRoot,
  pixelsPerSecond = 80,
}: AudioWaveformProps) {
  const [heights, setHeights] = useState<number[] | null>(null);
  const [error, setError] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const gradId = useId().replace(/:/g, '');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => setIsVisible(entry?.isIntersecting ?? false),
      { root: scrollRoot?.current ?? null, rootMargin: '80px', threshold: 0 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    if (!isVisible) return;
    let cancelled = false;
    setError(false);
    setHeights(null);

    decodeWaveform(src, trimStartSec, trimEndSecExclusive, timelineDurationSec, barCount)
      .then((h) => {
        if (!cancelled) setHeights(h);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [isVisible, src, trimStartSec, trimEndSecExclusive, timelineDurationSec, barCount]);

  const strokeW = Math.max(0.35, Math.min(1.4, pixelsPerSecond / 120));

  if (error) return null;

  if (!heights) {
    return (
      <div ref={containerRef} className={className} aria-hidden>
        <svg
          className="editor-timeline-audio-waveform-svg editor-timeline-audio-waveform-svg--loading"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <rect x="0" y="42" width="100" height="16" rx="2" fill="rgba(255,255,255,0.08)" />
        </svg>
      </div>
    );
  }

  const d = buildWaveformPath(heights);

  return (
    <div ref={containerRef} className={className} aria-hidden title="Audio level (peaks)">
      <svg className="editor-timeline-audio-waveform-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id={`${gradId}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(255,255,255,0.55)" />
            <stop offset="45%" stopColor="rgba(255,255,255,0.22)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.08)" />
          </linearGradient>
          <linearGradient id={`${gradId}-stroke`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.35)" />
          </linearGradient>
        </defs>
        <path
          d={d}
          fill={`url(#${gradId}-fill)`}
          stroke={`url(#${gradId}-stroke)`}
          strokeWidth={strokeW}
        />
      </svg>
    </div>
  );
}

/**
 * One bar per ~2px of clip width — scales with timeline zoom because widthPx = duration × pixelsPerSecond.
 */
export function computeTimelineWaveformBarCount(widthPx: number): number {
  if (widthPx < 12) return 8;
  return Math.min(640, Math.max(16, Math.floor((widthPx - 4) / 2)));
}
