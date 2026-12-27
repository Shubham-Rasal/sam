// Builds the public download: one file that `npx` can run, no login and no registry account.
// Usage: pnpm pack:site  (writes sam-mcp.tgz and sam-mcp.json to apps/site/public, or to the folder given as an argument)
// Each build gets the next version number: that is how a Sam people already have knows there is a new one.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = resolve(process.argv[2] ?? join(root, '../../apps/site/public'));
const out = join(site, 'sam-mcp.tgz');
const manifest = join(site, 'sam-mcp.json');
const num = (v) => v.split('.').reduce((n, x) => n * 1e4 + Number(x), 0);
const shell = process.platform === 'win32'; // npm is a script there, which needs one
const stage = mkdtempSync(join(tmpdir(), 'sam-mcp-'));
try {
  rmSync(join(root, 'dist'), { recursive: true, force: true });
  execFileSync(process.execPath, [createRequire(import.meta.url).resolve('typescript/bin/tsc'), '-p', '.'], { cwd: root, stdio: 'inherit' });
  for (const f of ['dist', 'skills', 'README.md']) {
    cpSync(join(root, f), join(stage, f), { recursive: true, filter: (p) => !/__pycache__|\.DS_Store/.test(p) });
  }
  const p = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8'));
  const last = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf-8')).version : p.version;
  const version = num(p.version) > num(last) ? p.version : last.replace(/\d+$/, (n) => Number(n) + 1);
  const { description, license, type, main, bin, engines, dependencies } = p;
  writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: 'sam-mcp', version, description, license, type, main, bin, engines, dependencies }, null, 2));
  const [{ filename, size, entryCount }] = JSON.parse(execFileSync('npm', ['pack', '--json'], { cwd: stage, encoding: 'utf-8', shell }));
  cpSync(join(stage, filename), out);
  writeFileSync(manifest, JSON.stringify({ version, sha256: createHash('sha256').update(readFileSync(out)).digest('hex') }) + '\n');
  console.log(`${out}  ${Math.round(size / 1024)} KB, ${entryCount} files, v${version}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
