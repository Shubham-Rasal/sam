import { MCP_URL } from "./links";

const run = `npx -y ${MCP_URL}`;

/** Paste into any agent: it adds Sam and checks the setup by itself. */
export const SETUP_PROMPT = `Add an MCP server called "sam" for me. It runs on this computer with the command: ${run}
Then call its sam_status tool, tell me what is missing, and ask before you install anything.`;

const cursorConfig = btoa(JSON.stringify({ command: "npx", args: ["-y", MCP_URL] }));

export type Agent = { id: string; name: string; code: string; href?: string };

export const AGENTS: Agent[] = [
  { id: "claude-code", name: "Claude Code", code: `claude mcp add sam -s user -- ${run}` },
  { id: "codex", name: "Codex", code: `codex mcp add sam -- ${run}` },
  {
    id: "cursor",
    name: "Cursor",
    code: JSON.stringify({ mcpServers: { sam: { command: "npx", args: ["-y", MCP_URL] } } }, null, 2),
    href: `cursor://anysphere.cursor-deeplink/mcp/install?name=sam&config=${encodeURIComponent(cursorConfig)}`,
  },
  { id: "gemini-cli", name: "Gemini CLI", code: `gemini mcp add -s user sam npx -- -y ${MCP_URL}` },
  {
    id: "opencode",
    name: "OpenCode",
    code: JSON.stringify({ mcp: { sam: { type: "local", command: ["npx", "-y", MCP_URL] } } }, null, 2),
  },
];
