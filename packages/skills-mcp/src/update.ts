/**
 * Updates for the public download. npx looks only at a download's address, so it runs the copy it fetched first for
 * ever. Sam therefore looks for a new version itself: at most once an hour, in the background, never delaying a start.
 * A new version is installed next to the old one, in ~/.sam/app/<version>, and used from the next session on.
 *
 * Only a version number is fetched; nothing about the person or their videos is sent. SAM_NO_UPDATE=1 turns it off.
 * A source checkout never updates itself.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SAM_HOME } from './media.js';

const own = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf-8')) as { name: string; version: string };
export const VERSION = own.version;
/** The packed download is named sam-mcp (scripts/pack.mjs); a checkout is not. */
const DOWNLOADED = own.name === 'sam-mcp';
export const APP = join(SAM_HOME, 'app');
export const LOG = join(APP, 'last-check');

export const serverIn = (version: string, dir = join(APP, version)) => join(dir, 'node_modules', 'sam-mcp', 'dist', 'server.js');

export function newer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const i = x!.findIndex((n, k) => n !== y![k]);
  return i >= 0 && x![i]! > y![i]!;
}

/** Installed versions, newest first. */
export function versions(): string[] {
  if (!existsSync(APP)) return [];
  return readdirSync(APP).filter((v) => /^\d+\.\d+\.\d+$/.test(v) && existsSync(serverIn(v))).sort((a, b) => (newer(a, b) ? -1 : 1));
}

/** The newest installed version, if it is newer than this copy. */
export function ready(): string | undefined {
  const [v] = DOWNLOADED ? versions() : [];
  return v && newer(v, VERSION) ? v : undefined;
}

export function updateStatus() {
  const v = ready();
  return {
    version: VERSION,
    ...(DOWNLOADED ? {} : { source: 'a checkout, which does not update itself' }),
    ...(v ? { update: `${v} is ready; it is used from the next session on` } : {}),
    ...(DOWNLOADED && existsSync(LOG) ? { lastCheck: readFileSync(LOG, 'utf-8').trim() } : {}),
  };
}

/** Looks for a new version in a separate process, which finishes even if this session ends. */
export function checkForUpdate(): void {
  if (!DOWNLOADED || process.env.SAM_NO_UPDATE) return;
  try {
    if (existsSync(LOG) && Date.now() - statSync(LOG).mtimeMs < 3600_000) return;
    mkdirSync(APP, { recursive: true });
    writeFileSync(LOG, 'checking\n');
    const child = spawn(process.execPath, [join(import.meta.dirname, 'fetch-update.js')], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // An update is never worth failing a session for.
  }
}
