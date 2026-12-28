# Sam

Sam is a **video editor you talk to**. Say what you want, and your own Claude Code or Codex makes the edit on your computer. It comes in two forms:

- **Sam for your agent:** an MCP server with editing tools and skills for Claude Code, Codex, Cursor and others. Runs on Mac, Windows and Linux.
- **Sam for Mac:** an app with a chat, a preview and a timeline.

Each works without the other. Website: [samedits.dev](https://samedits.dev)

<img alt="The Sam Mac app: the chat with the agent on the left, the video on the right" src="apps/site/public/images/editor.webp" />

## Add Sam to your agent

On a Mac with [Homebrew](https://brew.sh), or on Linux, this installs what is missing and connects Sam to Claude Code and Codex:

```bash
curl -fsSL https://samedits.dev/install.sh | bash
```

If you already have Node 22.19 or newer, you can add only the server. There is no login:

```bash
claude mcp add sam -s user -- npx -y https://samedits.dev/mcp
```

```bash
codex mcp add sam -- npx -y https://samedits.dev/mcp
```

Then ask your agent to call `sam_status`, which lists anything still missing. On Windows, start with the commands above and follow what `sam_status` says.

Things to ask for:

- "Cut the silences and mistakes out of this take, and add captions."
- "Turn this podcast clip into a vertical short."
- "Show me a storyboard first."
- "Make a 10-second animated explainer about how attention works."

Transcribing, cutting and rendering happen on your computer, and your footage is not uploaded by Sam. Every tool and skill, updates, and setup by hand are in [packages/skills-mcp/README.md](packages/skills-mcp/README.md).

## Get the Mac app

[Download SAM-arm64.dmg](https://github.com/Shubham-Rasal/sam-releases/releases/latest/download/SAM-arm64.dmg) for a Mac with Apple silicon and macOS 14 or newer. It is not signed with an Apple Developer ID, so macOS asks you to allow it the first time. The chat uses the Claude Code or Codex already on your computer, with your own account.

---

## What the Mac app does

### Say what to change

- Drop in footage, say what you want, and the agent makes the first cut
- Press **M** while watching to comment on that moment, or **Shift**-drag the bar to comment on a stretch. The comments go to the agent with their times
- Send more messages while the agent works: they wait in a queue
- In **Plan** mode the agent only looks and proposes a plan, which you can start. In **Edit** mode it makes the changes
- **Edit by hand** (experimental) opens the full timeline. Turn it on in **Settings > General**
- Light and dark mode: follow the Mac, or pick one in **Settings > General** or with the button under your videos

### Timeline

**Tracks**
- Multi-track video, audio, and text layers
- Track controls: hide/show, mute, lock, delete
- Drag-and-drop from ClipBin to timeline

**Clips**
- Video clips with trim, move, split at playhead
- Image clips with configurable duration
- Linked audio extraction/attachment
- Clip preview thumbnails

**Captions & Overlays**
- 18 caption presets, from Subtitles and Karaoke to Comic, CTA pill and Lower third
- Title cards and lower-thirds
- Block or word-timed text modes
- Custom fonts, positioning, and custom X/Y coordinates

**Text Animations**
- Entrance/exit animations (30fps): Fade, Slide up/down, Scale, Typewriter
- Configurable duration in frames

**Transitions**
- 14 types: crossfade, fade, dissolve, slide (4 dirs), wipe (4 dirs), zoom, rotate, flip
- Customizable duration

**Audio**
- Waveform visualization with disk cache
- Per-clip and per-track volume (0-1)
- Mute/unmute tracks
- Fade in/out
- Playback speed adjustment
- Source trimming (trimBefore/trimAfter)

**Effects**
- Color grading: brightness (-1 to 1), contrast (0-2), saturation (0-2)

**Export**
- Aspect ratios: 16:9, 9:16, 1:1
- Progress tracking

### What the agent can do

- Add, delete, split, trim, move and replace clips, or cut a stretch of time out of the whole timeline
- Add captions, overlays and text, with any font on your computer
- Set transitions, color, volume, speed and fades
- Look at a frame of the edit, remove silences and transcribe speech
- Search your files by words or by meaning, and look things up on the web

### Your files

- **On your computer:** speech is transcribed with Whisper, and files are searched with SQLite and local embeddings
- **With a Gemini key:** Gemini describes your footage (shot type, setting, mood, lighting, tags) so it can be found. This sends the footage to Google
- A file that changes on disk is updated in the edit

---

## Architecture

```mermaid
flowchart TB
  subgraph renderer [Renderer - React]
    VideoEditor[VideoEditor + Remotion Player]
    AgentChat[AgentChat]
  end
  subgraph main [Main - Electron]
    IPC[IPC handlers]
    Bridge[HTTP bridge :7824]
    Agent[Claude Code or Codex]
    DB[(SQLite)]
    FFmpeg[FFmpeg / analysis queue]
  end
  VideoEditor --> IPC
  AgentChat --> IPC
  Agent --> renderer
  Agent -->|MCP| Bridge
  Bridge --> VideoEditor
  Bridge --> IPC
  IPC --> DB
  IPC --> FFmpeg
```

---

## How the agent edits the video

Claude Code and Codex are made for code. Sam gives them editing tools instead.

- **Bridge:** Sam runs a local HTTP server (`127.0.0.1:7824`) with the editor's actions: read the timeline, trim, split, add captions, set volume and so on. The same server offers them as MCP tools at `/mcp`, which is what the agent uses.
- **Instructions:** every message also tells the agent what is on screen: the project, the playhead, the selection, the shape of the video and the files it can use.
- **Plan and Edit:** in Plan the agent only gets the tools that look, plus one to propose a plan you can start. In Edit it gets the rest.
- **Only this computer:** the server answers only requests from this computer, and refuses ones sent by web pages.
- **Undo:** each change goes through the open editor, so you see it at once and can undo it.

```
You type in the chat
       ↓
Sam starts Claude Code or Codex with your message
       ↓
The agent calls a tool, e.g. "add a caption"
       ↓
The bridge passes it to the open editor and returns the result
       ↓
The agent carries on; the chat and the timeline update as it works
```

The instructions are in `apps/electron/src/services/agent-instructions.ts`, and the tools in `apps/electron/src/mcp/tools.ts`.

---

## Control the open app from another agent

The Mac app is an MCP server too, separate from the one [above](#add-sam-to-your-agent). With a project open, any MCP client on the same computer can edit it. In Claude Code:

```bash
claude mcp add --transport http sam-editor http://127.0.0.1:7824/mcp
```

Claude Code finds it by itself inside this repository, through `.mcp.json`.

For a client that can only start a program, build the stdio version:

```bash
pnpm build:mcp
```

Then add it to the client's MCP settings, with the full path to your checkout:

```json
{
  "mcpServers": {
    "sam-editor": {
      "command": "node",
      "args": ["/path/to/sam/packages/mcp-server/dist/mcp-server.cjs"]
    }
  }
}
```

Example prompts:

```
Add the clip at /path/to/video.mp4 to track 1 at the 5-second mark.
Cut out everything from 0:12 to 0:15.
Search my files for "sunset beach".
```

### Tools

| Category | Tools |
|----------|-------|
| **Read** | `get_timeline`, `get_editor_context`, `get_clip_details`, `get_clips_in_range`, `get_audio_clips` |
| **Search** | `search_local_assets`, `search_transcript`, `search_web`, `fetch_url` |
| **Transcript** | `get_transcript`, `get_clip_transcript`, `transcribe_clip` |
| **Media info** | `get_media_info`, `find_silent_sections` |
| **Clips** | `add_clip`, `add_audio_clip`, `delete_clip`, `trim_clip`, `move_clip`, `split_at_time`, `remove_range`, `replace_clip`, `update_clip`, `update_audio_clip` |
| **Text** | `add_text_clip`, `update_text_clip`, `delete_text_clip`, `add_caption`, `add_overlay`, `list_fonts`, `add_font` |
| **Audio** | `set_volume`, `set_track_muted`, `set_clip_speed`, `set_audio_fade`, `trim_audio_clip`, `remove_silence` |
| **Effects** | `apply_color_grade`, `set_transition`, `set_aspect_ratio` |
| **Tracks** | `add_track`, `delete_track`, `update_track`, `reorder_track` |
| **Perception** | `preview_frame`, `extract_frame`, `extract_video_clip` |
| **Playback** | `seek_to`, `set_in_point`, `set_out_point` |
| **Utility** | `undo`, `batch_edit` |

---

## Run it from source

You need Node 22.19 or newer and pnpm (`corepack enable`). FFmpeg comes with the packages.

```bash
pnpm install
```

```bash
pnpm start
```

API keys are optional. Add them in **Settings > API keys**, or in `apps/electron/.env` (see `.env.example`):

| Key | Used for |
|-----|----------|
| Gemini | Describing your footage |
| Tavily | Web search |
| Anthropic | Claude Code when you are signed out of it |

## Scripts

Run these from the **repo root** (delegates to Turborepo):

| Command | Description |
|---------|-------------|
| `pnpm start` | Run the Electron app in development |
| `pnpm make` | Build the app and pack it for this system (a `.zip` on a Mac) |
| `pnpm --filter @sam/electron dmg` | Build `SAM-arm64.dmg`, the Mac download |
| `pnpm package` | Package without creating a distributable |
| `pnpm build:mcp` | Build the standalone MCP server bundle |
| `pnpm build:skills-mcp` | Build the local video-editing MCP server and skills |
| `pnpm test` | Run all Vitest tests across workspace |
| `pnpm lint` | ESLint across workspace |

Packaging, encoding and rendering keep the whole computer busy. [AGENTS.md](AGENTS.md) says how to run them one at a time.

## What is where

| Folder | What it holds |
|--------|---------------|
| `apps/electron` | The Mac app: Electron, React and Remotion |
| `apps/site` | [samedits.dev](https://samedits.dev), and the download that `npx` runs ([README](apps/site/README.md)) |
| `packages/skills-mcp` | Sam for your agent: the tools and skills ([README](packages/skills-mcp/README.md)) |
| `packages/mcp-server` | The stdio MCP server for the open Mac app |
| `evals` | Real agent runs that check the tools and skills ([README](evals/README.md)) |
| `benchmarks/render` | Render times next to HyperFrames and Remotion ([README](benchmarks/render/README.md)) |
| `docs` | [Measuring the app's performance](docs/PERFORMANCE.md) |

## License

Sam is available under the [MIT License](LICENSE). Third-party assets and separately licensed components retain their own terms.
