/**
 * Must be the first import in main.ts: it runs before any service reads PATH or the working folder.
 *
 * A Mac app opened from Finder starts in "/" with a bare PATH, so it can't see Homebrew, npm or the
 * agent CLIs (claude, codex, opencode). Installed copies therefore use the login shell's PATH, put the
 * bundled ffmpeg/ffprobe first, and work from the user data folder (the app bundle is read-only).
 */
import { app } from 'electron';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARK = '__SAM_PATH__';

function loginShellPath(): string[] {
  if (process.platform === 'win32') return [];
  try {
    const out = execFileSync(process.env.SHELL || '/bin/zsh', ['-ilc', `printf '${MARK}%s${MARK}' "$PATH"`], {
      encoding: 'utf-8',
      timeout: 5000,
      killSignal: 'SIGKILL', // interactive shells ignore SIGTERM
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return (out.split(MARK)[1] ?? '').split(path.delimiter);
  } catch {
    return [];
  }
}

if (app.isPackaged) {
  const home = os.homedir();
  const dirs = [
    path.join(process.resourcesPath, 'bin'),
    ...loginShellPath(),
    ...(process.env.PATH ?? '').split(path.delimiter),
    ...(process.platform === 'win32'
      ? []
      : [path.join(home, '.local/bin'), path.join(home, '.opencode/bin'), '/opt/homebrew/bin', '/usr/local/bin']),
  ];
  process.env.PATH = [...new Set(dirs.filter(Boolean))].join(path.delimiter);

  const work = app.getPath('userData');
  fs.mkdirSync(work, { recursive: true });
  process.chdir(work);
}
