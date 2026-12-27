import { check, existsSync, ff } from '../lib.mjs';
import { callTool } from '../mcp.mjs';

export default {
  title: 'clips with no sound can be cut and measured',
  surface: 'tool',
  history: 'cut_video failed on b-roll without sound (fixed since, kept as a guard)',
  async check({ dir, root }) {
    ff('-f', 'lavfi', '-i', 'testsrc=d=3:s=640x360', '-an', '-pix_fmt', 'yuv420p', `${dir}/silent.mp4`);
    const cut = await callTool(root, 'cut_video', { source: `${dir}/silent.mp4`, out: `${dir}/cut.mp4`, ranges: [{ from: 0, to: 2 }] });
    const loud = await callTool(root, 'measure_loudness', { path: `${dir}/silent.mp4` });
    return [
      check('cut_video cuts it', !cut.error && existsSync(`${dir}/cut.mp4`), cut.text),
      check('measure_loudness says there is no sound', /no (audio|sound)/i.test(loud.text) && !/ffmpeg exited/.test(loud.text), loud.text),
    ];
  },
};
