import { describe, it, expect } from 'vitest';
import { BRIDGE_EDIT_ROUTES, validateBridgeEditBody } from '../../shared/edit-commands';

/** The smallest bodies each command accepts. A new route needs an entry here. */
const VALID_BODIES: Record<string, unknown[]> = {
  add_clip: [{ path: '/x.mp4' }],
  delete_clip: [{ clipId: 'c1' }],
  remove_range: [{ start: 1, end: 2 }],
  split_at_time: [{ time: 1.5 }],
  trim_clip: [{ clipId: 'c1', start: 0, end: 5 }],
  move_clip: [{ clipId: 'c1', timelineStart: 12 }],
  replace_clip: [{ clipId: 'c1', videoPath: '/x.mp4' }],
  update_clip: [{ clipId: 'c1', updates: { timelineStart: 2 } }],
  set_clip_speed: [{ clipId: 'c1', speed: 1.25 }],
  set_transition: [{ clipId: 'c1', transition: { type: 'crossfade', durationSeconds: 0.5 } }],
  apply_color_grade: [{ clipId: 'c1', colorGrade: { brightness: 0.1, contrast: 1.1, saturation: 1 } }],
  add_caption: [{ text: 'hi', start: 0, end: 1 }],
  add_overlay: [{ type: 'title', text: 't', start: 0, end: 1 }],
  add_text_clip: [{ text: 'hi', start: 0, end: 1 }],
  update_text_clip: [{ textClipId: 'tc1', updates: { text: 'x' } }],
  delete_text_clip: [{ textClipId: 'tc1' }],
  add_audio_clip: [{ path: '/a.wav' }],
  update_audio_clip: [{ audioClipId: 'a1', updates: { volume: 0.5 } }],
  trim_audio_clip: [{ audioClipId: 'a1', trimBefore: 0, trimAfter: 12 }],
  set_audio_fade: [{ audioClipId: 'a1', fadeInDuration: 0.5, fadeOutDuration: 0.3 }],
  set_volume: [{ trackId: 't1', volume: 0.5 }, { audioClipId: 'a1', volume: 0.8 }],
  set_track_muted: [{ trackId: 't1', muted: true }],
  add_track: [{ type: 'video' }],
  delete_track: [{ trackId: 't1' }],
  update_track: [{ trackId: 't1', updates: { name: 'B-roll' } }],
  reorder_track: [{ trackId: 't1', direction: 'up' }],
  seek_to: [{ time: 2 }],
  set_in_point: [{ time: 2 }],
  set_out_point: [{ time: 2 }],
  set_aspect_ratio: [{ aspectRatio: '9:16' }],
};

describe('bridge edit contract', () => {
  it.each(Object.entries(BRIDGE_EDIT_ROUTES))('%s accepts a valid %s body', (pathname, type) => {
    if (type === 'undo') {
      expect(validateBridgeEditBody(pathname, '')).toMatchObject({ ok: true, type });
      return;
    }
    expect(VALID_BODIES[type], `no example body for ${type}`).toBeDefined();
    for (const body of VALID_BODIES[type]) {
      expect(validateBridgeEditBody(pathname, JSON.stringify(body))).toMatchObject({ ok: true, type });
    }
  });

  it('rejects an unsupported aspect ratio', () => {
    expect(validateBridgeEditBody('/api/set-aspect-ratio', JSON.stringify({ aspectRatio: '4:5' })).ok).toBe(false);
  });

  it('rejects invalid add_clip', () => {
    expect(validateBridgeEditBody('/api/add-clip', JSON.stringify({})).ok).toBe(false);
  });
});
