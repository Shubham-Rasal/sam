/** Call one of Sam's tools directly, with no agent in between (tool cases and fixtures). */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { cleanEnv, samHome } from './lib.mjs';

export const samServer = (root) => ({ type: 'stdio', command: process.execPath, args: [join(root, 'packages/skills-mcp/dist/index.js')], env: { SAM_HOME: samHome() } });

export async function callTool(root, name, args, { timeoutS = 300, cwd } = {}) {
  const s = samServer(root);
  const p = spawn(s.command, s.args, { env: cleanEnv(s.env), stdio: ['pipe', 'pipe', 'ignore'], cwd });
  let buf = '';
  const waiting = new Map();
  p.stdout.on('data', (d) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0; ) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try { const m = JSON.parse(line); waiting.get(m.id)?.(m); } catch {}
    }
  });
  const rpc = (id, method, params) => new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error(`${name}: no answer in ${timeoutS} s`)), timeoutS * 1000);
    waiting.set(id, (m) => { clearTimeout(timer); res(m); });
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  try {
    await rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'sam-evals', version: '1' } });
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const r = await rpc(2, 'tools/call', { name, arguments: args });
    if (r.error) return { error: true, text: r.error.message };
    return { error: !!r.result.isError, text: (r.result.content ?? []).map((c) => c.text ?? '').join('\n'), data: r.result.structuredContent };
  } finally { p.kill(); }
}
