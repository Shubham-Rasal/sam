// node scripts/cutouts.mjs <subject>  -> img/<id>.cut.png for every image flagged "cutout": true
// Uses the local (free, offline) matting model that ships with the hyperframes CLI.
import { readFile, rm, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { subjectId } from "./lib.mjs";
const subject = subjectId();
const { images } = JSON.parse(await readFile(`src/subjects/${subject}.assets.json`, "utf8"));
for (const [id, a] of Object.entries(images)) {
  if (!a.cutout) continue;
  const src = `public/subjects/${subject}/img/${id}.${/\.png$/i.test(a.commons) ? "png" : "jpg"}`; // same rule as fetch-assets.mjs
  const out = `public/subjects/${subject}/img/${id}.cut.png`;
  if (await stat(out).catch(() => null)) continue;
  execFileSync("npx", ["--yes", "hyperframes@0.9.94", "remove-background", src, "-o", out + ".raw.png"], { stdio: "inherit", shell: process.platform === "win32" }); // npx is a .cmd there
  // Clamp the soft half of the matte: background objects come back semi-transparent, the person does not.
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", out + ".raw.png", "-vf", "format=rgba,lutrgb=a='clip((val-215)*255/35,0,255)',scale=-1:'min(1700,ih)'", out]);
  await rm(out + ".raw.png");
}
