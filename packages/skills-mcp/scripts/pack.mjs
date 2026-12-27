// Builds the public download: one file that `npx` can run, no login and no registry account.
// Usage: pnpm pack:site  (writes apps/site/public/sam-mcp.tgz)
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, '../../apps/site/public/sam-mcp.tgz');
const stage = mkdtempSync(join(tmpdir(), 'sam-mcp-'));
try {
  rmSync(join(root, 'dist'), { recursive: true, force: true });
  execFileSync('npx', ['tsc', '-p', '.'], { cwd: root, stdio: 'inherit' });
  for (const f of ['dist', 'skills', 'views', 'README.md']) {
    cpSync(join(root, f), join(stage, f), { recursive: true, filter: (p) => !/__pycache__|\.DS_Store/.test(p) });
  }
  const p = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8'));
  const { version, description, license, type, main, bin, engines, dependencies } = p;
  writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: 'sam-mcp', version, description, license, type, main, bin, engines, dependencies }, null, 2));
  const [{ filename, size, entryCount }] = JSON.parse(execFileSync('npm', ['pack', '--json'], { cwd: stage, encoding: 'utf-8' }));
  cpSync(join(stage, filename), out);
  console.log(`${out}  ${Math.round(size / 1024)} KB, ${entryCount} files, v${version}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
