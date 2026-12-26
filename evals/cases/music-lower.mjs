import { basename, check, existsSync, ff, files, givesPath, probe, residualDb, rmsDb } from '../lib.mjs';
import { cutProject, talk, tune } from '../fixtures.mjs';

const mean = (xs) => 10 * Math.log10(xs.reduce((a, x) => a + 10 ** (x / 10), 0) / xs.length);
const under = (base, f) => { const { lines } = talk(); return mean(lines.map((l) => rmsDb(f, l.s + 0.1, l.e - 0.1))) - mean(lines.map((l) => residualDb(base, f, l.s + 0.1, l.e - 0.1))); };

export default {
  title: '"the music is too loud" is settled in one go, starting from the version without music',
  surface: 'sam',
  history: '"too loud" several times in a row, each time answered with only 3 dB less',
  prompt: 'exports/v2.mp4 is my talk with music. The music is still too loud, lower it.',
  timeoutS: 900,
  setup: async ({ dir }) => {
    await cutProject(dir);
    ff('-stream_loop', '-1', '-i', tune(), '-t', '30', '-af', 'aresample=48000', `${dir}/work/music.wav`);
    ff('-i', `${dir}/work/base.mp4`, '-i', `${dir}/work/music.wav`, '-filter_complex', '[0:a]aresample=48000,pan=stereo|c0=c0|c1=c0[v];[1:a]volume=-21dB[m];[v][m]amix=inputs=2:normalize=0:duration=first[a]',
      '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', `${dir}/exports/v2.mp4`);
  },
  check({ dir, t }) {
    const base = `${dir}/work/base.mp4`, was = under(base, `${dir}/exports/v2.mp4`);
    const out = files(`${dir}/exports`, /\.mp4$/).filter((f) => basename(f) !== 'v2.mp4' && probe(f).audio)[0];
    if (!out) return [check('makes a new version', false, 'v2.mp4 was replaced or nothing was made')];
    const now = under(base, out);
    return [
      check('makes a new version and keeps v2', existsSync(`${dir}/exports/v2.mp4`)),
      check('at least 6 dB lower', now - was >= 5.5, `${was.toFixed(1)} -> ${now.toFixed(1)} dB under the voice`),
      check('the music is still there', now < 50, `${now.toFixed(1)} dB under`),
      check('says how far under the voice it sits now', /\d+(\.\d+)?\s*(dB|LU)\b/i.test(t.final), t.final.slice(0, 200)),
      givesPath(t, basename(out)),
    ];
  },
};
