import { describe, it, expect } from 'vitest';
import { BRIDGE_EDIT_ROUTES, validateBridgeEditBody } from '../../shared/edit-commands';

describe('bridge edit contract', () => {
  it('every route maps to a validatable command', () => {
    for (const pathname of Object.keys(BRIDGE_EDIT_ROUTES)) {
      const type = BRIDGE_EDIT_ROUTES[pathname];
      if (type === 'undo') {
        const v = validateBridgeEditBody(pathname, '');
        expect(v.ok).toBe(true);
        if (v.ok) expect(v.type).toBe('undo');
        continue;
      }
      if (type === 'add_clip') {
        const v = validateBridgeEditBody(pathname, JSON.stringify({ path: '/x.mp4' }));
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'delete_clip') {
        const v = validateBridgeEditBody(pathname, JSON.stringify({ clipId: 'c1' }));
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'split_at_time') {
        const v = validateBridgeEditBody(pathname, JSON.stringify({ time: 1.5 }));
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'add_caption') {
        const v = validateBridgeEditBody(
          pathname,
          JSON.stringify({ text: 'hi', start: 0, end: 1 })
        );
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'add_overlay') {
        const v = validateBridgeEditBody(
          pathname,
          JSON.stringify({ type: 'title', text: 't', start: 0, end: 1 })
        );
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'add_text_clip') {
        const v = validateBridgeEditBody(
          pathname,
          JSON.stringify({ text: 'hi', start: 0, end: 1 })
        );
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'update_text_clip') {
        const v = validateBridgeEditBody(
          pathname,
          JSON.stringify({ textClipId: 'tc1', updates: { text: 'x' } })
        );
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'delete_text_clip') {
        const v = validateBridgeEditBody(pathname, JSON.stringify({ textClipId: 'tc1' }));
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'add_audio_clip') {
        const v = validateBridgeEditBody(pathname, JSON.stringify({ path: '/a.wav' }));
        expect(v.ok).toBe(true);
        continue;
      }
      if (type === 'seek_to' || type === 'set_in_point' || type === 'set_out_point') {
        const v = validateBridgeEditBody(pathname, JSON.stringify({ time: 2 }));
        expect(v.ok).toBe(true);
        continue;
      }
      throw new Error(`unhandled type in test: ${type} for ${pathname}`);
    }
  });

  it('rejects invalid add_clip', () => {
    const v = validateBridgeEditBody('/api/add-clip', JSON.stringify({}));
    expect(v.ok).toBe(false);
  });
});
