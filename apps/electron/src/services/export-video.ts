/** Writes a timeline to a video file: with ffmpeg where that gives the same picture, otherwise by rendering every frame. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { makeCancelSignal, renderFrames, renderMedia, selectComposition } from '@remotion/renderer';
import type { EditSpec } from '../editor/types';
import { ExportCancelled, tryFastExport } from './fast-export';

export interface ExportVideoOptions {
  /** Normalized. */
  spec: EditSpec;
  width: number;
  height: number;
  durationInFrames: number;
  /** Master gain, 1 = 100 %. */
  gain: number;
  workspaceFolder: string | null;
  outputPath: string;
  ffmpegPath: string;
  ffprobePath: string;
  /** Serves the timeline's files to the browser. */
  mediaBaseUrl: string;
  /** The Remotion bundle; only asked for when the browser is needed. */
  getServeUrl: () => Promise<string>;
  /** How long the browser may take for one frame. The first waits until the footage is copied. */
  timeoutInMilliseconds?: number;
  signal: AbortSignal;
  onProgress: (fraction: number, route: 'fast' | 'every-frame') => void;
  browserExecutable?: string;
}

/** Resolves with null when the fast route was used, otherwise with why it was not. */
export async function exportVideo(o: ExportVideoOptions): Promise<string | null> {
  const inputProps = {
    spec: o.spec,
    workspaceFolder: o.workspaceFolder,
    durationInFrames: o.durationInFrames,
    renderWidth: o.width,
    renderHeight: o.height,
    mediaBaseUrl: o.mediaBaseUrl,
    exportAudioGain: o.gain,
  };
  const browser = {
    browserExecutable: o.browserExecutable,
    timeoutInMilliseconds: o.timeoutInMilliseconds,
    chromiumOptions: {
      disableWebSecurity: true,
      // Draw on the GPU. Without this the renderer paints every frame on the CPU.
      ...(process.platform === 'darwin' && { gl: 'angle' as const }),
    },
  };
  const { cancelSignal, cancel } = makeCancelSignal();
  o.signal.addEventListener('abort', cancel, { once: true });
  try {
    const reason = await tryFastExport({
      ...o,
      totalFrames: o.durationInFrames,
      onProgress: (f) => o.onProgress(f, 'fast'),
      drawStills: async (stills, dir, onDrawn) => {
        const serveUrl = await o.getServeUrl();
        const props = { ...inputProps, stills };
        const composition = await selectComposition({ ...browser, serveUrl, id: 'stills', inputProps: props });
        const files = stills.map((_, i) => path.join(dir, `still-${i}.png`));
        const writes: Promise<void>[] = [];
        await renderFrames({
          ...browser,
          serveUrl,
          composition,
          inputProps: props,
          frameRange: [0, stills.length - 1],
          imageFormat: 'png',
          outputDir: null,
          muted: true,
          cancelSignal,
          onStart: () => undefined,
          onFrameUpdate: onDrawn,
          onFrameBuffer: (buffer, frame) => {
            writes.push(fs.writeFile(files[frame]!, buffer));
          },
        });
        await Promise.all(writes);
        return files;
      },
    }).catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
    if (reason === null) return null;
    if (o.signal.aborted) throw new ExportCancelled();

    const serveUrl = await o.getServeUrl();
    const composition = await selectComposition({ ...browser, serveUrl, id: 'main', inputProps });
    await renderMedia({
      ...browser,
      serveUrl,
      composition,
      codec: 'h264',
      // Same quality target (CRF) as the default preset, with far less work per frame.
      x264Preset: 'veryfast',
      outputLocation: o.outputPath,
      inputProps,
      cancelSignal,
      onProgress: ({ progress }) => o.onProgress(progress, 'every-frame'),
    });
    return reason;
  } catch (e) {
    throw o.signal.aborted ? new ExportCancelled() : e;
  } finally {
    o.signal.removeEventListener('abort', cancel);
  }
}
