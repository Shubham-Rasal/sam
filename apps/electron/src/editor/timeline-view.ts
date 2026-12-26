/** Geometry and labels for the timeline view. Kept free of React so it can be tested directly. */
import { TIMELINE_FPS } from './media-utils';

/** Zoom 1 fits the whole edit; other values multiply that scale. */
export const TIMELINE_ZOOM_MIN = 0.1;
export const TIMELINE_ZOOM_MAX = 200;

const MIN_PPS = 0.02;
const MAX_PPS = 900;
/** Free space kept after the last clip when fitted. */
const FIT_MARGIN_PX = 80;
/** A short clip should not fill the window edge to edge. */
const MAX_FIT_PPS = 160;
/** Ruler length of an empty timeline. */
export const EMPTY_TIMELINE_SECONDS = 30;

export function fitPixelsPerSecond(viewWidth: number, durationSec: number): number {
  const w = viewWidth > 0 ? viewWidth : 800;
  const d = durationSec > 0 ? durationSec : EMPTY_TIMELINE_SECONDS;
  return Math.min(MAX_FIT_PPS, Math.max(MIN_PPS, (Math.max(200, w) - FIT_MARGIN_PX) / d));
}

export function clampPixelsPerSecond(pps: number): number {
  return Math.min(MAX_PPS, Math.max(MIN_PPS, pps));
}

export function clampZoom(zoom: number): number {
  return Math.min(TIMELINE_ZOOM_MAX, Math.max(TIMELINE_ZOOM_MIN, zoom));
}

/** Seconds between labels, and between small ticks, so that labels never collide. */
export function rulerSteps(pps: number): { major: number; minor: number } {
  const f = 1 / TIMELINE_FPS;
  const options: [number, number][] = [
    [5 * f, f],
    [10 * f, f],
    [15 * f, 5 * f],
    [1, 5 * f],
    [2, 0.5],
    [5, 1],
    [10, 2],
    [15, 5],
    [30, 5],
    [60, 15],
    [120, 30],
    [300, 60],
    [600, 120],
    [1800, 300],
    [3600, 600],
    [7200, 1800],
  ];
  const [major, minor] = options.find(([m]) => m * pps >= 72) ?? options[options.length - 1]!;
  return { major, minor: minor * pps >= 6 ? minor : major };
}

export function formatRulerTime(seconds: number): string {
  const frames = Math.round(seconds * TIMELINE_FPS);
  const total = Math.floor(frames / TIMELINE_FPS);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  const base = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  const rest = frames % TIMELINE_FPS;
  return rest === 0 ? base : `${base}:${String(rest).padStart(2, '0')}`;
}

/** "1.20s", "1:04.50": lengths in badges and while dragging. */
export function formatLength(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(2)}s`;
  const m = Math.floor(seconds / 60);
  return `${m}:${(seconds - m * 60).toFixed(2).padStart(5, '0')}`;
}

export function formatDelta(seconds: number): string {
  return `${seconds < 0 ? '−' : '+'}${formatLength(Math.abs(seconds))}`;
}
