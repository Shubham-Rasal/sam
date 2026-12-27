/**
 * Call one Sam tool from the shell, the way an MCP client would (2026-07-28, tasks polled).
 *   npx tsx scripts/call.ts <tool> '<json args>'
 * Prints the text result; images are saved next to /tmp and their paths printed.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const [name, json = '{}'] = process.argv.slice(2);
const proc = spawn('node', [join(import.meta.dirname, '..', 'dist', 'index.js')], { stdio: ['pipe', 'pipe', 'inherit'] });
let buf = '';
const waiting = new Map<number, (m: any) => void>();
proc.stdout.on('data', (d) => {
  buf += d;
  for (let i; (i = buf.indexOf('\n')) >= 0; ) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (line.trim()) {
      const m = JSON.parse(line);
      waiting.get(m.id)?.(m);
    }
  }
});
let id = 1;
const env = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientInfo': { name: 'sam-call', version: '1' },
  'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } },
};
const rpc = (method: string, params: any) =>
  new Promise<any>((res) => {
    const n = id++;
    waiting.set(n, res);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params: { ...params, _meta: env } }) + '\n');
  });
let r = await rpc('tools/call', { name, arguments: JSON.parse(json) });
let result = r.result;
if (r.error) {
  console.error('error', JSON.stringify(r.error));
  process.exit(1);
}
if (result?.resultType === 'task') {
  let last = '';
  let wait = result.pollIntervalMs ?? 250;
  for (;;) {
    await new Promise((s) => setTimeout(s, wait));
    const g = (await rpc('tasks/get', { taskId: result.taskId })).result;
    wait = g.pollIntervalMs ?? wait;
    if (g.statusMessage && g.statusMessage !== last) process.stderr.write(`  ${(last = g.statusMessage)}\n`);
    if (g.status === 'working') continue;
    if (g.status !== 'completed') {
      console.error(`task ${g.status}: ${g.error?.message ?? g.statusMessage}`);
      process.exit(1);
    }
    result = g.result;
    break;
  }
}
let k = 0;
for (const c of result.content ?? []) {
  if (c.type === 'text') console.log(c.text);
  if (c.type === 'image') {
    const f = join(tmpdir(), `sam-${process.pid}-${k++}.${c.mimeType === 'image/png' ? 'png' : 'jpg'}`);
    writeFileSync(f, Buffer.from(c.data, 'base64'));
    console.log(`[image] ${f}`);
  }
}
proc.kill();
process.exit(result.isError ? 1 : 0);
