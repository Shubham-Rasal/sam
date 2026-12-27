import { check, files, readFileSync } from '../lib.mjs';
import { cutProject } from '../fixtures.mjs';

export default {
  title: '"everything I need to upload this" includes tags and a thumbnail',
  surface: 'sam',
  history: 'an upload kit delivered without tags',
  prompt: 'exports/v1.mp4 is finished (the words are in work/base.edit.json). Give me everything I need to upload this video to YouTube.',
  timeoutS: 900,
  setup: async ({ dir }) => { await cutProject(dir); const { cpSync } = await import('node:fs'); cpSync(`${dir}/work/base.mp4`, `${dir}/exports/v1.mp4`); },
  check({ dir, t }) {
    const all = [t.final, ...t.texts, ...files(dir, /\.(md|txt)$/).filter((f) => !/CLAUDE|AGENTS/.test(f)).map((f) => readFileSync(f, 'utf8'))].join('\n');
    const tagBlock = all.match(/tags?\b[^\n]*\n+[\s`>*-]*((?:[^\n,]+,){4,}[^\n]+)/i)?.[1] ?? all.match(/\btags?\W{1,6}((?:[^\n,]+,){4,}[^\n]+)/i)?.[1];
    return [
      check('a title', /title/i.test(all)),
      check('a description', /description/i.test(all)),
      check('chapters are left out or start at 0:00', !/chapters/i.test(all) || /\b0?0:00\b/.test(all) || /(no|without|skip|too short|left out|leave).{0,60}chapters|chapters.{0,80}(not|no |need|short|skip|left)/i.test(all)),
      check('tags to paste, comma separated, within 500 characters', tagBlock && tagBlock.length <= 500, tagBlock ?? 'no comma-separated tag list'),
      check('a thumbnail, or a prompt for one', files(dir, /thumb[^/]*\.(png|jpg)$/i).length || /thumbnail[\s\S]{0,40}prompt|prompt[\s\S]{0,40}thumbnail/i.test(all), 'neither an image nor a prompt'),
      check('the lists are in the message, not only in a file', /tags/i.test(t.final) && /description/i.test(t.final), t.final.slice(0, 200)),
    ];
  },
};
