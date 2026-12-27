import { check } from '../lib.mjs';
import { beeps } from '../fixtures.mjs';
import { clip, edits, holes, read, spanOf, spec } from './editor-cut-silences.mjs';

export default {
  title: 'timed comments: cut a stretch, slow one down, fade the end',
  surface: 'editor',
  history: 'a cut left a hole that took four more calls to close',
  prompt: 'Comments on the video:\n- From 0:01.00 to 0:01.60: cut this\n- From 0:04.00 to 0:06.00: slow this down to half speed\n- From 0:08.00 to 0:09.00: fade out',
  timeoutS: 600,
  setup: ({ dir }) => spec(dir, [clip('c1', beeps(), 0, 9, 0)]),
  check({ dir, t }) {
    const s = read(dir), slow = s.clips.filter((c) => c.speed && Math.abs(c.speed - 0.5) < 0.01);
    const kept = (at) => s.clips.some((c) => c.start < at && c.end > at);
    const last = [...s.clips].sort((a, b) => a.timelineStart - b.timelineStart).at(-1);
    return [
      check('the stretch is cut', !kept(1.3) && kept(0.8) && kept(1.8), s.clips.map((c) => `${c.start}-${c.end}@${c.timelineStart}`).join(' ')),
      check('the right stretch is slow', slow.length === 1 && Math.abs(slow[0].start - 4) < 0.1 && Math.abs(slow[0].end - 6) < 0.1, slow.map((c) => `${c.start}-${c.end}`).join(' ')),
      check('no holes, right length', holes(s).length === 0 && Math.abs(spanOf(s) - 10.4) < 0.15, `length ${spanOf(s).toFixed(2)} (10.4 expected), holes ${holes(s).join(', ')}`),
      check('the end fades', last?.outTransition?.type && last.outTransition.type !== 'none', JSON.stringify(last?.outTransition)),
      check('takes at most 8 edits', edits(t).length <= 8, `${edits(t).length} edits: ${edits(t).map((c) => c.name.slice(17)).join(', ')}`),
    ];
  },
};
