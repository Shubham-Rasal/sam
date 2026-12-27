// node scripts/build-vo.mjs <subject>
// raw narrator read -> word alignment -> cut per script line -> gentle time-fit onto the target grid
// -> audio/vo.wav + src/subjects/<id>.words.json (the clock every shot, caption and SFX hangs on)
import { writeFile, mkdir, readFile, rm } from "node:fs/promises";
import { ff, sh, dur, subjectId, loadSubject, audioDir, whisperModels } from "./lib.mjs";
import { norm } from "../src/lib/timeline.ts";
const id = subjectId(); const S = await loadSubject(id); const A = audioDir(id); const tmp = `out/.vo-${id}`;
await mkdir(tmp, { recursive: true });
const MAX = 1.18; // never speed the read up by more than 18 %

// Every available model gives an opinion (plus whisper's own DTW pass); the median wins.
const align = async (file, key) => {
  await ff(["-i", file, "-ar", "16000", "-ac", "1", `${tmp}/${key}.wav`]); const takes = [];
  for (const [n, model] of whisperModels().entries()) {
    const out = `${tmp}/${key}.${n}`; const read = async (o) => JSON.parse(await readFile(`${o}.json`, "utf8")).transcription; const base = ["-m", model, "-f", `${tmp}/${key}.wav`, "-np"];
    const preset = model.match(/ggml-((?:tiny|base|small|medium)(?:\.en)?)(?:-q\w+)?\.bin/)?.[1] ?? (/large-v3-turbo/.test(model) ? "large.v3.turbo" : null), large = preset === "large.v3.turbo";
    // The large model's plain timestamps drift by up to a second; only its DTW pass is usable.
    if (!large) {
      await sh("whisper-cli", [...base, "-ml", "1", "-sow", "-oj", "-of", out], { maxBuffer: 1 << 28 });
      takes.push((await read(out)).map((x) => ({ w: x.text.trim(), s: x.offsets.from / 1000, e: x.offsets.to / 1000 })).filter((x) => norm(x.w)));
    }
    if (!preset) continue;
    await sh("whisper-cli", [...base, "-nfa", "-dtw", preset, "-ojf", "-of", `${out}d`], { maxBuffer: 1 << 28 });
    const ws = []; for (const s of await read(`${out}d`)) for (const k of s.tokens) { if (k.text.startsWith("[_") || k.t_dtw < 0) continue; if (k.text.startsWith(" ") || !ws.length) ws.push({ w: k.text.trim(), s: Math.max(0, k.t_dtw / 100 - (large ? 0.24 : 0.18)) }); else ws.at(-1).w += k.text; }
    const dt = ws.filter((x) => norm(x.w)); if (dt.length) takes.push(dt);
  }
  return takes;
};
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const silences = async (file) => {
  const { stderr } = await ff(["-i", file, "-af", "silencedetect=-38dB:d=0.12", "-f", "null", "-"]);
  const out = []; let s = null;
  for (const l of stderr.split("\n")) { const a = l.match(/silence_start: ([\d.-]+)/); const b = l.match(/silence_end: ([\d.]+)/); if (a) s = Math.max(0, +a[1]); if (b && s !== null) { out.push([s, +b[1]]); s = null; } }
  return out;
};
// Global alignment of script words to heard words, so misheard words still get a time.
const match = (script, heard) => {
  const n = script.length, m = heard.length, D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const sim = (a, b) => { a = norm(a); b = norm(b); if (a === b) return 3; if (a.startsWith(b) || b.startsWith(a)) return 1.5; return a[0] === b[0] ? 0.2 : -0.6; };
  for (let i = 1; i <= n; i++) D[i][0] = -i; for (let j = 1; j <= m; j++) D[0][j] = -j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.max(D[i - 1][j - 1] + sim(script[i - 1], heard[j - 1].w), D[i - 1][j] - 1, D[i][j - 1] - 1);
  const t = Array(n).fill(null); let i = n, j = m;
  while (i && j) { if (D[i][j] === D[i - 1][j - 1] + sim(script[i - 1], heard[j - 1].w)) { t[i - 1] = heard[j - 1].s; i--; j--; } else if (D[i][j] === D[i - 1][j] - 1) i--; else j--; }
  for (let k = 0; k < n; k++) if (t[k] === null) { let a = k - 1, b = k + 1; while (b < n && t[b] === null) b++; const ta = a >= 0 ? t[a] : 0, tb = b < n ? t[b] : (heard.at(-1)?.e ?? ta + 0.3); t[k] = ta + ((tb - ta) * (k - a)) / (b - a); }
  return t;
};

const silent = S.segments.find((s) => !s.text.split(/\s+/).some((w) => norm(w)));
if (silent) throw new Error(`segment "${silent.id}" has no words to say: write its text or remove it`);
const voices = [...new Set(S.segments.map((s) => s.voice ?? "main"))];
const pieces = []; // {seg, file, s, e, words[]}
for (const v of voices) {
  const file = `${A}/raw/${v === "main" ? "vo" : v}.mp3`; const total = await dur(file);
  const segs = S.segments.filter((s) => (s.voice ?? "main") === v);
  const flat = segs.flatMap((s) => s.text.split(/\s+/).filter((w) => norm(w)).map((w) => ({ w, seg: s.id })));
  const est = (await align(file, v)).map((h) => match(flat.map((x) => x.w), h)); const t = flat.map((_, i) => median(est.map((x) => x[i]))); const sil = await silences(file);
  // Real pauses beat model timestamps: the word after each pause starts exactly where the sound comes back.
  for (const [a, b] of sil) {
    let best = -1, cost = 0.5;
    for (let i = 0; i < t.length; i++) { const c = Math.abs(t[i] - b) - (i === 0 || /[.,!?…]$/.test(flat[i - 1].w) ? 0.2 : 0); if (c < cost) { cost = c; best = i; } }
    if (best >= 0) { t[best] = b; for (let i = best - 1; i >= 0 && t[i] > a - 0.08; i--) t[i] = a - 0.08 * (best - i); for (let i = best + 1; i < t.length && t[i] < t[i - 1] + 0.05; i++) t[i] = t[i - 1] + 0.05; }
  }
  let k = 0;
  segs.forEach((seg, n) => {
    const words = flat.filter((x) => x.seg === seg.id).map((x) => ({ w: x.w, s: t[k++] }));
    // snap each line boundary to the closest real pause
    const near = (x) => sil.map(([a, b]) => ({ a, b, d: x >= a && x <= b ? 0 : Math.min(Math.abs(a - x), Math.abs(b - x)) })).sort((p, q) => p.d - q.d)[0];
    const st = near(words[0].s); const s = st && st.d < 0.35 ? Math.max(0, st.b - 0.03) : Math.max(0, words[0].s - 0.03);
    let e = total;
    if (n + 1 < segs.length) { const nx = near(t[k]); e = nx && nx.d < 0.35 ? nx.a + 0.05 : t[k] - 0.02; } else { const last = sil.at(-1); if (last && total - last[1] < 0.15) e = last[0] + 0.12; }
    pieces.push({ seg, file, s, e, words });
  });
}
pieces.sort((a, b) => S.segments.indexOf(a.seg) - S.segments.indexOf(b.seg));

let cursor = 0; const words = []; const inputs = []; const chains = [];
pieces.forEach((p, n) => {
  const at = p.seg.at ?? cursor + 0.1; const next = pieces[n + 1]?.seg.at ?? (n + 1 < pieces.length ? Infinity : S.duration); const len = p.e - p.s;
  const rate = Math.min(MAX, Math.max(1, len / Math.max(0.2, next - at - 0.03)));
  const end = at + len / rate; if (end > next + 0.06) console.warn(`! line "${p.seg.id}" overruns the next one by ${(end - next).toFixed(2)}s: shorten the text or move "at"`);
  if (at < cursor - 0.06) console.warn(`! line "${p.seg.id}" starts before the previous one ends`);
  cursor = end;
  p.words.forEach((w, i) => { const s = at + Math.max(0, w.s - p.s) / rate; const nx = p.words[i + 1]; words.push({ w: w.w, s: +s.toFixed(3), e: +(nx ? at + (nx.s - p.s) / rate : end).toFixed(3), seg: p.seg.id }); });
  inputs.push("-ss", p.s.toFixed(3), "-t", len.toFixed(3), "-i", p.file);
  chains.push(`[${n}:a]aresample=48000,aformat=channel_layouts=mono,atempo=${rate.toFixed(4)},afade=t=in:d=0.01,afade=t=out:st=${(len / rate - 0.04).toFixed(3)}:d=0.04,adelay=${Math.round(at * 1000)}[p${n}]`);
  console.log(`${p.seg.id.padEnd(14)} at ${at.toFixed(2)}  len ${(len / rate).toFixed(2)}  rate ${rate.toFixed(3)}`);
});
await ff([...inputs, "-filter_complex", `${chains.join(";")};${pieces.map((_, n) => `[p${n}]`).join("")}amix=inputs=${pieces.length}:normalize=0,apad=whole_dur=${S.duration},atrim=0:${S.duration}[o]`, "-map", "[o]", "-c:a", "pcm_s16le", `${A}/vo.wav`]);
await writeFile(`src/subjects/${id}.words.json`, JSON.stringify({ duration: S.duration, words }, null, 0).replace(/\},\{/g, "},\n{") + "\n");
await rm(tmp, { recursive: true, force: true });
console.log(`${words.length} words timed -> src/subjects/${id}.words.json`);
