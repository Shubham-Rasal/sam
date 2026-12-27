import { describe, expect, it, vi } from 'vitest';
import { BRIDGE_EDIT_ROUTES } from '../../shared/edit-commands';
import { TOOLS, executeTool } from '../tools';

describe('editor tools', () => {
  const editTools = Object.entries(BRIDGE_EDIT_ROUTES).filter(([, type]) => TOOLS.some((t) => t.name === type));

  it.each(editTools)('%s is where the %s tool posts', async (route, name) => {
    const bridge = vi.fn().mockResolvedValue('{}');
    await executeTool(name, { a: 1 }, bridge);
    expect(bridge).toHaveBeenCalledWith(route, { method: 'POST', body: '{"a":1}' });
  });

  it('puts the arguments of a reading tool in the query', async () => {
    const bridge = vi.fn().mockResolvedValue('{}');
    await executeTool('get_clips_in_range', { start: 0, end: 2.5 }, bridge);
    await executeTool('get_transcript', { path: '/a b&c.mp4' }, bridge);
    expect(bridge.mock.calls.map(([path]) => path)).toEqual([
      '/api/clips-in-range?start=0&end=2.5',
      '/api/transcript?path=%2Fa%20b%26c.mp4',
    ]);
  });

  it('names a missing argument instead of sending "undefined"', async () => {
    const bridge = vi.fn();
    await expect(executeTool('get_clip_details', {}, bridge)).rejects.toThrow('get_clip_details needs clipId');
    await expect(executeTool('nope', {}, bridge)).rejects.toThrow('Unknown tool: nope');
    expect(bridge).not.toHaveBeenCalled();
  });
});
