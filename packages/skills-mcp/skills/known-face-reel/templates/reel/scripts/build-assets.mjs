// npm run assets -- <subject>: photos + clips (licence-gated), cutouts, sound effects
import { spawnSync } from "node:child_process";
for (const s of ["fetch-assets","cutouts","build-sfx"]) { const r = spawnSync("node", [`scripts/${s}.mjs`, ...process.argv.slice(2)], { stdio: "inherit" }); if (r.status) process.exit(r.status); }
