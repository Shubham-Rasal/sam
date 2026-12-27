/** results.jsonl -> a table: median wall time of the undisturbed runs, their spread, and how many there were. */
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus, totalmem, release } from 'node:os';
import { join } from 'node:path';
import { FILMS, WORK, film } from './films.mjs';

const runs = readFileSync(join(WORK, 'results.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !r.smoke && !r.invalid);
/** Cores the rest of the computer may use on average during a run that counts (run.mjs --noise decides what is repeated). */
const NOISE = +(process.argv[2] ?? 2);
const TOOLS = { sam: 'SAM (agent tools)', 'sam-app': 'SAM Mac app', hyperframes: 'HyperFrames', remotion: 'Remotion' };
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const cell = (id, tool) => {
  const all = runs.filter((r) => r.film === id && r.tool === tool);
  const ok = all.filter((r) => r.others <= NOISE);
  if (!ok.length) return all.length ? { text: 'no clean run', disturbed: all.length } : { text: '–' };
  const w = ok.map((r) => r.wall);
  return { s: median(w), lo: Math.min(...w), hi: Math.max(...w), n: ok.length, disturbed: all.length - ok.length, cpu: median(ok.map((r) => r.cpu)), mb: median(ok.map((r) => r.mb)), steps: ok[0].steps };
};
const table = Object.fromEntries(Object.keys(FILMS).map((id) => [id, Object.fromEntries(Object.keys(TOOLS).map((t) => [t, cell(id, t)]))]));
const sec = (c) => (c.s === undefined ? c.text : `${c.s.toFixed(1)} s`);
const md = [`| Film | Length | ${Object.values(TOOLS).join(' | ')} |`, `| --- | ---: |${' ---: |'.repeat(4)}`];
for (const id of Object.keys(FILMS)) md.push(`| ${FILMS[id]} | ${film(id).dur.toFixed(0)} s | ${Object.keys(TOOLS).map((t) => sec(table[id][t])).join(' | ')} |`);
md.push('', '| Film | Tool | Median | Range | Clean runs | Disturbed | CPU time | File |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const id of Object.keys(FILMS)) for (const t of Object.keys(TOOLS)) { const c = table[id][t]; if (c.s !== undefined) md.push(`| ${id} | ${TOOLS[t]} | ${c.s.toFixed(1)} s | ${c.lo.toFixed(1)}–${c.hi.toFixed(1)} s | ${c.n} | ${c.disturbed} | ${c.cpu.toFixed(0)} s | ${c.mb} MB |`); }
md.push('', `${cpus()[0].model}, ${cpus().length} cores, ${Math.round(totalmem() / 2 ** 30)} GB, Darwin ${release()}`);
writeFileSync(join(WORK, 'table.md'), md.join('\n') + '\n');
writeFileSync(join(WORK, 'table.json'), JSON.stringify(table, null, 1));
console.log(md.join('\n'));
