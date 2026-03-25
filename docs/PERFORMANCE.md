# Performance profiling (SAM editor)

Use this workflow to verify that UI, playback, and export changes actually improve behavior—especially for **multi-hour** timelines.

## Quick toggles

- **Renderer perf marks**: append `?perf=1` to the app URL, or run `localStorage.setItem('sam-perf', '1')` in DevTools and reload.
- **FPS overlay**: Settings → enable performance overlay, or use `?perf=1` (see `shouldShowPerformanceOverlay` in `src/editor/PerformanceOverlay.tsx`).

With `perf=1`, the renderer emits `performance.mark('sam:…')` entries (see `src/editor/perf-hooks.ts`). Open **Chrome/Electron DevTools → Performance**, record while scrubbing and playing, then inspect **Main** thread long tasks and **GPU** activity.

## Whole-app profiling (before / after)

1. **Baseline**  
   - Close other heavy apps.  
   - Open DevTools **Performance**, check **Screenshots** off if you only care about CPU.  
   - Record 20–30 s: load a large workspace, scroll the timeline, play 10 s, scrub, export a short clip.

2. **Capture**  
   - Save the Performance trace (**Save profile…**) and note: timeline scroll FPS, playhead smoothness, peak JS heap (Memory tab).

3. **Compare**  
   - Repeat after your code change with the **same** project and steps.  
   - Compare: **Scripting** time, **Layout**, **Paint**, **GPU** (compositing), and **JS heap** growth.

## Electron-specific

- **Renderer**: DevTools on the **editor** window (same as Chromium).  
- **Main process**: macOS **Activity Monitor** → filter `SAM` / `Electron` → CPU % during export and AI analysis.  
- **Export**: macOS builds prefer **VideoToolbox** (`h264_videotoolbox`) when available (`ffmpeg` path in `src/main.ts`).

## Automated benchmarks

```bash
pnpm benchmark
```

Timeline tests live under `src/editor/__tests__/performance.test.tsx` (mount time, ruler tick cap for long `totalDuration`).

## What we optimized (summary)

| Area | Approach |
|------|----------|
| Timeline ruler | Viewport-based tick generation (not O(project duration) DOM nodes) |
| Clip previews | Capped tile count + off-screen clips skip thumbnail/video work |
| Playback vs React | `PlaybackSync` isolates frame updates; timeline uses throttled props + DOM playhead |
| Waveforms | Main-process FFmpeg peaks + disk cache (`audio:getWaveformPeaks`) |
| Export | macOS hardware encoder path; atomic `project.json` save |
| Assets | `asset://` responses use cache-friendly headers for local immutable files |

## Optional: export measure entries

After recording, in DevTools **Console**:

```js
performance.getEntriesByType('measure').filter((e) => e.name.startsWith('sam:'))
```

Copy durations into a spreadsheet to diff runs.
