# SAM

SAM is an **AI-assisted video editor and asset workspace** built with Electron, React, and Remotion. It combines a timeline-based editor with an OpenCode-driven agent, local SQLite storage, and FFmpeg-backed analysis.

<img width="1510" height="948" alt="image" src="https://github.com/user-attachments/assets/43644e8f-aaa4-46aa-93b5-f7e5a031d688" />

---

## Features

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

## Requirements

- **Node.js** (LTS recommended)
- **pnpm** for installs (`corepack enable` or `npm install -g pnpm`)
- **yt-dlp** for YouTube download/search (`brew install yt-dlp`)
- **FFmpeg** (bundled via ffmpeg-static)

## Quick Start

```bash
pnpm install
cp .env.example .env
pnpm start
```

See `.env.example` for optional API keys (Tavily, ElevenLabs, Anthropic, OpenAI). **Do not commit `.env`**—it is gitignored.

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm start` | Run the Electron app in development |
| `pnpm package` | Package the app |
| `pnpm make` | Create distributables (platform-specific) |
| `pnpm lint` | ESLint |
| `pnpm test` | Vitest |

## Marketing Site

A Next.js marketing site lives under `site/`. See `site/README.md` for how to run and build it.

## License

MIT — see the repository metadata for the full license text.
