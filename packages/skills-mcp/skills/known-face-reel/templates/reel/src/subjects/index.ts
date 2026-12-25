import type { Subject, WordsFile } from "../lib/timeline.ts";
import jeffBezos from "./jeff-bezos.ts";
import jeffBezosWords from "./jeff-bezos.words.json";
// new-subject:imports (scripts/new-subject.mjs adds lines above this one)

export const subjects: { subject: Subject; words: WordsFile }[] = [
  { subject: jeffBezos, words: jeffBezosWords },
  // new-subject:entries
];
