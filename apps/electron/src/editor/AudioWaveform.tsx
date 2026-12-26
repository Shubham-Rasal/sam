import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

const waveformCache = new Map<string, number[]>();
const CACHE_VERSION = 10;
const MAX_CONCURRENT_DECODES = 2;
const WAVEFORM_SAMPLES_PER_SECOND = 30;
const TARGET_BAR_WIDTH_PX = 2;
const BAR_GAP_PX = 1;
/** Avoid pathological paint cost when zoomed in on long clips (still plenty of detail). */
const MAX_WAVEFORM_DISPLAY_BARS = 12000;

/** Renderer must not load entire media files into RAM for peak extraction. */
const MAX_RENDERER_AUDIO_BYTES = 45 * 1024 * 1024;
const MAX_WAVEFORM_CACHE_ENTRIES = 120;
const MAX_WAVEFORM_CACHE_BYTES = 100 * 1024 * 1024;

function estimateWaveformCacheBytes(): number {
  let n = 0;
  for (const v of waveformCache.values()) {
    n += v.length * 8;
  }
  return n;
}

function evictWaveformCacheIfNeeded() {
  while (
    waveformCache.size > 0 &&
    (waveformCache.size > MAX_WAVEFORM_CACHE_ENTRIES ||
      estimateWaveformCacheBytes() > MAX_WAVEFORM_CACHE_BYTES)
  ) {
    const first = waveformCache.keys().next().value;
    if (first === undefined) break;
    waveformCache.delete(first);
  }
}

function cacheWaveformGet(key: string): number[] | undefined {
  const v = waveformCache.get(key);
  if (v === undefined) return undefined;
  waveformCache.delete(key);
  waveformCache.set(key, v);
  return v;
}

function cacheWaveformSet(key: string, val: number[]) {
  if (waveformCache.has(key)) waveformCache.delete(key);
  waveformCache.set(key, val);
  evictWaveformCacheIfNeeded();
}

function normalizePeaks(input: number[], barCount: number): number[] {
  const cleaned = Array.from({ length: barCount }, (_, i) => {
    const v = input[i];
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, v);
  });
  const sorted = [...cleaned].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const p99 = sorted[Math.floor(sorted.length * 0.99)] ?? 0;
  // Prefer a high-percentile scale, but avoid near-zero denominators that flatten to full bars.
  const scale = Math.max(Math.max(p95, p99 * 0.75), 0.02);
  return cleaned.map((v) => Math.min(1, v / scale));
}

function sanitizeNormalizedPeaks(input: number[], count: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const v = input[i];
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  });
}

/**
 * Resamples peak data to `targetBars` columns. When zoomed in, `targetBars` can be much larger than
 * `data.length`; the naive index step `data.length / targetBars` is below 1, so `floor(i * step)`
 * repeats the same source index for many bars (blocky / “duplicated” waveform). Upsampling uses
 * linear interpolation across the full peak array instead.
 */
export function resampleWaveform(data: number[], targetBars: number): number[] {
  if (data.length === 0 || targetBars <= 0) return [];
  if (data.length <= targetBars) {
    if (data.length === 1) {
      const v = data[0] ?? 0;
      return Array.from({ length: targetBars }, () => v);
    }
    const maxIdx = data.length - 1;
    const result: number[] = [];
    for (let i = 0; i < targetBars; i++) {
      const pos =
        targetBars === 1 ? maxIdx / 2 : (i / (targetBars - 1)) * maxIdx;
      const lo = Math.floor(pos);
      const hi = Math.min(lo + 1, maxIdx);
      const t = pos - lo;
      const v = (data[lo] ?? 0) * (1 - t) + (data[hi] ?? 0) * t;
      result.push(v);
    }
    return result;
  }

  const result: number[] = [];
  const samplesPerBar = data.length / targetBars;
  for (let i = 0; i < targetBars; i++) {
    const start = Math.floor(i * samplesPerBar);
    const end = Math.min(Math.floor((i + 1) * samplesPerBar), data.length);
    let sumSq = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      const v = data[j] ?? 0;
      sumSq += v * v;
      count += 1;
    }
    result.push(count > 0 ? Math.sqrt(sumSq / count) : 0);
  }
  return result;
}

/** Drop cached peaks (e.g. when switching workspace) so old projects do not retain RAM. */
export function clearWaveformRendererCache(): void {
  waveformCache.clear();
}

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
  barCount: number,
  absoluteFilePath?: string | null
): Promise<number[]> {
  const cacheKey = `v${CACHE_VERSION}:${absoluteFilePath ?? url}:${trimStartSec.toFixed(5)}:${trimEndSecExclusive.toFixed(5)}:${timelineDurationSec.toFixed(5)}:${barCount}`;
  const cached = cacheWaveformGet(cacheKey);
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
    if (absoluteFilePath && typeof window !== 'undefined') {
      const api = (
        window as unknown as {
          electronAPI?: {
            getWaveformPeaks?: (p: {
              filePath: string;
              trimStartSec: number;
              trimEndSecExclusive: number;
              timelineDurationSec: number;
              barCount: number;
            }) => Promise<number[]>;
          };
        }
      ).electronAPI;
      if (api?.getWaveformPeaks) {
        try {
          const peaks = await api.getWaveformPeaks({
            filePath: absoluteFilePath,
            trimStartSec,
            trimEndSecExclusive,
            timelineDurationSec,
            barCount,
          });
          const cleaned = sanitizeNormalizedPeaks(peaks, barCount);
          cacheWaveformSet(cacheKey, cleaned);
          return cleaned;
        } catch {
          const flat = Array(barCount).fill(0);
          cacheWaveformSet(cacheKey, flat);
          return flat;
        }
      }
      const flat = Array(barCount).fill(0);
      cacheWaveformSet(cacheKey, flat);
      return flat;
    }

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch: ${res.status}`);
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_RENDERER_AUDIO_BYTES) {
      const flat = Array(barCount).fill(0);
      cacheWaveformSet(cacheKey, flat);
      return flat;
    }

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
      cacheWaveformSet(cacheKey, flat);
      return flat;
    }

    const bars: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const u0 = (i / barCount) * D_timeline;
      const u1 = ((i + 1) / barCount) * D_timeline;
      const s0 = trimStartSec + (u0 / D_timeline) * D_source;
      const s1 = trimStartSec + (u1 / D_timeline) * D_source;
      const barStart = Math.floor(s0 * sampleRate);
      let barEnd = Math.min(Math.floor(s1 * sampleRate), channel.length);
      if (barEnd <= barStart && barStart < channel.length) {
        barEnd = Math.min(barStart + 1, channel.length);
      }
      let sumSq = 0;
      let count = 0;
      for (let j = barStart; j < barEnd; j++) {
        const v = Math.abs(channel[j] ?? 0);
        sumSq += v * v;
        count += 1;
      }
      bars.push(count > 0 ? Math.sqrt(sumSq / count) : 0);
    }

    const sorted = [...bars].sort((a, b) => a - b);
    const p95Idx = Math.floor(sorted.length * 0.95);
    const p95 = Math.max(sorted[p95Idx] ?? sorted[0] ?? 0.001, 0.001);
    const normalized = normalizePeaks(bars.map((b) => Math.min(1, b / p95)), barCount);
    cacheWaveformSet(cacheKey, normalized);
    return normalized;
  } finally {
    activeDecodes = Math.max(0, activeDecodes - 1);
    runNextInQueue();
  }
}

export interface AudioWaveformProps {
  src: string;
  /** Absolute path for main-process FFmpeg peaks (Electron); optional. */
  filePath?: string;
  trimStartSec: number;
  /** Exclusive end in source file (seconds), same as Remotion Audio trim. */
  trimEndSecExclusive: number;
  className?: string;
  /** Horizontal timeline scrollport — IntersectionObserver root (pass element, not ref). */
  scrollRootElement?: HTMLElement | null;
  /**
   * Timeline clip width in CSS px (same as the parent clip’s width). When zoom changes, this
   * updates every frame while ResizeObserver often does not fire for absolutely positioned
   * waveform layers inside the clip, leaving the canvas at the old size.
   */
  layoutWidthPx?: number;
}

/** Max safe canvas width — WebKit silently fails above ~16384px. */
const MAX_CANVAS_WIDTH_PX = 8192;
/** While a clip is being trimmed, draw from the peaks we have and only then ask for new ones. */
const REFETCH_DELAY_MS = 350;

interface LoadedPeaks {
  from: number;
  to: number;
  peaks: number[];
}

/** Peaks for [from, to) out of a wider or narrower loaded range; missing parts are silent. */
export function slicePeaks(loaded: LoadedPeaks, from: number, to: number): number[] {
  if (loaded.from === from && loaded.to === to) return loaded.peaks;
  const rate = loaded.peaks.length / Math.max(1e-6, loaded.to - loaded.from);
  const count = Math.max(1, Math.round((to - from) * rate));
  const offset = Math.round((from - loaded.from) * rate);
  return Array.from({ length: count }, (_, i) => loaded.peaks[offset + i] ?? 0);
}

export function AudioWaveform({
  src,
  filePath,
  trimStartSec,
  trimEndSecExclusive,
  className,
  scrollRootElement,
  layoutWidthPx,
}: AudioWaveformProps) {
  const [loaded, setLoaded] = useState<LoadedPeaks | null>(null);
  const loadedRef = useRef<LoadedPeaks | null>(null);
  loadedRef.current = loaded;
  const heights = useMemo(
    () => (loaded ? slicePeaks(loaded, trimStartSec, trimEndSecExclusive) : null),
    [loaded, trimStartSec, trimEndSecExclusive]
  );
  const [error, setError] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => setIsVisible(entry?.isIntersecting ?? false),
      { root: scrollRootElement ?? null, rootMargin: '80px', threshold: 0 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRootElement]);

  useEffect(() => {
    if (!isVisible) return;
    let cancelled = false;
    setError(false);

    const sourceDurationSec = Math.max(0.001, trimEndSecExclusive - trimStartSec);
    const extractionBarCount = Math.min(
      MAX_WAVEFORM_DISPLAY_BARS,
      Math.max(96, Math.ceil(sourceDurationSec * WAVEFORM_SAMPLES_PER_SECOND))
    );

    const load = () =>
      decodeWaveform(
        src,
        trimStartSec,
        trimEndSecExclusive,
        sourceDurationSec,
        extractionBarCount,
        filePath ?? null
      )
        .then((peaks) => {
          if (!cancelled) setLoaded({ from: trimStartSec, to: trimEndSecExclusive, peaks });
        })
        .catch(() => {
          if (!cancelled) setError(true);
        });
    const timer = setTimeout(() => void load(), loadedRef.current ? REFETCH_DELAY_MS : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isVisible, src, filePath, trimStartSec, trimEndSecExclusive]);

  useEffect(() => setLoaded(null), [src, filePath]);

  useLayoutEffect(() => {
    if (!heights?.length) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const paint = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      // Full content width of the waveform container (clip width minus 4px inset each side)
      const totalW = Math.max(1, container.clientWidth);
      const hCss = Math.max(1, container.clientHeight || 44);

      // Total bars if we were rendering the full clip
      const totalBars = Math.min(
        MAX_WAVEFORM_DISPLAY_BARS,
        Math.max(1, Math.floor(totalW / (TARGET_BAR_WIDTH_PX + BAR_GAP_PX)))
      );
      const slotW = totalW / totalBars; // px per bar — consistent across all zoom levels

      // Determine which bars are in the visible scroll window
      let barStart = 0;
      let barEnd = totalBars;
      if (scrollRootElement) {
        const containerRect = container.getBoundingClientRect();
        const scrollRect = scrollRootElement.getBoundingClientRect();
        // Pixels of the container scrolled off to the left
        const scrolledOffLeft = Math.max(0, scrollRect.left - containerRect.left);
        // Pixels visible (clamped to container width)
        const visibleWidth = Math.min(scrollRootElement.clientWidth, totalW - scrolledOffLeft);
        barStart = Math.max(0, Math.floor(scrolledOffLeft / slotW) - 2); // 2-bar overdraw
        barEnd = Math.min(totalBars, Math.ceil((scrolledOffLeft + visibleWidth) / slotW) + 2);
      }

      const visibleBars = Math.max(1, barEnd - barStart);
      // Canvas covers exactly the bars we'll draw — never exceeds MAX_CANVAS_WIDTH_PX
      const canvasW = Math.min(MAX_CANVAS_WIDTH_PX, Math.ceil(visibleBars * slotW));
      const canvasLeft = barStart * slotW; // position within container

      canvas.width = Math.floor(canvasW * dpr);
      canvas.height = Math.floor(hCss * dpr);
      canvas.style.width = `${canvasW}px`;
      canvas.style.height = `${hCss}px`;
      canvas.style.position = 'absolute';
      canvas.style.left = `${canvasLeft}px`;
      canvas.style.top = '0';

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, canvasW, hCss);

      const mid = hCss / 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(canvasW, mid);
      ctx.stroke();

      // Resample full waveform to totalBars, then slice the visible range
      const allPeaks = resampleWaveform(heights, totalBars);
      const maxHalf = Math.max(2, mid - 3);
      const minHalf = 1;
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      for (let i = barStart; i < barEnd; i++) {
        const amp = Math.max(0, Math.min(1, allPeaks[i] ?? 0));
        const half = minHalf + amp * (maxHalf - minHalf);
        // Canvas-local x: bar i starts at (i - barStart) * slotW within the canvas
        const cx = (i - barStart + 0.5) * slotW;
        const lw = Math.max(0.8, Math.min(TARGET_BAR_WIDTH_PX, slotW * 0.8));
        ctx.fillRect(cx - lw / 2, mid - half, lw, half * 2);
      }
    };

    const ro = new ResizeObserver(() => paint());
    ro.observe(container);
    const onScroll = () => paint();
    scrollRootElement?.addEventListener('scroll', onScroll, { passive: true });
    paint();
    const raf = requestAnimationFrame(() => paint());
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scrollRootElement?.removeEventListener('scroll', onScroll);
    };
  }, [heights, layoutWidthPx, scrollRootElement]);

  if (error) return null;
  if (heights && heights.length === 0) return null;

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ overflow: 'hidden' }}
      aria-hidden
      title={heights && heights.length ? 'Audio level (peaks)' : undefined}
    >
      {!heights && (
        <svg
          className="editor-timeline-audio-waveform-svg editor-timeline-audio-waveform-svg--loading"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <rect x="0" y="42" width="100" height="16" rx="2" fill="rgba(255,255,255,0.08)" />
        </svg>
      )}
      {heights && heights.length > 0 && (
        <canvas ref={canvasRef} className="editor-timeline-audio-waveform-canvas" />
      )}
    </div>
  );
}

