import type { ReactNode } from "react";
import { InstallButton } from "@/components/Chrome";

/** The one call to action inside a post. */
export function TrySam({ title = "Let your agent do this", children }: { title?: string; children?: ReactNode }) {
  return (
    <aside className="b-try">
      <b>{title}</b>
      <div>{children ?? "Sam adds video editing to Claude Code, Codex, Cursor and other agents. Paste one message to install it. No login, and no Mac app needed."}</div>
      <InstallButton />
    </aside>
  );
}
