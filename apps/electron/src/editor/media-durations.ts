/** Lengths of source files, looked up once and then available synchronously while trimming. */
import { mediaUrl } from './media-url';

const known = new Map<string, number>();
const pending = new Map<string, Promise<number | null>>();

export function getKnownDuration(path: string): number | undefined {
  return known.get(path);
}

/** For a file that was written again. */
export function forgetDuration(path: string): void {
  known.delete(path);
  pending.delete(path);
}

/** Length in seconds of a video or audio file, or null when it cannot be read. */
export function probeDuration(path: string): Promise<number | null> {
  const hit = known.get(path);
  if (hit != null) return Promise.resolve(hit);
  const running = pending.get(path);
  if (running) return running;
  const job: Promise<number | null> = read(path)
    .then((d) => {
      if (d != null && pending.get(path) === job) known.set(path, d);
      return d;
    })
    .finally(() => {
      if (pending.get(path) === job) pending.delete(path);
    });
  pending.set(path, job);
  return job;
}

async function read(path: string): Promise<number | null> {
  try {
    const d = await window.electronAPI?.getVideoDuration?.(path);
    if (d != null && d > 0) return d;
  } catch {
    /* fall through to the media element */
  }
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const done = (d: number | null) => {
      clearTimeout(timer);
      video.removeAttribute('src');
      resolve(d != null && Number.isFinite(d) && d > 0 ? d : null);
    };
    const timer = setTimeout(() => done(null), 5000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(video.duration);
    video.onerror = () => done(null);
    video.src = mediaUrl(path);
  });
}

/** The shape a video would be shown in best, or null when it cannot be read. */
export function probeShape(path: string): Promise<'16:9' | '9:16' | '1:1' | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const done = () => {
      clearTimeout(timer);
      const ratio = video.videoWidth / video.videoHeight;
      video.removeAttribute('src');
      resolve(!(ratio > 0) ? null : ratio > 1.2 ? '16:9' : ratio < 0.83 ? '9:16' : '1:1');
    };
    const timer = setTimeout(done, 5000);
    video.preload = 'metadata';
    video.onloadedmetadata = done;
    video.onerror = done;
    video.src = mediaUrl(path);
  });
}
