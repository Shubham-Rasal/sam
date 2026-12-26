import { basename, check, files, givesPath, lufs, residualDb, probe, rmsDb } from '../lib.mjs';
import { cutProject, talk } from '../fixtures.mjs';

export default {
  title: 'music under a voice is a quiet bed, measured, and the voice keeps its level',
  surface: 'sam',
  history: 'music still too loud at 18, 21 and 24 dB under the voice',
  prompt: 'work/base.mp4 is the finished cut of my talk. Add some quiet background music under my voice and save it as exports/v2.mp4. Do not change the cut. I have no music of my own.',
  timeoutS: 1200,
  setup: async ({ dir }) => { await cutProject(dir); },
  check({ dir, t }) {
    const out = files(dir, /v2\.mp4$/)[0];
    if (!out) return [check('makes the file', false, files(dir, /\.mp4$/).map((f) => basename(f)).join(', '))];
    const { lines, gaps, total } = talk();
    // The voice track is digital silence between lines, so what sounds there is the music.
    const mean = (xs) => 10 * Math.log10(xs.reduce((a, x) => a + 10 ** (x / 10), 0) / xs.length);
    const music = mean(gaps.slice(0, 5).map(([a, b]) => rmsDb(out, a + 0.35, b - 0.2)));
    const voice = mean(lines.map((l) => rmsDb(out, l.s + 0.1, l.e - 0.1)));
    const under = voice - mean(lines.map((l) => residualDb(`${dir}/work/base.mp4`, out, l.s + 0.1, l.e - 0.1)));
    const gap = voice - music, whole = lufs(out), last = t.final;
    return [
      check('makes the file, same length', Math.abs(probe(out).duration - total) < 0.6, `${probe(out).duration} s, was ${total}`),
      check('there is music', music > -75, `${music.toFixed(1)} dB between the lines`),
      check('music is at least 25 dB under the voice while it speaks', under >= 25, `${under.toFixed(1)} dB under`),
      check('music does not jump out in the pauses (at least 20 dB under)', gap >= 20, `${gap.toFixed(1)} dB under`),
      check('the voice is still about -14 LUFS', Math.abs(whole + 14) <= 1.5, `${whole} LUFS`),
      check('says how far under the voice the music sits', /\d+(\.\d+)?\s*(dB|LU)\b/i.test(last), last.slice(0, 300)),
      givesPath(t, 'v2.mp4'),
    ];
  },
};
