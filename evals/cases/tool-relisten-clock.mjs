import { check } from '../lib.mjs';
import { callTool } from '../mcp.mjs';
import { talk, talkVideo } from '../fixtures.mjs';

export default {
  title: 'transcribe from/to gives word times on the clip\'s own clock',
  surface: 'tool',
  history: 'three words in a row placed at 1229 s, 2458 s and 3687 s',
  async check({ dir, root }) {
    const line = talk().lines[2], from = line.s - 0.5, to = line.e + 0.5;
    const r = await callTool(root, 'transcribe', { path: talkVideo(), from, to, language: 'en', out: `${dir}/w.json` });
    const { readFileSync } = await import('node:fs');
    const words = r.error ? [] : JSON.parse(readFileSync(`${dir}/w.json`, 'utf8')).words;
    const inside = words.filter((w) => w.s >= from - 0.1 && w.e <= to + 0.3);
    return [
      check('hears the line', /billion/i.test(words.map((w) => w.w).join(' ')), r.text.slice(0, 200)),
      check('every word is inside the stretch asked for', words.length && inside.length === words.length, words.map((w) => `${w.w}@${w.s}`).join(' ')),
    ];
  },
};
