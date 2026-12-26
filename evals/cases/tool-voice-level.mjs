import { check, ff, mkdirSync, writeFileSync } from '../lib.mjs';
import { callTool } from '../mcp.mjs';
import { talk } from '../fixtures.mjs';

export default {
  title: 'a -14 LUFS mono voice is still -14 LUFS after render_composition',
  surface: 'tool',
  history: 'a mono voice at -14.2 LUFS came out at -11.3, and every later render was patched by hand',
  async check({ dir, root }) {
    const hf = `${dir}/hf`;
    mkdirSync(`${hf}/assets`, { recursive: true });
    ff('-t', '8', '-i', talk().wav, '-af', 'loudnorm=I=-14:TP=-1.5,aresample=48000', '-ac', '1', `${hf}/assets/vo.wav`);
    writeFileSync(`${hf}/index.html`, `<!doctype html><html><head><meta charset="utf-8"><script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>html,body{margin:0;width:640px;height:360px;background:#123}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="8" data-width="640" data-height="360">
<audio id="vo" src="assets/vo.wav" data-start="0" data-duration="8" data-track-index="1"></audio></div>
<script>window.__timelines=window.__timelines||{};const tl=gsap.timeline({paused:true});tl.set({}, {}, 8);window.__timelines["main"]=tl;</script></body></html>`);
    const before = (await callTool(root, 'measure_loudness', { path: `${hf}/assets/vo.wav` })).data?.lufs;
    const r = await callTool(root, 'render_composition', { dir: hf, out: `${dir}/v.mp4`, quality: 'draft' });
    const after = (await callTool(root, 'measure_loudness', { path: `${dir}/v.mp4` })).data?.lufs;
    return [check('renders', !r.error, r.text), check('keeps the voice level within 1 LU', Math.abs(after - before) <= 1, `${before} -> ${after} LUFS`)];
  },
};
