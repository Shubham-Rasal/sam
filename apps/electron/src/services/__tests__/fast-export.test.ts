import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Clip, EditSpec, TextClip } from '../../editor/types';
import { textLook, textStates } from '../../editor/export-stills';
import {
  buildAudioMix,
  buildPiece,
  checkFootage,
  placeClip,
  planFastExport,
  probeFile,
  splitPieces,
  visibleSegments,
  type FastPlan,
  type Probe,
} from '../fast-export';

const clip = (id: string, timelineStart: number, seconds: number, more: Partial<Clip> = {}): Clip => ({
  id,
  trackId: 'v',
  videoPath: '/a.mp4',
  start: 0,
  end: seconds,
  timelineStart,
  ...more,
});

const text = (more: Partial<TextClip> = {}): TextClip => ({ id: 't1', trackId: 't', start: 0, end: 2, mode: 'block', text: 'Hi', ...more }) as TextClip;

const spec = (clips: Clip[], more: Partial<EditSpec> = {}): EditSpec =>
  ({
    tracks: [
      { id: 'top', type: 'video', name: 'Top', order: 0 },
      { id: 'v', type: 'video', name: 'Video', order: 1 },
      { id: 'a', type: 'audio', name: 'Audio', order: 0 },
      { id: 't', type: 'text', name: 'Text', order: 0 },
    ],
    captions: [],
    overlays: [],
    clips,
    audioClips: [],
    textClips: [],
    ...more,
  }) as EditSpec;

const hd: Probe = {
  start: 0,
  video: { codec: 'h264', pixFmt: 'yuv420p', width: 1920, height: 1080, fps: 30, full: false, matrix: 'bt709', transfer: 'bt709' },
  audio: { channels: 2 },
};
const probes = new Map([['/a.mp4', hd]]);
const noStills = { images: new Map<string, string>(), text: new Map<string, string>() };

function plan(s: EditSpec, frames: number): FastPlan {
  const p = planFastExport(s, frames);
  if ('reason' in p) throw new Error(p.reason);
  return p;
}

describe('which timelines ffmpeg can export', () => {
  const reason = (s: EditSpec) => {
    const p = planFastExport(s, 60);
    return 'reason' in p ? p.reason : null;
  };

  it('takes cuts, zooms, grades and plain fades', () => {
    expect(
      reason(
        spec([
          clip('1', 0, 1, { previewScale: 1.2, colorGrade: { contrast: 1.2 }, outTransition: { type: 'crossfade', durationSeconds: 0.5 } }),
          clip('2', 1, 1, { outTransition: { type: 'fade', durationSeconds: 0.5 } }),
        ])
      )
    ).toBeNull();
  });

  it.each<[string, Partial<Clip>]>([
    ['rotation', { rotation: 10 }],
    ['a huge zoom', { previewScale: 5 }],
    ['very strong colour', { colorGrade: { saturation: 2.5 } }],
    ['a transition that moves the picture', { outTransition: { type: 'slide_left', durationSeconds: 0.5 } }],
  ])('leaves %s to the browser', (_, more) => {
    expect(reason(spec([clip('1', 0, 1, more), clip('2', 1, 1)]))).not.toBeNull();
  });

  it('leaves footage it cannot read faithfully to the browser', () => {
    const video = hd.video!;
    expect(checkFootage(hd)).toBeNull();
    expect(checkFootage(null)).not.toBeNull();
    expect(checkFootage({ ...hd, video: { ...video, transfer: 'arib-std-b67' } })).not.toBeNull();
    expect(checkFootage({ ...hd, video: { ...video, matrix: 'bt2020nc' } })).not.toBeNull();
    expect(checkFootage({ ...hd, video: { ...video, pixFmt: 'yuva444p10le' } })).not.toBeNull();
    expect(checkFootage({ ...hd, video: { ...video, codec: 'av1' } })).not.toBeNull();
  });

  it('sees the transparency of a WebM, which only a tag tells', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sam-probe-'));
    const ffprobe = path.join(dir, 'ffprobe');
    const answer = (tags: object) => JSON.stringify({ streams: [{ codec_type: 'video', codec_name: 'vp9', pix_fmt: 'yuv420p', width: 640, height: 360, tags }], format: {} });
    const check = async (tags: object) => {
      await fs.writeFile(ffprobe, `#!/bin/sh\necho '${answer(tags)}'\n`, { mode: 0o755 });
      return checkFootage(await probeFile(ffprobe, 'a.webm'));
    };
    try {
      expect(await check({ alpha_mode: '1' })).toBe('footage with transparency');
      expect(await check({})).toBeNull();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe('layers', () => {
  it('keeps a clip running under the one that fades in over it', () => {
    const { layers } = plan(spec([clip('1', 0, 1, { outTransition: { type: 'crossfade', durationSeconds: 0.5 } }), clip('2', 1, 1)]), 60);
    expect(layers.map((l) => [l.from, l.frames, l.fadeIn, l.fadeOut])).toEqual([
      [0, 45, 0, 0],
      [30, 30, 15, 0],
    ]);
  });

  it('skips footage hidden under a clip that fills the frame', () => {
    const p = plan(spec([clip('below', 0, 3), clip('above', 1, 1, { trackId: 'top' })]), 90);
    const seen = visibleSegments(p, probes, 1920, 1080).map((s) => [s.layer.clip.id, s.from, s.to, s.solid]);
    expect(seen).toEqual([
      ['below', 0, 30, true],
      ['below', 60, 90, true],
      ['above', 30, 60, true],
    ]);
  });

  it('keeps footage under a small, see-through or fading clip', () => {
    for (const more of [{ previewScale: 0.5 }, { opacity: 0.5 }, { outTransition: { type: 'fade', durationSeconds: 1 } }] as Partial<Clip>[]) {
      const p = plan(spec([clip('below', 0, 1), clip('above', 0, 1, { trackId: 'top', ...more })]), 30);
      const below = visibleSegments(p, probes, 1920, 1080).filter((s) => s.layer.clip.id === 'below');
      expect(below.reduce((n, s) => n + s.to - s.from, 0)).toBe(30);
    }
  });
});

describe('where a clip lands', () => {
  it('fits the frame, keeping its shape', () => {
    expect(placeClip(clip('1', 0, 1), { width: 1080, height: 1920 }, 1920, 1080)).toMatchObject({ w: 608, h: 1080, x: 656, y: 0, vw: 608, vh: 1080 });
  });
  it('cuts off what is outside the frame when zoomed', () => {
    expect(placeClip(clip('1', 0, 1, { previewScale: 2 }), { width: 1920, height: 1080 }, 1920, 1080)).toMatchObject({ w: 3840, h: 2160, x: 0, y: 0, vw: 1920, vh: 1080, sx: 960, sy: 540 });
  });
  it('is nowhere when moved out of the frame', () => {
    expect(placeClip(clip('1', 0, 1, { previewX: 300 }), { width: 1920, height: 1080 }, 1920, 1080)).toBeNull();
  });
});

describe('pieces', () => {
  const layers = (s: EditSpec, frames: number) => plan(s, frames);

  it('cover every frame once, and split at a nearby cut', () => {
    const pieces = splitPieces(layers(spec([clip('1', 0, 9), clip('2', 9, 11)]), 600), 300);
    expect(pieces).toEqual([
      [0, 270],
      [270, 600],
    ]);
  });

  it('never split inside a fade', () => {
    const p = layers(spec([clip('1', 0, 10, { outTransition: { type: 'crossfade', durationSeconds: 1 } }), clip('2', 10, 10)]), 600);
    for (const size of [150, 200, 300, 310, 320]) {
      const pieces = splitPieces(p, size);
      expect(pieces[0]![0]).toBe(0);
      expect(pieces.at(-1)![1]).toBe(600);
      pieces.slice(1).forEach(([from], i) => expect(from).toBe(pieces[i]![1]));
      for (const [, end] of pieces) expect(end <= 300 || end >= 330).toBe(true);
    }
  });

  it('do not touch the colours of footage that is already HD video', () => {
    const p = plan(spec([clip('1', 0, 1)]), 30);
    const { graph } = buildPiece(visibleSegments(p, probes, 1920, 1080), p.text, probes, noStills, [0, 30], 1920, 1080, '/text.txt');
    expect(graph).not.toContain('scale=');
    expect(graph).not.toContain('overlay');
  });

  it('are black where there is no clip', () => {
    const p = plan(spec([clip('1', 1, 1)]), 60);
    const { graph } = buildPiece(visibleSegments(p, probes, 1920, 1080), p.text, probes, noStills, [0, 60], 1920, 1080, '/text.txt');
    expect(graph).toContain('color=black:s=1920x1080:r=30,trim=end_frame=30');
    expect(graph).toContain('concat=n=2');
  });
});

describe('sound', () => {
  it('lands on the exact sample', () => {
    const a = { id: 'a1', trackId: 'a', audioPath: '/a.mp4', start: 2, end: 3, trimBefore: 1.3, volume: 0.5 };
    const { inputs, graph } = buildAudioMix([a], spec([], { audioClips: [a] }), 1, 0);
    expect(inputs).toEqual(['-ss', '0.8', '-vn', '-i', '/a.mp4']);
    expect(graph).toContain('atrim=start_sample=24000:end_sample=72000');
    expect(graph).toContain('adelay=96000S:all=1');
    expect(graph).toContain('volume=0.5');
  });
});

describe('looks of the text', () => {
  it('has one look while nothing changes', () => {
    expect(textStates(spec([], { textClips: [text({ start: 1, end: 2 })] }), 90)).toEqual([
      { from: 0, look: '' },
      { from: 30, look: 't1' },
      { from: 60, look: '' },
    ]);
  });

  it('changes with the word being said', () => {
    const words = [
      { text: 'one', start: 0, end: 1 },
      { text: 'two', start: 1, end: 2 },
    ];
    const states = textStates(spec([], { textClips: [text({ mode: 'word_timed', words })] }), 60);
    expect(states.map((s) => s.from)).toEqual([0, 30]);
  });

  it('is new on every frame of an animation, and only then', () => {
    const tc = text({ animation: { type: 'fade', durationFrames: 5, exitDurationFrames: 4 } } as Partial<TextClip>);
    const looks = Array.from({ length: 60 }, (_, f) => textLook(tc, f, 60));
    expect(new Set(looks).size).toBe(5 + 1 + 4);
    expect(new Set(looks.slice(5, 56)).size).toBe(1);
  });
});
