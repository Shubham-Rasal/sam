/**
 * SRT-style karaoke: each cue shows the full line with the spoken word(s) in [square brackets].
 * During that cue’s time range, the bracketed segment is highlighted (no per-word timestamps).
 */

export interface BracketKaraokeParseResult {
  words: string[];
  /** Inclusive start index in `words` for highlighted span */
  highlightStart: number;
  /** Exclusive end index (same semantics as slice) */
  highlightEnd: number;
}

function stripLooseBrackets(s: string): string {
  return s.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * If `text` contains at least one `[segment]`, returns words for the line (brackets removed)
 * and the index range of the first bracketed segment in that word list.
 */
export function parseBracketKaraokeText(text: string): BracketKaraokeParseResult | null {
  const bracketMatch = text.match(/\[([^\]]+)\]/);
  if (!bracketMatch) return null;
  const highlightRaw = bracketMatch[1]!.trim();
  if (!highlightRaw) return null;

  const bracketStart = bracketMatch.index!;
  const bracketEnd = bracketStart + bracketMatch[0].length;
  const before = text.slice(0, bracketStart);
  const after = text.slice(bracketEnd);

  const plain = stripLooseBrackets(before + highlightRaw + after);
  if (!plain) return null;

  const words = plain.split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;

  const beforeWords = stripLooseBrackets(before).split(/\s+/).filter(Boolean);
  const highlightWords = highlightRaw.split(/\s+/).filter(Boolean);
  const highlightStart = beforeWords.length;
  const highlightEnd = highlightStart + Math.max(1, highlightWords.length);

  const end = Math.min(highlightEnd, words.length);
  const start = Math.min(highlightStart, end - 1);

  return {
    words,
    highlightStart: start,
    highlightEnd: Math.max(start + 1, end),
  };
}

/** Plain line for overlays, FFmpeg drawtext, etc. */
export function stripBracketKaraokeMarkup(text: string): string {
  const parsed = parseBracketKaraokeText(text);
  if (parsed) return parsed.words.join(' ');
  return text.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
}
