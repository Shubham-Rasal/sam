// npm run audio -- <subject>: time the voice, then mix voice + music + effects and refresh the docs
import { spawnSync } from "node:child_process";
for (const s of ["build-vo","build-audio","build-docs"]) { const r = spawnSync("node", [`scripts/${s}.mjs`, ...process.argv.slice(2)], { stdio: "inherit" }); if (r.status) process.exit(r.status); }
