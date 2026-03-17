/**
 * Agent logic using OpenCode SDK.
 * Uses promptAsync() + event.subscribe() SSE stream for real-time streaming of
 * text deltas, tool calls, and permission requests.
 */
import path from 'node:path';
import { startOpenCodeServer, getClient, stopOpenCodeServer } from './opencode-service';

type EventAny = { type: string; properties: Record<string, unknown> };

export type SendToRenderer = (channel: string, data: unknown) => void;

let currentSessionId: string | null = null;
let activeStream: AsyncGenerator<unknown> | null = null;

export type ChatMessageFromHistory = { role: 'user' | 'assistant' | 'tool'; text: string; toolName?: string };

function log(msg: string, ...args: unknown[]) {
  console.log(`[Agent] ${msg}`, ...args);
}

/**
 * Fetch chat history for the workspace. Gets or creates a session, loads messages.
 */
export async function fetchSessionHistory(workspaceFolder: string | null): Promise<{
  sessionId: string;
  messages: ChatMessageFromHistory[];
}> {
  const cwd = workspaceFolder || process.cwd();
  log('fetchSessionHistory: cwd=', cwd);

  const { client } = await startOpenCodeServer(cwd);
  const listRes = await client.session.list();
  const sessions = (listRes.data as Array<{ id: string; directory?: string; time?: { updated: number } }>) ?? [];

  const dirNorm = (p: string) => path.normalize(p).replace(/\/$/, '');
  const targetDir = dirNorm(cwd);
  const forWorkspace = sessions.filter(
    (s) => s.directory && dirNorm(s.directory) === targetDir
  );
  const sorted = forWorkspace.sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0));

  let sessionId: string;
  if (sorted.length > 0) {
    sessionId = sorted[0].id;
    currentSessionId = sessionId;
    log('Reusing session:', sessionId);
  } else {
    const createRes = await client.session.create({ body: { title: 'Video Editor Session' } });
    if (createRes.error) throw new Error((createRes.error as { message?: string })?.message ?? 'Failed to create session');
    sessionId = (createRes.data as { id: string })?.id ?? '';
    currentSessionId = sessionId;
    log('Created session:', sessionId);
  }

  const msgRes = await client.session.messages({ path: { id: sessionId } });
  const rawMessages = (msgRes.data as Array<{ info: { role: string }; parts: Array<{ type: string; text?: string; tool?: string }> }>) ?? [];

  const messages: ChatMessageFromHistory[] = [];
  for (const m of rawMessages) {
    const role = m.info.role as 'user' | 'assistant' | 'system';
    if (role === 'system') continue;
    const textParts = (m.parts ?? []).filter((p) => p.type === 'text' && p.text).map((p) => p.text!);
    const toolParts = (m.parts ?? []).filter((p) => p.type === 'tool' && p.tool);
    if (textParts.length) {
      messages.push({ role: role as 'user' | 'assistant', text: textParts.join('\n') });
    }
    for (const p of toolParts) {
      messages.push({ role: 'tool', text: `✓ ${p.tool}`, toolName: p.tool });
    }
  }

  log(`Loaded ${messages.length} messages from session ${sessionId}`);
  return { sessionId, messages };
}

/**
 * Run a single prompt through the agent, streaming events back to the renderer.
 * This is the core function called for every user message.
 */
export async function runAgent(params: {
  send: SendToRenderer;
  prompt: string;
  sessionId: string;
  workspaceFolder: string | null;
}): Promise<void> {
  const { send, prompt, sessionId, workspaceFolder } = params;
  const cwd = workspaceFolder || process.cwd();

  log(`runAgent called — prompt="${prompt.slice(0, 80)}"  cwd=${cwd}`);

  // Stop any active stream from a previous call
  if (activeStream) {
    log('Cancelling previous active stream');
    try { await activeStream.return(undefined); } catch { /* ignore */ }
    activeStream = null;
  }

  try {
    // ── 1. Ensure server is running ────────────────────────────────────────
    log('Calling startOpenCodeServer...');
    const { client } = await startOpenCodeServer(cwd);
    log('Got client from startOpenCodeServer');

    // ── 2. Create or reuse an OpenCode session ─────────────────────────────
    let ocSessionId = currentSessionId;
    if (!ocSessionId) {
      log('Creating new OpenCode session...');
      const createRes = await client.session.create({ body: { title: 'Video Editor Session' } });
      log(`session.create response: error=${JSON.stringify(createRes.error)}  data=${JSON.stringify(createRes.data)}`);
      if (createRes.error) {
        throw new Error((createRes.error as { message?: string })?.message ?? 'Failed to create session');
      }
      ocSessionId = (createRes.data as { id: string })?.id ?? null;
      currentSessionId = ocSessionId;
      log(`Session created: id=${ocSessionId}`);
    } else {
      log(`Reusing existing session: id=${ocSessionId}`);
    }

    if (!ocSessionId) throw new Error('No session ID available after create');

    const sid = ocSessionId;

    // ── 3. Subscribe to SSE events BEFORE sending prompt ──────────────────
    log('Opening SSE event subscription...');
    let eventResult: { stream: AsyncGenerator<unknown> };
    try {
      eventResult = (await client.event.subscribe()) as { stream: AsyncGenerator<unknown> };
      log('SSE event stream opened successfully');
    } catch (err) {
      throw new Error(
        `Failed to open OpenCode event stream: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    const stream = eventResult.stream;
    activeStream = stream;

    // ── 4. Fire prompt asynchronously (returns 204 immediately) ───────────
    log(`Calling session.promptAsync for session ${sid}...`);
    const promptRes = await client.session.promptAsync({
      path: { id: sid },
      body: { parts: [{ type: 'text', text: prompt }] },
    });
    log(`promptAsync response: error=${JSON.stringify(promptRes.error)}  status=${(promptRes as Record<string, unknown>).status ?? 'N/A'}`);

    if (promptRes.error) {
      throw new Error((promptRes.error as { message?: string })?.message ?? 'Prompt failed');
    }

    // ── 5. Process event stream until session goes idle ────────────────────
    log('Entering event stream loop...');
    let eventCount = 0;

    for await (const raw of stream) {
      const ev = raw as EventAny;
      eventCount++;

      // Log every event type for debugging (skip noisy delta events)
      if (ev.type !== 'message.part.delta') {
        const evStr = JSON.stringify(ev).slice(0, 200);
        log(`Event #${eventCount} type=${ev.type} payload=${evStr}`);
      }

      // Streaming deltas (text and reasoning)
      if (ev.type === 'message.part.delta') {
        const props = ev.properties as { sessionID?: string; field?: string; delta?: string };
        if (props.sessionID !== sid) continue;
        if (props.delta) {
          if (props.field === 'text') {
            send('agent:stream:delta', { kind: 'text', delta: props.delta });
          } else if (props.field === 'reasoning') {
            send('agent:stream:delta', { kind: 'reasoning', delta: props.delta });
          }
        }
      } else if (ev.type === 'message.part.updated') {
        const part = ev.properties.part as {
          type: string;
          sessionID: string;
          tool?: string;
          text?: string;
          state?: { status: string; input?: unknown; title?: string };
          todo?: Array<{ id?: string; content?: string; status?: string }>;
        };
        if (part.sessionID !== sid) {
          log(`  ↳ Skipping — different session (${part.sessionID} vs ${sid})`);
          continue;
        }

        if (part.type === 'text') {
          const delta = ev.properties.delta as string | undefined;
          if (delta) {
            send('agent:stream:delta', { kind: 'text', delta });
          }
        } else if (part.type === 'reasoning' && part.text) {
          send('agent:part', { type: 'reasoning', text: part.text });
        } else if (part.type === 'tool') {
          const toolPart = part as {
            tool: string;
            state: { status: string; input?: Record<string, unknown>; title?: string };
          };
          log(`  ↳ Tool: ${toolPart.tool}  status=${toolPart.state.status}`);
          send('agent:tool', {
            tool: toolPart.tool,
            status: toolPart.state.status,
            title: toolPart.state.title ?? toolPart.tool,
            input: toolPart.state.input ?? {},
          });
        } else if (part.type === 'todo') {
          const items = (part as { todo?: unknown[]; items?: unknown[] }).todo ?? (part as { items?: unknown[] }).items ?? [];
          if (Array.isArray(items) && items.length) {
            send('agent:todo', { items: items as Array<{ id?: string; content?: string; status?: string }> });
          }
        } else if (part.type === 'step-start') {
          send('agent:part', { type: 'step-start' });
        } else if (part.type === 'step-finish') {
          send('agent:part', { type: 'step-finish' });
        } else if (part.type !== 'step-start' && part.type !== 'step-finish') {
          log(`  ↳ Unhandled part type: ${part.type}`);
        }

      } else if (ev.type === 'todo.updated') {
        const props = ev.properties as { sessionID?: string; todo?: unknown[]; items?: unknown[] };
        if (props.sessionID !== sid) continue;
        const items = props.todo ?? props.items ?? [];
        if (Array.isArray(items) && items.length) {
          send('agent:todo', { items: items as Array<{ id?: string; content?: string; status?: string }> });
        }
      } else if (ev.type === 'permission.updated') {
        const perm = ev.properties as {
          id: string;
          sessionID: string;
          title: string;
          type: string;
          metadata: Record<string, unknown>;
        };
        if (perm.sessionID !== sid) continue;

        log(`  ↳ Permission requested: id=${perm.id}  title="${perm.title}"`);
        send('agent:permission_pending', {
          permissionId: perm.id,
          sessionId: sid,
          title: perm.title,
          type: perm.type,
          metadata: perm.metadata,
        });

      } else if (ev.type === 'session.idle') {
        const props = ev.properties as { sessionID: string };
        if (props.sessionID !== sid) continue;
        log(`Session idle — done. Processed ${eventCount} events total`);
        break;

      } else if (ev.type === 'session.error') {
        const props = ev.properties as {
          sessionID?: string;
          error?: { name: string; data: { message: string } };
        };
        if (props.sessionID && props.sessionID !== sid) continue;
        let errMsg = props.error?.data?.message ?? 'Session error';
        log(`Session error: ${errMsg}`);
        if (errMsg.includes('Unable to connect')) {
          const hint =
            ' Try: 1) Run `/connect` in OpenCode TUI to add an API key (OpenAI/Anthropic). 2) Install ripgrep: brew install ripgrep. 3) Check network/proxy.';
          errMsg += hint;
        }
        send('agent:stream:error', { error: errMsg });
        break;

      } else if (ev.type === 'session.status') {
        const props = ev.properties as { sessionID: string; status: { type: string } };
        if (props.sessionID === sid) {
          log(`  ↳ Session status: ${props.status?.type}`);
        }
      }
    }

    log('Event loop finished, sending done');
    send('agent:stream:done', {});

  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log(`runAgent ERROR: ${message}`);
    if (err instanceof Error && err.stack) log(err.stack);
    send('agent:stream:error', { error: message });
    throw err;
  } finally {
    activeStream = null;
  }
}

export async function cancelAgent(): Promise<void> {
  log('cancelAgent called');
  if (activeStream) {
    try { await activeStream.return(undefined); } catch { /* ignore */ }
    activeStream = null;
  }
  const cl = getClient();
  if (cl && currentSessionId) {
    log(`Aborting session ${currentSessionId}`);
    await cl.session.abort({ path: { id: currentSessionId } }).catch((e) => {
      log(`Abort failed: ${e}`);
    });
  }
}

export async function respondToPermission(
  sessionId: string,
  permissionId: string,
  response: 'once' | 'always' | 'reject'
): Promise<void> {
  log(`respondToPermission: session=${sessionId} permission=${permissionId} response=${response}`);
  const cl = getClient();
  if (!cl) {
    log('No client — cannot respond to permission');
    return;
  }
  await cl.postSessionIdPermissionsPermissionId({
    path: { id: sessionId, permissionID: permissionId },
    body: { response },
  });
}

export function newSession(_sessionId: string): void {
  log('newSession called — resetting currentSessionId');
  currentSessionId = null;
}

export function getCurrentSessionId(): string | null {
  return currentSessionId;
}

export { stopOpenCodeServer };
