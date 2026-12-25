// node scripts/render.mjs <subject> [9x16|16x9] -> out/<subject>-<format>.mp4 (H.264 high, yuv420p, 30 fps, AAC 320k)
import { bundle } from "@remotion/bundler";
import { ensureBrowser, renderMedia, selectComposition } from "@remotion/renderer";
import { rm } from "node:fs/promises";
import path from "node:path";
import { subjectId } from "./lib.mjs";

const id = subjectId(), formats = process.argv.slice(3).filter((a) => /^\d+x\d+$/.test(a)); if (!formats.length) formats.push("9x16", "16x9");
await ensureBrowser();
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
try {
  for (const fmt of formats) {
    const inputProps = { subjectId: id }, composition = await selectComposition({ serveUrl, id: `${id}-${fmt}`, inputProps });
    const outputLocation = `out/${id}-${fmt}.mp4`, t0 = Date.now(); let last = -1;
    await renderMedia({ composition, serveUrl, inputProps, codec: "h264", crf: 24, pixelFormat: "yuv420p", colorSpace: "bt709", imageFormat: "jpeg", jpegQuality: 92, audioBitrate: "320k", outputLocation, timeoutInMilliseconds: 90000, onProgress: ({ progress }) => { const p = Math.floor(progress * 10); if (p > last) { last = p; process.stdout.write(`${fmt} ${p * 10}%  `); } } });
    console.log(`\n${outputLocation}  (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
} finally { await rm(serveUrl, { recursive: true, force: true }); }
