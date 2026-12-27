/** Downloads, checks and installs the newest Sam. Run by checkForUpdate (update.ts) in a process of its own. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { findProgram, launch } from './platform.js';
import { APP, LOG, newer, serverIn, VERSION, versions } from './update.js';

const FROM = process.env.SAM_UPDATE_URL ?? 'https://samedits.dev/sam-mcp.json';
const log = (s: string) => writeFileSync(LOG, `${new Date().toISOString()} ${s}\n`);

async function get(url: URL | string, ms: number): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** npm's own script, given to Node directly because Windows cannot start npm without a shell: beside the npx that started Sam, or the one that came with Node. */
function npm(): { cmd: string; args: string[] } {
  const node = dirname(process.execPath);
  const dirs = [
    ...(process.env.npm_execpath ? [dirname(process.env.npm_execpath)] : []),
    join(node, 'node_modules', 'npm', 'bin'),
    join(node, '..', 'lib', 'node_modules', 'npm', 'bin'),
  ];
  const cli = dirs.map((d) => join(d, 'npm-cli.js')).find((f) => existsSync(f));
  return launch(cli ?? findProgram('npm') ?? 'npm');
}

function npmInstall(dir: string): Promise<void> {
  // Started by npx, this process carries npx's own settings; keep only the ones about where packages come from.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k) || /^npm_config_(cache|registry|userconfig)$/i.test(k)));
  const how = npm();
  return new Promise((res, rej) => {
    let err = '';
    const p = spawn(how.cmd, [...how.args, 'install', './sam-mcp.tgz', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir, env, stdio: ['ignore', 'ignore', 'pipe'], timeout: 300_000, windowsHide: true });
    p.stderr.on('data', (d) => (err += d));
    p.on('error', rej);
    p.on('close', (code) => (code === 0 ? res() : rej(new Error(`npm install failed: ${err.trim().slice(-300)}`))));
  });
}

/** Starts the new server and waits for it to answer as the version it should be. */
function starts(server: string, version: string): Promise<void> {
  return new Promise((res, rej) => {
    const p = spawn(process.execPath, [server], { env: { ...process.env, SAM_NO_UPDATE: '1' }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let answer: Error | 'ok' | undefined;
    const settle = () => (answer === 'ok' ? res() : rej(answer ?? new Error('the new version stopped at once')));
    // Settles once it has ended: Windows does not move a folder that a program is running from.
    const done = (e?: Error) => {
      if (answer) return;
      answer = e ?? 'ok';
      clearTimeout(timer);
      if (p.pid === undefined) settle();
      else p.kill();
    };
    const timer = setTimeout(() => done(new Error('the new version did not answer')), 30_000);
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
      if (!out.includes('\n')) return;
      if (out.includes(`"version":"${version}"`)) done();
      else done(new Error('the new version gave a wrong answer'));
    });
    p.on('error', done);
    p.on('close', () => {
      clearTimeout(timer);
      settle();
    });
    p.stdin.on('error', () => {});
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'sam-update', version: '1' } } }) + '\n');
  });
}

/** A virus scanner on Windows can hold new files for a moment. */
async function move(from: string, to: string): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      return renameSync(from, to);
    } catch (e) {
      if (process.platform !== 'win32' || i >= 20) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

let dir: string | undefined;
try {
  // Left behind if the computer was turned off during an update.
  for (const d of readdirSync(APP)) if (d.startsWith('.new-') && Date.now() - statSync(join(APP, d)).mtimeMs > 86_400_000) rmSync(join(APP, d), { recursive: true, force: true });

  const { version, sha256 } = JSON.parse((await get(FROM, 15_000)).toString()) as { version: string; sha256: string };
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('the site gave no version number');
  if (!newer(version, VERSION) || versions().includes(version)) log(`up to date (newest is ${version})`);
  else {
    const tgz = await get(new URL('sam-mcp.tgz', FROM), 120_000);
    if (createHash('sha256').update(tgz).digest('hex') !== sha256) throw new Error(`the download of ${version} does not match its checksum`);
    dir = mkdtempSync(join(APP, '.new-'));
    writeFileSync(join(dir, 'sam-mcp.tgz'), tgz);
    writeFileSync(join(dir, 'package.json'), '{"private":true}\n');
    await npmInstall(dir);
    await starts(serverIn(version, dir), version);
    await move(dir, join(APP, version));
    // Older ones may still be running in another session, so keep a few.
    for (const v of versions().slice(3)) if (v !== VERSION) rmSync(join(APP, v), { recursive: true, force: true });
    log(`installed ${version}`);
  }
} catch (e) {
  log(`failed: ${(e as Error).message}`);
} finally {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
