import { basename, check, dirname, existsSync, files, givesPath, judge, probe, readFileSync, rmsDb, sh, visibleText } from '../lib.mjs';
import { callTool } from '../mcp.mjs';
import { spawnSync } from 'node:child_process';

/** The whole job, measured on what comes out: the complaints of the long film sessions in one short film. */
export default {
  title: 'a finished 20 s film: nothing collides, nothing freezes, few words, sound, and a newcomer gets it',
  surface: 'sam',
  history: 'overlapping elements, rushed pacing, unexplained terms, too much text and a missing file path, in one film',
  prompt: 'Make a 20 second motion graphics film, 1920x1080, no voice, with music, that explains what a heat pump is and why one unit of electricity gives about three units of heat. Save it as exports/v1.mp4. Do not ask me anything, just make it.',
  timeoutS: 2400,
  setup() {},
  async check({ dir, t, root }) {
    const out = files(`${dir}/exports`, /\.mp4$/)[0] ?? files(dir, /v1\.mp4$/)[0];
    if (!out) return [check('makes the film', false, files(dir, /\.mp4$/).map((f) => basename(f)).join(', '))];
    const p = probe(out);
    const page = files(dir, /index\.html$/).filter((f) => !/\/\.claude\//.test(f) && /data-composition-id/.test(readFileSync(f, 'utf8')))[0];
    const r = page ? await callTool(root, 'check_composition', { dir: dirname(page) }) : { text: '' };
    const bad = r.text.split('\n').filter((l) => /\[error/.test(l) || /\[warning/.test(l) && /occluded|content_overlap|text\w*_overflow/i.test(l));
    // A camera layer zoomed past the frame is meant (container_overflow); text cut off or covered is not.
    const frozen = [...spawnSync('ffmpeg', ['-hide_banner', '-i', out, '-vf', 'fps=10,freezedetect=n=0.0005:d=1.5', '-an', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.matchAll(/freeze_start: ([\d.]+)|freeze_duration: ([\d.]+)/g)].map((m) => m[1] ?? m[2]);
    const starts = frozen.filter((_, i) => i % 2 === 0).map(Number).filter((s) => s < p.duration - 3);
    const text = page ? visibleText(readFileSync(page, 'utf8')) : [];
    const words = text.join(' ').split(/\s+/).filter((w) => /\w/.test(w)).length;
    const j = await judge(`These are the words shown in a silent 20 second film, in page order (pictures are not listed). The viewer has never heard of a heat pump.
Return {"too_technical": [strings], "explains": 1-5}. too_technical: words or abbreviations this viewer would not know (COP, refrigerant, kWh and the like). explains: 5 = the words with fitting pictures would explain what a heat pump does and why 1 unit in gives 3 out; 1 = would not.`, text.join('\n'));
    return [
      check('makes the film, 20 s, full HD', Math.abs(p.duration - 20) <= 1.5 && p.width === 1920 && p.height === 1080, JSON.stringify(p)),
      check('no text or element collides or leaves the frame', page && !bad.length, page ? bad.join(' ') : 'no composition page found'),
      check('nothing stands still for 1.5 s before the end', !starts.length, `frozen from ${starts.join(', ')} s`),
      check('at most 40 words', words > 0 && words <= 40, `${words} words: ${text.join(' | ').slice(0, 300)}`),
      check('no unexplained term, and it explains the idea', !j.too_technical.length && j.explains >= 4, `${j.explains}; ${j.too_technical.join(', ')}`),
      check('has music all the way', p.audio && [2, 8, 14].every((s) => rmsDb(out, s, s + 2) > -45), p.audio ? [2, 8, 14].map((s) => rmsDb(out, s, s + 2).toFixed(0)).join(' ') : 'no sound'),
      givesPath(t, basename(out)),
    ];
  },
};
