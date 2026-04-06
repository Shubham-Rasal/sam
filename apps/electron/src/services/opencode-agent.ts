/**
 * Agent logic using OpenCode SDK.
 * Uses promptAsync() + event.subscribe() SSE stream for real-time streaming of
 * text deltas, tool calls, and permission requests.
 */
import path from 'node:path';
import { startOpenCodeServer, getClient, stopOpenCodeServer } from './opencode-service';

type OpenCodeClient = Awaited<ReturnType<typeof startOpenCodeServer>>['client'];

type EventAny = { type: string; properties: Record<string, unknown> };

export type SendToRenderer = (channel: string, data: unknown) => void;

/** Surface permission / tool-approval prompts when OpenCode puts details in metadata instead of title. */
function formatPermissionPromptBody(perm: {
  title: string;
  type?: string;
  metadata?: Record<string, unknown>;
}): string {
  const m = perm.metadata ?? {};
  const parts: string[] = [];
  const textKeys = ['question', 'message', 'prompt', 'text', 'body', 'description'] as const;
  for (const k of textKeys) {
    const v = m[k];
    if (typeof v === 'string' && v.trim()) parts.push(v.trim());
  }
  const args = (m.args ?? m.input) as unknown;
  if (args && typeof args === 'object' && args !== null && !Array.isArray(args)) {
    const json = JSON.stringify(args, null, 2);
    if (json !== '{}') parts.push(json);
  }
  if (parts.length === 0 && Object.keys(m).length > 0) {
    parts.push(JSON.stringify(m, null, 2));
  }
  return parts.join('\n\n');
}

/**
 * Forward `message.part.updated` for every Part variant in @opencode-ai/sdk (text, reasoning, tool,
 * file, subtask, step-*, snapshot, patch, agent, retry, compaction, todo). Reasoning updates often
 * arrive with empty `text` while content streams via message.part.delta — those must not be logged
 * as unhandled.
 */
function forwardMessagePartUpdated(ev: EventAny, sessionId: string, send: SendToRenderer): void {
  const props = ev.properties as { part?: Record<string, unknown>; delta?: string };
  const part = props.part;
  if (!part || typeof part !== 'object') return;

  const partSessionId = part.sessionID as string | undefined;
  if (partSessionId !== sessionId) {
    log(`  ↳ Skipping part — different session (${partSessionId} vs ${sessionId})`);
    // #region agent log
    if (debugPartMismatchLogRemaining > 0) {
      debugPartMismatchLogRemaining--;
      fetch('http://127.0.0.1:7859/ingest/0d1043b0-c75e-4df2-ac0d-fbaea35a7f6d', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '8d8a1e' },
        body: JSON.stringify({
          sessionId: '8d8a1e',
          location: 'opencode-agent.ts:forwardMessagePartUpdated:skip',
          message: 'message.part.updated dropped — part session mismatch',
          data: {
            hypothesisId: 'H4',
            partSessionId,
            expectedSessionId: sessionId,
            partType: part.type,
          },
          timestamp: Date.now(),
        }),
      }).catch(() => {});
    }
    // #endregion
    return;
  }

  const type = part.type as string;
  const delta = typeof props.delta === 'string' ? props.delta : undefined;

  switch (type) {
    case 'text':
      if (delta) send('agent:stream:delta', { kind: 'text', delta });
      break;
    case 'reasoning': {
      const text = typeof part.text === 'string' ? part.text : undefined;
      if (text) send('agent:part', { type: 'reasoning', text });
      break;
    }
    case 'tool': {
      const tool = part.tool as string;
      /** Matches @opencode-ai/sdk ToolState (pending | running | completed | error). */
      const state = part.state as {
        status: string;
        input?: Record<string, unknown>;
        title?: string;
        output?: string;
        error?: string;
      };
      log(`  ↳ Tool: ${tool}  status=${state.status}`);
      const payload: {
        tool: string;
        status: string;
        title: string;
        input: Record<string, unknown>;
        output?: string;
        error?: string;
      } = {
        tool,
        status: state.status,
        title: typeof state.title === 'string' && state.title.trim() ? state.title : tool,
        input: state.input ?? {},
      };
      if (typeof state.output === 'string') payload.output = state.output;
      if (typeof state.error === 'string') payload.error = state.error;
      send('agent:tool', payload);
      break;
    }
    case 'todo': {
      const raw =
        (part.todo as unknown[]) ??
        (part.items as unknown[]) ??
        (part.todos as unknown[]) ??
        [];
      if (Array.isArray(raw) && raw.length) {
        send('agent:todo', {
          items: raw as Array<{ id?: string; content?: string; status?: string }>,
        });
      }
      break;
    }
    case 'step-start':
      send('agent:part', { type: 'step-start' });
      break;
    case 'step-finish':
      send('agent:part', { type: 'step-finish' });
      break;
    case 'file':
      send('agent:part', {
        type: 'file',
        filename: part.filename,
        mime: part.mime,
        url: part.url,
      });
      break;
    case 'subtask':
      send('agent:part', {
        type: 'subtask',
        prompt: part.prompt,
        description: part.description,
        agent: part.agent,
      });
      break;
    case 'snapshot':
      send('agent:part', { type: 'snapshot', snapshot: part.snapshot });
      break;
    case 'patch':
      send('agent:part', {
        type: 'patch',
        hash: part.hash,
        files: part.files,
      });
      break;
    case 'agent':
      send('agent:part', { type: 'agent', name: part.name });
      break;
    case 'retry': {
      const err = part.error as { data?: { message?: string } } | undefined;
      const msg = err?.data?.message ?? 'Retry';
      log(`  ↳ Retry part attempt=${part.attempt}: ${msg}`);
      send('agent:part', {
        type: 'retry',
        attempt: part.attempt,
        message: msg,
      });
      break;
    }
    case 'compaction':
      log(`  ↳ Compaction part (auto=${String(part.auto)})`);
      break;
    default:
      log(`  ↳ Unknown part type: ${type}`);
      send('agent:part', { type: 'unknown', partType: type });
      break;
  }
}

let currentSessionId: string | null = null;
let activeStream: AsyncGenerator<unknown> | null = null;
/** Debug: cap forwardMessagePartUpdated mismatch logs per runAgent invocation. */
let debugPartMismatchLogRemaining = 3;
/** Set by `cancelAgent` so the renderer can show "stopped" vs completed. */
let streamCancelledByUser = false;

export type ChatMessageFromHistory = {
  role: 'user' | 'assistant' | 'tool';
  text: string;
  toolName?: string;
  toolStatus?: 'completed' | 'error';
  toolInput?: Record<string, unknown>;
  /** From `ToolStateCompleted.output` when loading persisted messages. */
  toolOutput?: string;
  toolError?: string;
};

type SessionListRow = {
  id: string;
  directory?: string;
  time?: { updated: number };
  title?: string;
};

/** Upper bound for IPC payload; UI truncates visually to the menu width. */
const SESSION_LIST_LABEL_MAX = 2048;

function normalizeSessionListLabel(text: string, maxLen: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return '';
  return t.length <= maxLen ? t : t.slice(0, maxLen);
}

function log(msg: string, ...args: unknown[]) {
  console.log(`[Agent] ${msg}`, ...args);
}

function parseMessagesFromOpenCodeRaw(
  rawMessages: Array<{
    info: { role: string };
    parts: Array<{
      type: string;
      text?: string;
      tool?: string;
      state?: {
        status?: string;
        input?: Record<string, unknown>;
        output?: string;
        error?: string;
        title?: string;
      };
    }>;
  }>
): ChatMessageFromHistory[] {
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
      const tool = p.tool as string;
      const state = p.state;
      const status = state?.status;
      const title =
        typeof state?.title === 'string' && state.title.trim() ? state.title.trim() : tool;
      const row: ChatMessageFromHistory = {
        role: 'tool',
        text: status === 'error' ? `✗ ${title}` : `✓ ${title}`,
        toolName: tool,
        toolStatus: status === 'error' ? 'error' : 'completed',
        toolInput: state?.input,
      };
      if (status === 'completed' && typeof state?.output === 'string') row.toolOutput = state.output;
      if (status === 'error' && typeof state?.error === 'string') row.toolError = state.error;
      messages.push(row);
    }
  }
  return messages;
}

async function firstUserQueryForSession(client: OpenCodeClient, sessionId: string): Promise<string | null> {
  const msgRes = await client.session.messages({ path: { id: sessionId } });
  const rawMessages = (msgRes.data as Parameters<typeof parseMessagesFromOpenCodeRaw>[0]) ?? [];
  const messages = parseMessagesFromOpenCodeRaw(rawMessages);
  const first = messages.find((m) => m.role === 'user' && m.text?.trim());
  return first?.text?.trim() ?? null;
}

function filterSessionsForWorkspace(sessions: SessionListRow[], cwd: string): SessionListRow[] {
  const dirNorm = (p: string) => path.normalize(p).replace(/\/$/, '');
  const targetDir = dirNorm(cwd);
  const forWorkspace = sessions.filter(
    (s) => s.directory && dirNorm(s.directory) === targetDir
  );
  return forWorkspace.sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0));
}

export type OpenCodeSessionSummary = {
  id: string;
  title: string;
  updatedAt: number;
};

/** All OpenCode sessions for this workspace folder (each is a separate chat thread). */
export async function listWorkspaceSessions(workspaceFolder: string | null): Promise<OpenCodeSessionSummary[]> {
  const cwd = workspaceFolder || process.cwd();
  log('listWorkspaceSessions: cwd=', cwd);
  const { client } = await startOpenCodeServer(cwd);
  const listRes = await client.session.list();
  const sessions = (listRes.data as SessionListRow[]) ?? [];
  const sorted = filterSessionsForWorkspace(sessions, cwd);
  return Promise.all(
    sorted.map(async (s) => {
      let title: string;
      try {
        const first = await firstUserQueryForSession(client, s.id);
        if (first) {
          title = normalizeSessionListLabel(first, SESSION_LIST_LABEL_MAX);
        } else if (typeof s.title === 'string' && s.title.trim()) {
          title = normalizeSessionListLabel(s.title.trim(), SESSION_LIST_LABEL_MAX);
        } else {
          title = `Chat ${s.id.slice(0, 8)}`;
        }
      } catch {
        title =
          typeof s.title === 'string' && s.title.trim()
            ? normalizeSessionListLabel(s.title.trim(), SESSION_LIST_LABEL_MAX)
            : `Chat ${s.id.slice(0, 8)}`;
      }
      return { id: s.id, title, updatedAt: s.time?.updated ?? 0 };
    })
  );
}

/** Switch active OpenCode session and load its messages (same thread model as OpenCode TUI). */
export async function loadOpenCodeSession(
  sessionId: string,
  workspaceFolder: string | null
): Promise<{ sessionId: string; messages: ChatMessageFromHistory[] }> {
  const cwd = workspaceFolder || process.cwd();
  log('loadOpenCodeSession:', sessionId, 'cwd=', cwd);
  const { client } = await startOpenCodeServer(cwd);
  const listRes = await client.session.list();
  const sessions = (listRes.data as SessionListRow[]) ?? [];
  const sorted = filterSessionsForWorkspace(sessions, cwd);
  if (!sorted.some((s) => s.id === sessionId)) {
    throw new Error('Session not found for this workspace');
  }
  currentSessionId = sessionId;
  const msgRes = await client.session.messages({ path: { id: sessionId } });
  const rawMessages = (msgRes.data as Parameters<typeof parseMessagesFromOpenCodeRaw>[0]) ?? [];
  const messages = parseMessagesFromOpenCodeRaw(rawMessages);
  log(`Loaded ${messages.length} messages from session ${sessionId}`);
  return { sessionId, messages };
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
  log('session.list error:', listRes.error ? JSON.stringify(listRes.error) : 'none');
  log('session.list data:', JSON.stringify(listRes.data)?.slice(0, 300));
  const sessions = (listRes.data as SessionListRow[]) ?? [];
  const sorted = filterSessionsForWorkspace(sessions, cwd);

  let sessionId: string;
  if (sorted.length > 0) {
    sessionId = sorted[0].id;
    currentSessionId = sessionId;
    log('Reusing session:', sessionId);
  } else {
    const createRes = await client.session.create({ body: { title: 'SAM session' } });
    if (createRes.error) {
      log('session.create error full:', JSON.stringify(createRes.error));
      throw new Error((createRes.error as { message?: string })?.message ?? 'Failed to create session');
    }
    log('session.create raw data:', JSON.stringify(createRes.data));
    sessionId = (createRes.data as { id: string })?.id ?? '';
    currentSessionId = sessionId;
    log('Created session:', sessionId);
  }

  const msgRes = await client.session.messages({ path: { id: sessionId } });
  const rawMessages = (msgRes.data as Parameters<typeof parseMessagesFromOpenCodeRaw>[0]) ?? [];

  const messages = parseMessagesFromOpenCodeRaw(rawMessages);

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
  agentMode?: 'explore' | 'edit' | 'studio';
  studioContext?: unknown;
}): Promise<void> {
  const { send, prompt, sessionId, workspaceFolder, agentMode = 'edit', studioContext } = params;
  const cwd = workspaceFolder || process.cwd();

  /** UI Explore / Studio → `plan`; UI Edit → `build` (see opencode.json). */
  const ocAgent =
    agentMode === 'explore' || agentMode === 'studio' ? 'plan' : 'build';

  let fullPrompt = prompt;
  if (agentMode === 'studio' && studioContext != null) {
    try {
      fullPrompt = `## Studio workspace (JSON)\n\`\`\`json\n${JSON.stringify(studioContext)}\n\`\`\`\n\nUser message:\n${prompt}`;
    } catch {
      fullPrompt = `## Studio workspace\n${String(studioContext)}\n\nUser message:\n${prompt}`;
    }
  }

  log(
    `runAgent called — mode=${agentMode} ocAgent=${ocAgent} prompt="${fullPrompt.slice(0, 80)}"  cwd=${cwd}`
  );

  streamCancelledByUser = false;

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
      const createRes = await client.session.create({ body: { title: 'SAM session' } });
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

    // #region agent log
    fetch('http://127.0.0.1:7859/ingest/0d1043b0-c75e-4df2-ac0d-fbaea35a7f6d', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '8d8a1e' },
      body: JSON.stringify({
        sessionId: '8d8a1e',
        location: 'opencode-agent.ts:runAgent:sessionIds',
        message: 'IPC sessionId vs OpenCode sid used for prompt/stream',
        data: {
          hypothesisId: 'H2',
          paramSessionId: sessionId,
          sid,
          moduleCurrentSessionId: currentSessionId,
          mismatch: sessionId !== sid,
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion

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
      body: { agent: ocAgent, parts: [{ type: 'text', text: fullPrompt }] },
    });
    log(`promptAsync response: error=${JSON.stringify(promptRes.error)}  status=${(promptRes as Record<string, unknown>).status ?? 'N/A'}`);

    if (promptRes.error) {
      throw new Error((promptRes.error as { message?: string })?.message ?? 'Prompt failed');
    }

    // ── 5. Process event stream until session goes idle ────────────────────
    log('Entering event stream loop...');
    debugPartMismatchLogRemaining = 3;
    let eventCount = 0;
    let heartbeatCount = 0;
    let deltaSessionMismatchLogs = 0;
    const eventTypeCounts: Record<string, number> = {};

    for await (const raw of stream) {
      const ev = raw as EventAny;
      eventCount++;
      eventTypeCounts[ev.type] = (eventTypeCounts[ev.type] ?? 0) + 1;
      if (ev.type === 'server.heartbeat') {
        heartbeatCount++;
        if (heartbeatCount % 25 === 0) {
          // #region agent log
          fetch('http://127.0.0.1:7859/ingest/0d1043b0-c75e-4df2-ac0d-fbaea35a7f6d', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '8d8a1e' },
            body: JSON.stringify({
              sessionId: '8d8a1e',
              location: 'opencode-agent.ts:eventLoop:heartbeat',
              message: 'Still waiting — heartbeats only (session.idle not yet?)',
              data: {
                hypothesisId: 'H1',
                heartbeatCount,
                eventCount,
                eventTypeCountsSample: { ...eventTypeCounts },
                sid,
              },
              timestamp: Date.now(),
            }),
          }).catch(() => {});
          // #endregion
        }
      }

      // Log every event type for debugging (skip noisy delta events)
      if (ev.type !== 'message.part.delta') {
        const evStr = JSON.stringify(ev).slice(0, 200);
        log(`Event #${eventCount} type=${ev.type} payload=${evStr}`);
      }

      // Streaming deltas (text and reasoning)
      if (ev.type === 'message.part.delta') {
        const props = ev.properties as { sessionID?: string; field?: string; delta?: string };
        if (props.sessionID !== sid) {
          // #region agent log
          if (deltaSessionMismatchLogs < 4) {
            deltaSessionMismatchLogs++;
            fetch('http://127.0.0.1:7859/ingest/0d1043b0-c75e-4df2-ac0d-fbaea35a7f6d', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '8d8a1e' },
              body: JSON.stringify({
                sessionId: '8d8a1e',
                location: 'opencode-agent.ts:message.part.delta:skip',
                message: 'Delta dropped — sessionID mismatch',
                data: {
                  hypothesisId: 'H2',
                  propsSessionID: props.sessionID,
                  sid,
                  field: props.field,
                },
                timestamp: Date.now(),
              }),
            }).catch(() => {});
          }
          // #endregion
          continue;
        }
        if (props.delta) {
          if (props.field === 'text') {
            send('agent:stream:delta', { kind: 'text', delta: props.delta });
          } else if (props.field === 'reasoning') {
            send('agent:stream:delta', { kind: 'reasoning', delta: props.delta });
          } else if (props.field) {
            log(`  ↳ message.part.delta field=${props.field} (only text/reasoning forwarded to stream)`);
          }
        }
      } else if (ev.type === 'message.part.updated') {
        forwardMessagePartUpdated(ev, sid, send);
      } else if (ev.type === 'message.part.removed') {
        const props = ev.properties as { sessionID?: string };
        if (props.sessionID !== sid) continue;
      } else if (ev.type === 'message.updated') {
        const props = ev.properties as { info?: { sessionID?: string } };
        if (props.info?.sessionID !== sid) continue;
      } else if (ev.type === 'message.removed') {
        const props = ev.properties as { sessionID?: string };
        if (props.sessionID !== sid) continue;
      } else if (ev.type === 'todo.updated') {
        const props = ev.properties as {
          sessionID?: string;
          todos?: Array<{ id: string; content: string; status: string; priority?: string }>;
          todo?: unknown[];
          items?: unknown[];
        };
        if (props.sessionID !== sid) continue;
        const raw = props.todos ?? props.todo ?? props.items ?? [];
        const items = Array.isArray(raw)
          ? raw.map((t: Record<string, unknown>) => ({
              id: typeof t.id === 'string' ? t.id : String(t.id ?? ''),
              content: typeof t.content === 'string' ? t.content : '',
              status: typeof t.status === 'string' ? t.status : '',
            }))
          : [];
        if (items.length) send('agent:todo', { items });
      } else if (ev.type === 'permission.replied') {
        const props = ev.properties as { sessionID?: string; response?: string };
        if (props.sessionID !== sid) continue;
        log(`  ↳ Permission replied: ${props.response ?? ''}`);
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
          metadata: perm.metadata ?? {},
          promptBody: formatPermissionPromptBody({
            title: perm.title,
            type: perm.type,
            metadata: perm.metadata,
          }),
        });

      } else if (ev.type === 'session.idle') {
        const props = ev.properties as { sessionID: string };
        if (props.sessionID !== sid) continue;
        log(`Session idle — done. Processed ${eventCount} events total`);
        // #region agent log
        fetch('http://127.0.0.1:7859/ingest/0d1043b0-c75e-4df2-ac0d-fbaea35a7f6d', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '8d8a1e' },
          body: JSON.stringify({
            sessionId: '8d8a1e',
            location: 'opencode-agent.ts:session.idle',
            message: 'session.idle received — loop will exit',
            data: {
              hypothesisId: 'H1',
              eventCount,
              heartbeatCount,
              eventTypeCounts,
            },
            timestamp: Date.now(),
          }),
        }).catch(() => {});
        // #endregion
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
          // #region agent log
          fetch('http://127.0.0.1:7859/ingest/0d1043b0-c75e-4df2-ac0d-fbaea35a7f6d', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '8d8a1e' },
            body: JSON.stringify({
              sessionId: '8d8a1e',
              location: 'opencode-agent.ts:session.status',
              message: 'OpenCode session.status (not forwarded to UI today)',
              data: {
                hypothesisId: 'H3',
                statusType: props.status?.type,
                sid,
              },
              timestamp: Date.now(),
            }),
          }).catch(() => {});
          // #endregion
        }
      } else if (ev.type === 'session.compacted') {
        const props = ev.properties as { sessionID?: string };
        if (props.sessionID !== sid) continue;
        log('  ↳ Session compacted');
      } else if (ev.type === 'session.diff') {
        const props = ev.properties as { sessionID?: string };
        if (props.sessionID !== sid) continue;
      } else if (ev.type === 'session.created' || ev.type === 'session.updated' || ev.type === 'session.deleted') {
        const props = ev.properties as { info?: { id?: string } };
        if (props.info?.id && props.info.id !== sid) continue;
      } else if (ev.type === 'file.edited') {
        const props = ev.properties as { file?: string };
        log(`  ↳ File edited: ${props.file ?? ''}`);
      } else if (ev.type === 'command.executed') {
        const props = ev.properties as { sessionID?: string; name?: string; arguments?: string };
        if (props.sessionID && props.sessionID !== sid) continue;
        log(`  ↳ Command executed: ${props.name ?? ''} ${props.arguments ?? ''}`.trim());
      } else {
        const t = ev.type;
        const quiet =
          t.startsWith('tui.') ||
          t.startsWith('pty.') ||
          t.startsWith('lsp.') ||
          t.startsWith('server.instance') ||
          t.startsWith('installation.') ||
          t === 'file.watcher.updated' ||
          t === 'vcs.branch.updated' ||
          t === 'server.connected';
        if (!quiet) {
          log(`  ↳ Event (no UI forward): ${t}`);
        }
      }
    }

    log('Event loop finished, sending done');
    send('agent:stream:done', { cancelled: streamCancelledByUser });
    streamCancelledByUser = false;

  } catch (err) {
    streamCancelledByUser = false;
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
  streamCancelledByUser = true;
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
