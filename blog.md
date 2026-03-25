# When the Renderer Ate 13 GB: Fixing a Video Editor Memory Bug (and What DSA Had to Do With It)

## The symptom that was hard to ignore

Activity Monitor showed **Electron Helper (Renderer)** holding on the order of **13 GB of RAM**. For a desktop video editor, that is not “heavy UI”—it is a sign that something in the **browser process** is retaining far more data than the interface should ever need. The fix was not a vague “optimize React”; it was about **where** audio was decoded, **how long** derived data lived, and **what growth model** the cache had.

This post walks through how that bug was addressed in [this video editor](src/editor/AudioWaveform.tsx) and why **data structures and algorithms (DSA)** thinking—usually sold as interview prep—is exactly the lens that makes performance bugs legible.

---

## What actually went wrong

Timeline audio clips show a **waveform**: a strip of bars derived from the underlying file. There are two ways to get peaks:

1. **Main process (Electron + FFmpeg)** — read the file off disk, compute peaks, return a small `number[]`. Bounded work, bounded memory in the renderer.
2. **Renderer (`fetch` + Web Audio `decodeAudioData`)** — pull the **entire** file into the renderer as an `ArrayBuffer`, decode to a full `AudioBuffer`, then downsample to bars.

The dangerous path was **(2)** whenever IPC failed or code “fell through” after a failed attempt. For **multi-hour** audio, the renderer could allocate **gigabytes** for one decode.

On top of that, the UI cached waveform results in a **plain `Map`** with **no maximum size**. Every combination of zoom, trim, and bar count could produce a **new key**. That is not a leak in the GC sense—it is **unbounded retention by design**.

So the bug was really two issues:

- **Algorithm / policy**: “decode the whole file in the renderer” is the wrong algorithm for large media.
- **Data structure**: an **unbounded associative cache** without eviction is the wrong structure for UI-derived data that churns with user interaction.

---

## Before: unbounded cache and a catastrophic fallback

### Cache and IPC fallback (simplified “before”)

The old code kept every key forever and, when Electron IPC failed, fell through to a full `fetch` + `decodeAudioData` in the renderer:

```ts
// BEFORE — conceptual / prior behavior
const waveformCache = new Map<string, number[]>();
const CACHE_VERSION = 6;

async function decodeWaveform(/* ... */, absoluteFilePath?: string | null) {
  const cacheKey = `v${CACHE_VERSION}:${absoluteFilePath ?? url}:...:${barCount}`;
  const cached = waveformCache.get(cacheKey);
  if (cached) return cached;

  try {
    if (absoluteFilePath && window.electronAPI?.getWaveformPeaks) {
      try {
        const peaks = await window.electronAPI.getWaveformPeaks({ /* ... */ });
        waveformCache.set(cacheKey, peaks);
        return peaks;
      } catch {
        /* fall back to renderer decode — loads entire file into RAM */
      }
    }

    const res = await fetch(url);
    const arrayBuffer = await res.arrayBuffer(); // unbounded size
    const ctx = new AudioContext();
    const buffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    await ctx.close();
    // ... compute bars, then:
    waveformCache.set(cacheKey, normalized);
    return normalized;
  } finally {
    /* ... */
  }
}
```

### Bar count cap (before)

Zoom could push bar count quite high; each distinct count also multiplied cache entries:

```ts
// BEFORE
export function computeTimelineWaveformBarCount(widthPx: number): number {
  if (widthPx < 12) return 8;
  return Math.min(900, Math.max(32, Math.floor((widthPx - 4) / 1.05)));
}
```

There was **no** `clearWaveformRendererCache` and **no** workspace hook—switching projects could leave old peaks in memory for the lifetime of the window.

---

## After: policy, bounds, and lifecycle

### Bounded LRU-style cache + explicit limits

The **after** code adds approximate byte and entry limits, LRU refresh on read, and a public clear for workspace switches:

```ts
// AFTER — see src/editor/AudioWaveform.tsx
const waveformCache = new Map<string, number[]>();
const CACHE_VERSION = 7;

const MAX_RENDERER_AUDIO_BYTES = 45 * 1024 * 1024;
const MAX_WAVEFORM_CACHE_ENTRIES = 120;
const MAX_WAVEFORM_CACHE_BYTES = 100 * 1024 * 1024;

function cacheWaveformGet(key: string): number[] | undefined {
  const v = waveformCache.get(key);
  if (v === undefined) return undefined;
  waveformCache.delete(key);
  waveformCache.set(key, v); // refresh for LRU
  return v;
}

function cacheWaveformSet(key: string, val: number[]) {
  if (waveformCache.has(key)) waveformCache.delete(key);
  waveformCache.set(key, val);
  evictWaveformCacheIfNeeded();
}

export function clearWaveformRendererCache(): void {
  waveformCache.clear();
}
```

### Electron: never decode the whole file in the renderer when we have a file path

If IPC fails, we return a flat waveform instead of falling through to `fetch` + `decodeAudioData`:

```ts
// AFTER — Electron path (excerpt)
if (absoluteFilePath && typeof window !== 'undefined') {
  const api = window.electronAPI;
  if (api?.getWaveformPeaks) {
    try {
      const peaks = await api.getWaveformPeaks({ filePath: absoluteFilePath, /* ... */ });
      cacheWaveformSet(cacheKey, peaks);
      return peaks;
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
const arrayBuffer = await res.arrayBuffer();
if (arrayBuffer.byteLength > MAX_RENDERER_AUDIO_BYTES) {
  const flat = Array(barCount).fill(0);
  cacheWaveformSet(cacheKey, flat);
  return flat;
}
// ... decodeAudioData only when under the cap
```

### Smaller bar cap (after)

```ts
// AFTER
export function computeTimelineWaveformBarCount(widthPx: number): number {
  if (widthPx < 12) return 8;
  return Math.min(512, Math.max(32, Math.floor((widthPx - 4) / 1.05)));
}
```

### Clear cache when the workspace changes

```ts
// AFTER — src/editor/VideoEditor.tsx
import { clearWaveformRendererCache } from './AudioWaveform';

React.useEffect(() => {
  clearWaveformRendererCache();
}, [workspaceFolder]);
```

Together, these changes attack **peak memory** (no giant decodes on the Electron path), **steady-state memory** (bounded cache), and **long-session drift** (clear on workspace change).

---

## How DSA maps to this (without the trivia)

People often reduce DSA to **Big-O on a whiteboard**. In production performance work, the useful parts are usually:

### Space complexity, not just time

**“How much memory does this use as inputs grow?”**  
An unbounded `Map` from keys to arrays is **O(number of distinct queries)** in space. In an editor, distinct queries grow with **user actions** (zoom, trim, scrub), not only with a fixed “n clips.” Recognizing that leads directly to **caps** and **eviction**—classic resource-bound thinking.

### Choosing the right structure for the access pattern

Waveform cache access is **skewed**: recently viewed clips and current zoom matter most. That is the argument for **LRU** (or similar): keep what is hot, evict what is cold. Matching **structure to usage** is core DSA—not puzzle theater.

### Algorithms as policies

“Decode full file in renderer” is an **algorithm** with terrible **space** behavior on large inputs. Moving peaks to the main process changes the relationship between **file size** and **renderer memory**. IPC is not a DSA topic by name, but **moving work to a process with a better memory model** is the same kind of reasoning as picking a better algorithm.

### Invariants

Performance bugs often break an **invariant** you never wrote down, for example:

- *The renderer shall not hold a full decoded copy of a long audio file just to draw timeline peaks.*

DSA-heavy training makes you comfortable stating invariants about **bounds** and **growth**.

---

## Takeaways

- **Symptom in the renderer + huge RSS** often means **large buffers** (media, WASM, canvases) or **unbounded caches**, not “React is slow.”
- **Fixing** this class of bug means **policy** (where decoding happens), **structure** (bounded cache + eviction), and **lifecycle** (when to clear).
- **DSA** helps because it gives you vocabulary for **growth**, **bounds**, and **structure choice**—the same ideas that separate “feels slow” from “will OOM the machine.”

If you are building creative tools, some of the most valuable skills are **reasoning about memory and growth** under real user behavior. That is how you get an editor that stays usable on long sessions and large assets, not only on demo timelines.
