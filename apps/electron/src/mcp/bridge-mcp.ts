/**
 * MCP server embedded in the SAM bridge (HTTP transport).
 *
 * Handles POST/GET/DELETE requests at /mcp.
 * The bridge calls handleMcpRequest() for any request whose pathname starts with /mcp.
 *
 * All tool logic proxies back to the bridge's own HTTP endpoints via internal fetch
 * so there is one source of truth for route handling.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { TOOLS as EDITOR_TOOLS, callTool } from './tools';
import { BRIDGE_PORT } from '../services/bridge-port';

const BASE = `http://127.0.0.1:${BRIDGE_PORT}`;

// ---------------------------------------------------------------------------
// Internal bridge fetch (no external network — same process, same port)
// ---------------------------------------------------------------------------

async function bridgeFetch(path: string, init?: RequestInit): Promise<string> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${text}`);
  return text;
}

/** Offered in Plan mode only. The chat shows its input as a card with a button that starts the work. */
export const PLAN_TOOL = 'propose_plan';

const TOOLS: Tool[] = [
  {
    name: PLAN_TOOL,
    description:
      'Show the person a finished plan for the edit, with a button that starts it. Use it once, when you know what should be done. Do not use it to answer a question.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'What the plan achieves, in a few words' },
        steps: {
          type: 'array',
          minItems: 1,
          items: { type: 'string' },
          description: 'What will change in the video, one short plain sentence per step, with times as m:ss where they help. No ids or tool names.',
        },
      },
      required: ['title', 'steps'],
      additionalProperties: false,
    },
  },
  ...EDITOR_TOOLS,
];

/** Tools that only look, listen or move the playhead. Everything else changes the project. */
const LOOKING_TOOLS = new Set([
  PLAN_TOOL,
  'get_timeline',
  'get_editor_context',
  'get_clip_details',
  'get_clips_in_range',
  'get_audio_clips',
  'search_local_assets',
  'get_transcript',
  'get_clip_transcript',
  'search_transcript',
  'get_media_info',
  'find_silent_sections',
  'fetch_url',
  'search_web',
  'transcribe_clip',
  'extract_frame',
  'preview_frame',
  'list_fonts',
  'seek_to',
]);
export const CHANGING_TOOLS = new Set(TOOLS.map((t) => t.name).filter((name) => !LOOKING_TOOLS.has(name)));

// ---------------------------------------------------------------------------
// MCP Server factory — new instance per request (stateless HTTP mode)
//
// The MCP SDK's Server only supports one active transport at a time.
// For stateless HTTP we must create a fresh Server + Transport pair per
// incoming request; the overhead is negligible since handlers are cheap closures.
// ---------------------------------------------------------------------------

/** What an agent is offered. `mode` comes from the address it connects to, see `editorMcpUrl`. */
export function toolsForMode(mode: string | null): Tool[] {
  return TOOLS.filter((t) => (mode === 'explore' ? LOOKING_TOOLS.has(t.name) : t.name !== PLAN_TOOL));
}

function createMcpServer(mode: string | null): Server {
  const lookOnly = mode === 'explore';
  const server = new Server(
    { name: 'sam-editor', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: toolsForMode(mode).map((t) => ({
      ...t,
      // Claude Code looks most tools up when it needs them. These two it needs nearly every time.
      ...(t.name === PLAN_TOOL || t.name === 'get_timeline' ? { _meta: { 'anthropic/alwaysLoad': true } } : {}),
      annotations: { readOnlyHint: LOOKING_TOOLS.has(t.name) },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    try {
      if (lookOnly && CHANGING_TOOLS.has(name)) {
        throw new Error('SAM is in Plan mode, so nothing can be changed. The person can switch to Edit.');
      }
      if (name === PLAN_TOOL) {
        const text = 'The person sees the plan and can start it. End with one short sentence; do not repeat the plan.';
        return { content: [{ type: 'text' as const, text }] };
      }
      return { content: await callTool(name, args as Record<string, unknown>, bridgeFetch) };
    } catch (err) {
      return {
        content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
        isError: true,
      };
    }
  });

  return server;
}

/**
 * Handle an incoming HTTP request at /mcp.
 * Called from the bridge for any request whose pathname starts with /mcp.
 */
export async function handleMcpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  body: unknown
): Promise<void> {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const server = createMcpServer(new URL(req.url ?? '/', BASE).searchParams.get('mode'));
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
