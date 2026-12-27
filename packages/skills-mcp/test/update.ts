/** Updates, as someone with an older Sam gets them: npx keeps its first copy, and Sam replaces it by itself. */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stop } from '../src/platform.js';

// The true path: npx reinstalls every time when its cache is behind a link, and macOS's temp folder is.
const T = realpathSync.native(mkdtempSync(join(tmpdir(), 'sam-update-')));
const site = join(T, 'site');
mkdirSync(site);
let failures = 0;
const ok = (cond: unknown, msg: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
};
const pack = (): string => {
  execFileSync('node', ['scripts/pack.mjs', site], { stdio: ['ignore', 'ignore', 'inherit'] });
  return JSON.parse(readFileSync(join(site, 'sam-mcp.json'), 'utf-8')).version;
};

const web = createServer((q, r) => {
  const f = join(site, q.url!);
  if (!existsSync(f)) return void r.writeHead(404).end();
  r.writeHead(200, { 'cache-control': 'public, max-age=0, must-revalidate' }).end(readFileSync(f));
});
await new Promise<void>((s) => web.listen(0, '127.0.0.1', s));
const url = `http://127.0.0.1:${(web.address() as { port: number }).port}`;
const home = join(T, 'home');
const app = join(home, 'app');
// An agent does not start Sam from inside npm, so leave out the settings npm gives its scripts.
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_/i.test(k))), SAM_HOME: home, SAM_UPDATE_URL: `${url}/sam-mcp.json`, npm_config_cache: join(T, 'npm') };
delete (env as NodeJS.ProcessEnv).SAM_NO_UPDATE;

// npx itself is a script on Windows, which needs a shell; the file it runs does not.
const npx = [join(dirname(process.execPath), 'node_modules'), join(dirname(process.execPath), '..', 'lib', 'node_modules')].map((d) => join(d, 'npm', 'bin', 'npx-cli.js')).find((f) => existsSync(f))!;

/** One session: start Sam the way an agent does and return the version that answers, and what sam_status says. */
function session(extra: NodeJS.ProcessEnv = {}): Promise<{ version: string; sam: any }> {
  return new Promise((res, rej) => {
    const p = spawn(process.execPath, [npx, '-y', `${url}/sam-mcp.tgz`], { cwd: T, env: { ...env, ...extra }, stdio: ['pipe', 'pipe', 'ignore'] });
    const send = (m: object) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
    let buf = '';
    let version = '';
    p.on('error', rej);
    p.on('close', () => rej(new Error('Sam ended early')));
    p.stdout.on('data', (d) => {
      buf += d;
      for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
        const m = JSON.parse(buf.slice(0, i));
        if (m.id === 1) {
          version = m.result.serverInfo.version;
          send({ method: 'notifications/initialized' });
          send({ id: 2, method: 'tools/call', params: { name: 'sam_status', arguments: {} } });
        } else if (m.id === 2) {
          p.removeAllListeners('close');
          // Ends the way an agent ends it. Windows deletes no folder that a program still runs in, so wait for that.
          const late = setTimeout(() => stop(p), 10_000);
          p.on('close', () => {
            clearTimeout(late);
            res({ version, sam: m.result.structuredContent.sam });
          });
          p.stdin.end();
        }
      }
    });
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  });
}
const lastCheck = join(app, 'last-check');
async function checked(): Promise<string> {
  for (let i = 0; i < 300; i++) {
    const s = existsSync(lastCheck) ? readFileSync(lastCheck, 'utf-8') : '';
    if (s && !s.startsWith('checking')) return s;
    await new Promise((r) => setTimeout(r, 200));
  }
  return 'no answer';
}
const again = () => rmSync(lastCheck, { force: true }); // as if an hour had passed

try {
  const v1 = pack();
  ok((await session({ SAM_NO_UPDATE: '1' })).version === v1, `a new install runs ${v1}`);
  ok(!existsSync(app), 'SAM_NO_UPDATE looks for nothing');
  await session();
  ok(/up to date/.test(await checked()), 'the newest version is left alone');

  const v2 = pack();
  ok(v2 !== v1, `the next build is numbered ${v2}`);
  ok((await session()).version === v1 && /up to date/.test(readFileSync(lastCheck, 'utf-8')), 'it looks at most once an hour');
  again();
  ok((await session()).version === v1, 'a session starts at once with the version it has');
  ok((await checked()).includes(`installed ${v2}`), `${v2} is installed in the background`);
  const s2 = await session();
  ok(s2.version === v2 && s2.sam.version === v2, `the next session runs ${v2}`);

  // a release that cannot start
  const v3 = pack();
  const x = join(T, 'broken');
  mkdirSync(x);
  execFileSync('tar', ['xzf', '../site/sam-mcp.tgz'], { cwd: x }); // not a full path: tar on Windows may take C: for another computer
  writeFileSync(join(x, 'package', 'dist', 'server.js'), 'process.exit(1)\n');
  execFileSync('tar', ['czf', '../site/sam-mcp.tgz', 'package'], { cwd: x });
  const sha = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
  writeFileSync(join(site, 'sam-mcp.json'), JSON.stringify({ version: v3, sha256: sha(join(site, 'sam-mcp.tgz')) }));
  again();
  await session();
  ok(/failed: the new version/.test(await checked()), 'a version that cannot start is refused');

  // a file that is not the one the site announced
  writeFileSync(join(site, 'sam-mcp.json'), JSON.stringify({ version: v3, sha256: '0'.repeat(64) }));
  again();
  await session();
  ok(/checksum/.test(await checked()), 'a damaged download is refused');
  ok((await session()).version === v2, `Sam keeps running ${v2}`);
  ok(readdirSync(app).sort().join() === [v2, 'last-check'].sort().join(), 'nothing is left behind');

  // an installed version that breaks later
  cpSync(join(app, v2), join(app, '9.9.9'), { recursive: true });
  writeFileSync(join(app, '9.9.9', 'node_modules', 'sam-mcp', 'dist', 'server.js'), 'throw new Error("broken")\n');
  ok((await session({ SAM_NO_UPDATE: '1' })).version === v1, 'a broken update falls back to the copy npx has');
} finally {
  web.close();
  rmSync(T, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
