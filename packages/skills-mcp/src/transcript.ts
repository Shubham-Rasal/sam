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

export interface TranscriptExtra {
  /** Stretches over 0.6 s where someone is clearly talking but no word was written: re-listen before keeping. */
  unheard: Array<[number, number]>;
}

/** Mean level (dB) of each 20 ms of a 16 kHz mono 16-bit wav. */
function levels(wav: string): Float64Array {
  const buf = readFileSync(wav);
  let off = 12;
  while (off < buf.length - 8 && buf.toString('ascii', off, off + 4) !== 'data') off += 8 + buf.readUInt32LE(off + 4);
  const data = off + 8;
  const n = Math.floor((buf.length - data) / 2);
  const step = 320;
  const out = new Float64Array(Math.ceil(n / step));
  for (let f = 0; f < out.length; f++) {
    let sum = 0;
    const a = f * step, b = Math.min(n, a + step);
    for (let i = a; i < b; i++) {
      const v = buf.readInt16LE(data + i * 2) / 32768;
      sum += v * v;
    }
    out[f] = 10 * Math.log10(sum / Math.max(1, b - a) + 1e-10);
  }
  return out;
}

const FRAME = 0.02;
/** Quiet put before the audio, s: whisper drops the first word of a clip that starts talking at 0. With 0.5 it often
 *  leaves out all punctuation, which captions break on; 0.25 kept both in tests. */
const LEAD = 0.25;

export async function transcribe(
  source: string,
  opts: { from?: number; to?: number; language?: string; signal?: AbortSignal; progress?: (m: string) => void } = {},
): Promise<Transcript & TranscriptExtra> {
  const model = whisperModel();
  if (!model) throw new Error('No whisper model. Run the sam_status tool for the download command.');
  const tmp = mkdtempSync(join(tmpdir(), 'sam-tx-'));
  try {
    const wav = join(tmp, 'a.wav');
    const cut: string[] = [];
    if (opts.from) cut.push('-ss', String(opts.from));
    if (opts.to) cut.push('-to', String(opts.to));
    opts.progress?.('extracting audio');
    await run(need('ffmpeg'), ['-hide_banner', '-y', ...cut, '-i', source, '-vn', '-af', `adelay=${LEAD * 1000}:all=1`, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { signal: opts.signal });
    opts.progress?.('transcribing');
    const lang = opts.language ?? 'auto';
    // -dtw aligns every token to the audio: whisper's own segment times drift by up to half a second.
    const dtw = /large-v3-turbo/.test(model) ? 'large.v3.turbo' : /large-v3/.test(model) ? 'large.v3' : /medium/.test(model) ? 'medium' : /small/.test(model) ? 'small' : /base/.test(model) ? 'base' : 'tiny';
    const args = ['-m', model, '-f', wav, '-l', lang, '-np', '-sow', '-dtw', dtw + (/\.en\.bin$/.test(model) ? '.en' : ''), '-nfa', '-ojf', '-of', join(tmp, 'out'), '-t', '8'];
    await run(need('whisper'), args, { signal: opts.signal });
    const j = JSON.parse(readFileSync(join(tmp, 'out.json'), 'utf8'));
    const start0 = opts.from ?? 0;
    const off = start0 - LEAD;
    const lv = levels(wav);
    const sorted = Array.from(lv.subarray(Math.round(LEAD / FRAME))).filter(Number.isFinite).sort((a, b) => a - b);
    // Speech sits well above the room: call a frame voiced when it is near the typical speech level.
    const floor = sorted[Math.floor(sorted.length * 0.1)] ?? -60;
    const speech = sorted[Math.floor(sorted.length * 0.7)] ?? -20;
    const threshold = Math.max(floor + 10, speech - 14, -50);
    const voiced = (f: number) => f >= 0 && f < lv.length && lv[f] > threshold;

    // Tokens -> words. A token starting with a space starts a word; special tokens ([_BEG_], [_TT_...]) are skipped.
    const raw: Array<{ w: string; s: number; p: number }> = [];
    let lastSegEnd = -1;
    const seen = new Set<string>();
    for (const seg of j.transcription ?? []) {
      const key = `${seg.offsets.from}|${String(seg.text).trim()}`;
      if (seen.has(key) || seg.offsets.to <= lastSegEnd - 1500) continue; // a repeated (hallucinated) segment
      seen.add(key);
      lastSegEnd = Math.max(lastSegEnd, seg.offsets.to);
      for (const t of seg.tokens ?? []) {
        const txt: string = t.text ?? '';
        if (/^\[.*\]$/.test(txt.trim())) continue;
        const at = t.t_dtw >= 0 ? t.t_dtw / 100 : t.offsets.from / 1000;
        if (txt.startsWith(' ') || !raw.length) raw.push({ w: txt.trim(), s: at, p: t.p ?? 1 });
        else raw[raw.length - 1].w += txt;
      }
    }
    // Glue lone punctuation onto the word before; drop empties.
    const ws: Array<{ w: string; s: number }> = [];
    for (const r of raw) {
      if (!r.w) continue;
      if (/^[^A-Za-z0-9$%]+$/.test(r.w) && ws.length) ws[ws.length - 1].w += r.w;
      else ws.push({ w: r.w, s: r.s });
    }
    // Starts must not go backwards. End = the last voiced frame before the next word starts.
    const words: Word[] = [];
    const total = lv.length * FRAME;
    let before = LEAD - 0.02; // the previous word's start, on this extract's clock (words[] is on the source clock); no word is in the lead
    for (let i = 0; i < ws.length; i++) {
      const s = Math.max(ws[i].s, before + 0.02);
      before = s;
      const next = i + 1 < ws.length ? Math.max(ws[i + 1].s, s + 0.06) : Math.min(total, s + 1.2);
      // Walk forward from the onset to the first silence of 0.12 s or more (a stop consonant is shorter).
      const nextF = Math.floor(next / FRAME);
      let f = Math.floor((s + 0.06) / FRAME);
      let quiet = 0;
      for (; f < nextF; f++) {
        quiet = voiced(f) ? 0 : quiet + 1;
        if (quiet >= 6) break;
      }
      const e = f >= nextF ? next : Math.min(next, (f - quiet + 1) * FRAME + 0.04);
      words.push({ w: ws[i].w, s: round(Math.max(start0, s + off)), e: round(Math.max(e, s + 0.06) + off) });
    }
    // The aligner marks a word where its sound settles, which after a pause is up to 0.6 s late ("Writing", "every").
    // Walk back from the mark to where the sound really starts, or a cut there clips the first syllable.
    // Soft consonants (s, sh, f, w) are well below the voice, so this listens lower than `voiced`.
    const soft = Math.max(floor + 10, speech - 24, -55);
    const heard = (f: number) => f >= 0 && f < lv.length && lv[f] > soft;
    // Whisper likes to end a silent tail with "Thank you.": drop words with no sound anywhere near them.
    if (soft < speech - 12) {
      for (let i = words.length - 1; i >= 0; i--) {
        let sound = false;
        for (let f = Math.floor((words[i].s - off - 0.25) / FRAME); f * FRAME <= words[i].e - off + 0.25 && !sound; f++) sound = heard(f);
        if (!sound) words.splice(i, 1);
      }
    }
    for (let i = 0; i < words.length; i++) {
      const s = words[i].s - off;
      const min = Math.max(LEAD, s - 0.7, i ? words[i - 1].e - off + 0.02 : 0);
      if (s - min < 0.04) continue;
      let start = s;
      for (let f = Math.floor(s / FRAME), quiet = 0; f * FRAME >= min && quiet < 6; f--) {
        if (heard(f)) { start = f * FRAME; quiet = 0; } else quiet++;
      }
      // A little air: a soft consonant (s, f, h, w) starts below the speech level.
      if (start < s) words[i].s = round(Math.max(min, start - 0.04) + off);
    }
    // Speech with no words: runs of voiced frames longer than 0.6 s that no word covers.
    const unheard: Array<[number, number]> = [];
    let wi = 0, runStart = -1;
    for (let f = 0; f <= lv.length; f++) {
      const t = f * FRAME + off;
      while (wi < words.length && words[wi].e < t) wi++;
      const covered = wi < words.length && words[wi].s <= t + 0.1;
      const v = f < lv.length && voiced(f) && !covered;
      if (v && runStart < 0) runStart = t;
      if (!v && runStart >= 0) {
        if (t - runStart > 0.6) unheard.push([round(runStart, 2), round(t, 2)]);
        runStart = -1;
      }
    }
    return { source, language: j.result?.language ?? lang, from: start0, to: opts.to, words, unheard };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export const round = (x: number, p = 3) => Math.round(x * 10 ** p) / 10 ** p;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9$%']/g, '');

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
export function captionGroups(words: Word[], maxWords = 3, maxGap = 0.45) {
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
