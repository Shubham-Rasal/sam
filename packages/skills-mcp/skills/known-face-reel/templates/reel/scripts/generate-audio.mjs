// node scripts/generate-audio.mjs <subject> [--only main,quote,signoff,music] [--force] [--draft] [--dry-run]
// Script + voices from the subject file -> ElevenLabs -> public/subjects/<id>/audio/raw/*.mp3   (needs ELEVENLABS_API_KEY; spends credits)
//   --draft    free scratch voice from macOS `say`, to time a cut before paying for the real read
//   --dry-run  print exactly what would be sent
// Existing files are kept unless you pass --force, so a re-run never charges you twice by accident.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { audioDir, ff, loadSubject, sh, subjectId } from "./lib.mjs";

const id = subjectId(), S = await loadSubject(id), raw = `${audioDir(id)}/raw`, has = (f) => process.argv.includes(f);
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",") : null;
const key = process.env.ELEVENLABS_API_KEY, draft = has("--draft"), dry = has("--dry-run");
await mkdir(raw, { recursive: true });

const call = async (path, body) => {
  if (!key) throw new Error("Set ELEVENLABS_API_KEY (or use --draft for a free scratch voice).");
  const r = await fetch(`https://api.elevenlabs.io/v1/${path}`, { method: "POST", headers: { "xi-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status} on ${path.split("?")[0]}: ${(await r.text()).slice(0, 400)}`);
  return Buffer.from(await r.arrayBuffer());
};

for (const [name, v] of Object.entries(S.voices)) {
  const out = `${raw}/${name === "main" ? "vo" : name}.mp3`;
  const lines = S.segments.filter((s) => (s.voice ?? "main") === name).map((s) => s.text);
  if (!lines.length || (only && !only.includes(name))) continue;
  if (existsSync(out) && !has("--force")) { console.log(`keep  ${out}`); continue; }
  const text = lines.join(" "), body = { text: `${v.direction} ${text}`, model_id: v.model };
  if (dry) { console.log(`POST /v1/text-to-speech/${v.voiceId}`, JSON.stringify(body, null, 2)); continue; }
  if (draft) {
    await sh("say", ["-r", "215", "-o", `${raw}/.say.aiff`, text]); await ff(["-i", `${raw}/.say.aiff`, "-b:a", "160k", out]); await rm(`${raw}/.say.aiff`);
  } else await writeFile(out, await call(`text-to-speech/${v.voiceId}?output_format=mp3_44100_128`, body));
  console.log(`${draft ? "draft" : "voice"} ${out}  (${text.length} characters)`);
}

const music = `${raw}/music.mp3`;
if (!only || only.includes("music")) {
  const need = Math.ceil(Math.max(...S.music.edit.map((e) => e.src + e.dur)) + 4) * 1000;
  const body = { prompt: S.music.prompt, music_length_ms: Math.max(3000, need), model_id: "music_v2_5", force_instrumental: true };
  if (existsSync(music) && !has("--force")) console.log(`keep  ${music}`);
  else if (dry) console.log("POST /v1/music", JSON.stringify(body, null, 2));
  else if (draft) console.log("draft: no scratch music. Copy a music.mp3 from another subject, or generate one.");
  else { await writeFile(music, await call("music", body)); console.log(`music ${music}\n! A new track has its own structure: listen once and re-point music.edit (src = second in the track) before building the mix.`); }
}
