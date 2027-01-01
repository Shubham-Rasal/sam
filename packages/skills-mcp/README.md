# Sam

A local video-editing MCP server that ships its own skills. Point Claude Code at it, drop in a talking-head
take, and ask for an edit: Sam transcribes, cuts, adds explainer graphics, b-roll, captions and sound, and
renders on your machine. Your footage is never uploaded, and nothing else is sent unless you agree to [a feedback note](#feedback).

It uses two MCP extensions:

- **Skills over MCP** (`io.modelcontextprotocol/skills`): the editing know-how (`sam`, `short-form`, `talking-cut`,
  `auto-edit`, `explainer-graphics`, `broll`, `web-references`, `motion-film`,
  `cinetic`, `manim-film`, `sketch-slides`, `comic-ink`, `miniature-film`, `known-face-reel`, `sound`, `packaging`) is served by the server itself, so
  installing the server installs the skills. In Claude Code they appear as `sam:<skill>`.
- **Tasks** (`io.modelcontextprotocol/tasks`): transcribing, cutting, checking and rendering return a task
  right away and run in the background; Claude Code polls them and shows progress in `/tasks`. Clients
  without the extension just wait for the result.

Its storyboard is a third, **MCP Apps** (`io.modelcontextprotocol/ui`): `show_storyboard` draws the planned shots in the
chat, where the person can play, reorder, trim, drop and comment on them before anything is rendered. See
[The storyboard](#the-storyboard).

## Install

Sam runs on Mac, Windows and Linux, and does not need the Sam Mac app. On a Mac with [Homebrew](https://brew.sh), or on
Linux, one command sets it up:

```bash
curl -fsSL https://samedits.dev/install.sh | bash
```

It adds only what is missing (Node, `ffmpeg`, `whisper-cpp`, a 574 MB speech model, HyperFrames), then connects Sam to
Claude Code and Codex. It never uses `sudo` and leaves an existing `sam` connection as it is. Add `-s -- --check` after
`bash` to see what is missing without changing anything. On Linux without Homebrew it shows the `sudo` commands for Node,
`ffmpeg` and Python instead of running them, and keeps its own `whisper-cli` in `~/.sam/bin`. The script is `apps/site/public/install.sh`.

### Windows

Install [Node](https://nodejs.org/en/download) 22.19 or newer, add Sam to your agent with the command under "By hand", then ask
the agent to call `sam_status`. It lists what is missing with PowerShell commands that fit your computer: `winget` for
`ffmpeg` and Python, and checked downloads for `whisper-cli` and the model, which go in `~/.sam`.

### By hand

Needs Node 22.19+, `ffmpeg` with H.264, `whisper-cli` from whisper.cpp, and Python 3 and the HyperFrames CLI for graphics.
Sam looks on the `PATH`, then in `~/.sam/bin`. `SAM_FFMPEG`, `SAM_FFPROBE`, `SAM_WHISPER`, `SAM_HYPERFRAMES` and
`SAM_CHROME` point at one directly. On a Mac:

```bash
brew install ffmpeg whisper-cpp
```

```bash
npm i -g hyperframes
```

Add Sam to your agent. There is no login:

```bash
claude mcp add sam -s user -- npx -y https://samedits.dev/mcp
```

```bash
codex mcp add sam -- npx -y https://samedits.dev/mcp
```

Any other client that runs local MCP servers takes the same `npx -y …` command.

Skills load over MCP in Claude Code 2.1.331 or later; other agents read them with `read_skill`. Run the `sam_status` tool once: it checks every dependency and
prints the command to download a whisper model into `~/.sam/models` (large-v3-turbo is recommended).

## Updates

Sam updates itself. At most once an hour, when a session starts, it looks at `sam-mcp.json` on the site in the
background. A newer version is downloaded, checked against its checksum, installed in `~/.sam/app` and started once to
see that it works; the next session uses it. If any of that fails, Sam stays on the version it has. `sam_status` shows the
version and the last check. Nothing about you or your videos is sent.

Set `SAM_NO_UPDATE=1` to stop looking for updates. To go back to the version `npx` first installed, also delete
`~/.sam/app`.

An older Sam, whose `sam_status` shows no version, can't do this yet. Run the `install.sh` command above once more, then
start a new session. On Windows, delete npm's copies instead, in PowerShell:
`Remove-Item -Recurse "$(npm config get cache)\_npx"` (npx fetches what it needs again).

## Feedback

When something in Sam goes wrong, your agent can offer to send a note about it, so the next version is better. It shows you the
whole note first and sends it only if you agree. The note holds what went wrong, the tool or skill it is about, Sam's version
and the system (`darwin`, `win32` or `linux`). There is no account, name or id in it, and Sam takes out paths, file names, links,
email addresses, keys and your login name before you see it. Like any website, the host sees the address a request comes from;
it is not saved with the note. `SAM_NO_FEEDBACK=1` removes the tool.

## Tools

| Tool | What it does |
| --- | --- |
| `read_skill` | Reads a skill as text, for agents that don't support skills over MCP |
| `sam_status` | Checks ffmpeg, whisper, model, Python, HyperFrames; prints install commands for this computer |
| `set_clips_folder`, `list_footage`, `probe_media` | Find and inspect footage |
| `new_project` | `source/`, `work/`, `exports/`, a `project.json` and the graphics kits; `template: "known-face-reel"` adds the Remotion reel, `"cinetic"` the Cinetic film kit, `"manim-film"` the Manim kit, `"sketch-slides"` the hand-drawn slide kit, `"miniature-film"` the Blender miniature kit |
| `transcribe` *(task)* | Word-timed transcript (whisper.cpp with DTW token times, word ends from loudness), pauses, and "unheard" stretches |
| `find_phrase` | Where a phrase is said |
| `show_storyboard`, `read_storyboard` | Shows the planned shots, as an editable storyboard in the chat where the app can draw one; reads back what the person kept, changed and approved, with the ranges for `cut_video` |
| `cut_video` *(task)* | Keeps ranges, snaps to whole words, tightens pauses, punch-in on alternate shots, grade, denoise, voice compression, -14 LUFS, lines up a separate phone or lav recording, steadies a pumping exposure, crops that find the face; writes an edit map on the export clock |
| `analyze_clip` *(task)* | Head box each second, shot changes, numbers said, pace, target effect count; feeds the overlay kit |
| `make_sfx` | Synthesizes a whoosh, pop, click, impact and riser, free to publish |
| `make_score` *(task)* | Composes an original soundtrack on a beat grid, with effects on the film's cues, for films with no voice |
| `view_frames`, `measure_loudness` | Look (single frames, or contact sheets of the whole video) and listen checks |
| `review_effects` | Three frames of every effect in a render, for a look-and-fix loop |
| `check_composition`, `render_composition` *(tasks)* | HyperFrames lint, layout and render |
| `capture_page` *(task)* | Screenshots of a web page with marked lines, for "on screen" references |
| `render_still` | HTML to PNG (thumbnails) |
| `remove_background` *(task)* | Cut the speaker out of a clip |
| `add_music` *(task)* | A music bed under a finished video at a measured level below the voice; picture copied, voice level kept |
| `send_feedback` | An anonymous note to the makers of Sam, shown to you first and sent only if you agree |
| `export_for` *(task)* | Platform presets (YouTube, Shorts, Reels, TikTok, LinkedIn, X) or a small copy for chat and email, with an optional size limit |

## How an edit runs

1. `transcribe` the take, then pick ranges in the transcript (`talking-cut` skill).
2. `cut_video` renders `work/base.mp4` and `work/base.edit.json`.
3. A short Python build script using `overlay_kit.py` (from `explainer-graphics`) keys every graphic, b-roll,
   caption and sound to phrases in the edit map and writes a HyperFrames project.
4. `check_composition`, `render_composition` to `exports/v1.mp4`.

Because everything is keyed to phrases, re-cutting and re-running the build script re-times all of it.

## Reels about a known face

The `known-face-reel` skill makes a narrated 73-second documentary reel from nothing but a name. It ships a Remotion
project (33 scenes, captions, a sound kit, an editorial check) in `skills/known-face-reel/templates/reel`. The voice,
music and raw effect layers are made with the person's own ElevenLabs account, or recorded, and kept on their computer.
It needs Node 22.18+; Remotion is free for individuals and companies of up to three people.

## Cinetic launch films

The `cinetic` skill draws launch films and feature reveals at 1080p60 in Python with
[Cinetic Studio v3](https://github.com/Leonxlnx/cinetic) by Leonxlnx, bundled in
`skills/cinetic/templates/cinetic` with a small starter film. It needs Python 3.13 and about 220 MB of packages, set up
per project.

## The storyboard

`show_storyboard` saves the plan (`work/storyboard.json`) and points at a view, `views/storyboard.html`. The view saves every
edit to that file through three tools only it can call (`storyboard_save`, `storyboard_frames`, `storyboard_clip`), and
"Use this storyboard" sends a message to the chat. Claude then calls `read_storyboard`. Pictures and previews are made on
the computer and go straight to the view, so they never fill up the conversation.

Comments can be pinned to a spot or area of the picture, a moment, or some of the words. They are kept on the clip's clock, so
trimming a shot does not move them. `read_storyboard` gives Claude each comment with the frame it points at, the spot marked.

The view is drawn by apps that support MCP Apps, such as the Code tab of the Claude desktop app (19.9903 or later for the
buttons inside it). In a terminal the same tool answers with the plan as text. In an app that draws views but does not pass their
calls on, the storyboard has no pictures, and the approved plan travels in the message.

## Shorts in a look

The `short-form` skill turns a clip into a vertical short: seven caption looks (`bold`, `pop`, `stack`, `native`, `karaoke`,
`serif`, `neon`) and parts such as a hook card, stacked speakers, steps, a chalkboard and a waveform. They live in
`skills/short-form/templates/short_kit.py`, on top of the overlay kit, and are placed clear of the face and of what the
apps draw over the picture.

## Manim explainers

The `manim-film` skill explains an idea (maths, machine learning, an algorithm) as one continuous 3D shot drawn with
[Manim](https://www.manim.community). It ships a small camera and text engine, a parallel renderer, a 4-second starter and
a finished 10-second film about JEPA in `skills/manim-film/templates/manim`. It needs Python 3.12, not LaTeX.

## Sketch slides

The `sketch-slides` skill makes Excalidraw-style slides that a pencil draws stroke by stroke, rendered with HyperFrames.
The kit is in `skills/sketch-slides/templates/sketch`; you write the pages in `slides.js`. It follows
Excalidraw's own numbers for lines, hatching, corners and arrowheads, and bundles its font, Excalifont.

## Comic-ink films

The `comic-ink` skill makes vertical films in a hand-inked comic look: illustrated inserts, retro window cards on grid paper,
torn stickers and a glitch to an end card. The kit in `skills/comic-ink/templates/comic-ink` is plain Python that writes a
HyperFrames project. It comes with a starter and three finished films. Its fonts load from Google Fonts.

## Miniature films

The `miniature-film` skill makes animated stories with [Blender](https://www.blender.org): faceted characters on a set of soil,
grass, rocks and trees, all made in code. The kit in `skills/miniature-film/templates/miniature` has a posable character, the
plants and props, a parallel renderer with its own finish, and a check that measures how well people stand out from the
background. It comes with a 4-second starter and a finished 10-second film. It needs Blender 4.3 or newer and no Python packages.

## Develop

To run it from a checkout:

```bash
pnpm install && pnpm --filter @sam/skills-mcp build
```

```bash
claude mcp add sam -s user -- node "$PWD/packages/skills-mcp/dist/index.js"
```

`pnpm --filter @sam/skills-mcp pack:site` builds the public download: `sam-mcp.tgz` and `sam-mcp.json` in
`apps/site/public`. Commit both. Each build gets the next version number, and everyone who has Sam gets it. Everything in
`dist/`, `skills/` and `views/` becomes public with it, so never put generated sound layers, photos or voices in a template.

```bash
pnpm --filter @sam/skills-mcp test
```

runs the platform checks (how programs are found, started and installed on each system) and an end-to-end test over stdio: skills list and digests, tools, and tasks (`transcribe`, `cut_video`,
cancel, unknown id) on a generated clip. `.github/workflows/skills-mcp.yml` runs both on a Mac, Windows and Linux. `npx tsx scripts/call.ts <tool> '<json>'` calls one tool from a shell.

`test:storyboard` runs only the storyboard: its tools, and the view in headless Chrome. It leaves pictures in `test/out-storyboard`.

## Licence

MIT. Skills and code are original, except Cinetic Studio (MIT, © 2026 Leonxlnx) and the Geist font (SIL Open Font License),
whose licences are in `skills/cinetic/templates/cinetic`, and rough.js (MIT, © 2019 Preet Shihn) and the Excalifont font
(SIL Open Font License, © 2024 Excalidraw), whose licences are in `skills/sketch-slides/templates/sketch`. Stock footage and recorded sound effects are not included; `make_sfx` synthesizes a basic effect kit.
