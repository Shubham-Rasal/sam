import { MCP_URL } from "./links";

const run = `npx -y ${MCP_URL}`;

/** Paste into any agent: it adds Sam and checks the setup by itself. */
export const SETUP_PROMPT = `Add an MCP server called "sam" for me. It runs on this computer with the command: ${run}
Then call its sam_status tool, tell me what is missing, and ask before you install anything.`;

const cursorConfig = btoa(JSON.stringify({ command: "npx", args: ["-y", MCP_URL] }));

/** `where` says which file a config goes in; without it, `code` is a terminal command. */
export type Agent = { id: string; name: string; code: string; where?: string; href?: string };

const json = (value: unknown) => JSON.stringify(value, null, 2);
const server = { command: "npx", args: ["-y", MCP_URL] };

export const AGENTS: Agent[] = [
  { id: "claude-code", name: "Claude Code", code: `claude mcp add sam -s user -- ${run}` },
  { id: "codex", name: "Codex", code: `codex mcp add sam -- ${run}` },
  {
    id: "cursor",
    name: "Cursor",
    code: json({ mcpServers: { sam: server } }),
    where: "Add this to ~/.cursor/mcp.json. Cursor is now called Grok Build.",
    href: `cursor://anysphere.cursor-deeplink/mcp/install?name=sam&config=${encodeURIComponent(cursorConfig)}`,
  },
  {
    id: "antigravity",
    name: "Antigravity",
    code: json({ mcpServers: { sam: server } }),
    where: "Add this to ~/.gemini/config/mcp_config.json. Antigravity replaced Gemini CLI for personal accounts.",
  },
  {
    id: "opencode",
    name: "OpenCode",
    code: json({ mcp: { sam: { type: "local", command: ["npx", "-y", MCP_URL] } } }),
    where: "Add this to ~/.config/opencode/opencode.json",
  },
  {
    id: "copilot",
    name: "GitHub Copilot",
    code: json({ mcpServers: { sam: { type: "stdio", ...server, tools: ["*"] } } }),
    where: "Add this to ~/.copilot/mcp-config.json. VS Code and Copilot CLI both read it.",
  },
  {
    id: "devin",
    name: "Devin",
    code: json({ mcpServers: { sam: server } }),
    where: "Add this to ~/.config/devin/mcp_config.json. Devin Desktop used to be Windsurf.",
  },
  { id: "cline", name: "Cline", code: `cline mcp add sam --yes -- ${run}` },
  {
    id: "zed",
    name: "Zed",
    code: json({ context_servers: { sam: server } }),
    where: "Add this to ~/.config/zed/settings.json",
  },
  {
    id: "goose",
    name: "Goose",
    code: `extensions:\n  sam:\n    name: Sam\n    type: stdio\n    cmd: npx\n    args: ["-y", "${MCP_URL}"]\n    enabled: true\n    timeout: 600`,
    where: "Add this to ~/.config/goose/config.yaml",
    href: `goose://extension?cmd=npx&arg=-y&arg=${encodeURIComponent(MCP_URL)}&timeout=600&id=sam&name=Sam&description=${encodeURIComponent("Edit video by asking")}`,
  },
  { id: "amp", name: "Amp", code: `amp mcp add sam -- ${run}` },
  { id: "droid", name: "Factory Droid", code: `droid mcp add sam "${run}"` },
];
