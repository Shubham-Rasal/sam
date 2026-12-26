/**
 * SAM Video Editor — MCP Server
 *
 * Thin adapter that exposes the SAM editor bridge (http://127.0.0.1:7824) as a
 * standard Model Context Protocol server over stdio. Works with any MCP client:
 * Claude Code, Claude Desktop, OpenCode, Gemini CLI, Cursor, etc.
 *
 * Prerequisites: SAM editor must be open with a project loaded.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { TOOLS, executeTool } from '../../../apps/electron/src/mcp/tools';

const BRIDGE = process.env.SAM_BRIDGE_URL ?? 'http://127.0.0.1:7824';

// ---------------------------------------------------------------------------
// Bridge fetch helper
// ---------------------------------------------------------------------------

async function bridgeFetch(path: string, init?: RequestInit): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${BRIDGE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new Error(
      `SAM editor is not reachable at ${BRIDGE}. Please open SAM and load a project first.`
    );
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${text}`);
  return text;
}

// ---------------------------------------------------------------------------
// MCP Server setup
// ---------------------------------------------------------------------------

const server = new Server(
  { name: 'sam-editor', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;
  try {
    const result = await executeTool(name, args as Record<string, unknown>, bridgeFetch);
    return { content: [{ type: 'text' as const, text: result }] };
  } catch (err) {
    return {
      content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
      isError: true,
    };
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Log to stderr so it doesn't pollute the MCP stdio protocol
  process.stderr.write('[SAM MCP] Server started. SAM editor must be open with a project loaded.\n');
}

main().catch((err) => {
  process.stderr.write(`[SAM MCP] Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
