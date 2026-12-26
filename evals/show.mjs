#!/usr/bin/env node
/** Every check of a run with its detail: node evals/show.mjs <run> [case] [--fails]. Works while the run is going. */
import { existsSync, files, join, readFileSync } from './lib.mjs';
const fails = process.argv.includes('--fails');
const [run, only] = process.argv.slice(2).filter((a) => a !== '--fails');
for (const f of files(join(import.meta.dirname, 'results/runs', run), /\/\d+\/result\.json$/).sort()) {
  const r = JSON.parse(readFileSync(f, 'utf8'));
  if (only && r.id !== only) continue;
  console.log(`\n## ${r.id} #${r.trial}  ${r.score === undefined ? 'ERROR' : Math.round(r.score * 100) + '%'}  ${r.seconds}s  ${r.toolCalls} calls${r.error ? `\n${r.error}` : ''}`);
  for (const c of (r.checks ?? []).filter((c) => !fails || !c.pass)) console.log(`  ${c.pass ? 'ok' : 'X '} ${c.name} | ${c.detail.replace(/\s+/g, ' ')}`);
}
