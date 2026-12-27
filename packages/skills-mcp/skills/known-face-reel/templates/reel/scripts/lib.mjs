import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, rm } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
export const sh = promisify(execFile);
export const ff = (args) => sh("ffmpeg", ["-hide_banner", "-y", ...args], { maxBuffer: 1 << 28 });
export const dur = async (f) => parseFloat((await sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f])).stdout);
/** The finished example every new subject is cloned from. */
export const EXAMPLE = "jeff-bezos";
export const subjectIds = () => readdirSync("src/subjects").filter((f) => f.endsWith(".assets.json")).map((f) => f.slice(0, -12));
export const subjectId = () => {
  const id = process.argv.slice(2).find((a) => !a.startsWith("-")), all = subjectIds();
  if (!id || !all.includes(id)) { console.error(`${id ? `No subject "${id}"` : "Say which subject"}. Here: ${all.join(", ")}`); process.exit(1); }
  return id;
};
export const loadSubject = async (id) => (await import(new URL(`../src/subjects/${id}.ts`, import.meta.url))).default;
export const loadWords = async (id) => JSON.parse(await readFile(`src/subjects/${id}.words.json`, "utf8"));
export const audioDir = (id) => `public/subjects/${id}/audio`;

const SAM_HOME = process.env.SAM_HOME ?? join(homedir(), ".sam");
// Sam keeps its own copy of whisper-cli here on Windows and Linux.
process.env.PATH = [process.env.PATH, join(SAM_HOME, "bin")].filter(Boolean).join(delimiter);

/** A free scratch read with the computer's own voice: `say` on a Mac, the built-in voice on Windows, espeak-ng on Linux. */
export const speak = async (text, out) => {
  const tmp = `${out}.say.${process.platform === "darwin" ? "aiff" : "wav"}`;
  try {
    if (process.platform === "darwin") await sh("say", ["-r", "215", "-o", tmp, text]);
    else if (process.platform === "win32") await sh("powershell.exe", ["-NoProfile", "-Command", "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 2; $s.SetOutputToWaveFile($env:SAY_OUT); $s.Speak($env:SAY_TEXT); $s.Dispose()"], { env: { ...process.env, SAY_OUT: resolve(tmp), SAY_TEXT: text } });
    else await sh("espeak-ng", ["-s", "190", "-w", tmp, text]).catch((e) => { throw e.code === "ENOENT" ? new Error("The free draft voice needs espeak-ng. Install it with your package manager, for example: sudo apt install espeak-ng") : e; });
    await ff(["-i", tmp, "-b:a", "160k", out]);
  } finally { await rm(tmp, { force: true }); }
};
/** Generated effect layers are shared by every reel on this computer, so they are paid for once. */
export const LAYERS = process.env.REEL_SFX ?? join(SAM_HOME, "reel-sfx");
export const layerFile = (name) => [`public/sfx/src/${name}.mp3`, join(LAYERS, `${name}.mp3`)].find((f) => existsSync(f));
/** WHISPER_MODELS=/a.bin:/b.bin (; between them on Windows), then ./models, then the model Sam already uses. More than one model = a vote on every word. */
export const whisperModels = () => {
  const bins = (d) => (existsSync(d) ? readdirSync(d).filter((f) => /^ggml-(?!silero).*\.bin$/.test(f)).map((f) => join(d, f)) : []);
  const own = (process.env.WHISPER_MODELS ?? "").split(delimiter).filter((p) => p && existsSync(p));
  const m = own.length ? own : [...bins("models"), ...bins(join(SAM_HOME, "models"))].slice(0, 3);
  if (!m.length) throw new Error(`No whisper.cpp model found. Run sam_status for the download command (it goes in ${join(SAM_HOME, "models")}), or set WHISPER_MODELS=/path/model.bin`);
  return m;
};
