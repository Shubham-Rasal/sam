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

## Waiting for things

In one week of agent sessions here, 1 hour 40 minutes went to commands that sleep before they look.

- Never use a fixed `sleep` to wait for something. `node scripts/wait-for.mjs` returns as soon as it is ready:
  - a server or the app's debug port: `node scripts/wait-for.mjs http://localhost:3000`
  - a finished file: `node scripts/wait-for.mjs out/video.mp4`
  - a line in a log: `node scripts/wait-for.mjs --fail "rror" build.log~"^EXIT"`
  - a process that ends: `node scripts/wait-for.mjs pid:1234`
  - give a longer limit than 120 seconds with `--timeout`, and name several things to wait for all of them.
- If your tool tells you when a background command ends, end your turn or do other work. Don't sleep and read its output.
- When the page needs time after its server answers, wait for the element you need, not for seconds.
- Search in a named folder. `find` over the home folder or `/private/tmp` took 11 seconds on average.
