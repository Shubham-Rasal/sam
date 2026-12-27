/**
 * MCP Tasks (extension io.modelcontextprotocol/tasks, protocol revision 2026-07-28).
 *
 * The SDK has no server-side task runtime, so this is a small one:
 * - a tool that may run long calls `runJob(ctx, label, work)`;
 * - when the request's envelope declares the tasks extension, the call is answered
 *   at once with `{ resultType: "task", taskId, status: "working", ... }` and the
 *   work continues in the background;
 * - `tasks/get` reports status (with `result` or `error` once finished) and
 *   `tasks/cancel` aborts the work cooperatively;
 * - clients without the extension (or on the 2025 revision) just wait for the
 *   result, as with any tool.
 */
import { randomUUID } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { heavy } from './heavy.js';

const TASKS_EXTENSION = 'io.modelcontextprotocol/tasks';

/** Jobs that keep every core or the GPU busy: a few run at once on this computer, the rest wait. */
const HEAVY = new Set(['transcribe', 'cut', 'analyze', 'check', 'render', 'cutout', 'export']);

type Status = 'working' | 'input_required' | 'completed' | 'failed' | 'cancelled';

export interface CallToolResult {
  content: Array<Record<string, unknown>>;
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  [k: string]: unknown;
}

interface TaskRecord {
  taskId: string;
  label: string;
  status: Status;
  statusMessage?: string;
  createdAt: string;
  lastUpdatedAt: string;
  result?: CallToolResult;
  error?: { code: number; message: string; data?: unknown };
  abort: AbortController;
}

/** How long a task (and its result) is kept, from creation: longest job plus an hour. */
const TASK_TTL_MS = 3 * 60 * 60 * 1000;

export interface JobContext {
  signal: AbortSignal;
  /** Set the line Claude Code shows in /tasks. */
  progress(message: string): void;
}

const tasks = new Map<string, TaskRecord>();
/** Every job in progress, task or inline, so all of them can be stopped when the client goes away. */
const running = new Set<AbortController>();

/** Stop every job: nobody is left to read the results, and an encode would otherwise run to its end. */
export function abortJobs() {
  for (const a of running) a.abort();
}

function sweep() {
  const cutoff = Date.now() - TASK_TTL_MS;
  for (const [id, t] of tasks) if (Date.parse(t.createdAt) < cutoff) tasks.delete(id);
}

function wire(t: TaskRecord, pollIntervalMs: number) {
  const out: Record<string, unknown> = {
    taskId: t.taskId,
    status: t.status,
    createdAt: t.createdAt,
    lastUpdatedAt: t.lastUpdatedAt,
    ttlMs: TASK_TTL_MS,
    pollIntervalMs,
  };
  if (t.statusMessage) out.statusMessage = t.statusMessage;
  if (t.status === 'completed' && t.result) out.result = t.result;
  if (t.status === 'failed' && t.error) out.error = t.error;
  return out;
}

function pollFor(t: TaskRecord) {
  // A finished job sits unseen until the next poll, so ask often at first and never wait more than 2 s.
  const age = Date.now() - Date.parse(t.createdAt);
  return Math.min(2000, Math.max(250, Math.round(age / 10)));
}

/** Whether the request that reached this handler may be answered with a task. */
function clientAcceptsTasks(ctx: unknown): boolean {
  const env = (ctx as { mcpReq?: { envelope?: Record<string, any> } })?.mcpReq?.envelope;
  const caps = env?.['io.modelcontextprotocol/clientCapabilities'];
  return Boolean(caps?.extensions && TASKS_EXTENSION in caps.extensions);
}

/**
 * Run `work` as an MCP task when the client allows it, otherwise inline.
 * `work` returns a normal tools/call result; throwing marks the task failed.
 */
export async function runJob(
  ctx: unknown,
  label: string,
  work: (job: JobContext) => Promise<CallToolResult>,
): Promise<any> {
  const abort = new AbortController();
  const turn = (job: JobContext) =>
    HEAVY.has(label) ? heavy(() => work(job), { signal: job.signal, onWait: (n) => job.progress(`waiting, ${n} job(s) ahead on this computer`) }) : work(job);
  const inline: JobContext = { signal: abort.signal, progress: () => {} };
  if (!clientAcceptsTasks(ctx)) {
    // The client cancels the request itself (a timeout, the person pressing stop).
    const request = (ctx as { mcpReq?: { signal?: AbortSignal } })?.mcpReq?.signal;
    const stop = () => abort.abort();
    if (request?.aborted) stop();
    request?.addEventListener('abort', stop, { once: true });
    running.add(abort);
    try {
      return await turn(inline);
    } catch (e) {
      return errorResult(e);
    } finally {
      running.delete(abort);
      request?.removeEventListener('abort', stop);
    }
  }
  sweep();
  const now = new Date().toISOString();
  const t: TaskRecord = {
    taskId: `sam-${label}-${randomUUID()}`,
    label,
    status: 'working',
    statusMessage: `${label}: started`,
    createdAt: now,
    lastUpdatedAt: now,
    abort,
  };
  tasks.set(t.taskId, t);
  running.add(abort);
  const touch = (patch: Partial<TaskRecord>) => {
    if (t.status !== 'working') return; // terminal states never change
    Object.assign(t, patch, { lastUpdatedAt: new Date().toISOString() });
  };
  const job: JobContext = {
    signal: abort.signal,
    progress: (m) => touch({ statusMessage: `${label}: ${m}` }),
  };
  // Answer first, then work (Claude Code needs the task answer inside its request timer).
  setImmediate(async () => {
    try {
      const result = await turn(job);
      if (abort.signal.aborted) return touch({ status: 'cancelled', statusMessage: `${label}: cancelled` });
      touch({ status: 'completed', statusMessage: `${label}: done`, result });
    } catch (e) {
      if (abort.signal.aborted) return touch({ status: 'cancelled', statusMessage: `${label}: cancelled` });
      const message = e instanceof Error ? e.message : String(e);
      touch({ status: 'failed', statusMessage: `${label}: failed`, error: { code: -32603, message } });
    } finally {
      running.delete(abort);
    }
  });
  return { resultType: 'task', ...wire(t, pollFor(t)) };
}

export function errorResult(e: unknown): CallToolResult {
  const message = e instanceof Error ? e.message : String(e);
  return { content: [{ type: 'text', text: message }], isError: true };
}

/** Register tasks/get and tasks/cancel, and advertise the extension. */
export function attachTasks(mcp: McpServer) {
  mcp.server.registerCapabilities({ extensions: { [TASKS_EXTENSION]: {} } } as any);
  const unknown = (id: string) => Object.assign(new Error(`Unknown task: ${id}`), { code: -32602 });
  const params = z.object({ taskId: z.string() }).passthrough();
  const anyResult = z.any();
  mcp.server.setRequestHandler('tasks/get', { params, result: anyResult } as any, async (p: any) => {
    const t = tasks.get(p.taskId);
    if (!t) throw unknown(p.taskId);
    return { resultType: 'complete', ...wire(t, pollFor(t)) };
  });
  mcp.server.setRequestHandler('tasks/cancel', { params, result: anyResult } as any, async (p: any) => {
    const t = tasks.get(p.taskId);
    if (!t) throw unknown(p.taskId);
    if (t.status === 'working') {
      t.abort.abort();
      t.status = 'cancelled';
      t.statusMessage = `${t.label}: cancelled`;
      t.lastUpdatedAt = new Date().toISOString();
    }
    return { resultType: 'complete' };
  });
}
