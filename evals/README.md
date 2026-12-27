# Sam evals

Each case replays something that went wrong in real sessions with Sam, on made-up media with known answers. The agent is
the real Claude Code, run headless on your subscription login; the tools, skills and prompts are the ones in this repo.

```bash
pnpm install
node evals/run.mjs --list                          # the cases
node evals/run.mjs                                 # every case once, on your files as they are now
node evals/run.mjs quiet-music small-copy -n 3     # some cases, three trials each
node evals/run.mjs --ref 8a67c4d -n 3 --name base  # the tooling of a commit
node evals/run.mjs --compare base after            # two runs side by side
node evals/show.mjs after --fails                  # what failed and why
node evals/run.mjs --rescore after quiet-music     # new checks on finished runs, no agent
```

Options: `-j` jobs at once (4), `--model` (claude-opus-5-6), `--effort` (medium), `--env` another settings folder.
Needs macOS (`say` makes the speech), ffmpeg, whisper-cli with a model, and hyperframes.

## What to edit

| To change | Edit | Picked up |
| --- | --- | --- |
| Sam's skills | `packages/skills-mcp/skills/*/SKILL.md` | next run |
| Sam's tools and their descriptions | `packages/skills-mcp/src/` | next run, rebuilt for you |
| What every client is told about Sam | `INSTRUCTIONS` in `packages/skills-mcp/src/index.ts` | next run |
| The Mac app's agent: prompt, tools, edits | `apps/electron/src/services/agent-instructions.ts`, `src/mcp/bridge-mcp.ts`, the `switch (type)` in `VideoEditor.tsx` | next run |
| CLAUDE.md, AGENTS.md, extra system prompt | `evals/env/CLAUDE.md`, `AGENTS.md`, `system.md` (empty = none) | next run |
| Sandbox and permissions | `evals/env/settings.json` | next run |
| Other skills installed next to Sam's | `evals/env/competing-skills.txt` | next run |

To compare two setups copy `evals/env` and pass `--env`. Use `--ref` while you keep editing: with the default, files
changed during a run change the run. Claude Code loads MCP tools on demand, so at first an agent sees only tool
**names** and the server's `INSTRUCTIONS`: that text decides whether a tool is used at all.

## A case

`cases/<name>.mjs` exports `title`, `surface` (`sam`: Claude Code with Sam's MCP server; `editor`: the Mac app's bridge and
tools without Electron; `tool`: one direct tool call), `history` (what went wrong), `prompt`, `setup({ dir })`
and `check({ dir, t, root })`. `t` is the trace: `t.calls`, `t.final`. Prefer measuring the file that came out over reading
what the agent says. `judge()` asks a second model, for wording only.

`holdout-*` cases ask for the same quality with other subjects and words. Do not tune skills on them, and do not put a
case's subject into a skill as its example: the score would go up and nothing else.

## Safety

Runs happen in `results/runs/<name>/<case>/<trial>/project`. The sandbox blocks the network and writes outside that
folder; your settings, plugins and MCP servers are not loaded; the editor cases use a free port, never the open app's.
Results stay out of git except the summaries kept in `results/*.json`.

`history/trace.py <session id>` prints a Claude Code transcript from `~/.claude/projects` in readable form.
`history/findings.md` is what the sessions showed.
