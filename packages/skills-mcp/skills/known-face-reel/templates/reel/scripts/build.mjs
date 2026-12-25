// node scripts/build.mjs <subject> [9x16|16x9]   Everything, in order. Each step skips work that is already on disk.
import { spawnSync } from "node:child_process";
import { subjectId } from "./lib.mjs";
const id = subjectId(), fmt = process.argv.slice(3).filter((a) => /^\d+x\d+$/.test(a));
for (const [s, ...args] of [["fetch-assets"], ["cutouts"], ["build-sfx"], ["generate-audio"], ["build-vo"], ["build-audio"], ["build-docs"], ["check"], ["render", ...fmt]]) {
  console.log(`\n== ${s}`);
  const r = spawnSync("node", [`scripts/${s}.mjs`, id, ...args], { stdio: "inherit" });
  if (r.status) { console.error(`\nstopped at ${s}`); process.exit(r.status); }
}
