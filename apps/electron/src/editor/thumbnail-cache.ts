/**
 * Timeline thumbnails. One hidden <video> per source file seeks through the requested times and the
 * frames are kept as small bitmaps, so a clip strip costs one canvas instead of dozens of players
 * (Chromium stops loading media beyond a few dozen of those).
 */

const THUMB_HEIGHT = 96;
const MAX_BITMAPS = 1500;
const MAX_READERS = 4;
const SEEK_TIMEOUT_MS = 4000;

type Listener = () => void;

const bitmaps = new Map<string, ImageBitmap>();
const failed = new Set<string>();
const listeners = new Set<Listener>();
const readers = new Map<string, FrameReader>();
const aspects = new Map<string, number>();

const keyOf = (src: string, time: number) => `${src}@${time.toFixed(3)}`;

let notifyQueued = false;
function notify() {
  if (notifyQueued) return;
  notifyQueued = true;
  requestAnimationFrame(() => {
    notifyQueued = false;
    listeners.forEach((l) => l());
  });
}

function once(el: HTMLVideoElement, ok: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (error?: Error) => {
      clearTimeout(timer);
      el.removeEventListener(ok, onOk);
      el.removeEventListener('error', onError);
      if (error) reject(error);
      else resolve();
    };
    const onOk = () => done();
    const onError = () => done(new Error('media error'));
    const timer = setTimeout(() => done(new Error('timeout')), SEEK_TIMEOUT_MS);
    el.addEventListener(ok, onOk);
    el.addEventListener('error', onError);
  });
}

class FrameReader {
  private queue: number[] = [];
  private running = false;
  private video: HTMLVideoElement | null = null;
  lastUsed = performance.now();

  constructor(private src: string) {}

  /** Newest requests go first: they are what is on screen now. */
  request(times: number[]) {
    this.lastUsed = performance.now();
    const wanted = times.filter((t) => !bitmaps.has(keyOf(this.src, t)) && !failed.has(keyOf(this.src, t)));
    if (wanted.length === 0) return;
    const fresh = new Set(wanted);
    this.queue = [...wanted, ...this.queue.filter((t) => !fresh.has(t))].slice(0, 400);
    if (!this.running) void this.run();
  }

  dispose() {
    this.queue = [];
    if (this.video) {
      this.video.removeAttribute('src');
      this.video.load();
      this.video = null;
    }
  }

  get idle() {
    return !this.running;
  }

  private async open(): Promise<HTMLVideoElement> {
    if (this.video) return this.video;
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'auto';
    v.src = this.src;
    await once(v, 'loadeddata');
    if (v.videoWidth > 0) aspects.set(this.src, v.videoWidth / v.videoHeight);
    this.video = v;
    return v;
  }

  private async run() {
    this.running = true;
    try {
      const v = await this.open();
      while (this.queue.length > 0) {
        const time = this.queue.shift()!;
        const key = keyOf(this.src, time);
        if (bitmaps.has(key)) continue;
        try {
          const at = Math.min(time, Math.max(0, (v.duration || time) - 0.05));
          if (Math.abs(v.currentTime - at) > 0.001) {
            const seeked = once(v, 'seeked');
            v.currentTime = at;
            await seeked;
          }
          const bitmap = await createImageBitmap(v, {
            resizeHeight: THUMB_HEIGHT,
            resizeWidth: Math.max(1, Math.round(THUMB_HEIGHT * (v.videoWidth / v.videoHeight))),
          });
          store(key, bitmap);
          notify();
        } catch {
          failed.add(key);
        }
      }
    } catch {
      // Unreadable file: remember, so it is not retried on every repaint.
      this.queue.forEach((t) => failed.add(keyOf(this.src, t)));
      this.queue = [];
    } finally {
      this.running = false;
    }
  }
}

function store(key: string, bitmap: ImageBitmap) {
  bitmaps.set(key, bitmap);
  while (bitmaps.size > MAX_BITMAPS) {
    const oldest = bitmaps.keys().next().value!;
    bitmaps.get(oldest)?.close();
    bitmaps.delete(oldest);
  }
}

export function getThumbnail(src: string, time: number): ImageBitmap | null {
  const key = keyOf(src, time);
  const hit = bitmaps.get(key);
  if (!hit) return null;
  // Refresh its place in the eviction order.
  bitmaps.delete(key);
  bitmaps.set(key, hit);
  return hit;
}

export function getSourceAspect(src: string): number {
  return aspects.get(src) ?? 16 / 9;
}

export function requestThumbnails(src: string, times: number[]): void {
  let reader = readers.get(src);
  if (!reader) {
    if (readers.size >= MAX_READERS) {
      const spare = [...readers.entries()]
        .filter(([, r]) => r.idle)
        .sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
      if (spare) {
        spare[1].dispose();
        readers.delete(spare[0]);
      }
    }
    reader = new FrameReader(src);
    readers.set(src, reader);
  }
  reader.request(times);
}

export function subscribeThumbnails(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearThumbnailCache(): void {
  readers.forEach((r) => r.dispose());
  readers.clear();
  bitmaps.forEach((b) => b.close());
  bitmaps.clear();
  failed.clear();
}

/** Seconds between tiles: the first step wide enough that frames do not overlap. */
export function thumbnailStep(minSeconds: number): number {
  const steps = [0.1, 0.2, 0.5, 1, 1.5, 2, 3, 5, 7.5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600, 900, 1800, 3600];
  return steps.find((s) => s >= minSeconds) ?? 3600;
}
