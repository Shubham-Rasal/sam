// node scripts/check.mjs <subject> [--draft]   Exit 1 if the reel would break or fails the editorial gate.
import { readdir, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { assetRefs, norm, resolveSfx, resolveShots, tokens } from "../src/lib/timeline.ts";
import { audioDir, dur, EXAMPLE, loadSubject, loadWords, subjectId, subjectIds } from "./lib.mjs";

const id = subjectId(), S = await loadSubject(id), bad = [], warn = [], ok = [];
const later = process.argv.includes("--draft") ? warn : bad; // fine in a draft, not in a finished reel
const must = (c, yes, no) => (c ? ok.push(yes) : bad.push(no));

// 1. Editorial gate
const p = S.preflight, filled = (x) => !!x && x.trim().length > 12 && !/^TODO/i.test(x.trim());
for (const k of ["knownFace", "stakes", "tension", "slipperySlide", "what", "how", "openLoop"]) must(filled(p[k]), `preflight.${k}`, `preflight.${k} is empty or still a TODO`);
const hits = ["paradox", "contrarian", "curiosityGap"].filter((k) => filled(p.hook[k]));
must(hits.length >= 2, `hook hits ${hits.length}/3: ${hits.join(" + ")}`, `hook hits ${hits.length}/3 tests, needs 2 of paradox / contrarian / curiosityGap`);
const script = S.segments.map((s) => s.text).join(" "), T = tokens(script).join(" "), says = (x) => T.includes(tokens(x).join(" "));
must(S.segments[0].text === p.hook.line, "script opens on the hook", "the first script line is not preflight.hook.line");
must(says(p.openLoop), "script contains the open loop", "preflight.openLoop is not in the script");
must(!tokens(S.name).some((n) => tokens(S.segments[0].text).includes(n)), "name withheld from the hook", `the hook says "${S.name}": hold the name back`);
if (tokens(p.how).length > 25) warn.push("preflight.how is long: sell WHAT, keep HOW to a line");

// 2. Timeline: real word clock if there is one, otherwise the script text (order only)
let words, timed = existsSync(`src/subjects/${id}.words.json`);
if (timed) { words = await loadWords(id); if (words.words.map((w) => norm(w.w)).join(" ") !== T) { warn.push("the script changed since the voice was timed: run `npm run audio`"); timed = false; } }
if (!timed) words = { duration: S.duration, words: S.segments.flatMap((s) => s.text.split(/\s+/).filter((w) => norm(w)).map((w) => ({ w, seg: s.id }))).map((w, i, a) => ({ ...w, s: 0.1 + (i * (S.duration - 3)) / a.length, e: 0.1 + ((i + 1) * (S.duration - 3)) / a.length })) };
let shots = [];
try { shots = resolveShots(S, words, 30); ok.push(`${shots.length} shots resolve, average ${(S.duration / shots.length).toFixed(2)} s`); } catch (e) { bad.push(e.message); }
if (shots.length && timed) {
  try { const c = resolveSfx(shots, words.words); ok.push(`${c.length} sound effects resolve`); const lib = existsSync("public/sfx/sfx.json") ? JSON.parse(await readFile("public/sfx/sfx.json", "utf8")) : null; if (!lib) later.push("no effects built: npm run sfx"); else for (const x of new Set(c.map((y) => y.id))) if (!lib[x] && !Object.values(lib).some((l) => l?.id === x)) bad.push(`sound effect "${x}" is not in public/sfx/sfx.json`); } catch (e) { bad.push(e.message); }
  for (const s of shots) if (s.dur > 75 && s.scene !== "Noir") warn.push(`shot ${s.index + 1} (${s.cue}) holds ${(s.dur / 30).toFixed(1)} s: the format cuts every 1-2 s`);
  if (words.words.at(-1).e > S.duration + 0.1) bad.push(`the voice runs ${(words.words.at(-1).e - S.duration).toFixed(1)} s past duration`);
}

// 3. Scenes and assets
const scenes = (await readdir("src/scenes")).filter((f) => f.endsWith(".tsx")).map((f) => f.slice(0, -4)), dir = `public/subjects/${id}/`;
const credits = JSON.parse(await readFile(`${dir}credits.json`, "utf8").catch(() => "{}")), manifest = JSON.parse(await readFile(`src/subjects/${id}.assets.json`, "utf8")), used = new Map();
const refs = new Map();
for (const [n, s] of S.shots.entries()) { if (!scenes.includes(s.scene)) bad.push(`shot ${n + 1}: no scene "${s.scene}"`); for (const r of assetRefs(s.props)) refs.set(r, Math.max(refs.get(r) ?? 0, timed && shots[n] ? shots[n].dur / 30 : 0)); }
// what every other reel here already shows, by source file rather than by name
if (id !== EXAMPLE) for (const o of subjectIds().filter((x) => x !== id)) { const m = JSON.parse(await readFile(`src/subjects/${o}.assets.json`, "utf8")); for (const a of Object.values(m.images)) used.set(a.commons, o); }
const borrowed = [];
for (const [r, need] of refs) {
  if (!(await stat(dir + r).catch(() => null))) { bad.push(`missing asset ${dir}${r}`); continue; }
  if (r.endsWith(".mp4") && (await dur(dir + r)) + 0.05 < need) warn.push(`${r} is shorter than its shot (${need.toFixed(1)} s) and will freeze`);
  if (!credits[r.replace(/^\w+\//, "").replace(/(\.cut)?\.\w+$/, "")]) warn.push(`${r} has no licence entry in credits.json`);
  const key = r.replace(/^\w+\//, "").replace(/(\.cut)?\.\w+$/, ""), a = manifest.images[key] ?? manifest.clips[key], want = a?.commons ?? a?.mixkit;
  if (want && credits[key] && credits[key].title !== want) bad.push(`${r} on disk is "${credits[key].title}", the manifest says "${want}": npm run assets`);
  if (r.startsWith("img/") && used.has(want)) borrowed.push(r);
}
if (!bad.some((b) => b.startsWith("missing"))) ok.push(`${refs.size} assets on disk`);
const faces = borrowed.filter((r) => /^img\/(portrait|handshake)/.test(r)), rest = borrowed.filter((r) => !faces.includes(r));
if (faces.length) bad.push(`these photos are from another reel, so they may not show ${S.name}: ${faces.join(", ")}`);
if (rest.length) warn.push(`also used in another reel here: ${rest.join(", ")}`);
if (!existsSync(`${audioDir(id)}/mix.wav`)) later.push("no mix.wav yet: run `npm run audio`"); if (!existsSync(`${audioDir(id)}/raw/music.mp3`)) later.push("no music yet: npm run voice makes it, or save your own as audio/raw/music.mp3");

ok.forEach((x) => console.log(`  ok    ${x}`)); warn.forEach((x) => console.log(`  warn  ${x}`)); bad.forEach((x) => console.log(`  FAIL  ${x}`));
console.log(bad.length ? `\n${id}: ${bad.length} problem(s)` : `\n${id}: ready`); process.exit(bad.length ? 1 : 0);
