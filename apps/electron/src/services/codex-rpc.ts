/** The line-by-line JSON conversation with `codex app-server`, the interface Codex's own apps use. */
import { spawn } from 'node:child_process';

import { cleanCliText } from './agent-env';

export type Json = Record<string, unknown>;
export const record = (v: unknown): Json => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : {});
export const string = (v: unknown): string => (typeof v === 'string' ? v : '');

export interface CodexConnection {
  /** Rejects with Codex's own message. */
  request(method: string, params: Json): Promise<Json>;
  /** Settles when the process has ended; the value says why, if it was not asked to. */
  ended: Promise<string>;
  close(): void;
}

interface Handlers {
  onNotification(method: string, params: Json): void;
  /** Codex asks something and waits for the answer. */
  onRequest(method: string, params: Json): Promise<Json>;
}

export async function connectCodex(
  file: string,
  args: string[],
  options: { cwd: string; env: Record<string, string | undefined> },
  handlers: Partial<Handlers> = {}
): Promise<CodexConnection> {
  const child = spawn(file, ['app-server', ...args], {
    cwd: options.cwd,
    env: options.env as NodeJS.ProcessEnv,
    shell: process.platform === 'win32',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const waiting = new Map<number, { method: string; resolve: (v: Json) => void; reject: (e: Error) => void }>();
  let nextId = 0;
  let stderr = '';
  let pending = '';
  /** Why the process ended, once it has. Its exit code says nothing when a signal ended it. */
  let over = '';

  const write = (message: Json) => {
    if (child.stdin.writable) child.stdin.write(`${JSON.stringify(message)}\n`);
  };

  const read = (line: string) => {
    let message: Json;
    try {
      message = record(JSON.parse(line));
    } catch {
      return; // log output
    }
    const method = string(message.method);
    if (method && message.id !== undefined) {
      const { id } = message;
      const answer = handlers.onRequest?.(method, record(message.params)) ?? Promise.reject(new Error('Not supported'));
      answer.then(
        (result) => write({ id, result }),
        (err: Error) => write({ id, error: { code: -32601, message: err.message } })
      );
    } else if (method) {
      handlers.onNotification?.(method, record(message.params));
    } else {
      const request = waiting.get(Number(message.id));
      if (!request) return;
      waiting.delete(Number(message.id));
      if (message.error) request.reject(new Error(string(record(message.error).message) || `Codex refused ${request.method}.`));
      else request.resolve(record(message.result));
    }
  };

  child.stdin.on('error', () => undefined); // it may end while something is being written
  child.stdout.setEncoding('utf-8');
  child.stdout.on('data', (chunk: string) => {
    const lines = (pending + chunk).split('\n');
    pending = lines.pop() ?? '';
    lines.filter((l) => l.trim()).forEach(read);
  });
  // Codex logs warnings about plugins and skills here. They only matter if it fails.
  child.stderr.setEncoding('utf-8');
  child.stderr.on('data', (chunk: string) => {
    stderr = (stderr + chunk).slice(-4000);
  });

  const ended = new Promise<string>((resolve) => {
    const finish = (reason: string) => {
      over ||= reason;
      resolve(reason);
      for (const { reject } of waiting.values()) reject(new Error(reason));
      waiting.clear();
    };
    child.on('error', (err) => finish(err.message));
    child.on('close', (code) => {
      const line = cleanCliText(stderr).split('\n').filter((l) => /error/i.test(l)).pop();
      finish(line || `Codex stopped${code ? ` (code ${code})` : ''}.`);
    });
  });

  const connection: CodexConnection = {
    request: (method, params) =>
      new Promise((resolve, reject) => {
        if (over || child.exitCode !== null) {
          reject(new Error(over || 'Codex stopped.'));
          return;
        }
        const id = ++nextId;
        waiting.set(id, { method, resolve, reject });
        write({ id, method, params });
      }),
    ended,
    close: () => {
      // It finishes writing the chat to disk once nobody is listening any more.
      child.stdin.end();
      setTimeout(() => child.exitCode === null && child.kill('SIGTERM'), 1500).unref();
      setTimeout(() => child.exitCode === null && child.kill('SIGKILL'), 4000).unref();
    },
  };
  try {
    // Asking questions is still marked experimental in Codex.
    await connection.request('initialize', {
      clientInfo: { name: 'sam', title: 'SAM', version: '1.0.0' },
      capabilities: { experimentalApi: true },
    });
  } catch (err) {
    child.kill();
    const message = err instanceof Error ? err.message : '';
    throw /unrecognized subcommand|unexpected argument/i.test(message)
      ? new Error('This version of Codex is too old for SAM. Update it with: npm install -g @openai/codex')
      : err;
  }
  write({ method: 'initialized' });
  return connection;
}
