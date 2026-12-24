"use client";

import { useState } from "react";
import { AgentLogo } from "@/components/AgentLogos";
import { Card, Copy } from "./shared";

const AGENTS = [
  ["claude-code", "Claude Code", "Run in your terminal."],
  ["codex", "Codex", "Run in your terminal."],
  ["cursor", "Cursor", "Add to ~/.cursor/mcp.json."],
  ["gemini-cli", "Gemini CLI", "Run in your terminal."],
  ["opencode", "OpenCode", "Add to opencode.json."],
] as const;
type Id = (typeof AGENTS)[number][0];

const quote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`);

function config(id: Id, name: string, command: string, args: string[], env: Record<string, string>) {
  const pairs = Object.entries(env);
  const flags = (flag: string) => pairs.map(([k, v]) => `${flag} ${quote(`${k}=${v}`)} `).join("");
  const run = [command, ...args].map(quote).join(" ");
  const server = quote(name);
  switch (id) {
    case "claude-code":
      return `claude mcp add ${server} -s user ${flags("-e")}-- ${run}`;
    case "codex":
      return `codex mcp add ${server} ${flags("--env")}-- ${run}`;
    case "gemini-cli":
      return `gemini mcp add -s user ${flags("-e")}${server} ${quote(command)}${args.length ? ` -- ${args.map(quote).join(" ")}` : ""}`;
    case "cursor":
      return JSON.stringify({ mcpServers: { [name]: { command, args, ...(pairs.length ? { env } : {}) } } }, null, 2);
    case "opencode":
      return JSON.stringify({ mcp: { [name]: { type: "local", command: [command, ...args], ...(pairs.length ? { environment: env } : {}) } } }, null, 2);
  }
}

export function McpConfig({ name, command, args, env = {} }: { name: string; command: string; args: string[]; env?: Record<string, string> }) {
  const [id, setId] = useState<Id>("claude-code");
  const [, label, where] = AGENTS.find((a) => a[0] === id)!;
  const code = config(id, name, command, args, env);
  return (
    <Card title={`Add the ${name} MCP server`}>
      <div className="tt-choice" role="group" aria-label="Your agent">
        {AGENTS.map(([agent, title]) => (
          <button key={agent} type="button" aria-pressed={agent === id} onClick={() => setId(agent)}>
            <AgentLogo id={agent} size={20} />
            {title}
          </button>
        ))}
      </div>
      <p className="tt-hint">{where}</p>
      <div className="tt-command" aria-live="polite">
        <pre className="tt-code" tabIndex={0}><code>{code}</code></pre>
      </div>
      <div className="tt-actions">
        <Copy key={id} text={code} label={`Copy for ${label}`} />
      </div>
    </Card>
  );
}
