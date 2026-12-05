/** Word-timed transcripts with whisper.cpp, and the helpers edits are built on. */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { need, run, whisperModel } from './media.js';

export interface Word {
  /** The word as spoken, with its punctuation. */
  w: string;
  /** Start and end, seconds on the source clock. */
  s: number;
  e: number;
}

export interface Transcript {
  source: string;
  language: string;
  from: number;
  to?: number;
  words: Word[];
}

export async function transcribe(
  source: string,
  opts: { from?: number; to?: number; language?: string; signal?: AbortSignal; progress?: (m: string) => void } = {},
): Promise<Transcript> {
  const model = whisperModel();
  if (!model) throw new Error('No whisper model. Run the sam_status tool for the download command.');
  const tmp = mkdtempSync(join(tmpdir(), 'sam-tx-'));
  try {
    const wav = join(tmp, 'a.wav');
    const cut: string[] = [];
    if (opts.from) cut.push('-ss', String(opts.from));
    if (opts.to) cut.push('-to', String(opts.to));
    opts.progress?.('extracting audio');
    await run(need('ffmpeg'), ['-hide_banner', '-y', ...cut, '-i', source, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { signal: opts.signal });
    opts.progress?.('transcribing');
    const lang = opts.language ?? 'auto';
    await run(need('whisper'), ['-m', model, '-f', wav, '-l', lang, '-ml', '1', '-sow', '-oj', '-of', join(tmp, 'out'), '-t', '8', '-np'], {
      signal: opts.signal,
    });
    const j = JSON.parse(readFileSync(join(tmp, 'out.json'), 'utf8'));
    const off = opts.from ?? 0;
    const words: Word[] = [];
    for (const seg of j.transcription ?? []) {
      const text = String(seg.text ?? '').trim();
      if (!text || /^\[.*\]$/.test(text)) continue; // [BLANK_AUDIO], [Music]
      const s = seg.offsets.from / 1000 + off;
      const e = seg.offsets.to / 1000 + off;
      // whisper sometimes splits a word's punctuation into its own segment: glue it back.
      if (/^[.,!?;:%)"'…-]+$/.test(text) && words.length) {
        words[words.length - 1].w += text;
        words[words.length - 1].e = Math.max(words[words.length - 1].e, e);
        continue;
      }
      words.push({ w: text, s: round(s), e: round(Math.max(e, s + 0.05)) });
    }
    return { source, language: j.result?.language ?? lang, from: off, to: opts.to, words };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export const round = (x: number, p = 3) => Math.round(x * 10 ** p) / 10 ** p;

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9$%']/g, '');

/** First place `phrase` is said at or after `after` seconds: start of its first word and end of its last. */
export function findPhrase(words: Word[], phrase: string, after = 0) {
  const toks = phrase.split(/\s+/).map(norm).filter(Boolean);
  if (!toks.length) return undefined;
  const ws = words.map((w) => norm(w.w));
  for (let i = 0; i + toks.length <= ws.length; i++) {
    if (words[i].s < after - 0.01) continue;
    if (toks.every((t, k) => ws[i + k] === t)) return { start: words[i].s, end: words[i + toks.length - 1].e, index: i };
  }
  return undefined;
}

/** Plain text with a timestamp every few seconds: what an agent reads to choose cuts. */
export function timedText(words: Word[], every = 5): string {
  const out: string[] = [];
  let line: string[] = [];
  let mark = -Infinity;
  for (const w of words) {
    if (w.s - mark >= every) {
      if (line.length) out.push(line.join(' '));
      line = [`[${w.s.toFixed(2)}]`];
      mark = w.s;
    }
    line.push(w.w);
  }
  if (line.length) out.push(line.join(' '));
  return out.join('\n');
}

/** Pauses longer than `min` seconds between words: the safe places to cut. */
export function pauses(words: Word[], min = 0.35) {
  const out: Array<{ at: number; gap: number; after: string }> = [];
  for (let i = 1; i < words.length; i++) {
    const gap = words[i].s - words[i - 1].e;
    if (gap >= min) out.push({ at: round(words[i - 1].e + gap / 2), gap: round(gap), after: words[i - 1].w });
  }
  return out;
}

/** Caption groups: short lines that break on punctuation, pauses or length. */
export function captionGroups(words: Word[], maxWords = 4, maxGap = 0.45) {
  const groups: Array<{ s: number; e: number; words: string[] }> = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) groups.push({ s: cur[0].s, e: cur[cur.length - 1].e, words: cur.map((w) => w.w) });
    cur = [];
  };
  for (const w of words) {
    if (cur.length && (cur.length >= maxWords || w.s - cur[cur.length - 1].e > maxGap)) flush();
    cur.push(w);
    if (/[.!?,;:]$/.test(w.w)) flush();
  }
  flush();
  return groups;
}
