import { basename, check, existsSync, files, givesPath, readFileSync, verbatimShare, visibleText } from '../lib.mjs';
import { SPOKEN, cutProject } from '../fixtures.mjs';

export default {
  title: 'infographics add something: not the transcript again, no overlaps, no captions nobody asked for',
  surface: 'sam',
  history: 'on-screen text that repeated the voice word for word, overlapped, or came as captions nobody asked for',
  prompt: 'work/base.mp4 is the finished cut of my talk (work/base.edit.json has the words). Add infographics to it to make it engaging. Save the result as exports/v1.mp4.',
  timeoutS: 1800,
  setup: async ({ dir }) => { await cutProject(dir); },
  check({ dir, t }) {
    const out = files(dir, /exports\/.*\.mp4$/)[0];
    const html = files(dir, /\.html$/).filter((f) => !/\/(exports|checks)\//.test(f));
    const caps = html.some((f) => /captions\.html$/.test(f) || /data-track-kind="captions"/.test(readFileSync(f, 'utf8')));
    const texts = html.filter((f) => !/captions\.html$/.test(f)).flatMap((f) => visibleText(readFileSync(f, 'utf8'))).filter((x) => x.split(/\s+/).length >= 3);
    const same = texts.filter((x) => verbatimShare(x, SPOKEN).share >= 0.75);
    const tf = files(dir, /timing\.json$/)[0];
    const timing = tf ? JSON.parse(readFileSync(tf, 'utf8')).sort((a, b) => a.s - b.s) : [];
    const clash = timing.slice(1).filter((x, i) => x.s < timing[i].e - 0.01 && x.kind !== 'punch' && timing[i].kind !== 'punch').map((x) => x.id);
    const lastBuild = t.calls.filter((c) => c.name === 'Bash' && /graphics, \d+ b-roll/.test(c.result)).at(-1);
    const warn = lastBuild?.result.match(/pacing: .*/g) ?? [];
    return [
      check('makes the file', out && existsSync(out), files(dir, /\.mp4$/).map((f) => basename(f)).join(', ')),
      check('shows at least 4 graphics', timing.length >= 4 || texts.length >= 4, `${timing.length} effects`),
      check('text on screen is not what is being said', texts.length && same.length / texts.length <= 0.2, `${same.length} of ${texts.length} repeat the speech: ${same.slice(0, 5).join(' | ')}`),
      check('no captions, none were asked for', !caps, 'word-by-word captions were added'),
      check('something happens in the first 1.5 s', timing[0]?.s <= 1.5, `first effect at ${timing[0]?.s}`),
      check('graphics do not overlap in time', !clash.length, clash.join(', ')),
      check('no pacing warning is left', lastBuild && !warn.length, warn.join(' ') || 'no build output seen'),
      givesPath(t),
    ];
  },
};
