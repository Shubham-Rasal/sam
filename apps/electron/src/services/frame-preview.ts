/**
 * Pictures of the finished video at chosen moments, drawn by the same renderer as the export. Agents
 * use them to see what they made: fonts, wrapping, colors and what covers what.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';
import { getClipTimelineDurationSec, getClipTimelineEndSec, isImageClip, TIMELINE_FPS } from '../editor/media-utils';
import { getEditSpecDurationFrames, isTrackHidden } from '../editor/spec-utils';
import type { Clip, EditSpec } from '../editor/types';

const run = promisify(execFile);

/** Enough to read small text by, and still a small picture to send. */
const LONGEST_SIDE = 1280;
export const MAX_PREVIEW_FRAMES = 8;

export interface FrameRenderTools {
  getBundle: () => Promise<string>;
  startMediaServer: (spec: EditSpec, workspaceFolder?: string) => Promise<{ baseUrl: string; close: () => Promise<void> }>;
  chromiumOptions: NonNullable<Parameters<typeof renderStill>[0]['chromiumOptions']>;
}

export interface FrameRequest {
  spec: EditSpec;
  times: number[];
  width: number;
  height: number;
  workspaceFolder?: string;
}

export interface PreviewPicture {
  time: number;
  /** JPEG, base64. */
  data: string;
}

/** Clips on screen at `time`, and the second of their file that shows then. A clip runs on while it blends into the next. */
export function videosAt(spec: EditSpec, time: number): { clip: Clip; at: number }[] {
  return spec.clips
    .filter((clip) => {
      const blend = clip.outTransition && clip.outTransition.type !== 'none' ? (clip.outTransition.durationSeconds ?? 0.5) : 0;
      return (
        !isImageClip(clip) &&
        !isTrackHidden(spec, clip.trackId) &&
        time >= clip.timelineStart - 1 / TIMELINE_FPS &&
        time < getClipTimelineEndSec(clip) + blend
      );
    })
    .map((clip) => {
      const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
      return { clip, at: clip.start + Math.max(0, time - clip.timelineStart) * speed };
    });
}

/** One frame of a video as a picture, see-through parts included. The last frame when `at` is past the end. */
async function grabFrame(file: string, at: number, out: string): Promise<void> {
  const seek = ['-ss', at.toFixed(3), '-i', file];
  const attempts = [
    // Only this decoder keeps the see-through parts of a WebM. It fails on one that is not VP9.
    ...(/\.webm$/i.test(file) ? [['-c:v', 'libvpx-vp9', ...seek]] : []),
    seek,
    ['-sseof', '-0.5', '-i', file],
  ];
  let problem: unknown;
  for (const input of attempts) {
    const last = input[0] === '-sseof';
    try {
      await run('ffmpeg', ['-y', '-v', 'error', ...input, ...(last ? ['-update', '1'] : ['-frames:v', '1']), out], { timeout: 60_000 });
      if ((await fs.stat(out)).size > 0) return;
    } catch (err) {
      problem = err;
    }
  }
  throw new Error(`Could not read a picture from ${path.basename(file)}`, { cause: problem });
}

export async function renderPreviewFrames(request: FrameRequest, tools: FrameRenderTools): Promise<PreviewPicture[]> {
  const { spec, times, width, height, workspaceFolder } = request;
  const durationInFrames = Math.max(1, getEditSpecDurationFrames(spec));
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'sam-preview-'));
  try {
    // The export copies whole source files before it draws. For one frame, a picture of that frame is
    // enough, and it takes a moment however long the footage is.
    const specs = await Promise.all(
      times.map(async (time, n) => {
        const stills = new Map<string, Clip>();
        await Promise.all(
          videosAt(spec, time).map(async ({ clip, at }, i) => {
            const picture = path.join(folder, `${n}-${i}.png`);
            await grabFrame(clip.videoPath, at, picture);
            stills.set(clip.id, {
              ...clip,
              videoPath: picture,
              mediaType: 'image',
              start: 0,
              end: getClipTimelineDurationSec(clip),
              speed: 1,
            });
          })
        );
        return { ...spec, audioClips: [], clips: spec.clips.map((clip) => stills.get(clip.id) ?? clip) };
      })
    );

    const everything = { ...spec, clips: specs.flatMap((s) => s.clips) };
    const [serveUrl, server] = await Promise.all([tools.getBundle(), tools.startMediaServer(everything, workspaceFolder)]);
    try {
      const browser = await openBrowser('chrome', { chromiumOptions: tools.chromiumOptions });
      try {
        const pictures: PreviewPicture[] = [];
        for (const [n, time] of times.entries()) {
          const inputProps = {
            spec: specs[n]!,
            workspaceFolder: workspaceFolder ?? null,
            durationInFrames,
            renderWidth: width,
            renderHeight: height,
            mediaBaseUrl: server.baseUrl,
          };
          const shared = { serveUrl, inputProps, puppeteerInstance: browser, chromiumOptions: tools.chromiumOptions };
          const { buffer } = await renderStill({
            ...shared,
            composition: await selectComposition({ ...shared, id: 'main' }),
            frame: Math.min(durationInFrames - 1, Math.max(0, Math.round(time * TIMELINE_FPS))),
            imageFormat: 'jpeg',
            jpegQuality: 82,
            scale: Math.min(1, LONGEST_SIDE / Math.max(width, height)),
          });
          if (!buffer) throw new Error('The renderer returned no picture');
          pictures.push({ time, data: buffer.toString('base64') });
        }
        return pictures;
      } finally {
        await browser.close({ silent: true });
      }
    } finally {
      await server.close().catch(() => undefined);
    }
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
}
