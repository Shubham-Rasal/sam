/**
 * Must be the first import in main.ts: it runs before any service reads PATH or the working folder.
 *
 * A Mac app opened from Finder starts in "/" with a bare PATH, so it can't see Homebrew, npm or the
 * agent CLIs (claude, codex, opencode). Installed copies therefore use the login shell's PATH, put the
 * bundled ffmpeg/ffprobe first, and work from the user data folder (the app bundle is read-only).
 */
import { app } from 'electron';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARK = '__SAM_PATH__';
const SHELL = process.env.SHELL || '/bin/zsh';
const SHELL_ARGS = ['-ilc', `printf '${MARK}%s${MARK}' "$PATH"`];
const readShellOutput = (out: string) => (out.split(MARK)[1] ?? '').split(path.delimiter);

/** Where installers put things, for when the shell does not say or an agent was installed a moment ago. */
function usualFolders(): string[] {
  if (process.platform === 'win32') return [];
  const inHome = ['.local/bin', '.opencode/bin', '.bun/bin', '.volta/bin', '.npm-global/bin', 'Library/pnpm'];
  return [...inHome.map((dir) => path.join(os.homedir(), dir)), '/opt/homebrew/bin', '/usr/local/bin'];
}

function applyToolPath(fromShell: string[]): void {
  const dirs = [
    ...(app.isPackaged ? [path.join(process.resourcesPath, 'bin')] : []),
    ...fromShell,
    ...(process.env.PATH ?? '').split(path.delimiter),
    ...usualFolders(),
  ];
  process.env.PATH = [...new Set(dirs.filter(Boolean))].join(path.delimiter);
}

/** Looks for newly installed agents while the app runs. In the background: a shell can take seconds to start. */
let refreshing: Promise<void> | null = null;
export function refreshToolPath(): Promise<void> {
  refreshing ??= new Promise<void>((resolve) => {
    if (process.platform === 'win32') return resolve();
    const child = execFile(SHELL, SHELL_ARGS, { timeout: 5000, killSignal: 'SIGKILL' }, (error, stdout) => {
      if (!error) applyToolPath(readShellOutput(stdout));
      resolve();
    });
    child.stdin?.end();
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function shellPathNow(): string[] {
  if (process.platform === 'win32') return [];
  try {
    return readShellOutput(
      execFileSync(SHELL, SHELL_ARGS, {
        encoding: 'utf-8',
        timeout: 5000,
        killSignal: 'SIGKILL', // interactive shells ignore SIGTERM
        stdio: ['ignore', 'pipe', 'ignore'],
      })
    );
  } catch {
    return [];
  }
}

if (app.isPackaged) {
  applyToolPath(shellPathNow());

  const work = app.getPath('userData');
  fs.mkdirSync(work, { recursive: true });
  process.chdir(work);
} else {
  applyToolPath([]);
}
