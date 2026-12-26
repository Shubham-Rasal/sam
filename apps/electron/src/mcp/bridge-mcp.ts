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
} from '@modelcontextprotocol/sdk/types.js';
import { TOOLS, executeTool } from './tools';

const PORT = 7824;
const BASE = `http://127.0.0.1:${PORT}`;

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

/** Tools that only look, listen or move the playhead. Everything else changes the project. */
const LOOKING_TOOLS = new Set([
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

function createMcpServer(lookOnly: boolean): Server {
  const server = new Server(
    { name: 'sam-editor', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.filter((t) => !lookOnly || LOOKING_TOOLS.has(t.name)).map((t) => ({
      ...t,
      annotations: { readOnlyHint: LOOKING_TOOLS.has(t.name) },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    try {
      if (lookOnly && CHANGING_TOOLS.has(name)) {
        throw new Error('SAM is in Plan mode, so nothing can be changed. The person can switch to Edit.');
      }
      const result = await executeTool(name, args as Record<string, unknown>, bridgeFetch);
      return { content: [{ type: 'text' as const, text: result }] };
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
  const lookOnly = new URL(req.url ?? '/', BASE).searchParams.get('mode') === 'explore';
  const server = createMcpServer(lookOnly);
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
