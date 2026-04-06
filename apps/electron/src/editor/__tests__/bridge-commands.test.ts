import { describe, it, expect } from 'vitest';
import { validateBridgeEditBody, getBridgeEditType } from '../../shared/edit-commands';

describe('validateBridgeEditBody', () => {
  it('returns error for unknown path', () => {
    const v = validateBridgeEditBody('/api/nope', '{}');
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.error).toContain('Unknown');
  });

  it('parses add_clip', () => {
    const v = validateBridgeEditBody('/api/add-clip', JSON.stringify({ path: '/f.mp4', start: 0 }));
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.type).toBe('add_clip');
      expect(v.params.path).toBe('/f.mp4');
    }
  });

  it('rejects invalid JSON', () => {
    const v = validateBridgeEditBody('/api/add-clip', 'not json');
    expect(v.ok).toBe(false);
  });
});

describe('getBridgeEditType', () => {
  it('maps known paths', () => {
    expect(getBridgeEditType('/api/undo')).toBe('undo');
    expect(getBridgeEditType('/api/split-at-time')).toBe('split_at_time');
    expect(getBridgeEditType('/api/set-track-muted')).toBe('set_track_muted');
    expect(getBridgeEditType('/api/set-clip-speed')).toBe('set_clip_speed');
  });
});

describe('new audio / track edit bodies', () => {
  it('validates set_track_muted', () => {
    const v = validateBridgeEditBody(
      '/api/set-track-muted',
      JSON.stringify({ trackId: 't1', muted: true })
    );
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.type).toBe('set_track_muted');
  });

  it('validates set_clip_speed', () => {
    const v = validateBridgeEditBody('/api/set-clip-speed', JSON.stringify({ clipId: 'c1', speed: 1.5 }));
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.type).toBe('set_clip_speed');
  });

  it('rejects set_clip_speed with non-positive speed', () => {
    const v = validateBridgeEditBody('/api/set-clip-speed', JSON.stringify({ clipId: 'c1', speed: 0 }));
    expect(v.ok).toBe(false);
  });

  it('validates set_audio_fade', () => {
    const v = validateBridgeEditBody(
      '/api/set-audio-fade',
      JSON.stringify({ audioClipId: 'a1', fadeInDuration: 0.5 })
    );
    expect(v.ok).toBe(true);
  });

  it('validates trim_audio_clip', () => {
    const v = validateBridgeEditBody(
      '/api/trim-audio-clip',
      JSON.stringify({ audioClipId: 'a1', trimBefore: 0, trimAfter: 10 })
    );
    expect(v.ok).toBe(true);
  });

  it('validates update_clip', () => {
    const v = validateBridgeEditBody(
      '/api/update-clip',
      JSON.stringify({ clipId: 'c1', updates: { previewX: 40 } })
    );
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.type).toBe('update_clip');
  });

  it('validates add_track', () => {
    const v = validateBridgeEditBody('/api/add-track', JSON.stringify({ type: 'text' }));
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.type).toBe('add_track');
  });

  it('rejects add_track with bad type', () => {
    const v = validateBridgeEditBody('/api/add-track', JSON.stringify({ type: 'midi' }));
    expect(v.ok).toBe(false);
  });
});
