/**
 * Lightweight CLI probes for install / version (and auth where available).
 */
import { spawn } from 'node:child_process';

import type { AgentMainContext, ProviderKind, ProviderStatus } from './agent-provider';
import { normalizeProviderKind } from './agent-provider';

function runCapture(binary: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const errs: Buffer[] = [];
    const child = spawn(binary, args, { shell: process.platform === 'win32' });
    child.stdout?.on('data', (d: Buffer) => chunks.push(d));
    child.stderr?.on('data', (d: Buffer) => errs.push(d));
    child.on('error', (e) => reject(e));
    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(chunks).toString('utf-8'),
        stderr: Buffer.concat(errs).toString('utf-8'),
      });
    });
  });
}

function firstLineVersion(text: string): string | null {
  const line = text.split('\n').map((s) => s.trim()).find(Boolean);
  return line && line.length > 0 ? line : null;
}

const HELP = {
  opencode: 'OpenCode is not installed. In Terminal run `brew install opencode`, then restart SAM.',
  codex: 'Codex is not installed. In Terminal run `npm install -g @openai/codex` and `codex login`, then restart SAM.',
  claude:
    'Claude Code is not installed. In Terminal run `curl -fsSL https://claude.ai/install.sh | bash` and `claude auth login`, then restart SAM.',
};

export async function checkProviderStatus(
  kind: ProviderKind,
  ctx: AgentMainContext
): Promise<ProviderStatus> {
  const k = normalizeProviderKind(kind);
  try {
    if (k === 'opencode') {
      const r = await runCapture('opencode', ['--version']);
      const installed = r.code === 0 || r.stdout.length > 0;
      return {
        kind: k,
        installed,
        version: firstLineVersion(`${r.stdout}\n${r.stderr}`),
        authenticated: null,
        ...(installed ? {} : { message: HELP.opencode }),
      };
    }
    if (k === 'codex') {
      const bin = ctx.codexBinaryPath.trim() || 'codex';
      const r = await runCapture(bin, ['--version']);
      const installed = r.code === 0 || r.stdout.length > 0;
      let authenticated: boolean | null = null;
      if (installed) {
        const auth = await runCapture(bin, ['login', 'status']);
        if (`${auth.stdout}\n${auth.stderr}`.toLowerCase().includes('not logged in')) authenticated = false;
        else if (auth.code === 0) authenticated = true;
      }
      return {
        kind: k,
        installed,
        version: firstLineVersion(`${r.stdout}\n${r.stderr}`),
        authenticated,
        message: !installed
          ? HELP.codex
          : authenticated === false
            ? 'Codex is not signed in. In Terminal run `codex login`.'
            : undefined,
      };
    }
    const bin = ctx.claudeBinaryPath.trim() || 'claude';
    const ver = await runCapture(bin, ['--version']);
    const installed = ver.code === 0 || ver.stdout.length > 0;
    let authenticated: boolean | null = null;
    let message: string | undefined;
    if (installed) {
      try {
        const auth = await runCapture(bin, ['auth', 'status']);
        const combined = `${auth.stdout}\n${auth.stderr}`.toLowerCase();
        if (/"loggedin":\s*false|not logged|login required/.test(combined)) {
          authenticated = false;
          message = 'Claude Code is not signed in. In Terminal run `claude auth login`.';
        } else if (auth.code === 0) {
          authenticated = true;
        }
      } catch {
        authenticated = null;
      }
    } else {
      message = HELP.claude;
    }
    return {
      kind: k,
      installed,
      version: firstLineVersion(`${ver.stdout}\n${ver.stderr}`),
      authenticated,
      message,
    };
  } catch (e) {
    const isEnoent = e && typeof e === 'object' && (e as NodeJS.ErrnoException).code === 'ENOENT';
    return {
      kind: k,
      installed: false,
      version: null,
      authenticated: null,
      message: isEnoent ? HELP[k] : e instanceof Error ? e.message : String(e),
    };
  }
}
