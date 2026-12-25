// Pure timing logic. No React here: the Node scripts (audio mix, cue sheet, checks) import this file too.
export type Word = { w: string; s: number; e: number; seg: string };
export type WordsFile = { duration: number; words: Word[] };
export type SfxCue = { id: string; /** phrase, "cut" (shot start, default) or "end" */ on?: string; /** seconds */ off?: number; /** dB */ gain?: number };
export type Shot = {
  /** Phrase in the script this shot starts on, or "@12.5" for absolute seconds. Phrases are searched in order. */
  cue: string;
  scene: string;
  props?: Record<string, unknown>;
  /** Entry transition */
  in?: "cut" | "punch" | "whipL" | "whipR" | "whipU" | "rgb" | "flash" | "spin";
  /** Auto captions: false = the scene draws its own type */
  caption?: false | "center" | "low";
  /** frames the cut leads the word by */
  lead?: number;
  sfx?: SfxCue[];
};
export type Segment = {
  id: string; text: string;
  /** Target start in seconds. Omit to follow the previous line. */
  at?: number;
  /** "main" narrator, or another raw file such as "quote" / "signoff" */
  voice?: string;
};
export type MusicEdit = { src: number; at: number; dur: number; gain?: number; lowpass?: number; fadeIn?: number; fadeOut?: number; /** dB on the whole mix, voice included, while this piece plays: the quiet parts make the hits land */ ride?: number };
export type Subject = {
  id: string; name: string; duration: number;
  preflight: { knownFace: string; stakes: string; tension: string; hook: { line: string; paradox?: string; contrarian?: string; curiosityGap?: string }; slipperySlide: string; what: string; how: string; openLoop: string };
  voices: Record<string, { voiceId: string; model: string; direction: string }>;
  segments: Segment[];
  music: { prompt: string; bpm: number; edit: MusicEdit[] };
  highlights: Record<string, string>;
  brand: { name: string; showName: boolean };
  shots: Shot[];
};
export type ResolvedShot = Shot & { index: number; from: number; dur: number; start: number; end: number };

export const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "");
export const tokens = (s: string) => s.split(/[\s]+/).map(norm).filter(Boolean);

export const findPhrase = (words: Word[], phrase: string, fromIdx = 0): number => {
  const t = tokens(phrase);
  for (let i = fromIdx; i <= words.length - t.length; i++) if (t.every((x, k) => norm(words[i + k].w) === x)) return i;
  return -1;
};

export const resolveShots = (subject: Subject, file: WordsFile, fps: number): ResolvedShot[] => {
  let idx = 0;
  const starts = subject.shots.map((shot, n) => {
    if (shot.cue.startsWith("@")) return parseFloat(shot.cue.slice(1));
    const i = findPhrase(file.words, shot.cue, idx);
    if (i < 0) throw new Error(`Shot ${n} (${shot.scene}): cue "${shot.cue}" not found in the script after word ${idx} ("${file.words[idx]?.w}")`);
    idx = i + 1;
    return n === 0 ? 0 : Math.max(0, file.words[i].s - (shot.lead ?? 2) / fps);
  });
  const total = Math.round(subject.duration * fps);
  return subject.shots.map((shot, index) => {
    const from = Math.round(starts[index] * fps);
    const next = index + 1 < starts.length ? Math.round(starts[index + 1] * fps) : total;
    if (next <= from) throw new Error(`Shot ${index} (${shot.cue}) has no duration`);
    return { ...shot, index, from, dur: next - from, start: from / fps, end: next / fps };
  });
};

/** Seconds of a phrase, preferring a match inside [start,end]. */
export const phraseTime = (words: Word[], phrase: string, start: number, end: number): number | null => {
  const lo = words.findIndex((w) => w.s >= start - 0.25);
  if (lo < 0) return null;
  const i = findPhrase(words, phrase, lo);
  return i < 0 || words[i].s > end + 0.05 ? null : words[i].s;
};

export type ResolvedCue = { t: number; id: string; gain: number; shot: number; why: string };
export const resolveSfx = (shots: ResolvedShot[], words: Word[]): ResolvedCue[] =>
  shots.flatMap((sh) => (sh.sfx ?? []).map((c) => {
    const on = c.on ?? "cut";
    let t = on === "cut" ? sh.start : on === "end" ? sh.end : phraseTime(words, on, sh.start, sh.end);
    if (t === null) throw new Error(`Shot ${sh.index} (${sh.cue}): sfx phrase "${on}" is not spoken in this shot`);
    t += c.off ?? 0;
    return { t: Math.max(0, t), id: c.id, gain: c.gain ?? 0, shot: sh.index, why: on };
  })).sort((a, b) => a.t - b.t);

/** "img/x" -> .jpg, "img/x.cut" -> .png, "clips/x" -> .mp4. An explicit extension wins. */
export const assetFile = (p: string) => (/\.(jpe?g|png|webp|mp4|mov|webm)$/i.test(p) ? p : p + (p.startsWith("clips/") ? ".mp4" : p.endsWith(".cut") ? ".png" : ".jpg"));
/** Every file a shot's props point at: "img/..." and "clips/..." strings, plus bare ids under the keys scenes use for them. */
export const assetRefs = (v: unknown, key = ""): string[] => {
  if (typeof v === "string") {
    if (/^(img|clips)\//.test(v)) return [assetFile(v)];
    if (/^(img|banks|tiles|portrait)$/.test(key)) return [assetFile(`img/${v}`)];
    return /^(clip|crowd)$/.test(key) ? [assetFile(`clips/${v}`)] : [];
  }
  if (Array.isArray(v)) return v.flatMap((x) => assetRefs(x, key));
  return v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => assetRefs(x, k)) : [];
};
