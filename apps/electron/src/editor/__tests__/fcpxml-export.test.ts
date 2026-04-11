import { describe, it, expect } from 'vitest';
import { editSpecToFcpxml, fileUrlFromPath } from '../fcpxml-export';
import type { EditSpec } from '../types';
import { createDefaultTracks } from '../spec-utils';

describe('fcpxml-export', () => {
  it('fileUrlFromPath produces file URL', () => {
    const u = fileUrlFromPath('/tmp/foo bar.mp4');
    expect(u.startsWith('file://')).toBe(true);
    expect(u).toContain('foo');
  });

  it('editSpecToFcpxml emits fcpxml root and one gap', () => {
    const spec: EditSpec = {
      tracks: createDefaultTracks(),
      clips: [
        {
          id: 'c1',
          trackId: 'track_video_0',
          videoPath: '/tmp/test.mp4',
          mediaType: 'video',
          start: 0,
          end: 10,
          timelineStart: 0,
        },
      ],
      captions: [],
      overlays: [],
    };
    const xml = editSpecToFcpxml(spec, { fps: 30, width: 1280, height: 720, name: 'Test' });
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<fcpxml version="1.11">');
    expect(xml).toContain('<gap name="Gap"');
    expect(xml).toContain('asset-clip ref=');
    expect(xml).toContain('project name="Test"');
  });
});
