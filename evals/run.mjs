#!/usr/bin/env node
/**
 * Run Sam's evals. Each case replays something that went wrong in real sessions.
 *
 *   node evals/run.mjs                              every case once, against your files as they are
 *   node evals/run.mjs --ref 8a67c4d -n 3           against the tooling of a commit, three times each
 *   node evals/run.mjs quiet-music upload-kit       some cases
 *   node evals/run.mjs --env evals/env-short        another CLAUDE.md / system prompt / settings folder
 *   node evals/run.mjs --compare base new           two finished runs side by side
 */
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { CACHE, EVALS, check, existsSync, join, layOutWorkspace, mkdirSync, readFileSync, readdirSync, resolve, rmSync, runClaude, sh, tooling, writeFileSync } from './lib.mjs';
import { samServer } from './mcp.mjs';
import { startEditor } from './editor/start.mjs';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
  ref: { type: 'string', default: 'worktree' }, n: { type: 'string', short: 'n', default: '1' }, model: { type: 'string', default: 'claude-opus-5-6' },
  effort: { type: 'string', default: 'medium' }, jobs: { type: 'string', short: 'j', default: '4' }, env: { type: 'string', default: join(EVALS, 'env') },
  name: { type: 'string' }, compare: { type: 'boolean', default: false }, list: { type: 'boolean', default: false }, rescore: { type: 'string' },
} });
const RUNS = join(EVALS, 'results/runs');
const summaryOf = (name) => JSON.parse(readFileSync(existsSync(name) ? name : existsSync(join(EVALS, 'results', `${name}.json`)) ? join(EVALS, 'results', `${name}.json`) : join(RUNS, name, 'summary.json'), 'utf8'));
const pct = (x) => (x === undefined ? '   -' : `${Math.round(x * 100)}%`.padStart(4));

if (o.compare) {
  const [a, b] = positionals.map(summaryOf);
  const ids = [...new Set([...Object.keys(a.cases), ...Object.keys(b.cases)])];
  console.log(`${'case'.padEnd(26)} ${a.name.padStart(16)} ${b.name.padStart(16)}   (share of checks passed; full passes)`);
  for (const id of ids) {
    const f = (c) => (c ? `${pct(c.score)} ${c.passed}/${c.trials}` : '-').padStart(16);
    console.log(`${id.padEnd(26)} ${f(a.cases[id])} ${f(b.cases[id])}`);
  }
  console.log(`${'all'.padEnd(26)} ${pct(a.score).padStart(16)} ${pct(b.score).padStart(16)}`);
  process.exit();
}

const all = {};
for (const f of readdirSync(join(EVALS, 'cases')).filter((f) => f.endsWith('.mjs')).sort()) all[f.slice(0, -4)] = (await import(join(EVALS, 'cases', f))).default;
if (o.list) { for (const [id, c] of Object.entries(all)) console.log(`${id.padEnd(26)} ${c.surface.padEnd(7)} ${c.title}`); process.exit(); }
const ids = positionals.length ? positionals : o.rescore ? Object.keys(summaryOf(o.rescore).cases).filter((id) => all[id]) : Object.keys(all);
for (const id of ids) if (!all[id]) { console.error(`No case "${id}". Cases: ${Object.keys(all).join(', ')}`); process.exit(1); }

const envDir = resolve(o.env);
const name = o.rescore ?? o.name ?? `${o.ref}-${new Date().toISOString().slice(5, 16).replace(/[:T]/g, '')}-${randomBytes(2).toString('hex')}`;
const old = o.rescore ? summaryOf(o.rescore) : undefined;
// A commit's hash, not "HEAD": rescoring later must use the same tooling.
const ref = old?.ref ?? (o.ref === 'worktree' ? o.ref : sh('git', ['-C', EVALS, 'rev-parse', '--short=10', `${o.ref}^{commit}`]).trim());
const root = tooling(ref);
const out = join(RUNS, name);
mkdirSync(out, { recursive: true });
const system = readFileSync(join(envDir, 'system.md'), 'utf8').trim();
const { readTrace } = await import('./lib.mjs');

async function trial(id, k) {
  const c = all[id];
  const base = join(out, id, String(k));
  const dir = join(base, 'project');
  const tracePath = join(base, 'trace.jsonl');
  if (!o.rescore) { rmSync(base, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); }
  let t = { calls: [], final: '', turns: 0, costUsd: 0, seconds: 0 }, checks, editor;
  try {
    if (o.rescore) {
      if (c.surface === 'tool') return JSON.parse(readFileSync(join(base, 'result.json'), 'utf8'));
      t = { ...readTrace(tracePath), seconds: JSON.parse(readFileSync(join(base, 'result.json'), 'utf8')).seconds };
    } else {
      await c.setup?.({ dir, root });
      if (c.surface !== 'tool') {
        layOutWorkspace(dir, envDir);
        const run = { dir, prompt: typeof c.prompt === 'function' ? c.prompt({ dir }) : c.prompt, model: o.model, effort: o.effort, timeoutS: c.timeoutS ?? 900, tracePath, settingsFile: join(envDir, 'settings.json') };
        if (c.surface === 'editor') {
          editor = await startEditor(root, join(dir, 'spec.json'));
          t = await runClaude({ ...run, system: [editor.instructions, system].filter(Boolean).join('\n\n'), mcp: { sam_editor: { type: 'http', url: editor.url } }, tools: 'Bash,Read,ToolSearch' });
        } else t = await runClaude({ ...run, system, mcp: { sam: samServer(root) } });
      }
    }
    if (t.apiError && /limit|overloaded|authenticat|credit/i.test(t.apiError)) throw new Error(`Claude Code: ${t.apiError}`);
    checks = await c.check({ dir, t, root });
    if (t.timedOut) checks.push(check('finishes in time', false, `stopped after ${t.seconds} s`));
  } catch (e) {
    checks = undefined;
    t.harnessError = e.stack?.slice(0, 600) ?? String(e);
  } finally { editor?.stop(); }
  const r = { id, trial: k, score: checks ? checks.filter((x) => x.pass).length / checks.length : undefined, passed: !!checks?.every((x) => x.pass), checks, error: t.harnessError,
    seconds: t.seconds, turns: t.turns, toolCalls: t.calls.length, costUsd: t.costUsd, final: t.final.slice(0, 1500) };
  writeFileSync(join(base, 'result.json'), JSON.stringify(r, null, 1));
  const mark = r.error ? 'ERROR' : r.passed ? 'pass ' : 'FAIL ';
  console.log(`${mark} ${id} #${k}  ${pct(r.score)}  ${r.seconds ?? 0}s ${r.toolCalls} calls` + (r.error ? `\n      ${r.error.split('\n')[0]}` : (checks ?? []).filter((x) => !x.pass).map((x) => `\n      x ${x.name}: ${x.detail.replace(/\s+/g, ' ').slice(0, 220)}`).join('')));
  return r;
}

const queue = [];
const n = old?.n ?? Number(o.n);
for (let k = 1; k <= n; k++) for (const id of ids) if (k === 1 || all[id].surface !== 'tool') queue.push([id, k]);
const results = [];
console.log(`${name}: ${queue.length} trials of ${ids.length} cases on ${ref} (${o.model}, ${o.effort})`);
await Promise.all(Array.from({ length: Number(o.jobs) }, async () => { for (let q; (q = queue.shift()); ) results.push(await trial(...q)); }));

// Rescoring a few cases keeps the others as they were.
const cases = { ...(old?.cases ?? {}) };
for (const id of ids) {
  const rs = results.filter((r) => r.id === id && !r.error);
  if (!rs.length) { cases[id] = { trials: 0, passed: 0, errors: results.filter((r) => r.id === id).map((r) => r.error?.split('\n')[0]) }; continue; }
  const byCheck = {};
  for (const r of rs) for (const x of r.checks) (byCheck[x.name] ??= []).push(x.pass);
  cases[id] = { surface: all[id].surface, trials: rs.length, passed: rs.filter((r) => r.passed).length, score: rs.reduce((s, r) => s + r.score, 0) / rs.length,
    checks: Object.fromEntries(Object.entries(byCheck).map(([k, v]) => [k, `${v.filter(Boolean).length}/${v.length}`])),
    seconds: Math.round(rs.reduce((s, r) => s + (r.seconds ?? 0), 0) / rs.length), toolCalls: +(rs.reduce((s, r) => s + r.toolCalls, 0) / rs.length).toFixed(1) };
}
const scored = Object.values(cases).filter((c) => c.trials);
const summary = { name, ref, model: old?.model ?? o.model, effort: old?.effort ?? o.effort, n, date: new Date().toISOString(), score: scored.reduce((s, c) => s + c.score, 0) / scored.length,
  fullPasses: `${scored.reduce((s, c) => s + c.passed, 0)}/${scored.reduce((s, c) => s + c.trials, 0)}`, costUsd: +results.reduce((s, r) => s + (r.costUsd ?? 0), 0).toFixed(2), cases };
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 1));
console.log(`\n${name}: ${pct(summary.score).trim()} of checks, ${summary.fullPasses} trials fully pass. ${join(out, 'summary.json')}`);
