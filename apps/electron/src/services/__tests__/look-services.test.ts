// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announceMediaChange, mediaUrl, noteMediaStamps } from '../../editor/media-url';
import { createDefaultTracks } from '../../editor/spec-utils';
import type { Clip, EditSpec } from '../../editor/types';
import { videosAt } from '../frame-preview';
import { listInstalledFonts } from '../installed-fonts';
import { MediaWatcher } from '../media-watch';
import { addProjectFont, readWeightRange } from '../project-font-files';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-look-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** The smallest file with a weight axis: a table directory and an fvar table. */
function variableFont(min: number, max: number): Buffer {
  const b = Buffer.alloc(28 + 16 + 20);
  b.writeUInt16BE(1, 4);
  b.write('fvar', 12, 'latin1');
  b.writeUInt32BE(28, 20);
  b.writeUInt16BE(16, 28 + 4);
  b.writeUInt16BE(1, 28 + 8);
  b.writeUInt16BE(20, 28 + 10);
  b.write('wght', 44, 'latin1');
  b.writeInt32BE(min * 65536, 48);
  b.writeInt32BE(max * 65536, 56);
  return b;
}

describe('font files', () => {
  it('reads the weights of a variable font', () => {
    expect(readWeightRange(variableFont(100, 900))).toBe('100 900');
    expect(readWeightRange(Buffer.from('not a font'))).toBeNull();
  });

  it('copies a font into the project', async () => {
    const source = path.join(dir, 'My Font[wght].ttf');
    fs.writeFileSync(source, variableFont(300, 700));
    const entry = await addProjectFont(dir, source);
    expect(entry).toMatchObject({ label: 'My Font[wght]', weights: '300 700' });
    expect(fs.existsSync(path.join(dir, entry.relativePath))).toBe(true);
    await expect(addProjectFont(dir, path.join(dir, 'secrets.txt'))).rejects.toThrow('font file');
  });

  it.runIf(process.platform === 'darwin')('lists the fonts of this Mac', async () => {
    const fonts = await listInstalledFonts();
    expect(fonts).toEqual(expect.arrayContaining(['Didot', 'Baskerville', 'Helvetica Neue']));
    expect(fonts.some((f) => f.startsWith('.'))).toBe(false);
  });
});

describe('files written again under the same name', () => {
  it('are noticed once they are complete, also when replaced by a new file', async () => {
    const file = path.join(dir, 'card.jpg');
    fs.writeFileSync(file, 'one');
    const onChange = vi.fn();
    const watcher = new MediaWatcher(onChange);
    try {
      const first = await watcher.watch([file]);
      expect(Object.keys(first)).toEqual([file]);
      fs.writeFileSync(file, 'longer');
      await vi.waitFor(() => expect(onChange).toHaveBeenCalled(), { timeout: 5000 });
      expect(onChange.mock.lastCall![0][file]).not.toBe(first[file]);
      onChange.mockClear();
      fs.writeFileSync(path.join(dir, 'tmp'), 'a new file');
      fs.renameSync(path.join(dir, 'tmp'), file);
      await vi.waitFor(() => expect(onChange.mock.lastCall?.[0][file]).toMatch(/-10$/), { timeout: 5000 });
    } finally {
      watcher.close();
    }
  }, 12_000);

  it('get a new address, and only those', () => {
    expect(noteMediaStamps({ '/a.jpg': '1', '/b.jpg': '1' })).toEqual([]);
    expect(mediaUrl('/a.jpg')).toBe('/a.jpg');
    expect(noteMediaStamps({ '/a.jpg': '2', '/b.jpg': '1' })).toEqual(['/a.jpg']);
    announceMediaChange();
    expect(mediaUrl('/a.jpg')).toBe('/a.jpg?v=2');
    expect(mediaUrl('/b.jpg')).toBe('/b.jpg');
  });
});

describe('a frame of the finished video', () => {
  const clip = (more: Partial<Clip>): Clip => ({ id: 'a', trackId: 'track_video_0', videoPath: '/a.mp4', mediaType: 'video', start: 10, end: 14, timelineStart: 0, ...more });
  const spec = (clips: Clip[]): EditSpec => ({ tracks: createDefaultTracks(), clips, captions: [], overlays: [] });
  it('takes the right moment of each file on screen', () => {
    expect(videosAt(spec([clip({ speed: 2 })]), 1).map((v) => v.at)).toEqual([12]);
    expect(videosAt(spec([clip({})]), 5)).toEqual([]);
    expect(videosAt(spec([clip({ mediaType: 'image', videoPath: '/a.jpg' })]), 1)).toEqual([]);
  });
  it('includes both clips of a transition', () => {
    const both = spec([clip({ outTransition: { type: 'fade', durationSeconds: 1 } }), clip({ id: 'b', timelineStart: 4 })]);
    expect(videosAt(both, 4.5).map((v) => [v.clip.id, v.at])).toEqual([['a', 14.5], ['b', 10.5]]);
  });
});
