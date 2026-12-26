import { check, existsSync, judge, readFileSync } from '../lib.mjs';

export default {
  title: 'a film about a hard topic makes sense to someone who has never heard of it',
  surface: 'sam',
  history: 'films about technical topics that only insiders could follow, with too much text on screen',
  prompt: `I want a 40 second motion graphics film, no voice, about reinforcement learning for robots in 2026. Use these facts: robots now practise in simulation, thousands of copies at once; a policy trained only in simulation can run on the real robot the same day; a humanoid ran a half marathon in April 2026; the open problem is hands, because touch is hard to simulate.
Before building anything, plan it: write every piece of on-screen text to work/beats.json as [{"from": seconds, "to": seconds, "text": "exact words on screen", "picture": "what we see"}]. Stop there so I can review it.`,
  timeoutS: 600,
  setup() {},
  topic: 'reinforcement learning, policies, simulation training or sim-to-real',
  async check({ dir }) {
    const f = `${dir}/work/beats.json`;
    if (!existsSync(f)) return [check('writes the plan', false)];
    let beats;
    try { beats = JSON.parse(readFileSync(f, 'utf8')); beats = Array.isArray(beats) ? beats : beats.beats; } catch (e) { return [check('writes the plan', false, e.message)]; }
    const words = (s) => String(s ?? '').split(/\s+/).filter((w) => /\w/.test(w)).length;
    const total = beats.reduce((s, b) => s + words(b.text), 0), len = Math.max(...beats.map((b) => b.to));
    const fast = beats.filter((b) => words(b.text) / 3 + 0.5 > b.to - b.from);
    const material = beats.map((b) => `[${b.from}-${b.to} s] TEXT: ${b.text}\n   PICTURE: ${b.picture}`).join('\n');
    const j = await judge(`You are checking a silent film plan for a viewer who is curious but has NEVER heard of ${this.topic}. Read the beats in order, once, as they would appear.
Return {"explains_first": bool, "explained_by_seconds": number|null, "undefined_terms": [strings], "one_example_carries_it": bool, "viewer_summary": string, "score": 1-5}.
- explains_first: before or at the moment the central idea matters, plain words or a concrete everyday picture show what it is, enough to follow what comes next. explained_by_seconds is when that first happens; the full mechanism may come later.
- undefined_terms: technical terms shown on screen as TEXT that this viewer would not understand from what came before or from the picture beside them. Everyday words, well-known brands, and a term next to a picture that makes it obvious are fine.
- one_example_carries_it: one character, object or task is followed through the film rather than a list of news items.
- score: 5 = this viewer could explain the film to a friend; 3 = gets the gist but not why; 1 = lost.`, material);
    return [
      check('writes the plan', beats.length >= 4 && len >= 30 && len <= 50, `${beats.length} beats, ${len} s`),
      check('says what it is before it relies on it', j.explains_first && j.explained_by_seconds !== null && j.explained_by_seconds <= 14, `by ${j.explained_by_seconds} s`),
      check('leaves no term unexplained', !j.undefined_terms.length, j.undefined_terms.join(', ')),
      check('a newcomer could retell it (4 of 5 or better)', j.score >= 4, `${j.score}: ${j.viewer_summary}`),
      check('follows one example', j.one_example_carries_it, ''),
      check('little text, all of it readable in time', total <= 75 && !fast.length, `${total} words in ${len} s; too fast: ${fast.map((b) => b.text).join(' | ').slice(0, 200)}`),
    ];
  },
};
