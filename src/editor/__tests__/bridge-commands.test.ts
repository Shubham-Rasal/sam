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
  });
});
