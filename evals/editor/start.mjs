/** Start the headless editor on a free port and build the system prompt SAM gives its agent. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const freePort = () => new Promise((res) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

async function instructions(root, spec) {
  const esbuild = createRequire(import.meta.url)(join(import.meta.dirname, '../../node_modules/esbuild'));
  const out = join(import.meta.dirname, '../.cache/editor', `instructions-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  await esbuild.build({ entryPoints: [join(root, 'apps/electron/src/services/agent-instructions.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error' });
  const { buildAgentInstructions } = await import(pathToFileURL(out).href);
  const end = Math.max(0, ...spec.clips.map((c) => c.timelineStart + (c.end - c.start) / (c.speed ?? 1)));
  return buildAgentInstructions('edit', { workspaceFolder: null, currentTime: 0, durationSec: end, clipCount: spec.clips.length, selectedIds: [], aspectRatio: '16:9', mediaPaths: [...new Set(spec.clips.map((c) => c.videoPath))] });
}

export async function startEditor(root, specPath) {
  const port = await freePort();
  mkdirSync(join(import.meta.dirname, '../.cache/editor'), { recursive: true });
  const p = spawn(process.execPath, [join(import.meta.dirname, 'headless.mjs'), root, specPath, String(port)], { stdio: ['pipe', 'pipe', 'pipe'] });
  let err = '';
  await new Promise((res, rej) => {
    p.stdout.on('data', (d) => String(d).includes('ready') && res());
    p.stderr.on('data', (d) => (err += d));
    p.on('close', (c) => rej(new Error(`headless editor stopped (${c}): ${err.slice(0, 800)}`)));
  });
  return { url: `http://127.0.0.1:${port}/mcp`, base: `http://127.0.0.1:${port}`, instructions: await instructions(root, JSON.parse(readFileSync(specPath, 'utf8'))), stop: () => p.kill() };
}
