/** Finding and starting the person's own command-line agents. */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** API keys SAM itself added to the environment (from Settings), so agents can be run without them. */
const keysAddedBySam = new Set<string>();
export function noteKeyAddedBySam(name: string): void {
  keysAddedBySam.add(name);
}

/** Full path of a command, or null when it is not installed. Accepts `~/…` and absolute paths. */
export function resolveCommand(command: string): string | null {
  const wanted = command.startsWith('~/') ? path.join(os.homedir(), command.slice(2)) : command;
  const candidates = wanted.includes(path.sep)
    ? [wanted]
    : (process.env.PATH ?? '')
        .split(path.delimiter)
        .filter(Boolean)
        .flatMap((dir) => {
          const base = path.join(dir, wanted);
          return process.platform === 'win32' ? [`${base}.exe`, `${base}.cmd`, base] : [base];
        });
  for (const file of candidates) {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch {
      /* not here */
    }
  }
  return null;
}

/**
 * Environment for an agent. Variables left by an outer agent session would make the CLIs think they are
 * nested inside it. A key typed into SAM's settings must not replace the person's own sign-in either:
 * Claude Code would quietly bill the key instead of their plan.
 */
export function agentEnvironment(options: { withoutSamKeys?: boolean } = {}): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name === 'CLAUDECODE' || /^CLAUDE_CODE_(ENTRYPOINT|SESSION|SSE|CHILD|EXECPATH)/.test(name)) delete env[name];
    if (/^CODEX_(THREAD|SESSION|INTERNAL|CI)/.test(name)) delete env[name];
  }
  if (options.withoutSamKeys) for (const name of keysAddedBySam) delete env[name];
  return env;
}

/** The environment for Codex, which may live in another folder for a second account. */
export function codexEnvironment(codexHomePath: string): Record<string, string | undefined> {
  const env = agentEnvironment();
  if (codexHomePath) env.CODEX_HOME = codexHomePath.startsWith('~/') ? path.join(os.homedir(), codexHomePath.slice(2)) : codexHomePath;
  return env;
}

export function runCommand(
  file: string,
  args: string[],
  options: { timeoutMs?: number; cwd?: string; env?: Record<string, string | undefined> } = {}
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      {
        timeout: options.timeoutMs ?? 15000,
        maxBuffer: 32 * 1024 * 1024,
        cwd: options.cwd,
        env: (options.env ?? agentEnvironment()) as NodeJS.ProcessEnv,
        shell: process.platform === 'win32',
      },
      (error, stdout, stderr) => {
        const code = (error as { code?: unknown } | null)?.code;
        if (error && typeof code !== 'number') {
          reject((error as { killed?: boolean }).killed ? new Error(`${path.basename(file)} did not answer in time.`) : error);
          return;
        }
        resolve({ code: typeof code === 'number' ? code : 0, stdout, stderr });
      }
    );
    child.stdin?.end();
  });
}

/** Colour codes and log noise make CLI errors unreadable in the chat. */
export function cleanCliText(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').trim();
}
