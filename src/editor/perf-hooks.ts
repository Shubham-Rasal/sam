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

export function perfMeasure(name: string, startMark: string, endMark?: string): number | undefined {
  if (!isPerfProfilingEnabled() || typeof performance === 'undefined' || !performance.measure) return undefined;
  try {
    const m = performance.measure(`sam:${name}`, `sam:${startMark}`, endMark ? `sam:${endMark}` : undefined);
    return m.duration;
  } catch {
    return undefined;
  }
}

export interface PerfTimingEntry {
  name: string;
  durationMs: number;
  startTime: number;
}

/** Collect PerformanceObserver entries tagged with `sam:` (Chrome). */
export function collectPerfTimings(): PerfTimingEntry[] {
  if (typeof performance === 'undefined' || !performance.getEntriesByType) return [];
  const entries = performance.getEntriesByType('measure') as PerformanceMeasure[];
  return entries
    .filter((e) => e.name.startsWith('sam:'))
    .map((e) => ({
      name: e.name,
      durationMs: e.duration,
      startTime: e.startTime,
    }));
}

export function exportPerfTimingsJson(): string {
  return JSON.stringify(
    {
      collectedAt: new Date().toISOString(),
      timings: collectPerfTimings(),
    },
    null,
    2
  );
}

/** Log a one-line summary when profiling is on. */
export function perfLog(name: string, durationMs: number | undefined): void {
  if (!isPerfProfilingEnabled() || durationMs == null) return;
  // eslint-disable-next-line no-console
  console.log(`[sam-perf] ${name}: ${durationMs.toFixed(2)}ms`);
}
