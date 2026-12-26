import { check, mkdirSync, writeFileSync } from '../lib.mjs';
import { callTool } from '../mcp.mjs';
import { talkVideo } from '../fixtures.mjs';

export default {
  title: 'what a tool found reaches the agent: Claude Code shows only the structured part of an answer',
  surface: 'tool',
  history: 'overlaps found by the check but never seen: check_composition answered {"exitCode":1}',
  async check({ dir, root }) {
    mkdirSync(`${dir}/hf`);
    writeFileSync(`${dir}/hf/index.html`, `<!doctype html><html><head><meta charset="utf-8"><script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>html,body{margin:0;width:1280px;height:720px;background:#fff}.t{position:absolute;left:100px;top:200px;font:700 80px Arial}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="3" data-width="1280" data-height="720"><div class="t">One heading here</div><div class="t" style="top:215px">Another on top of it</div></div>
<script>window.__timelines=window.__timelines||{};const tl=gsap.timeline({paused:true});tl.set({}, {}, 3);window.__timelines["main"]=tl;</script></body></html>`);
    const seen = (r) => (r.data ? JSON.stringify(r.data) : r.text);
    const c = await callTool(root, 'check_composition', { dir: `${dir}/hf` });
    const w = await callTool(root, 'transcribe', { path: talkVideo(), out: `${dir}/w.json`, language: 'en' });
    return [
      check('check_composition: the overlap', /overlap|occluded/i.test(seen(c)), seen(c)),
      check('transcribe: the words and the pauses to cut at', /faster chip/i.test(seen(w)) && /Pauses/.test(seen(w)), seen(w)),
    ];
  },
};
