/**
 * Time every tool on every film, one render at a time.
 *   SAM_DIR=<checkout> node run.mjs [--films talk,wall] [--tools sam,remotion] [--rounds 3] [--smoke]
 * Before a run it waits for the computer to go quiet; during a run it measures how much CPU everything else used.
 * A run disturbed by more than --noise cores is kept in results.jsonl, marked, and tried again.
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync, statSync, statfsSync, writeFileSync, existsSync } from 'node:fs';
import { cpus, homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ASSETS, FILMS, HERE, WORK, film } from './films.mjs';
import { writeProject } from './hyperframes.mjs';

const { values: o } = parseArgs({ options: { films: { type: 'string' }, tools: { type: 'string' }, rounds: { type: 'string', default: '3' }, noise: { type: 'string', default: '2' }, tries: { type: 'string', default: '4' }, 'max-wait': { type: 'string', default: '3600' }, smoke: { type: 'boolean', default: false } } });
const SAM_DIR = (process.env.SAM_DIR ??= join(HERE, '../..'));
const TOOLS = ['sam', 'sam-app', 'hyperframes', 'remotion'];
/** The app's timeline has no particles, 3D or free-form graphics, so it cannot make these. */
const CANNOT = { 'sam-app': ['launch', 'wall'] };
const films = o.films?.split(',') ?? Object.keys(FILMS);
const tools = o.tools?.split(',') ?? TOOLS;
const results = join(WORK, 'results.jsonl');
const OUT = join(WORK, 'out');
mkdirSync(OUT, { recursive: true });
mkdirSync(join(WORK, 'logs'), { recursive: true });

const chrome = join(HERE, '../../apps/electron/node_modules/.remotion/chrome-headless-shell/mac-arm64/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const env = {
  ...process.env,
  SAM_DIR,
  SAM_HOME: join(WORK, 'sam-home'), // its own queue and picture record: never wait for, or touch, the user's
  HYPERFRAMES_RENDER_LOCK: 'off', // waiting for another session's render is not rendering
  HYPERFRAMES_NO_TELEMETRY: '1', DO_NOT_TRACK: '1',
  ...(existsSync(chrome) ? { BENCH_REMOTION_CHROME: chrome } : {}),
};
const ticks = () => cpus().reduce((s, c) => { const t = c.times; return { busy: s.busy + t.user + t.nice + t.sys + t.irq, all: s.all + t.user + t.nice + t.sys + t.irq + t.idle }; }, { busy: 0, all: 0 });
const cores = cpus().length;
/** CPU seconds of a process and everything it ever started. The engines kill Chrome at the end, and the helpers' time is
 *  then lost to `time`, so the tree is watched while it lives. */
function watchTree(root) {
  const mine = new Map([[root, 0]]);
  const secs = (t) => t.split(/[:-]/).reduce((a, x) => a * 60 + +x, 0);
  const look = () => new Promise((done) => {
    const p = spawn('ps', ['-Ao', 'pid=,ppid=,time='], { stdio: ['ignore', 'pipe', 'ignore'] });
    let text = '';
    p.stdout.on('data', (d) => (text += d));
    p.on('close', () => {
      const rows = text.trim().split('\n').map((l) => l.trim().split(/\s+/)).map(([pid, ppid, time]) => [+pid, +ppid, secs(time)]);
      for (let grew = true; grew; ) { grew = false; for (const [pid, ppid] of rows) if (!mine.has(pid) && mine.has(ppid)) { mine.set(pid, 0); grew = true; } }
      for (const [pid, , t] of rows) if (mine.has(pid)) mine.set(pid, Math.max(mine.get(pid), t));
      done();
    });
  });
  const timer = setInterval(look, 500);
  return () => { clearInterval(timer); return [...mine.values()].reduce((a, b) => a + b, 0); };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function busyCores(ms = 3000) { const a = ticks(); await sleep(ms); const b = ticks(); return ((b.busy - a.busy) / (b.all - a.all)) * cores; }
const freeGb = () => { const f = statfsSync(WORK); return (f.bavail * f.bsize) / 1e9; };
/** HyperFrames and Remotion write frames to disk while they work; running out would fail or slow a run. */
const needGb = (id) => (id === 'grade4k' ? 3.5 : 1.3);
async function quiet(id) {
  const t = Date.now();
  let calm = 0, now = 0;
  while (Date.now() - t < +o['max-wait'] * 1000) {
    now = await busyCores();
    calm = now < +o.noise && freeGb() > needGb(id) ? calm + 1 : 0;
    if (calm >= 2) return { waited: (Date.now() - t) / 1000, before: now };
  }
  return { waited: (Date.now() - t) / 1000, before: now, gaveUp: true };
}

function command(tool, id, out) {
  if (tool === 'sam') return ['node', [join(HERE, 'sam.mjs'), id, out]];
  if (tool === 'sam-app') return ['node', [join(HERE, 'sam-app.mjs'), id, out]];
  if (tool === 'remotion') return ['node', [join(HERE, 'remotion.mjs'), id, out]];
  const dir = join(WORK, 'projects', `hf-${id}`);
  writeProject(film(id), dir);
  return ['hyperframes', ['render', dir, '-o', out, '--quiet']];
}

async function once(tool, id, round) {
  const out = join(OUT, `${id}-${tool}.mp4`);
  if (tool === 'sam' && id === 'music' && !existsSync(join(OUT, 'talk-sam.mp4'))) throw new Error('run talk first');
  const [cmd, args] = command(tool, id, out);
  // HyperFrames keeps extracted video frames between renders, and SAM remembers finished pictures. Every film starts
  // without either, so each run is a first render; the music swap keeps what the talk left, as it would in real use.
  const cache = join(WORK, `frames-${tool}`);
  const tmp = join(WORK, 'tmp'); // everything a render leaves in the temp folder goes with it
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  if (id !== 'music') for (const d of [cache, join(WORK, 'sam-home/pictures')]) rmSync(d, { recursive: true, force: true });
  const gate = o.smoke ? { waited: 0 } : await quiet(id);
  rmSync(out, { force: true });
  const a = ticks(), t = process.hrtime.bigint();
  const p = spawn('/usr/bin/time', ['-l', cmd, ...args], { env: { ...env, HYPERFRAMES_EXTRACT_CACHE_DIR: cache, TMPDIR: tmp }, cwd: WORK });
  const tree = watchTree(p.pid);
  let log = '';
  p.stdout.on('data', (d) => (log += d));
  p.stderr.on('data', (d) => (log += d));
  const code = await new Promise((r) => p.on('close', r));
  const wall = Number(process.hrtime.bigint() - t) / 1e9;
  const b = ticks();
  const seen = tree();
  rmSync(tmp, { recursive: true, force: true });
  writeFileSync(join(WORK, 'logs', `${id}-${tool}-${round}.log`), log);
  if (code !== 0 || !existsSync(out)) { console.log(`FAILED ${id} ${tool} (exit ${code}): ${log.match(/.*(?:Error|disk space|ENOSPC).*/)?.[0]?.slice(0, 300)}`); return { ok: false, retry: /ENOSPC|disk space/i.test(log) }; }
  const m = log.match(/([\d.]+) real\s+([\d.]+) user\s+([\d.]+) sys/);
  const cpu = Math.max(+m[2] + +m[3], seen);
  const others = Math.max(0, (((b.busy - a.busy) / (b.all - a.all)) * cores * wall - cpu) / wall);
  const v = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,nb_read_packets,r_frame_rate:format=duration', '-of', 'json', out]));
  const steps = log.match(/^\{"(?:bundle|cut_video|render_composition)".*\}$/m)?.[0];
  const clean = others <= +o.noise;
  if (id !== 'talk') rmSync(cache, { recursive: true, force: true }); // disk
  const r = { at: new Date().toISOString(), film: id, tool, round, wall: +wall.toFixed(2), cpu: +cpu.toFixed(1), others: +others.toFixed(2), clean, smoke: o.smoke, waited: Math.round(gate.waited), frames: +v.streams[0].nb_read_packets, size: `${v.streams[0].width}x${v.streams[0].height}`, seconds: +(+v.format.duration).toFixed(2), mb: +(statSync(out).size / 1e6).toFixed(1), steps: steps ? JSON.parse(steps) : undefined, load: +execFileSync('sysctl', ['-n', 'vm.loadavg']).toString().split(' ')[1] };
  appendFileSync(results, JSON.stringify(r) + '\n');
  console.log(`${id.padEnd(9)} ${tool.padEnd(12)} round ${round}  ${r.wall.toFixed(1).padStart(6)} s  cpu ${String(r.cpu).padStart(6)}  others ${r.others} cores ${clean ? '' : 'DISTURBED'}  ${r.frames} frames ${r.mb} MB`);
  return { ok: true, clean };
}

film('launch'); film('grade4k'); film('wall'); film('talk'); film('music'); // fills assets/
for (const f of ['gsap.min.js', 'sans.ttf']) if (!existsSync(join(ASSETS, f))) throw new Error(`Put ${f} in ${ASSETS}`);
if (tools.includes('sam-app')) { const r = spawnSync('node', [join(HERE, 'sam-app.mjs'), '--bundle'], { env, stdio: 'inherit' }); if (r.status) process.exit(1); }
for (let round = 1; round <= (o.smoke ? 1 : +o.rounds); round++)
  for (const id of films) {
    // A different tool goes first each round, so a slow drift of the machine does not favour one.
    const order = tools.filter((t) => !CANNOT[t]?.includes(id));
    order.push(...order.splice(0, (round - 1) % order.length));
    for (const tool of order) for (let n = 0; n < (o.smoke ? 1 : +o.tries); n++) { const r = await once(tool, id, round); if (r.ok ? r.clean : !r.retry) break; }
  }
