/**
 * Sound-only re-rendering: which edits keep the picture, which must not, and (with HyperFrames installed) that the
 * reused picture is untouched and its sound is the same as a full render's.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT = mkdtempSync(join(tmpdir(), 'sam-picture-test-'));
process.env.SAM_HOME = join(OUT, 'home');
const { findPicture, pictureKey, rememberPicture, renderSoundOnly } = await import('../src/picture.js');
const { bins, need, run } = await import('../src/media.js');
const { childEnv } = await import('../src/platform.js');
Object.assign(process.env, childEnv()); // the test runs ffmpeg by name, and finds it where Sam does

let failures = 0;
const ok = (cond: unknown, msg: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
};
const ff = (...args: string[]) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

const base = join(OUT, 'base');
mkdirSync(join(base, 'assets'), { recursive: true });
ff('-f', 'lavfi', '-i', 'sine=220:d=4:r=48000', '-af', 'volume=0.3', join(base, 'assets/bed.wav'));
ff('-f', 'lavfi', '-i', 'sine=330:d=4:r=48000', '-af', 'volume=0.3', join(base, 'assets/other.wav'));
ff('-f', 'lavfi', '-i', 'sine=900:d=0.4:r=48000', join(base, 'assets/pop.wav'));
writeFileSync(join(base, 'index.html'), `<!doctype html>
<html><head><meta charset="utf-8"><script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
<style>body{margin:0;background:#111}#r{position:relative;width:640px;height:360px;overflow:hidden}#b{position:absolute;left:20px;top:120px;font:48px sans-serif;color:#fff}</style></head><body>
<div id="r" data-composition-id="main" data-start="0" data-duration="4" data-width="640" data-height="360">
  <div id="b" class="clip" data-start="0" data-duration="4" data-track-index="0">Hello</div>
  <audio id="music" src="assets/bed.wav" data-start="0" data-duration="4" data-track-index="2" data-volume="0.5"></audio>
  <audio id="p1" src="assets/pop.wav" data-start="1.337" data-duration="0.4" data-track-index="3" data-volume="0.8"></audio>
</div>
<script>window.__timelines=window.__timelines||{};const tl=gsap.timeline({paused:true});tl.fromTo('#b',{x:0},{x:300,duration:4,ease:'none'},0);window.__timelines.main=tl;</script>
</body></html>`);

let n = 0;
const variant = (edit: (html: string) => string, more?: (dir: string) => void) => {
  const d = join(OUT, `v${n++}`);
  cpSync(base, d, { recursive: true });
  writeFileSync(join(d, 'index.html'), edit(readFileSync(join(d, 'index.html'), 'utf8')));
  more?.(d);
  return d;
};
const key = (d: string, settings: unknown = 1) => pictureKey(d, join(OUT, 'x.mp4'), settings);
const same = (h: string) => h;
const k = await key(base);
const louder = variant((h) => h.replace('data-volume="0.5"', 'data-volume="0.1"'));

ok(k && (await key(louder)) === k, 'a volume change keeps the picture');
ok((await key(variant((h) => h.replace('assets/bed.wav', 'assets/other.wav')))) === k, 'another music file keeps it');
ok((await key(variant((h) => h.replace(/ *<audio id="p1".*\n/, '')))) === k, 'a removed effect keeps it');
ok((await key(variant(same, (d) => cpSync(join(d, 'assets/other.wav'), join(d, 'assets/bed.wav'))))) === k, 'a re-mixed music file keeps it');
ok((await key(variant((h) => h.replace('Hello', 'Hullo')))) !== k, 'changed text does not');
ok((await key(variant((h) => h.replace('x:300', 'x:310')))) !== k, 'changed motion does not');
ok((await key(variant((h) => h.replace('data-duration="4" data-width', 'data-duration="3" data-width')))) !== k, 'a changed length does not');
ok((await key(base, 2)) !== k, 'other render settings do not');
ok(!(await key(variant((h) => h.replace('<style>', '<style>/*url("C:/Users/me/bg.png")*/')))), 'a file on another drive gives no key');
const gen = (name: string, text: string) => (d: string) => {
  mkdirSync(join(d, 'gen'), { recursive: true });
  writeFileSync(join(d, 'gen', name), text);
};
ok((await key(variant(same, gen('music.html', '<audio src="assets/bed.wav" data-volume="0.2"></audio>\n')))) === k, 'a snippet of only audio tags keeps it');
ok((await key(variant(same, gen('sfx.json', '[["pop",1.3]]')))) === k, 'JSON the film never loads keeps it');
const loads = variant((h) => h.replace('</body>', '<script>fetch("gen/data.json")</script></body>'), gen('data.json', '[1]'));
const k0 = await key(loads);
gen('data.json', '[2]')(loads);
ok(k0 && (await key(loads)) !== k0, 'JSON the film loads does not');
const inside = variant(same);
writeFileSync(join(inside, 'index.html'), readFileSync(join(inside, 'index.html'), 'utf8').replace('</body>', `<img src="${realpathSync(inside)}/assets/a.png"></body>`));
ok(await key(inside), 'a full path inside the project is fine');
const none = async (d: string, why: string) => ok((await key(d)) === undefined, `always drawn in full: ${why}`);
await none(variant((h) => h.replace('window.__timelines.main', "tl.to('#music',{volume:0},3);window.__timelines.main")), 'a script moves the volume');
await none(variant((h) => h.replace('</body>', '<script>new AudioContext()</script></body>')), 'a script listens to the sound');
await none(variant((h) => h.replace('</body>', '<img src="/Users/someone/a.png"></body>')), 'a file outside the project by full path');
await none(variant((h) => h.replace('</body>', '<img src="../a.png"></body>')), 'a file outside the project by relative path');
const wave = variant((h) => h.replace('</body>', '<script>fetch("assets/bed.wav")</script></body>'));
const k1 = await key(wave);
cpSync(join(wave, 'assets/other.wav'), join(wave, 'assets/bed.wav'));
ok(k1 && (await key(wave)) !== k1, 'a sound the picture is drawn from counts as picture');

const film = join(OUT, 'film.mp4');
writeFileSync(film, 'x');
rememberPicture(k!, film);
ok(findPicture(k!) === film, 'finds the earlier render');
writeFileSync(film, 'another file');
ok(findPicture(k!) === undefined, 'forgets a render that was replaced');

if (bins.hyperframes()) {
  const render = (d: string, o: string) => run(need('hyperframes'), ['render', d, '-o', o, '-q', 'draft', '--quiet']);
  const [before, fast, full] = ['before', 'fast', 'full'].map((x) => join(OUT, `${x}.mp4`));
  await render(base, before);
  await render(louder, full);
  ok(await renderSoundOnly(louder, before, fast), 'mixes the new sound onto the earlier picture');
  const md5 = (f: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v', '-c', 'copy', '-f', 'md5', '-'], { encoding: 'utf8' });
  ok(md5(fast) === md5(before), 'the picture is the same stream');
  const peak = (a: string, b: string) => {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-i', a, '-i', b, '-filter_complex', '[1:a]volume=-1[n];[0:a][n]amix=inputs=2:normalize=0:duration=shortest,volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
    return Number(r.stderr.match(/max_volume: (-?[\d.]+)/)?.[1]);
  };
  ok(peak(fast, full) < -80, `the sound is the full render's (difference peaks at ${peak(fast, full)} dB)`);
  ok(peak(fast, before) > -40, 'and not the earlier one');
  const recoloured = variant((h) => h.replace('#111', '#eee'));
  ok(!(await renderSoundOnly(recoloured, before, join(OUT, 'no.mp4'))), 'refuses a picture that does not match');
} else console.log('skip rendering: hyperframes is not installed');

rmSync(OUT, { recursive: true, force: true });
console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
