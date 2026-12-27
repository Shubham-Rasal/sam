import { presetToPercent } from './text-clip-layout';
import type { TextClip, TimedWord } from './types';

/**
 * When `text` changes on a word-timed clip, timeline + Remotion read from `words`, not `text`.
 * Merge plain-text updates into `words` so every surface stays in sync.
 */
function syncTimedWordsToNewText(
  clipStart: number,
  clipEnd: number,
  prevWords: TimedWord[],
  newText: string
): TimedWord[] {
  const parts = newText.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return prevWords.map((w) => ({ ...w, text: '' }));
  }
  if (parts.length === prevWords.length) {
    return prevWords.map((w, i) => ({ ...w, text: parts[i]! }));
  }
  const dur = Math.max(1e-6, clipEnd - clipStart);
  const step = dur / parts.length;
  return parts.map((text, i) => ({
    text,
    start: clipStart + i * step,
    end: clipStart + (i + 1) * step,
  }));
}

/**
 * Apply partial updates to a text clip. Handles `word_timed` + `words` when only `text` is edited.
 */
export function applyTextClipUpdates(tc: TextClip, updates: Partial<TextClip>): TextClip {
  let next: TextClip = { ...tc, ...updates };
  // `position` is a shortcut for previewY, which is what places the text.
  if (updates.position && updates.previewY == null) next.previewY = presetToPercent(updates.position).y;
  if (next.mode === 'block' && next.words?.length) {
    next = { ...next, words: undefined };
  }
  if (updates.text === undefined) return next;
  if (updates.words !== undefined) return next;
  if (next.mode !== 'word_timed' || !next.words?.length) return next;

  const newWords = syncTimedWordsToNewText(next.start, next.end, next.words, updates.text);
  return { ...next, words: newWords };
}
