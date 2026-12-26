# SAM

SAM is an **AI-assisted video editor and asset workspace** built with Electron, React, and Remotion. It combines a timeline-based editor with an OpenCode-driven agent, local SQLite storage, and FFmpeg-backed analysis.

<img width="1510" height="948" alt="image" src="https://github.com/user-attachments/assets/43644e8f-aaa4-46aa-93b5-f7e5a031d688" />

---

## Features

### Say what to change

- Drop in footage, say what you want, and the agent makes the first cut
- Press **M** while watching to comment on that moment, or **Shift**-drag the bar to comment on a stretch. The comments go to the agent with their times
- **Edit by hand** opens the full timeline when you want it
- Light and dark mode: follow the Mac, or pick one in **Settings > General** or with the button under your videos

### Timeline Editor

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
- 11 caption presets: Default, Subtitles, Bubble, Minimal, Outline, Karaoke, Neon, Marker, Gradient, Glass, Sticker, Comic
- Title cards and lower-thirds
- Block or word-timed text modes
- Custom fonts, positioning, and custom X/Y coordinates

**Text Animations**
- Entrance/exit animations (30fps): Fade, Slide up/down, Scale, Typewriter
- Configurable duration in frames

**Transitions**
- 16 types: none, crossfade, fade, dissolve, slide (4 dirs), wipe (4 dirs), zoom, rotate, flip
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
- Aspect ratio presets: 16:9, 9:16, 1:1, Custom
- Platform presets: YouTube, Instagram, Twitter/X
- Hardware acceleration (VideoToolbox on macOS)
- Progress tracking

### AI Agent (OpenCode Integration)

SAM embeds an OpenCode agent as a chat assistant in the sidebar. The agent can:

**Story Planning (Explore Mode)**
- Analyze scripts and break into visual segments by topic shifts
- Assign visual types: stock footage, infographic, motion graphic, existing clip
- Generate search queries for footage sourcing
- Attach clips from workspace, Pexels, or YouTube

**Timeline Editing (Edit Mode)**
- Add, delete, split, trim, move clips
- Add captions, overlays, and text clips
- Set transitions and color grades
- Control audio: volume, mute, speed, fades
- Navigate playhead and set in/out points

**Media Intelligence**
- Search local assets with semantic vector search
- Search Pexels stock footage
- Search and download YouTube clips with transcript timestamps
- Web search and URL fetching for research
- Whisper transcription (local, Metal GPU on Apple Silicon)
- Gemini-powered video understanding (shot type, mood, lighting, tags)

**Voiceover Generation**
- Text-to-speech with ElevenLabs (paid) or Gemini (free)
- Word-timed captions auto-generated and synced to timeline
- One call generates audio + places on timeline + creates captions

### Asset Management

**Database**
- SQLite with sqlite-vec for vector search
- Full-text search on tags, captions, transcripts
- Background indexing with scene detection
- Transcript storage with timed segments

**Perception Pipeline**
- Local Whisper transcription (tiny/base/small/medium/large models)
- Gemini video understanding: shot type, setting, mood, lighting, action tags
- VLM image analysis and text extraction
- Semantic embeddings with Transformers.js (Xenova/all-MiniLM-L6-v2)

### Studio Mode (AI Content Generation)

- Scene list with descriptions and camera motion
- Image generation via Nano Banana (Gemini)
- Per-scene voiceover with status tracking
- Platform targeting and visual style specification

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
    Agent[OpenCode agent + SSE]
    DB[(SQLite)]
    FFmpeg[FFmpeg / analysis queue]
  end
  VideoEditor --> IPC
  AgentChat --> IPC
  Agent --> renderer
  Bridge --> VideoEditor
  Bridge --> IPC
  IPC --> DB
  IPC --> FFmpeg
```

---

## How SAM "Hacks" OpenCode as a Video Editor Assistant

SAM repurposes [OpenCode](https://opencode.ai) — an AI coding agent — as a video editor assistant through a clever HTTP bridge architecture.

### The Problem

OpenCode is designed for software engineering tasks with tools like file reading, writing, and running shell commands. Video editing requires entirely different capabilities: timeline manipulation, clip trimming, audio mixing, etc.

### The Solution

SAM runs a local HTTP bridge server (`localhost:7824`) that exposes video editor operations as REST endpoints:

```
POST /api/add-clip         → Add video clip to timeline
POST /api/trim-clip        → Trim source in/out points
POST /api/add-caption      → Add caption at timestamp
POST /api/generate-voiceover → TTS + place on timeline
GET  /api/timeline         → Get current timeline state
...50+ more endpoints
```

The bridge validates requests, executes operations via Electron IPC, and returns JSON responses.

### Instruction Engineering

SAM ships a custom `instructions.md` file that tells OpenCode:
1. **Role definition**: "You are SAM's built-in video editor assistant"
2. **Mode routing**: Explore (story planning) vs Edit (timeline editing) vs Studio (AI generation)
3. **Tool documentation**: Every available tool with parameters and examples
4. **Workflow patterns**: When to use which tool, approval requirements, etc.

### Agent Execution Flow

```
User types in chat
       ↓
Electron renderer → IPC → OpenCode agent (background process)
       ↓
OpenCode decides to call tool (e.g., "add a caption")
       ↓
Tool makes HTTP request to localhost:7824/api/add-caption
       ↓
Bridge validates, executes via IPC, returns JSON
       ↓
OpenCode sees result, continues conversation
       ↓
Renderer receives IPC update, UI refreshes
```

### Key Implementation Details

1. **OpenCode SDK**: SAM spawns `opencode serve` with a custom `opencode.json` config pointing to the project directory
2. **SSE Streaming**: Agent responses stream via Server-Sent Events for real-time UI updates
3. **Session Management**: OpenCode sessions are filtered to the workspace folder for project isolation
4. **Permission Flow**: Mutations require user approval — the bridge surfaces permission prompts through the renderer
5. **Stateless Bridge**: The HTTP bridge reads state from Electron IPC, keeping the timeline as the single source of truth

### Tool Categories

| Category | Examples |
|----------|----------|
| Timeline | `add-clip`, `trim-clip`, `move-clip`, `split-at-time` |
| Audio | `set-volume`, `set-audio-fade`, `trim-audio-clip` |
| Captions | `add-caption`, `add-overlay`, `add-text-clip` |
| Effects | `apply-color-grade`, `set-transition` |
| Perception | `transcribe`, `search-transcript`, `extract-frame` |
| TTS | `generate-voiceover`, `generate-tts` |
| Search | `search-local-assets`, `search-pexels`, `search-youtube` |
| Download | `download-video` (Pexels/YouTube) |
| Story | `story-set-script`, `story-set-segments` |

---

## Using SAM as an MCP Server

SAM exposes its video editor capabilities as an **MCP (Model Context Protocol) server**, letting you control the editor directly from Claude Code, Cursor, VS Code, or any MCP-compatible AI client — without using the built-in chat sidebar.

### Prerequisites

1. Start SAM (`pnpm start`) — the bridge server must be running on `http://127.0.0.1:7824`
2. Build the MCP server bundle if it doesn't exist yet:
   ```bash
   pnpm build
   ```
   This produces `packages/mcp-server/dist/mcp-server.cjs`.

### Claude Code

Add to your project's `.mcp.json` (or `~/.claude/mcp.json` for global use):

```json
{
  "mcpServers": {
    "sam-editor": {
      "type": "stdio",
      "command": "node",
      "args": ["./packages/mcp-server/dist/mcp-server.cjs"],
      "env": {
        "SAM_BRIDGE_URL": "http://127.0.0.1:7824"
      }
    }
  }
}
```

Then in Claude Code, the `sam-editor` MCP tools are available in your conversation. Example prompts:

```
Add the clip at /path/to/video.mp4 to track 1 at the 5-second mark.
Transcribe the clip with id abc123.
Search my local assets for "sunset beach".
Apply a color grade to clip xyz: brightness +0.1, saturation 1.2.
```

### Cursor

Add to `.cursor/mcp.json` in your project root:

```json
{
  "mcpServers": {
    "sam-editor": {
      "command": "node",
      "args": ["./packages/mcp-server/dist/mcp-server.cjs"],
      "env": {
        "SAM_BRIDGE_URL": "http://127.0.0.1:7824"
      }
    }
  }
}
```

Restart Cursor, then open Cursor Chat (Agent mode). The `sam-editor` tools will appear in the tool picker.

### VS Code (GitHub Copilot / Continue)

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "sam-editor": {
      "type": "stdio",
      "command": "node",
      "args": ["${workspaceFolder}/packages/mcp-server/dist/mcp-server.cjs"],
      "env": {
        "SAM_BRIDGE_URL": "http://127.0.0.1:7824"
      }
    }
  }
}
```

### Available MCP Tools

| Category | Tools |
|----------|-------|
| **Read** | `get_timeline`, `get_editor_context`, `get_clip_details`, `get_clips_in_range`, `get_audio_clips` |
| **Search** | `search_local_assets`, `search_transcript`, `search_web`, `fetch_url` |
| **Transcript** | `get_transcript`, `get_clip_transcript`, `transcribe_clip` |
| **Media info** | `get_media_info`, `find_silent_sections` |
| **Clips** | `add_clip`, `add_audio_clip`, `delete_clip`, `trim_clip`, `move_clip`, `split_at_time`, `replace_clip`, `update_clip`, `update_audio_clip` |
| **Text** | `add_text_clip`, `update_text_clip`, `delete_text_clip`, `add_caption`, `add_overlay` |
| **Audio** | `set_volume`, `set_track_muted`, `set_clip_speed`, `set_audio_fade`, `trim_audio_clip`, `remove_silence` |
| **Effects** | `apply_color_grade`, `set_transition`, `set_aspect_ratio` |
| **Tracks** | `add_track`, `delete_track`, `update_track`, `reorder_track` |
| **Perception** | `extract_frame`, `extract_video_clip` |
| **Playback** | `seek_to`, `set_in_point`, `set_out_point` |
| **Utility** | `undo`, `batch_edit` |

### How It Works

The MCP server is a thin stdio wrapper around the HTTP bridge (`localhost:7824`). Each MCP tool call translates to a `POST /api/<tool>` request to the bridge, which executes the operation in the Electron main process via IPC and returns a JSON result. SAM must be running for any tool call to succeed.

---

## Requirements

- **Node.js** (LTS recommended)
- **pnpm** for installs (`corepack enable` or `npm install -g pnpm`)
- **yt-dlp** for YouTube download/search (`brew install yt-dlp`)
- **FFmpeg** (bundled via ffmpeg-static)

## Quick Start

```bash
pnpm install      # installs all workspace packages
pnpm start        # launches the Electron editor
```

API keys (Gemini, Anthropic, ElevenLabs, Pexels, etc.) can be entered in **Settings → API Keys** on first launch, or supplied via a `.env` file in the project root.

## Scripts

Run these from the **repo root** (delegates to Turborepo):

| Command | Description |
|---------|-------------|
| `pnpm start` | Run the Electron app in development |
| `pnpm make` | Build a macOS `.dmg` / platform distributable |
| `pnpm package` | Package without creating a distributable |
| `pnpm build:mcp` | Build the standalone MCP server bundle |
| `pnpm test` | Run all Vitest tests across workspace |
| `pnpm lint` | ESLint across workspace |

Or run scoped from `apps/electron/`:

```bash
cd apps/electron
pnpm start
pnpm make
```

## Monorepo Structure

```
apps/
  electron/   — the Electron + React + Remotion video editor
  site/        — Next.js marketing site
packages/
  mcp-server/  — standalone MCP server (publishes as dist/mcp-server.cjs)
```

## Marketing Site

The Next.js marketing site lives under `apps/site/`. See `apps/site/README.md` for how to run and build it.

## License

Sam is available under the [MIT License](LICENSE). Third-party assets and separately licensed components retain their own terms.
