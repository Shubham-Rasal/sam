# Working on Sam

## Heavy work takes turns

Several agents often work on this repository on one Mac. On 24 December 2026, parallel agents encoding video
pushed the load average to 86 on 12 cores, and the computer froze and restarted. So:

- Put `node packages/skills-mcp/dist/heavy.js` before any command that keeps all cores busy for more than a few
  seconds: ffmpeg encodes, whisper-cli, HyperFrames and Remotion renders, `pnpm make`, `pnpm --filter @sam/electron dmg`.
  It waits for a free place across all sessions, then runs the command at low priority. Build it once with
  `pnpm build:skills-mcp`. Sam's own MCP tools already take turns.
- Never start such commands in parallel or in a loop with `&`. When you give work to subagents, tell them this.
- Test encodes on a few seconds of video, not the whole clip.
- Check `df -h .` before packaging the app or rendering long films: a full disk stops every agent on the computer.
- Stop the dev servers, apps and `tail -f` helpers you started before you finish.
