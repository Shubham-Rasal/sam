// node scripts/build-audio.mjs <subject>
// VO + beat-cut music (ducked under the voice) + SFX placed on resolved cue times -> audio/mix.wav (-14 LUFS)
// Also writes stems (audio/stems) and the human-readable cue sheet (docs/CUE_SHEET.<id>.md).
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { ff, sh, subjectId, loadSubject, loadWords, audioDir } from "./lib.mjs";
import { resolveShots, resolveSfx } from "../src/lib/timeline.ts";
const id = subjectId(); const S = await loadSubject(id); const W = await loadWords(id); const A = audioDir(id); const D = S.duration;
const hasSfx = existsSync("public/sfx/sfx.json"), hasMusic = existsSync(`${A}/raw/music.mp3`);
if (!hasSfx) console.warn("! no effects yet (npm run sfx): mixing without them"); if (!hasMusic) console.warn(`! no ${A}/raw/music.mp3 yet: mixing without music`);
const kit = hasSfx ? JSON.parse(await readFile("public/sfx/sfx.json", "utf8")) : {};
const shots = resolveShots(S, W, 30); const cues = hasSfx ? resolveSfx(shots, W.words) : [];
const silent = (f) => ff(["-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo:d=${D}`, "-c:a", "pcm_s16le", f]);
await mkdir(`${A}/stems`, { recursive: true }); await mkdir("docs", { recursive: true });
const fit = `apad=whole_dur=${D},atrim=0:${D}`;

// music: beat-grid edit
const M = S.music.edit;
if (!hasMusic) await silent(`${A}/stems/music.wav`); else await ff(["-i", `${A}/raw/music.mp3`, "-filter_complex",
  `[0:a]aresample=48000,aformat=channel_layouts=stereo,asplit=${M.length}${M.map((_, i) => `[s${i}]`).join("")};` +
  M.map((m, i) => `[s${i}]atrim=${m.src}:${m.src + m.dur},asetpts=PTS-STARTPTS${m.lowpass ? `,lowpass=f=${m.lowpass},lowpass=f=${m.lowpass}` : ""},volume=${m.gain ?? 0}dB,afade=t=in:d=${m.fadeIn ?? 0.012},afade=t=out:st=${(m.dur - (m.fadeOut ?? 0.03)).toFixed(3)}:d=${m.fadeOut ?? 0.03},adelay=${Math.round(m.at * 1000)}:all=1[m${i}]`).join(";") +
  `;${M.map((_, i) => `[m${i}]`).join("")}amix=inputs=${M.length}:normalize=0,${fit}[o]`, "-map", "[o]", `${A}/stems/music.wav`]);

// sfx: every effect knows its own anchor (attack, or the loudest instant of a whoosh or riser), and that lands on the cue.
// Takes rotate, so the same recording never plays twice in a row.
const seen = {}; for (const c of cues) { if (!kit[c.id]) throw new Error(`SFX "${c.id}" is not in the kit (scripts/sfx-kit.mjs)`); const T = kit[c.id].takes, n = seen[c.id] = (seen[c.id] ?? -1) + 1; c.role = kit[c.id].role; Object.assign(c, T[n % T.length]); }
const files = [...new Set(cues.map((c) => c.file))];
if (!cues.length) await silent(`${A}/stems/sfx.wav`); else await ff([...files.flatMap((f) => ["-i", `public/sfx/${f}`]), "-filter_complex",
  files.map((f, n) => { const c = cues.filter((x) => x.file === f); return `[${n}:a]asplit=${c.length}${c.map((x) => `[r${cues.indexOf(x)}]`).join("")}`; }).join(";") + ";" +
  cues.map((c, i) => { const at = c.t - c.anchor, skip = Math.max(0, -at); return `[r${i}]atrim=start=${skip.toFixed(3)},asetpts=PTS-STARTPTS${skip > 0.01 ? ",afade=t=in:d=0.04" : ""},volume=${c.gain}dB,adelay=${Math.round(Math.max(0, at) * 1000)}:all=1[c${i}]`; }).join(";") +
  `;${cues.map((_, i) => `[c${i}]`).join("")}amix=inputs=${cues.length}:normalize=0,alimiter=limit=0.89:level=0,${fit}[o]`, "-map", "[o]", `${A}/stems/sfx.wav`]);
// The music makes room for the big hits: a short breath before, a dip that recovers over 0.7 s after.
const heroes = cues.filter((c) => c.role === "hero").map((c) => c.t.toFixed(3));
const ride = heroes.map((t) => `if(between(t,${t}-0.16,${t}-0.01),0.4,if(between(t,${t}-0.01,${t}+0.7),0.5+0.5*(t-${t})/0.7,1))`).join("*") || "1";

// voice chain
await ff(["-i", `${A}/vo.wav`, "-af", `highpass=f=75,equalizer=f=280:t=q:w=1:g=-2,equalizer=f=3800:t=q:w=1.2:g=1.5,highshelf=f=8500:g=-2,acompressor=threshold=-20dB:ratio=3:attack=6:release=90:makeup=4dB,alimiter=limit=0.85:level=0,aformat=channel_layouts=stereo,${fit}`, `${A}/stems/vo.wav`]);

// the arc: whole sections sit back so the hits have somewhere to go (0.25 s ramps)
const rides = M.filter((m) => m.ride).map((m) => { const g = (10 ** (m.ride / 20) - 1).toFixed(4), a = m.at.toFixed(3), b = (m.at + m.dur).toFixed(3); return `${g}*clip(min((t-${a})/0.05,(${b}-t)/0.25),0,1)`; });
const arc = `1${rides.map((r) => `+(${r})`).join("")}`;

// mix: music ducks ~7 dB under the voice, effects ~2 dB
await ff(["-i", `${A}/stems/vo.wav`, "-i", `${A}/stems/music.wav`, "-i", `${A}/stems/sfx.wav`, "-filter_complex",
  `[0:a]asplit=3[v][k1][k2];[1:a]volume='${ride}':eval=frame,volume=-9dB,equalizer=f=2500:t=q:w=0.8:g=-3[mu];[mu][k1]sidechaincompress=threshold=0.03:ratio=4:attack=12:release=220[md];[2:a]volume=-1.5dB[sx];[sx][k2]sidechaincompress=threshold=0.1:ratio=1.6:attack=5:release=120[sd];[v][md][sd]amix=inputs=3:normalize=0,volume='${arc}':eval=frame[o]`, "-map", "[o]", "-c:a", "pcm_f32le", `${A}/stems/premix.wav`]);
const probe = async (f) => JSON.parse((await ff(["-i", f, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"])).stderr.match(/\{[\s\S]*\}/)[0]);
let gain = 0; for (let k = 0; k < 3; k++) {
  await ff(["-i", `${A}/stems/premix.wav`, "-af", `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=0.8:attack=3:release=60:level=0,aresample=48000`, "-c:a", "pcm_s16le", `${A}/mix.wav`]);
  const m = await probe(`${A}/mix.wav`); console.log(`master pass ${k + 1}: ${m.input_i} LUFS, ${m.input_tp} dBTP, LRA ${m.input_lra}`); if (Math.abs(-14 - m.input_i) < 0.3) break; gain += -14 - m.input_i;
}

const tc = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
await writeFile(`docs/CUE_SHEET.${id}.md`, `# Cue sheet: ${S.name}\n\nGenerated from the timeline by \`scripts/build-audio.mjs\`. Do not edit by hand.\n\n## Music (${S.music.bpm} BPM)\n\n| film in | film out | source in | gain | filter |\n|---|---|---|---|---|\n` +
  M.map((m) => `| ${tc(m.at)} | ${tc(m.at + m.dur)} | ${m.src.toFixed(1)}s | ${m.gain ?? 0} dB | ${m.lowpass ? `low-pass ${m.lowpass} Hz` : ""} |`).join("\n") +
  `\n\n## Shots and sound effects (${shots.length} shots, ${cues.length} effects)\n\n| # | in | length | spoken cue | scene | transition | effects |\n|---|---|---|---|---|---|---|\n` +
  shots.map((s) => `| ${s.index + 1} | ${tc(s.start)} | ${(s.dur / 30).toFixed(2)}s | ${s.cue} | ${s.scene} | ${s.in ?? "cut"} | ${cues.filter((c) => c.shot === s.index).map((c) => `${tc(c.t)} ${c.id} (${c.gain} dB)`).join("<br>")} |`).join("\n") +
  `\n\n## Effects used\n\n${[...new Set(cues.map((c) => c.id))].sort().map((u) => `- \`${u}\` (${kit[u].role}, ${kit[u].takes.length} takes): ${kit[u].what}`).join("\n")}\n\nLayers and levels: \`scripts/sfx-kit.mjs\`.\n`);
console.log(`${shots.length} shots, ${cues.length} sfx, average shot ${(D / shots.length).toFixed(2)}s`);
