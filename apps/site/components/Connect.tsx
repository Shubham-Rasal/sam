"use client";

import { useEffect, useState } from "react";
import type { Agent } from "@/lib/agents";
import { INSTALL_COMMAND } from "@/lib/links";
import { AgentLogo } from "./AgentLogos";

export function CopyButton({ text, label, done = "Copied", big = false }: { text: string; label: string; done?: string; big?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const id = setTimeout(() => setState("idle"), 3000);
    return () => clearTimeout(id);
  }, [state]);
  return (
    <button
      type="button"
      className={big ? "btn" : "copy"}
      onClick={async () => {
        try {
          // Throws when the browser denies the clipboard, or has none (plain http).
          await navigator.clipboard.writeText(text);
          setState("copied");
        } catch {
          setState("failed");
        }
      }}
    >
      <span aria-live="polite">{state === "copied" ? done : state === "failed" ? "Select it to copy" : label}</span>
    </button>
  );
}

/** One message that works in every agent, then the exact setup for each one. */
export function Connect({ prompt, agents }: { prompt: string; agents: Agent[] }) {
  const [id, setId] = useState(agents[0].id);
  const agent = agents.find((a) => a.id === id) ?? agents[0];
  return (
    <div className="connect">
      <blockquote>{prompt}</blockquote>
      <CopyButton text={prompt} label="Copy install message" done="Copied. Now paste it" big />
      <p className="or">Or set up everything on a Mac or Linux</p>
      <p className="where">Run this in your terminal. It adds the free tools Sam needs, then connects Claude Code and Codex. On a Mac you need Homebrew. On Windows, use the message above.</p>
      <div className="code">
        <pre tabIndex={0}><code>{INSTALL_COMMAND}</code></pre>
        <CopyButton text={INSTALL_COMMAND} label="Copy" />
      </div>
      <p className="or">Or add only Sam yourself</p>
      <div className="tabs" role="group" aria-label="Your agent">
        {agents.map((a) => (
          <button key={a.id} type="button" aria-pressed={a.id === id} onClick={() => setId(a.id)}>
            <AgentLogo id={a.id} size={26} />
            {a.name}
          </button>
        ))}
      </div>
      <p className="where">{agent.where ?? "Run this in your terminal"}</p>
      <div className="code">
        <pre tabIndex={0}><code>{agent.code}</code></pre>
        <CopyButton key={agent.id} text={agent.code} label="Copy" />
      </div>
      {agent.href && <a className="textlink" href={agent.href}>Add to {agent.name} in one click</a>}
    </div>
  );
}
