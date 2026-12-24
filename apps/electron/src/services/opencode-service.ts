/**
 * OpenCode SDK-based service. Spawns opencode serve with project cwd, uses createOpencodeClient.
 *
 * After the process logs that it is listening, we poll the /health endpoint with
 * exponential back-off to confirm the HTTP server is actually accepting connections
 * before we hand the client to callers. This prevents "Unable to connect" errors
 * that happened when the client was returned before the HTTP server was ready.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import { app } from 'electron';
import { createOpencodeClient } from '@opencode-ai/sdk';
import type { OpencodeClient } from '@opencode-ai/sdk';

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

export function getOpenCodeConfigPath(): string {
  return path.join(getOpenCodeDir(), 'opencode.json');
}

// Try ports in order; 4096/4097 often used by OpenCode GUI or other instances
// 4098–4102 may be taken by other opencode serve instances
const PORTS_TO_TRY = [4098, 4099, 4100, 4101, 4102, 4103, 4104, 4105];

let serverProcess: ReturnType<typeof spawn> | null = null;
let client: OpencodeClient | null = null;
let currentPort: number | null = null;
let serverCwd: string | null = null;
// If a start is already in flight, return the same promise so concurrent
// callers don't spawn multiple server processes.
let startPromise: Promise<{ client: OpencodeClient }> | null = null;

function log(msg: string, ...args: unknown[]) {
  console.log(`[OpenCode] ${msg}`, ...args);
}

/**
 * Poll the health endpoint until the server responds or we time out.
 */
async function waitForHealthy(baseUrl: string, timeoutMs = 20000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;
  let delay = 200;

  log(`Polling health endpoint ${baseUrl}/global/health ...`);

  while (Date.now() < deadline) {
    attempt++;
    try {
      const res = await fetch(`${baseUrl}/global/health`, { signal: AbortSignal.timeout(2000) });
      log(`Health check attempt #${attempt}: HTTP ${res.status}`);
      if (res.ok || res.status < 500) {
        log(`Server healthy after ${attempt} attempts`);
        return;
      }
      log(`Non-OK status ${res.status}, retrying...`);
    } catch (err) {
      log(`Health check attempt #${attempt} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    await new Promise<void>((r) => setTimeout(r, delay));
    delay = Math.min(delay * 1.5, 2000);
  }

  throw new Error(`OpenCode HTTP server did not become ready within ${timeoutMs}ms (${attempt} attempts)`);
}

export async function startOpenCodeServer(cwd: string): Promise<{ client: OpencodeClient }> {
  const resolvedCwd = cwd || process.cwd();

  // Already running for this workspace — reuse
  if (serverProcess && client && serverCwd === resolvedCwd) {
    log('Server already running for this workspace, reusing client');
    return { client };
  }

  // Another call already starting — share its promise
  if (startPromise) {
    log('Server start already in progress, waiting for it...');
    return startPromise;
  }

  // Workspace changed: stop old server before starting new one
  if (serverProcess && serverCwd !== resolvedCwd) {
    log(`Workspace changed (${serverCwd} → ${resolvedCwd}), restarting server`);
    stopOpenCodeServer();
  }

  startPromise = _doStart(cwd).finally(() => {
    startPromise = null;
  });

  return startPromise;
}

async function _doStart(cwd: string): Promise<{ client: OpencodeClient }> {
  const projectDir = cwd || process.cwd();
  const appOpenCodeDir = getOpenCodeDir();
  const configPath = path.join(appOpenCodeDir, 'opencode.json');
  const baseEnv = {
    ...process.env,
    SAM_BRIDGE_URL: 'http://127.0.0.1:7824',
    OPENCODE_CONFIG_DIR: appOpenCodeDir,
    OPENCODE_CONFIG: configPath,
    OPENCODE_DISABLE_AUTOUPDATE: '1',
    OPENCODE_DISABLE_MODELS_FETCH: '1',
  };

  let lastError: Error | null = null;
  for (const port of PORTS_TO_TRY) {
    const baseUrl = `http://127.0.0.1:${port}`;
    log(`Trying port ${port}...`);

    try {
      // Step 1: spawn and wait for "listening"
      await new Promise<void>((resolve, reject) => {
        const proc = spawn('opencode', ['serve', `--port=${port}`], {
          cwd: projectDir,
          env: { ...baseEnv },
        });
        let output = '';
        let resolved = false;

        const timeout = setTimeout(() => {
          if (!resolved) {
            proc.kill();
            reject(new Error(`Timeout on port ${port}\nOutput:\n${output}`));
          }
        }, 15000);

        const onData = (chunk: Buffer | string) => {
          const text = chunk.toString();
          output += text;
          for (const line of text.split('\n')) {
            if (line.trim()) log(`[serve] ${line}`);
          }
          if (
            !resolved &&
            (output.includes('opencode server listening') ||
              output.includes('listening on') ||
              output.includes(':' + port))
          ) {
            resolved = true;
            clearTimeout(timeout);
            proc.stdout?.removeListener('data', onData);
            proc.stderr?.removeListener('data', onData);
            serverProcess = proc;
            currentPort = port;
            log(`Listening on port ${port}`);
            resolve();
          }
        };

        proc.stdout?.on('data', onData);
        proc.stderr?.on('data', onData);

        proc.on('exit', (code, signal) => {
          clearTimeout(timeout);
          if (!resolved) {
            const err = new Error(`OpenCode exited (code=${code}) on port ${port}\nOutput:\n${output}`);
            (err as Error & { output?: string }).output = output;
            reject(err);
          }
          serverProcess = null;
          client = null;
          currentPort = null;
          serverCwd = null;
        });

        proc.on('error', (err) => {
          clearTimeout(timeout);
          if (!resolved) {
            if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
              reject(new Error('OpenCode binary not found. Install with: brew install opencode'));
            } else {
              reject(err);
            }
          }
        });
      });

      // Step 2: health check
      await waitForHealthy(baseUrl);

      // Step 3: create client
      client = createOpencodeClient({ baseUrl, directory: projectDir });
      serverCwd = projectDir;
      try {
        await client.global.health();
      } catch {
        /* ignore */
      }
      log(`Server ready at ${baseUrl}`);
      return { client };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const output = (lastError as Error & { output?: string }).output ?? lastError.message;
      const portInUse = output.includes('Failed to start server on port') || output.includes('EADDRINUSE');
      if (portInUse) {
        log(`Port ${port} in use, trying next...`);
      } else {
        throw lastError;
      }
    }
  }

  throw lastError ?? new Error('All ports failed');
}

export function getClient(): OpencodeClient | null {
  return client;
}

export async function getAvailableModels(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const proc = spawn('opencode', ['models'], {
      env: { ...process.env },
      cwd: process.cwd(),
    });
    let output = '';
    proc.stdout?.on('data', (chunk) => {
      output += chunk.toString();
    });
    proc.stderr?.on('data', (chunk) => {
      output += chunk.toString();
    });
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`opencode models exited with ${code}`));
        return;
      }
      const models = output
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && !s.startsWith('#'));
      resolve(models);
    });
    proc.on('error', (err) => {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        reject(new Error('OpenCode not found. Install with: brew install opencode'));
      } else {
        reject(err);
      }
    });
  });
}

export async function getCurrentModel(): Promise<string> {
  const configPath = getOpenCodeConfigPath();
  try {
    const raw = await fs.readFile(configPath, 'utf-8');
    const config = JSON.parse(raw) as { model?: string };
    return config.model ?? '';
  } catch {
    return '';
  }
}

export async function setOpenCodeModel(modelId: string): Promise<void> {
  const configPath = getOpenCodeConfigPath();
  let config: Record<string, unknown>;
  try {
    const raw = await fs.readFile(configPath, 'utf-8');
    config = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    config = {};
  }
  config.model = modelId;
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf-8');
}

export function stopOpenCodeServer(): void {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
    client = null;
    currentPort = null;
    serverCwd = null;
    log('Server stopped');
  }
}
