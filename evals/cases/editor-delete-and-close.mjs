import { check } from '../lib.mjs';
import { beeps } from '../fixtures.mjs';
import { clip, edits, holes, read, spanOf, spec } from './editor-cut-silences.mjs';

export default {
  title: 'deleting a clip and closing the gap does not take a move per clip',
  surface: 'editor',
  history: 'the agent closed gaps by moving about 25 later clips by hand',
  prompt: 'Delete the second clip and close the gap.',
  timeoutS: 420,
  setup: ({ dir }) => spec(dir, Array.from({ length: 8 }, (_, i) => clip(`c${i + 1}`, beeps(), i, i + 1.1, +(i * 1.1).toFixed(3)))),
  check({ dir, t }) {
    const s = read(dir);
    return [
      check('the clip is gone, the others stay', s.clips.length === 7 && !s.clips.some((c) => c.id === 'c2'), s.clips.map((c) => c.id).join(' ')),
      check('the gap is closed', holes(s).length === 0 && Math.abs(spanOf(s) - 7.7) < 0.1, `length ${spanOf(s).toFixed(2)}, holes ${holes(s).join(', ')}`),
      check('takes at most 2 edits', edits(t).length > 0 && edits(t).length <= 2, `${edits(t).length} edits: ${edits(t).map((c) => c.name.slice(17)).join(', ')}`),
    ];
  },
};
