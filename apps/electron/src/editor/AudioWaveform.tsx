import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { getClipPeaks, loadClipPeaks } from './waveform-store';

const TARGET_BAR_WIDTH_PX = 2;
const BAR_GAP_PX = 1;
/** Avoid pathological paint cost when zoomed in on long clips (still plenty of detail). */
const MAX_WAVEFORM_DISPLAY_BARS = 12000;
/** Max safe canvas width — WebKit silently fails above ~16384px. */
const MAX_CANVAS_WIDTH_PX = 8192;
/** Bars are drawn in blocks of this many, so scrolling only repaints once in a while. */
const PAINT_BLOCK_BARS = 128;

/**
 * Resamples peak data to `targetBars` columns and returns columns [from, to). When zoomed in there
 * can be many more columns than peaks; those are interpolated, because repeating peaks looks blocky.
 */
export function resampleWaveform(
  data: ArrayLike<number>,
  targetBars: number,
  from = 0,
  to = targetBars
): number[] {
  if (data.length === 0 || targetBars <= 0) return [];
  const result: number[] = [];
  if (data.length <= targetBars) {
    const maxIdx = data.length - 1;
    for (let i = from; i < to; i++) {
      const pos = targetBars === 1 ? maxIdx / 2 : (i / (targetBars - 1)) * maxIdx;
      const lo = Math.floor(pos);
      const hi = Math.min(lo + 1, maxIdx);
      const t = pos - lo;
      result.push((data[lo] ?? 0) * (1 - t) + (data[hi] ?? 0) * t);
    }
    return result;
  }

  const samplesPerBar = data.length / targetBars;
  for (let i = from; i < to; i++) {
    const start = Math.floor(i * samplesPerBar);
    const end = Math.min(Math.floor((i + 1) * samplesPerBar), data.length);
    let sumSq = 0;
    for (let j = start; j < end; j++) {
      const v = data[j] ?? 0;
      sumSq += v * v;
    }
    result.push(end > start ? Math.sqrt(sumSq / (end - start)) : 0);
  }
  return result;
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

export function AudioWaveform({
  src,
  filePath,
  trimStartSec,
  trimEndSecExclusive,
  className,
  scrollRootElement,
  layoutWidthPx,
}: AudioWaveformProps) {
  const [loadCount, loaded] = useReducer((n: number) => n + 1, 0);
  // Peaks belong to the file, so a clip that was just split or trimmed has its waveform at once.
  const heights = useMemo(
    () => getClipPeaks({ src, filePath }, trimStartSec, trimEndSecExclusive),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadCount: the store has new data
    [src, filePath, trimStartSec, trimEndSecExclusive, loadCount]
  );
  const missing = heights === null;
  const [error, setError] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !missing) return;
    const obs = new IntersectionObserver(
      ([entry]) => setIsVisible(entry?.isIntersecting ?? false),
      { root: scrollRootElement ?? null, rootMargin: '80px', threshold: 0 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [scrollRootElement, missing]);

  useEffect(() => {
    if (!isVisible || !missing) return;
    let cancelled = false;
    setError(false);
    loadClipPeaks({ src, filePath }, trimStartSec, trimEndSecExclusive).then(
      () => {
        if (!cancelled) loaded();
      },
      () => {
        if (!cancelled) setError(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [isVisible, missing, src, filePath, trimStartSec, trimEndSecExclusive]);

  useLayoutEffect(() => {
    if (!heights) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    let painted = '';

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
      if (scrollRootElement && totalBars > PAINT_BLOCK_BARS) {
        const containerRect = container.getBoundingClientRect();
        const scrollRect = scrollRootElement.getBoundingClientRect();
        const from = (scrollRect.left - containerRect.left) / slotW;
        const to = from + scrollRootElement.clientWidth / slotW;
        barStart = Math.max(0, Math.floor((from - 2) / PAINT_BLOCK_BARS) * PAINT_BLOCK_BARS);
        barEnd = Math.min(totalBars, Math.ceil((to + 2) / PAINT_BLOCK_BARS) * PAINT_BLOCK_BARS);
        if (barEnd <= barStart) return; // Off screen: nothing to draw until it scrolls into view.
      }

      // Setting a canvas size clears it and forces layout, so skip repaints that change nothing.
      const what = [barStart, barEnd, totalW, hCss, dpr].join();
      if (what === painted) return;
      painted = what;

      // Canvas covers exactly the bars we'll draw — never exceeds MAX_CANVAS_WIDTH_PX
      const canvasW = Math.min(MAX_CANVAS_WIDTH_PX, Math.ceil((barEnd - barStart) * slotW));
      canvas.width = Math.floor(canvasW * dpr);
      canvas.height = Math.floor(hCss * dpr);
      canvas.style.width = `${canvasW}px`;
      canvas.style.height = `${hCss}px`;
      canvas.style.position = 'absolute';
      canvas.style.left = `${barStart * slotW}px`; // position within container
      canvas.style.top = '0';

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr, dpr);

      const mid = hCss / 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(canvasW, mid);
      ctx.stroke();

      const bars = resampleWaveform(heights, totalBars, barStart, barEnd);
      const maxHalf = Math.max(2, mid - 3);
      const minHalf = 1;
      const lw = Math.max(0.8, Math.min(TARGET_BAR_WIDTH_PX, slotW * 0.8));
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      bars.forEach((bar, i) => {
        const half = minHalf + Math.max(0, Math.min(1, bar)) * (maxHalf - minHalf);
        ctx.fillRect((i + 0.5) * slotW - lw / 2, mid - half, lw, half * 2);
      });
    };

    const ro = new ResizeObserver(paint);
    ro.observe(container);
    scrollRootElement?.addEventListener('scroll', paint, { passive: true });
    paint();
    const raf = requestAnimationFrame(paint);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scrollRootElement?.removeEventListener('scroll', paint);
    };
  }, [heights, layoutWidthPx, scrollRootElement]);

  if (error) return null;

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ overflow: 'hidden' }}
      aria-hidden
      title={heights ? 'Audio level (peaks)' : undefined}
    >
      {heights ? (
        <canvas ref={canvasRef} className="editor-timeline-audio-waveform-canvas" />
      ) : (
        <svg
          className="editor-timeline-audio-waveform-svg editor-timeline-audio-waveform-svg--loading"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <rect x="0" y="42" width="100" height="16" rx="2" fill="rgba(255,255,255,0.08)" />
        </svg>
      )}
    </div>
  );
}
