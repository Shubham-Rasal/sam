// node scripts/stills.mjs <subject> [9x16|16x9] [--shots 3,4,10-14] [--at 0.8 | --at 0.2,0.5,0.9]
// One contact sheet of the whole reel (each shot at a fraction of its length) -> out/stills/<subject>-<format>-<n>.jpg
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { resolveShots } from "../src/lib/timeline.ts";
import { loadSubject, loadWords, subjectId } from "./lib.mjs";

const id = subjectId(), args = process.argv.slice(3), opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const formats = args.filter((a) => /^\d+x\d+$/.test(a)); if (!formats.length) formats.push("9x16", "16x9");
const at = opt("--at", "0.8").split(",").map(Number);
const pick = opt("--shots", "")?.split(",").filter(Boolean).flatMap((s) => { const [a, b = a] = s.split("-").map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
const shots = resolveShots(await loadSubject(id), await loadWords(id), 30).filter((s) => !pick.length || pick.includes(s.index));
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const browser = await openBrowser("chrome");
for (const fmt of formats) {
  const inputProps = { subjectId: id }, composition = await selectComposition({ serveUrl, id: `${id}-${fmt}`, inputProps, puppeteerInstance: browser });
  const dir = `out/stills/.tmp-${fmt}`; await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
  const jobs = shots.flatMap((s) => at.map((a) => s.from + Math.min(s.dur - 1, Math.floor(s.dur * a)))).map((frame, n) => ({ frame, n }));
  const total = jobs.length;
  await Promise.all(Array.from({ length: 5 }, async () => { for (let j; (j = jobs.shift()); ) await renderStill({ composition, serveUrl, inputProps, frame: j.frame, output: path.resolve(`${dir}/${String(j.n).padStart(3, "0")}.jpg`), imageFormat: "jpeg", jpegQuality: 85, scale: 1 / 3, puppeteerInstance: browser, timeoutInMilliseconds: 60000 }); }));
  const tile = fmt === "9x16" ? [8, 2] : [4, 6], per = tile[0] * tile[1];
  for (let p = 0; p * per < total; p++) execFileSync("ffmpeg", ["-v", "error", "-y", "-start_number", String(p * per), "-i", `${dir}/%03d.jpg`, "-frames:v", "1", "-vf", `scale=${fmt === "9x16" ? 240 : 480}:-2,tile=${tile.join("x")}:padding=4`, `out/stills/${id}-${fmt}-${p + 1}.jpg`]);
  await rm(dir, { recursive: true, force: true }); console.log(`${total} stills -> out/stills/${id}-${fmt}-*.jpg`);
}
await browser.close({ silent: true }); await rm(serveUrl, { recursive: true, force: true });
