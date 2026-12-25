// node scripts/generate-sfx.mjs [--dry-run]     (npm run sfx:generate)
// Makes the raw layers the kit needs, once per computer, into ~/.sam/reel-sfx (or REEL_SFX). Needs ELEVENLABS_API_KEY; spends credits.
// Layers already there are kept. No key? Put your own recordings there under the same names (any sound you may use, as .mp3).
// Do not publish the raw layers: ElevenLabs' terms allow them inside a finished video, not as separate sound files.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LAYERS, layerFile } from "./lib.mjs";
import { KIT } from "./sfx-kit.mjs";
import { PROMPTS } from "./sfx-prompts.mjs";

const need = [...new Set(Object.values(KIT).flatMap((k) => k.takes.flat().map((l) => l.src)))].sort(), todo = need.filter((n) => !layerFile(n));
const missing = todo.filter((n) => !PROMPTS[n.split(".")[0]]); if (missing.length) { console.error(`No prompt in sfx-prompts.mjs for: ${missing.join(", ")}`); process.exit(1); }
const secs = todo.reduce((a, n) => a + PROMPTS[n.split(".")[0]][0], 0);
console.log(`${need.length} layers in the kit, ${todo.length} to make (${secs.toFixed(0)} s of sound) -> ${LAYERS}`);
if (process.argv.includes("--dry-run")) { for (const n of todo) console.log(`  ${n.padEnd(14)} ${PROMPTS[n.split(".")[0]].join(" s  ")}`); process.exit(0); }
if (!todo.length) process.exit(0);
const key = process.env.ELEVENLABS_API_KEY; if (!key) { console.error("Set ELEVENLABS_API_KEY, or add your own .mp3 files under these names."); process.exit(1); }
await mkdir(LAYERS, { recursive: true });
for (const n of todo) {
  const [duration_seconds, text] = PROMPTS[n.split(".")[0]];
  const r = await fetch("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128", { method: "POST", headers: { "xi-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ text, duration_seconds, prompt_influence: 0.5, model_id: "eleven_text_to_sound_v3" }) });
  if (!r.ok) { console.error(`${n}: ElevenLabs ${r.status} ${(await r.text()).slice(0, 300)}\nStopped. What is already made is kept: run it again to carry on.`); process.exit(1); }
  await writeFile(join(LAYERS, `${n}.mp3`), Buffer.from(await r.arrayBuffer())); console.log(`made ${n}`);
}
