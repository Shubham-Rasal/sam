// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { createDefaultTracks } from '../../editor/spec-utils';
import { handlePreviewFrame, setFrameRenderer, updateBridgeState } from '../editor-bridge';

vi.mock('electron', () => ({ app: { getPath: () => '/tmp', isPackaged: false }, ipcMain: { on: vi.fn(), handle: vi.fn() } }));
vi.mock('../../database', () => ({}));

/** Ten seconds of footage at this speed. */
const show = (speed: number) =>
  updateBridgeState({
    spec: {
      tracks: createDefaultTracks(),
      clips: [{ id: 'a', trackId: 'track_video_0', videoPath: '/a.mp4', start: 0, end: 10, timelineStart: 0, speed }],
      captions: [],
      overlays: [],
    },
  });

it('previews up to the end of a clip that was slowed down or sped up', async () => {
  const render = vi.fn(async () => []);
  setFrameRenderer(render);
  show(0.5);
  await handlePreviewFrame([15]);
  expect(render).toHaveBeenCalledWith(expect.objectContaining({ times: [15] }));
  await expect(handlePreviewFrame([20])).rejects.toThrow('20s long');
  show(2);
  await handlePreviewFrame([4]);
  await expect(handlePreviewFrame([7])).rejects.toThrow('5s long');
});
