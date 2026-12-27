/** Write a film as a HyperFrames project, by the book: timed <video>/<audio> tags and one paused GSAP timeline. */
import { constants, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASSETS, HERE } from './films.mjs';

export function writeProject(film, dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'assets'), { recursive: true });
  for (const n of new Set([...film.videos, ...film.audios].map((m) => m.src).concat('gsap.min.js', 'sans.ttf'))) copyFileSync(join(ASSETS, n), join(dir, 'assets', n), constants.COPYFILE_FICLONE);
  const src = readFileSync(join(HERE, 'scene.js'), 'utf8').replace(/^export /gm, '');
  const css = readFileSync(join(HERE, 'scene.js'), 'utf8').match(/CSS = `([^`]*)`/)[1];
  const at = (m) => `data-start="${+m.start.toFixed(4)}" data-duration="${+m.dur.toFixed(4)}" data-media-start="${m.from}"`;
  const { audios, ...picture } = film; // sound lives only in <audio> tags
  writeFileSync(join(dir, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${film.id}</title>
<script src="assets/gsap.min.js"></script>
<style>@font-face{font-family:BenchSans;src:url(assets/sans.ttf);font-weight:100 900}
*{margin:0}body{background:#07070c}#root{position:relative;width:100%;height:100%;overflow:hidden}${css}</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-width="${film.width}" data-height="${film.height}" data-duration="${+film.dur.toFixed(4)}" data-fps="${film.fps}">
<div class="stage"><div id="layer" style="position:absolute;inset:0">
${film.videos.map((v, i) => `<div class="vw" id="w${i}"><video id="v${i}" src="assets/${v.src}" muted playsinline ${at(v)} data-track-index="${i}"></video></div>`).join('\n')}
</div><div class="over" id="over"></div></div>
${audios.map((a, i) => `<audio id="a${i}" src="assets/${a.src}" ${at(a)} data-volume="${a.gain}" data-track-index="${100 + i}"></audio>`).join('\n')}
</div>
<script>
${src}
const film=${JSON.stringify(picture)};
const draw=createScene(film,{over:document.getElementById('over'),layer:document.getElementById('layer'),wraps:film.videos.map((_,i)=>document.getElementById('w'+i))});
const clock={t:0},tl=gsap.timeline({paused:true});
tl.to(clock,{t:film.dur,duration:film.dur,ease:'none',onUpdate:()=>draw(clock.t)},0);
draw(0);
window.__timelines['main']=tl;
</script></body></html>`);
}
