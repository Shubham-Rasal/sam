# Sam

A local video-editing MCP server that ships its own skills. Point Claude Code at it, drop in a talking-head
take, and ask for an edit: Sam transcribes, cuts, adds explainer graphics, b-roll, captions and sound, and
renders on your machine. Nothing is uploaded.

It uses two MCP extensions:

- **Skills over MCP** (`io.modelcontextprotocol/skills`): the editing know-how (`sam`, `talking-cut`,
  `auto-edit`, `explainer-graphics`, `broll`, `web-references`, `sound`, `packaging`) is served by the server itself, so
  installing the server installs the skills. In Claude Code they appear as `sam:<skill>`.
- **Tasks** (`io.modelcontextprotocol/tasks`): transcribing, cutting, checking and rendering return a task
  right away and run in the background; Claude Code polls them and shows progress in `/tasks`. Clients
  without the extension just wait for the result.

## Install

Needs Node 20+, `ffmpeg`, `whisper-cpp` and (for graphics) the HyperFrames CLI.

```bash
brew install ffmpeg whisper-cpp
```

```bash
npm i -g hyperframes
```

From the repo root:

```bash
pnpm install && pnpm --filter @sam/skills-mcp build
```

```bash
claude mcp add sam -s user -- node "$PWD/packages/skills-mcp/dist/index.js"
```

MCP skills need Claude Code 2.1.331 or later. Run the `sam_status` tool once: it checks every dependency and
prints the command to download a whisper model into `~/.sam/models` (large-v3-turbo is recommended).

## Tools

| Tool | What it does |
| --- | --- |
| `sam_status` | Checks ffmpeg, whisper, model, HyperFrames, Chrome; prints install commands |
| `set_clips_folder`, `list_footage`, `probe_media` | Find and inspect footage |
| `new_project` | `source/`, `work/`, `exports/` and a `project.json` |
| `transcribe` *(task)* | Word-timed transcript (whisper.cpp with DTW token times, word ends from loudness), pauses, and "unheard" stretches |
| `find_phrase` | Where a phrase is said |
| `cut_video` *(task)* | Keeps ranges, snaps to whole words, tightens pauses, punch-in on alternate shots, grade, denoise, voice compression, -14 LUFS, crops that find the face; writes an edit map on the export clock |
| `analyze_clip` *(task)* | Head box each second, shot changes, numbers said, pace, target effect count; feeds the overlay kit |
| `view_frames`, `measure_loudness` | Look and listen checks |
| `review_effects` | Three frames of every effect in a render, for a look-and-fix loop |
| `check_composition`, `render_composition` *(tasks)* | HyperFrames lint, layout and render |
| `capture_page` *(task)* | Screenshots of a web page with marked lines, for "on screen" references |
| `render_still` | HTML to PNG (thumbnails) |
| `remove_background` *(task)* | Cut the speaker out of a clip |
| `export_for` *(task)* | Platform presets (YouTube, Shorts, Reels, TikTok, LinkedIn, X) |

## How an edit runs

1. `transcribe` the take, then pick ranges in the transcript (`talking-cut` skill).
2. `cut_video` renders `work/base.mp4` and `work/base.edit.json`.
3. A short Python build script using `overlay_kit.py` (from `explainer-graphics`) keys every graphic, b-roll,
   caption and sound to phrases in the edit map and writes a HyperFrames project.
4. `check_composition`, `render_composition` to `exports/v1.mp4`.

Because everything is keyed to phrases, re-cutting and re-running the build script re-times all of it.

## Develop

```bash
pnpm --filter @sam/skills-mcp test
```

runs an end-to-end test over stdio: skills list and digests, tools, and tasks (`transcribe`, `cut_video`,
cancel, unknown id) on a generated clip. `npx tsx scripts/call.ts <tool> '<json>'` calls one tool from a shell.

## Licence

MIT. Skills and code are original. Sound effects and stock footage are not included; bring your own.
