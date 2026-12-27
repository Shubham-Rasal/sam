/**
 * Lightweight performance marks for the renderer (Chromium Performance panel + optional JSON export).
 * Enable with `?perf=1` or `localStorage.setItem('sam-perf', '1')`.
 */

const STORAGE_KEY = 'sam-perf';

export function isPerfProfilingEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).get('perf') === '1') return true;
    if (window.localStorage?.getItem(STORAGE_KEY) === '1') return true;
  } catch {
    /* ignore */
  }
  return false;
}

export function perfMark(name: string): void {
  if (!isPerfProfilingEnabled() || typeof performance === 'undefined' || !performance.mark) return;
  try {
    performance.mark(`sam:${name}`);
  } catch {
    /* ignore */
  }
}

