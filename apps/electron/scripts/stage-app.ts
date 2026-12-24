/**
 * Fills the packaged app with what Vite leaves outside the bundle. The workspace hoists node_modules to
 * the repo root, where Forge doesn't look, so production dependencies come from `pnpm deploy` and only
 * the ones main.js loads at run time (and what those need) are copied.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const APP = path.resolve(__dirname, '..');

/** Keep in step with `external` in vite.main.config.ts. */
const RUNTIME = [
  'better-sqlite3',
  '@kutalia/whisper-node-addon',
  '@xenova/transformers',
  'onnxruntime-node',
  'onnxruntime-web',
  'sharp',
  'ws',
  '@remotion/renderer',
  'sqlite-vec',
];

function copyWithDependencies(from: string, to: string): void {
  const seen = new Set<string>();
  const visit = (name: string, required: boolean) => {
    if (seen.has(name)) return;
    const dir = path.join(from, name);
    if (!fs.existsSync(path.join(dir, 'package.json'))) {
      if (required) throw new Error(`Missing runtime dependency: ${name}`);
      return;
    }
    seen.add(name);
    fs.cpSync(dir, path.join(to, name), {
      recursive: true,
      dereference: true,
      filter: (p) => !p.endsWith('/.bin') && !p.endsWith('.map'), // links would break the signature
    });
    follow(dir);
  };
  const follow = (dir: string) => {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf-8'));
    for (const d of Object.keys(pkg.dependencies ?? {})) visit(d, false);
    for (const d of Object.keys(pkg.optionalDependencies ?? {})) visit(d, false);
    for (const d of Object.keys(pkg.peerDependencies ?? {})) visit(d, false);
    const nested = path.join(dir, 'node_modules');
    if (!fs.existsSync(nested)) return;
    for (const e of fs.readdirSync(nested)) {
      const names = e.startsWith('@') ? fs.readdirSync(path.join(nested, e)).map((n) => `${e}/${n}`) : [e];
      for (const n of names) if (fs.existsSync(path.join(nested, n, 'package.json'))) follow(path.join(nested, n));
    }
  };
  for (const name of RUNTIME) visit(name, true);
}

/** Drop prebuilt binaries for other systems. */
function keepOnly(dir: string, keep: (name: string) => boolean): void {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir)) if (!keep(e)) fs.rmSync(path.join(dir, e), { recursive: true, force: true });
}

export async function stageApp(buildPath: string, platform: string, arch: string): Promise<void> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-stage-'));
  try {
    const deployed = path.join(tmp, 'app');
    execFileSync('pnpm', ['--filter', '@sam/electron', 'deploy', '--prod', '--legacy', deployed], {
      cwd: path.resolve(APP, '../..'),
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    const modules = path.join(buildPath, 'node_modules');
    fs.rmSync(modules, { recursive: true, force: true });
    copyWithDependencies(path.join(deployed, 'node_modules'), modules);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const modules = path.join(buildPath, 'node_modules');
  const os_ = platform === 'darwin' ? /^(mac|darwin)/ : platform === 'win32' ? /^win/ : /^linux/;
  keepOnly(path.join(modules, '@kutalia/whisper-node-addon/dist'), (n) => !/^(mac|darwin|win|linux)/.test(n) || (os_.test(n) && n.endsWith(arch)));
  if (platform === 'darwin') {
    // The prebuilt addon looks for its libraries where its author's CI built them; they sit beside it.
    const whisper = path.join(modules, '@kutalia/whisper-node-addon/dist', `mac-${arch}`);
    for (const f of fs.readdirSync(whisper)) {
      if (!/\.(node|dylib)$/.test(f)) continue;
      execFileSync('install_name_tool', ['-add_rpath', '@loader_path', path.join(whisper, f)], { stdio: 'ignore' });
      execFileSync('codesign', ['--force', '--sign', '-', path.join(whisper, f)], { stdio: 'ignore' });
    }
  }
  const onnx = path.join(modules, 'onnxruntime-node/bin/napi-v3');
  keepOnly(onnx, (n) => n === platform);
  keepOnly(path.join(onnx, platform), (n) => n === arch);

  // Exporting renders this page, so build it now instead of on the user's Mac.
  const { bundle } = await import('@remotion/bundler');
  const resources = path.dirname(buildPath);
  await bundle({ entryPoint: path.join(APP, 'src/remotion/index.tsx'), outDir: path.join(resources, 'remotion') });
  fs.copyFileSync(path.join(APP, '.opencode/opencode.json'), path.join(resources, 'opencode.json'));
  if (platform === 'darwin') {
    const bin = path.join(APP, '.release/bin');
    if (!fs.existsSync(path.join(bin, 'ffmpeg'))) throw new Error('Run scripts/build-ffmpeg.sh first.');
    fs.cpSync(bin, path.join(resources, 'bin'), { recursive: true });
  }
}

/** Last step before signing: nothing about the machine that built the app belongs in the download. */
export function scrubApp(resources: string): void {
  const file = path.join(resources, 'app/package.json');
  const { name, productName, version, description, main, license } = JSON.parse(fs.readFileSync(file, 'utf-8'));
  fs.writeFileSync(file, JSON.stringify({ name, productName, version, description, main, license }, null, 2));

  // Remotion reads bundle.js.map while exporting, so the maps stay and only their paths change.
  const remotion = path.join(resources, 'remotion');
  for (const f of fs.readdirSync(remotion)) {
    if (!/\.(map|html|js)$/.test(f)) continue;
    const p = path.join(remotion, f);
    fs.writeFileSync(p, fs.readFileSync(p, 'utf-8').split(path.resolve(APP, '../..')).join('/sam'));
  }
}
