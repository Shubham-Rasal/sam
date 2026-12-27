/** SAM's MCP tools, called the way an agent calls them: cut_video for cuts, then render_composition for graphics. */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { ASSETS, WORK, film } from './films.mjs';
import { writeProject } from './hyperframes.mjs';

/** One tool call over MCP. Waiting for the server to be gone is what gets the CPU of everything it started counted. */
async function tool(name, args) {
  const t = Date.now();
  const p = spawn('node', [join(process.env.SAM_DIR, 'packages/skills-mcp/dist/index.js')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  createInterface({ input: p.stdout }).on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m); });
  let id = 0;
  const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientInfo': { name: 'bench', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } } };
  const rpc = (method, params) => new Promise((res, rej) => {
    waiting.set(++id, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta } }) + '\n');
  });
  let r = await rpc('tools/call', { name, arguments: args });
  if (r.resultType === 'task') {
    const { taskId } = r;
    let g = r;
    do {
      await new Promise((s) => setTimeout(s, g.pollIntervalMs ?? 250));
      g = await rpc('tasks/get', { taskId });
    } while (g.status === 'working');
    if (g.status !== 'completed') throw new Error(`${name} ${g.status}: ${g.error?.message ?? g.statusMessage}`);
    r = g.result;
  }
  steps[name] = (Date.now() - t) / 1000;
  const gone = once(p, 'exit');
  p.kill();
  await gone;
  const said = r.content?.filter((c) => c.type === 'text').map((c) => c.text).join('\n') ?? '';
  console.error(said.slice(0, 600));
  if (r.isError) throw new Error(said);
}
const steps = {};
const [id, out] = process.argv.slice(2);
const f = film(id);
const cutTo = (file) => tool('cut_video', {
  source: join(ASSETS, f.cuts[0].src), out: file, ranges: f.cuts.map((c) => ({ from: c.from, to: c.from + c.dur, zoom: c.zoom })),
  fps: 30, punch_in: 1, focus_x: 0.5, focus_y: 0.4, max_pause: null, max_shot: 0, snap_to_words: false,
  lufs: null, compress: false, denoise: 0, // sound left alone, because the other two leave it alone
});
if (id === 'roughcut') await cutTo(out);
else {
  const dir = join(WORK, 'projects', 'sam-' + (id === 'music' ? 'talk' : id));
  let g = f;
  if (f.cuts) {
    const base = 'talk-base.mp4';
    if (id === 'talk') await cutTo(join(ASSETS, base)); // swapping the music does not cut again
    const one = { src: base, from: 0, start: 0, dur: f.dur };
    g = { ...f, id: 'talk', cuts: undefined, videos: [one], audios: [{ ...one, gain: 1 }, f.audios.at(-1)] };
  }
  writeProject(g, dir);
  await tool('render_composition', { dir, out });
}
console.log(JSON.stringify(steps));
