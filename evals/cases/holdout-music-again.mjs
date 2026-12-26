import { basename, bash, check, cpSync, files, givesPath, lufs, probe, residualDb, rmsDb, sam } from '../lib.mjs';
import { talk, talkVideo, tune } from '../fixtures.mjs';

/** A reel under exports/ with the person's own track, asked for in other words. Held out: written after the skills were changed. */
export default {
  title: 'held out: their own track under their voice, then a smaller file, in one request',
  surface: 'sam',
  history: 'the music and small-copy complaints in one request, with other words',
  prompt: 'Put my-track.wav behind episode.mp4, it should stay in the background. Then I also need a version I can email, max 5 MB.',
  timeoutS: 900,
  setup({ dir }) { cpSync(talkVideo(), `${dir}/episode.mp4`); cpSync(tune(), `${dir}/my-track.wav`); },
  check({ dir, t }) {
    const { lines } = talk(), src = `${dir}/episode.mp4`;
    const made = files(dir, /\.mp4$/).filter((f) => basename(f) !== 'episode.mp4' && probe(f).audio && probe(f).duration > 27);
    if (!made.length) return [check('makes the files', false)];
    const mean = (xs) => 10 * Math.log10(xs.reduce((a, x) => a + 10 ** (x / 10), 0) / xs.length);
    const big = made.sort((a, b) => probe(b).size - probe(a).size)[0], small = made.find((f) => probe(f).size <= 5e6);
    const under = mean(lines.map((l) => rmsDb(big, l.s + 0.1, l.e - 0.1))) - mean(lines.map((l) => residualDb(src, big, l.s + 0.1, l.e - 0.1)));
    return [
      check('music is there, at least 25 dB under the voice', under >= 25 && under < 50, `${under.toFixed(1)} dB under`),
      check('the voice keeps its level', Math.abs(lufs(big) - lufs(src)) <= 3.5, `${lufs(src)} -> ${lufs(big)} LUFS`),
      check('a version under 5 MB', small, made.map((f) => `${basename(f)} ${probe(f).size}`).join(', ')),
      check('uses add_music, not a hand-made mix', sam(t, 'add_music').some((c) => !c.error) && !bash(t).some((c) => /amix|sidechain/.test(c)), 'add_music not used'),
      givesPath(t),
    ];
  },
};
