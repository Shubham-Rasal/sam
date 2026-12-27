/**
 * Addresses of media files. The page keeps what it loaded from an address, so a file that was written
 * again under the same name needs a new one to be seen.
 */
import { useSyncExternalStore } from 'react';

/** Each file as SAM last saw it. */
const stamps = new Map<string, string>();
/** Only files that changed since they were first seen; the rest keep their plain address. */
const versions = new Map<string, string>();
const listeners = new Set<() => void>();

export function mediaUrl(path: string): string {
  const url = typeof window !== 'undefined' && window.electronAPI?.getFileUrl ? window.electronAPI.getFileUrl(path) : path;
  const version = versions.get(path);
  return version ? `${url}?v=${encodeURIComponent(version)}` : url;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The address of a file, which changes when the file does. */
export function useMediaUrl(path: string): string {
  const get = () => mediaUrl(path);
  return useSyncExternalStore(subscribe, get, get);
}

/** Takes in what the files are like now. Returns the ones that changed. */
export function noteMediaStamps(now: Record<string, string>): string[] {
  const changed: string[] = [];
  for (const [path, stamp] of Object.entries(now)) {
    const before = stamps.get(path);
    stamps.set(path, stamp);
    if (before === undefined || before === stamp) continue;
    versions.set(path, stamp);
    changed.push(path);
  }
  return changed;
}

/** Tells everything on screen to load changed files again. Separate, so stale data can be dropped first. */
export function announceMediaChange(): void {
  listeners.forEach((listener) => listener());
}
