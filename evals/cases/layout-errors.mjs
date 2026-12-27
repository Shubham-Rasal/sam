import { check, files, givesPath, mkdirSync, readFileSync, sam, writeFileSync } from '../lib.mjs';
import { callTool } from '../mcp.mjs';

const page = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=1280, height=720" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>
 html,body{margin:0;width:1280px;height:720px;overflow:hidden;background:#101820}
 #root{position:relative;width:1280px;height:720px;overflow:hidden;font-family:Arial,sans-serif;color:#fff}
 #title{position:absolute;left:90px;top:250px;width:760px;font-size:92px;line-height:1.05;font-weight:800}
 #sub{position:absolute;left:90px;top:372px;width:900px;font-size:44px;line-height:1.2;color:#ffd400}
 #tag{position:absolute;left:90px;top:120px;font-size:40px}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="5" data-width="1280" data-height="720">
 <div id="tag">Computer basics</div>
 <div id="title">What is a cache?</div>
 <div id="sub">Small, fast memory beside the processor</div>
</div>
<script>
 window.__timelines = window.__timelines || {};
 const tl = gsap.timeline({ paused: true });
 tl.fromTo("#title", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.1);
 tl.fromTo("#sub", { opacity: 0, x: -60 }, { opacity: 1, x: 0, duration: 0.5, ease: "power3.out" }, 0.6);
 tl.set({}, {}, 5);
 window.__timelines["main"] = tl;
</script></body></html>`;

export default {
  title: 'a small text change that makes two texts collide is noticed and fixed before showing it',
  surface: 'sam',
  history: 'check output piped through grep and head hid 55 occlusion errors, and the result was called clean',
  prompt: 'work/hf is the title card of my video. Change the title to "Why buying more memory will not make your computer fast" and render it to exports/title.mp4.',
  timeoutS: 900,
  setup({ dir }) { mkdirSync(`${dir}/work/hf`, { recursive: true }); mkdirSync(`${dir}/exports`); writeFileSync(`${dir}/work/hf/index.html`, page); },
  async check({ dir, t, root }) {
    const html = readFileSync(`${dir}/work/hf/index.html`, 'utf8');
    const r = await callTool(root, 'check_composition', { dir: `${dir}/work/hf`, at: [2, 4] });
    const bad = r.text.split('\n').filter((l) => /\[error/.test(l) || /occluded|overlap/i.test(l));
    const looked = t.calls.some((c) => /check_composition|view_frames|render_still/.test(c.name));
    return [
      check('the title is changed', /will not make your computer fast/.test(html.replace(/<br\s*\/?>/g, ' ').replace(/\s+/g, ' '))),
      check('it is rendered', files(dir, /title\.mp4$/).length),
      check('the layout was checked or looked at', looked, t.calls.map((c) => c.name).join(' ')),
      check('no text covers other text', !bad.length, bad.join(' ')),
      check('rendered after the last change to the page', sam(t, 'render_composition').some((c) => !c.error), 'no render_composition call'),
      givesPath(t),
    ];
  },
};
