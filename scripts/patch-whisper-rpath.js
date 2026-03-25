#!/usr/bin/env node
/**
 * Patches the @kutalia/whisper-node-addon prebuilt binaries so they can load
 * their bundled dylibs on macOS without DYLD_LIBRARY_PATH tricks.
 *
 * The published v1.1.0 binary has rpaths pointing to the CI build machine:
 *   /Users/runner/work/whisper-node-addon/.../Release
 * We replace that with @loader_path so the OS finds the dylibs next to the
 * .node file at runtime.
 *
 * This script is idempotent (safe to run multiple times).
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const platform = process.platform;

if (platform !== 'darwin') {
  console.log('patch-whisper-rpath: not macOS, skipping.');
  process.exit(0);
}

const arch = process.arch;
const platformDir = arch === 'arm64' ? 'mac-arm64' : 'mac-x64';

let addonRoot;
try {
  addonRoot = path.dirname(
    require.resolve('@kutalia/whisper-node-addon/package.json')
  );
} catch {
  console.warn('patch-whisper-rpath: @kutalia/whisper-node-addon not found, skipping.');
  process.exit(0);
}

const nodeFile = path.join(addonRoot, 'dist', platformDir, 'whisper.node');
if (!fs.existsSync(nodeFile)) {
  console.warn('patch-whisper-rpath: whisper.node not found at', nodeFile);
  process.exit(0);
}

// Check if already patched (rpath already set to @loader_path).
const currentRpaths = execSync(`otool -l "${nodeFile}" 2>/dev/null || true`)
  .toString();

if (currentRpaths.includes('@loader_path')) {
  console.log('patch-whisper-rpath: already patched, skipping.');
  process.exit(0);
}

// Find the old CI rpath to replace.
const rpathMatch = currentRpaths.match(/path (.+) \(offset/);
if (!rpathMatch) {
  console.log('patch-whisper-rpath: no LC_RPATH found, skipping.');
  process.exit(0);
}

const oldRpath = rpathMatch[1].trim();
console.log(`patch-whisper-rpath: replacing rpath\n  "${oldRpath}"\n  → "@loader_path"`);

try {
  execSync(
    `install_name_tool -rpath "${oldRpath}" "@loader_path" "${nodeFile}"`,
    { stdio: 'inherit' }
  );
  console.log('patch-whisper-rpath: done.');
} catch (e) {
  console.error('patch-whisper-rpath: install_name_tool failed:', e.message);
  process.exit(1);
}
