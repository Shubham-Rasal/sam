/**
 * Runs `opencode serve` for the open project and talks to it over HTTP.
 * The server belongs to SAM alone: it gets a free port and a one-time password.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fsSync from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';

import { agentEnvironment, cleanCliText, resolveCommand } from './agent-env';
import { EDITOR_MCP_NAME, editorMcpUrl } from './agent-instructions';

/** OpenCode writes into its config folder, so installed copies use one outside the app bundle. */
function getOpenCodeDir(): string {
  if (!app.isPackaged) return path.join(app.getAppPath(), '.opencode');
  const dir = path.join(app.getPath('userData'), 'opencode');
  const config = path.join(dir, 'opencode.json');
  if (!fsSync.existsSync(config)) {
    fsSync.mkdirSync(dir, { recursive: true });
    fsSync.copyFileSync(path.join(process.resourcesPath, 'opencode.json'), config);
  }
  return dir;
}

export interface OpenCodeServer {
  /** Throws with OpenCode's own message when a request fails. */
  request<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T>;
  /** Live events. Ends when the signal aborts or the server stops. */
  events(signal: AbortSignal): Promise<AsyncGenerator<{ type: string; properties: Record<string, unknown> }>>;
}

interface Running {
  cwd: string;
  process: ChildProcess;
  server: OpenCodeServer;
}

let running: Running | null = null;
let starting: { cwd: string; promise: Promise<Running> } | null = null;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

function connect(baseUrl: string, password: string): OpenCodeServer {
  const headers = { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` };
  return {
    async request<T>(method: 'GET' | 'POST', url: string, body?: unknown) {
      const res = await fetch(baseUrl + url, {
        method,
        headers: { ...headers, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      let data: unknown;
      try {
        data = text ? JSON.parse(text) : undefined;
      } catch {
        data = undefined;
      }
      if (!res.ok) {
        const error = data as { message?: string; data?: { message?: string } } | undefined;
        throw new Error(error?.data?.message ?? error?.message ?? `OpenCode answered with error ${res.status}.`);
      }
      return data as T;
    },
    async events(signal) {
      const res = await fetch(`${baseUrl}/event`, { headers, signal });
      if (!res.ok || !res.body) throw new Error(`OpenCode did not open its event stream (${res.status}).`);
      const reader = res.body.getReader();
      return (async function* () {
        const decoder = new TextDecoder();
        let buffer = '';
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) return;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() ?? '';
            for (const block of blocks) {
              const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('\n');
              if (data) yield JSON.parse(data) as { type: string; properties: Record<string, unknown> };
            }
          }
        } catch (err) {
          if (!signal.aborted) throw err;
        }
      })();
    },
  };
}

async function start(cwd: string): Promise<Running> {
  const file = resolveCommand('opencode');
  if (!file) throw new Error('OpenCode is not installed.');
  const port = await freePort();
  const password = randomBytes(18).toString('hex');
  const configDir = getOpenCodeDir();
  const child = spawn(file, ['serve', '--hostname=127.0.0.1', `--port=${port}`], {
    cwd,
    env: {
      ...agentEnvironment(),
      OPENCODE_SERVER_PASSWORD: password,
      OPENCODE_CONFIG_DIR: configDir,
      OPENCODE_CONFIG: path.join(configDir, 'opencode.json'),
      // Added to the person's own configuration, not written into it.
      OPENCODE_CONFIG_CONTENT: JSON.stringify({
        mcp: { [EDITOR_MCP_NAME]: { type: 'remote', url: editorMcpUrl('edit'), enabled: true } },
      }),
      OPENCODE_DISABLE_AUTOUPDATE: '1',
      OPENCODE_DISABLE_MODELS_FETCH: '1',
    } as NodeJS.ProcessEnv,
  });
  let output = '';
  const collect = (chunk: Buffer) => {
    output = (output + chunk.toString()).slice(-4000);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  let ended: Error | null = null;
  child.on('error', (err) => {
    ended = err;
  });
  child.on('exit', (code) => {
    const reason = cleanCliText(output).split('\n').filter((l) => l.trim() && !/^Warning/i.test(l)).join(' ');
    ended = new Error(`OpenCode could not start${code === null ? '' : ` (code ${code})`}. ${reason}`.trim());
    if (running?.process === child) running = null;
  });

  const server = connect(`http://127.0.0.1:${port}`, password);
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (ended) throw ended;
    try {
      await server.request('GET', '/global/health');
      return { cwd, process: child, server };
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  child.kill();
  throw ended ?? new Error('OpenCode did not start in time.');
}

/** The server for this project. Switching projects replaces it. */
export async function getOpenCodeServer(workspaceFolder: string | null): Promise<OpenCodeServer> {
  const cwd = workspaceFolder || os.homedir();
  if (running?.cwd === cwd) return running.server;
  if (starting?.cwd === cwd) return (await starting.promise).server;
  if (starting) await starting.promise.catch(() => undefined);
  stopOpenCodeServer();
  const promise = start(cwd);
  starting = { cwd, promise };
  try {
    running = await promise;
    return running.server;
  } finally {
    if (starting?.promise === promise) starting = null;
  }
}

export function stopOpenCodeServer(): void {
  running?.process.kill();
  running = null;
}
