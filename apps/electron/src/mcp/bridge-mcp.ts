/**
 * MCP server embedded in the SAM bridge (HTTP transport).
 *
 * Handles POST/GET/DELETE requests at /mcp.
 * The bridge calls handleMcpRequest() for any request whose pathname starts with /mcp.
 *
 * All tool logic proxies back to the bridge's own HTTP endpoints via internal fetch
 * so there is one source of truth for route handling.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { compactTimeline } from './compact-timeline';
import { BRIDGE_PORT } from '../services/bridge-port';

const PORT = BRIDGE_PORT;
const BASE = `http://127.0.0.1:${PORT}`;

// ---------------------------------------------------------------------------
// Internal bridge fetch (no external network — same process, same port)
// ---------------------------------------------------------------------------

async function bridgeFetch(path: string, init?: RequestInit): Promise<string> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${text}`);
  return text;
}

// ---------------------------------------------------------------------------
// Tool definitions — identical to sam-mcp-server.ts
// ---------------------------------------------------------------------------

/** Offered in Plan mode only. The chat shows its input as a card with a button that starts the work. */
export const PLAN_TOOL = 'propose_plan';

const TOOLS: Tool[] = [
  {
    name: PLAN_TOOL,
    description:
      'Show the person a finished plan for the edit, with a button that starts it. Use it once, when you know what should be done. Do not use it to answer a question.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'What the plan achieves, in a few words' },
        steps: {
          type: 'array',
          minItems: 1,
          items: { type: 'string' },
          description: 'What will change in the video, one short plain sentence per step, with times as m:ss where they help. No ids or tool names.',
        },
      },
      required: ['title', 'steps'],
      additionalProperties: false,
    },
  },
  // ─── Timeline queries ────────────────────────────────────────────────────
  {
    name: 'get_timeline',
    description:
      'Get full timeline state: tracks (video/audio/text), clips (each has trackId, timelineStart, start, end, file), audioClips, textClips. `files` gives the full path behind each file name; tools that take a path need that full path. Volume 1, speed 1 and empty lists are left out. Call this before any mutation to pick correct trackIds.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_editor_context',
    description:
      'Get playhead time, selection (selectedClipId, selectedTrackId), timeline summary (counts, duration), validation issues, and selected clip details.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_clip_details',
    description: 'Get one clip by id (video or audio). Response includes kind and the clip object.',
    inputSchema: {
      type: 'object',
      properties: { clipId: { type: 'string', description: 'Clip id from timeline state' } },
      required: ['clipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_clips_in_range',
    description: 'List all video clips whose timeline span overlaps [start, end) seconds.',
    inputSchema: {
      type: 'object',
      properties: {
        start: { type: 'number', description: 'Range start (seconds)' },
        end: { type: 'number', description: 'Range end (seconds), exclusive' },
      },
      required: ['start', 'end'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_audio_clips',
    description: 'Return all audio clips on the timeline (paths, timing, volume, fades, linked video).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },

  // ─── Search / Perception ─────────────────────────────────────────────────
  {
    name: 'search_local_assets',
    description: 'Search the workspace for video/audio files by keyword. Returns matching asset paths.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Search keywords' } },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_transcript',
    description: 'Get stored transcript segments for a video file path. Returns timed segments with text.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Absolute path to the video file' } },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_clip_transcript',
    description: 'Get transcript segments for the file referenced by a timeline clip id.',
    inputSchema: {
      type: 'object',
      properties: { clipId: { type: 'string', description: 'Video or audio clip id' } },
      required: ['clipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_transcript',
    description: 'Search indexed assets by phrase; returns matching transcript segments for relevant videos.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Phrase to search for' } },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_media_info',
    description: 'Run ffprobe on a media file; returns JSON with format and stream metadata.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Absolute path to video or audio file' } },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_silent_sections',
    description: 'Detect silent regions in a media file using ffmpeg silencedetect (read-only). Use remove_silence to detect AND apply cuts.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the video or audio file' },
        clipId: { type: 'string', description: 'Timeline clip id (alternative to path)' },
        minSilenceDuration: { type: 'number', description: 'Minimum silence length in seconds (default 0.5)' },
        noiseThresholdDb: { type: 'number', description: 'dB threshold for silence (default -50)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'fetch_url',
    description: 'Fetch and extract text from a URL (articles, web pages).',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'URL to fetch' } },
      required: ['url'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_web',
    description: 'Search the web for research. Requires TAVILY_API_KEY env var.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Search query' } },
      required: ['query'],
      additionalProperties: false,
    },
  },

  // ─── Clip mutations ──────────────────────────────────────────────────────
  {
    name: 'add_clip',
    description: 'Add a video or image clip to a video track. Call get_timeline first to pick a trackId where type === "video". timelineStart omitted = append.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the video or image file' },
        start: { type: 'number', description: 'Trim: start time in source file (seconds)' },
        end: { type: 'number', description: 'Trim: end time in source file (seconds)' },
        trackId: { type: 'string', description: 'Video track id (type "video")' },
        timelineStart: { type: 'number', description: 'Position on the timeline (seconds)' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_audio_clip',
    description: 'Add an audio clip to an audio track. start/end are absolute timeline seconds.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the audio file' },
        trackId: { type: 'string', description: 'Audio track id (type "audio")' },
        start: { type: 'number', description: 'Timeline start time (seconds)' },
        end: { type: 'number', description: 'Timeline end time (seconds)' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_clip',
    description: 'Delete a video clip from the timeline by id.',
    inputSchema: {
      type: 'object',
      properties: { clipId: { type: 'string', description: 'Clip ID' } },
      required: ['clipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'trim_clip',
    description: "Trim a video clip's source in/out points (seconds in the source file).",
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Clip ID' },
        start: { type: 'number', description: 'Source trim start (seconds)' },
        end: { type: 'number', description: 'Source trim end (seconds)' },
      },
      required: ['clipId', 'start', 'end'],
      additionalProperties: false,
    },
  },
  {
    name: 'move_clip',
    description: 'Move a clip along the timeline (when it plays). Does NOT change canvas position.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Clip ID' },
        timelineStart: { type: 'number', description: 'New timeline start (seconds)' },
        trackId: { type: 'string', description: 'Optional: move to a different video track' },
      },
      required: ['clipId', 'timelineStart'],
      additionalProperties: false,
    },
  },
  {
    name: 'split_at_time',
    description: 'Split the clip at the given timeline time (seconds).',
    inputSchema: {
      type: 'object',
      properties: { time: { type: 'number', description: 'Timeline time in seconds to split at' } },
      required: ['time'],
      additionalProperties: false,
    },
  },
  {
    name: 'replace_clip',
    description: "Replace a clip's video file with another path (same clip id, preserves timing).",
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Clip ID' },
        videoPath: { type: 'string', description: 'Absolute path to replacement video or image' },
        start: { type: 'number', description: 'Optional source trim start' },
        end: { type: 'number', description: 'Optional source trim end' },
      },
      required: ['clipId', 'videoPath'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_clip',
    description: 'Partial update to a video or image clip. Fields: timelineStart, trackId, start, end, speed, previewX, previewY, previewScale, crop, colorGrade, outTransition.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Video or image clip id' },
        updates: { type: 'object', description: 'Partial Clip fields to update', additionalProperties: true },
      },
      required: ['clipId', 'updates'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_audio_clip',
    description: 'Partial update to an audio clip. Fields: start, end, volume, fadeInDuration, fadeOutDuration, trimBefore, trimAfter, linkedClipId, trackId.',
    inputSchema: {
      type: 'object',
      properties: {
        audioClipId: { type: 'string', description: 'Audio clip id' },
        updates: { type: 'object', description: 'Partial AudioClip fields', additionalProperties: true },
      },
      required: ['audioClipId', 'updates'],
      additionalProperties: false,
    },
  },

  // ─── Text / Caption ──────────────────────────────────────────────────────
  {
    name: 'add_text_clip',
    description: 'Add a text clip to a text track. mode "block" = full text for duration; "word_timed" = karaoke style. Use captionStyle for presets, textColor/highlightColor for custom colors.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text content' },
        start: { type: 'number', description: 'Start time in timeline seconds' },
        end: { type: 'number', description: 'End time in timeline seconds' },
        mode: { type: 'string', enum: ['block', 'word_timed'] },
        trackId: { type: 'string', description: 'Text track id (type "text")' },
        words: {
          type: 'array',
          items: {
            type: 'object',
            properties: { text: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' } },
            required: ['text', 'start', 'end'],
          },
        },
        position: { type: 'string', enum: ['top', 'center', 'bottom'] },
        align: { type: 'string', enum: ['left', 'center', 'right'] },
        fontSize: { type: 'number', description: 'Font size in pixels (default 48)' },
        captionStyle: {
          type: 'string',
          enum: ['default', 'subtitles', 'bubble', 'minimal', 'outline', 'karaoke', 'neon', 'marker', 'gradient', 'glass', 'sticker', 'comic', 'cinematic', 'brand-bold', 'gold-pop', 'cta-pill', 'vintage', 'lower-third'],
          description: 'Visual style preset for the text clip',
        },
        textColor: { type: 'string', description: 'Hex or CSS color override for text (e.g. "#ff0000"). Overrides preset color.' },
        highlightColor: { type: 'string', description: 'Hex or CSS color override for background/highlight. Overrides preset background.' },
        fontFamilyId: { type: 'string', description: 'Built-in font stack id or project font id' },
        previewX: { type: 'number', description: 'Horizontal center position 0–100 (%). Default center.' },
        previewY: { type: 'number', description: 'Vertical center position 0–100 (%). Default center.' },
        previewScale: { type: 'number', description: 'Uniform scale multiplier (1 = default size)' },
        animation: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['fade', 'slide-up', 'slide-down', 'scale', 'typewriter'] },
            durationFrames: { type: 'number' },
            exitDurationFrames: { type: 'number' },
          },
          required: ['type', 'durationFrames'],
        },
      },
      required: ['text', 'start', 'end'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_text_clip',
    description: 'Update a text clip. Supported update fields: text, start, end, mode, position, align, fontSize, captionStyle, textColor, highlightColor, fontFamilyId, previewX, previewY, previewScale, animation, words.',
    inputSchema: {
      type: 'object',
      properties: {
        textClipId: { type: 'string', description: 'ID of the text clip' },
        updates: { type: 'object', additionalProperties: true, description: 'Partial TextClip fields. Style fields: captionStyle, textColor, highlightColor, fontFamilyId, fontSize, align, position, previewX, previewY, previewScale, animation.' },
      },
      required: ['textClipId', 'updates'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_text_clip',
    description: 'Delete a text clip from the timeline.',
    inputSchema: {
      type: 'object',
      properties: { textClipId: { type: 'string', description: 'ID of the text clip' } },
      required: ['textClipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_caption',
    description: 'Add a caption (subtitle-style text) at a timeline range. Supports style presets and custom colors.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        start: { type: 'number', description: 'Start time in timeline seconds' },
        end: { type: 'number', description: 'End time in timeline seconds' },
        position: { type: 'string', enum: ['top', 'center', 'bottom'] },
        align: { type: 'string', enum: ['left', 'center', 'right'] },
        fontSize: { type: 'number', description: 'Font size in pixels' },
        captionStyle: {
          type: 'string',
          enum: ['default', 'subtitles', 'bubble', 'minimal', 'outline', 'karaoke', 'neon', 'marker', 'gradient', 'glass', 'sticker', 'comic', 'cinematic', 'brand-bold', 'gold-pop', 'cta-pill', 'vintage', 'lower-third'],
          description: 'Visual style preset',
        },
        textColor: { type: 'string', description: 'Hex or CSS color override for text' },
        highlightColor: { type: 'string', description: 'Hex or CSS color override for background' },
        fontFamilyId: { type: 'string', description: 'Font family id' },
      },
      required: ['text', 'start', 'end'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_overlay',
    description: 'Add a title or lower-third overlay text. Supports style presets and custom colors.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['title', 'lower-third'] },
        text: { type: 'string' },
        start: { type: 'number' },
        end: { type: 'number' },
        align: { type: 'string', enum: ['left', 'center', 'right'] },
        fontSize: { type: 'number', description: 'Font size in pixels' },
        captionStyle: {
          type: 'string',
          enum: ['default', 'subtitles', 'bubble', 'minimal', 'outline', 'karaoke', 'neon', 'marker', 'gradient', 'glass', 'sticker', 'comic', 'cinematic', 'brand-bold', 'gold-pop', 'cta-pill', 'vintage', 'lower-third'],
          description: 'Visual style preset',
        },
        textColor: { type: 'string', description: 'Hex or CSS color override for text' },
        highlightColor: { type: 'string', description: 'Hex or CSS color override for background' },
        fontFamilyId: { type: 'string', description: 'Font family id' },
      },
      required: ['type', 'text', 'start', 'end'],
      additionalProperties: false,
    },
  },

  // ─── Audio mutations ─────────────────────────────────────────────────────
  {
    name: 'set_volume',
    description: 'Set volume for an audio track (0–1) or a single audio clip. Provide trackId OR audioClipId.',
    inputSchema: {
      type: 'object',
      properties: {
        volume: { type: 'number', description: 'Volume 0–1' },
        trackId: { type: 'string' },
        audioClipId: { type: 'string' },
      },
      required: ['volume'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_track_muted',
    description: 'Mute or unmute a track.',
    inputSchema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        muted: { type: 'boolean' },
      },
      required: ['trackId', 'muted'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_clip_speed',
    description: 'Set playback speed multiplier for a video clip (1 = normal, > 0).',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string' },
        speed: { type: 'number', description: 'Speed multiplier > 0' },
      },
      required: ['clipId', 'speed'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_audio_fade',
    description: 'Set fade-in and/or fade-out duration (seconds) on an audio clip.',
    inputSchema: {
      type: 'object',
      properties: {
        audioClipId: { type: 'string' },
        fadeInDuration: { type: 'number' },
        fadeOutDuration: { type: 'number' },
      },
      required: ['audioClipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'trim_audio_clip',
    description: 'Trim an audio clip in source time (trimBefore / trimAfter in seconds).',
    inputSchema: {
      type: 'object',
      properties: {
        audioClipId: { type: 'string' },
        trimBefore: { type: 'number' },
        trimAfter: { type: 'number' },
      },
      required: ['audioClipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'remove_silence',
    description: 'Detect and remove silent sections from a video clip in one step. Also handles linked audio clips.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Timeline video clip id' },
        noiseThresholdDb: { type: 'number', description: 'dB threshold (default -30)' },
        minSilenceDuration: { type: 'number', description: 'Min silence length in seconds (default 0.5)' },
        padding: { type: 'number', description: 'Seconds to keep around each cut edge (default 0.1)' },
      },
      required: ['clipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'transcribe_clip',
    description: 'Transcribe speech in a video or audio file using local Whisper. Returns timed segments and full text.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to video or audio file' },
        clipStart: { type: 'number' },
        clipEnd: { type: 'number' },
        modelName: { type: 'string' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'extract_frame',
    description: 'Extract a JPEG frame from a video at a given time. Saves to workspace downloads/frames.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        timeSeconds: { type: 'number' },
      },
      required: ['path', 'timeSeconds'],
      additionalProperties: false,
    },
  },
  {
    name: 'extract_video_clip',
    description: 'Cut a time range from a source video (ffmpeg stream-copy) and save under workspace downloads/clips.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        startSeconds: { type: 'number' },
        endSeconds: { type: 'number' },
        outputBasename: { type: 'string' },
      },
      required: ['path', 'startSeconds', 'endSeconds'],
      additionalProperties: false,
    },
  },

  // ─── Effects & Transitions ───────────────────────────────────────────────
  {
    name: 'apply_color_grade',
    description: 'Apply color grade to a video clip. brightness (-1..1), contrast (0..2), saturation (0..2).',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string' },
        colorGrade: {
          type: 'object',
          properties: {
            brightness: { type: 'number' },
            contrast: { type: 'number' },
            saturation: { type: 'number' },
          },
          additionalProperties: false,
        },
      },
      required: ['clipId', 'colorGrade'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_transition',
    description: 'Set the outgoing transition from a clip to the next. Types: none, crossfade, fade, dissolve, slide_left/right/up/down, wipe_left/right/up/down, zoom, rotate, flip. On a clip with nothing right after it, fade takes the picture to black over the last durationSeconds and the other types do nothing. The sound does not fade with it: fade the audio clip as well.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string' },
        transition: {
          type: 'object',
          properties: {
            type: { type: 'string' },
            durationSeconds: { type: 'number' },
          },
          required: ['type'],
          additionalProperties: false,
        },
      },
      required: ['clipId', 'transition'],
      additionalProperties: false,
    },
  },

  // ─── Track management ────────────────────────────────────────────────────
  {
    name: 'add_track',
    description: 'Create a new empty video, audio, or text track. Response includes the new trackId.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['video', 'audio', 'text'] },
        name: { type: 'string' },
      },
      required: ['type'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_track',
    description: 'Delete a track and all its clips. Cannot delete the last track of any type.',
    inputSchema: {
      type: 'object',
      properties: { trackId: { type: 'string' } },
      required: ['trackId'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_track',
    description: 'Partial update to a track: name, hidden, locked, muted, volume.',
    inputSchema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        updates: { type: 'object', additionalProperties: true },
      },
      required: ['trackId', 'updates'],
      additionalProperties: false,
    },
  },
  {
    name: 'reorder_track',
    description: 'Move a track up or down in the timeline. "up" moves it earlier in the list (higher stacking priority for video tracks); "down" moves it later. Call get_timeline first to get trackId values.',
    inputSchema: {
      type: 'object',
      properties: {
        trackId: { type: 'string' },
        direction: { type: 'string', enum: ['up', 'down'] },
      },
      required: ['trackId', 'direction'],
      additionalProperties: false,
    },
  },

  // ─── Navigation & Utility ────────────────────────────────────────────────
  {
    name: 'seek_to',
    description: 'Move the playhead to a specific time (seconds).',
    inputSchema: {
      type: 'object',
      properties: { time: { type: 'number' } },
      required: ['time'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_in_point',
    description: 'Set the in point at the given timeline time.',
    inputSchema: {
      type: 'object',
      properties: { time: { type: 'number' } },
      required: ['time'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_out_point',
    description: 'Set the out point at the given timeline time.',
    inputSchema: {
      type: 'object',
      properties: { time: { type: 'number' } },
      required: ['time'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_aspect_ratio',
    description:
      'Set the shape of the whole video: 16:9 (wide), 9:16 (vertical) or 1:1 (square). Clips keep their size and position, so check the framing afterwards.',
    inputSchema: {
      type: 'object',
      properties: { aspectRatio: { type: 'string', enum: ['16:9', '9:16', '1:1'] } },
      required: ['aspectRatio'],
      additionalProperties: false,
    },
  },
  {
    name: 'undo',
    description: 'Undo the last timeline change applied by the agent.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'batch_edit',
    description: 'Run multiple bridge edit operations sequentially in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Bridge path, e.g. /api/add-clip' },
              body: { type: 'string', description: 'JSON string body for POST' },
            },
            required: ['path'],
            additionalProperties: false,
          },
        },
      },
      required: ['operations'],
      additionalProperties: false,
    },
  },
];

/** Tools that only look, listen or move the playhead. Everything else changes the project. */
const LOOKING_TOOLS = new Set([
  PLAN_TOOL,
  'get_timeline',
  'get_editor_context',
  'get_clip_details',
  'get_clips_in_range',
  'get_audio_clips',
  'search_local_assets',
  'get_transcript',
  'get_clip_transcript',
  'search_transcript',
  'get_media_info',
  'find_silent_sections',
  'fetch_url',
  'search_web',
  'transcribe_clip',
  'extract_frame',
  'seek_to',
]);
export const CHANGING_TOOLS = new Set(TOOLS.map((t) => t.name).filter((name) => !LOOKING_TOOLS.has(name)));

// ---------------------------------------------------------------------------
// Tool execution router
// ---------------------------------------------------------------------------

async function executeTool(name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case PLAN_TOOL:                return 'The person sees the plan and can start it. End with one short sentence; do not repeat the plan.';
    case 'get_timeline':          return compactTimeline(await bridgeFetch('/api/timeline'));
    case 'get_editor_context':    return bridgeFetch('/api/editor-context');
    case 'get_clip_details':      return bridgeFetch(`/api/clip-details?clipId=${encodeURIComponent(args.clipId as string)}`);
    case 'get_clips_in_range':    return bridgeFetch(`/api/clips-in-range?start=${encodeURIComponent(String(args.start))}&end=${encodeURIComponent(String(args.end))}`);
    case 'get_audio_clips':       return bridgeFetch('/api/audio-clips');
    case 'get_transcript':        return bridgeFetch(`/api/transcript?path=${encodeURIComponent(args.path as string)}`);
    case 'get_clip_transcript':   return bridgeFetch(`/api/clip-transcript?clipId=${encodeURIComponent(args.clipId as string)}`);
    case 'search_transcript':     return bridgeFetch(`/api/search-transcript?query=${encodeURIComponent(args.query as string)}`);
    case 'get_media_info':        return bridgeFetch(`/api/media-info?path=${encodeURIComponent(args.path as string)}`);
    case 'search_local_assets':   return bridgeFetch(`/api/search-assets?query=${encodeURIComponent(args.query as string)}`);
    case 'fetch_url':             return bridgeFetch('/api/fetch-url', { method: 'POST', body: JSON.stringify(args) });
    case 'search_web':            return bridgeFetch('/api/search-web', { method: 'POST', body: JSON.stringify(args) });
    case 'find_silent_sections':  return bridgeFetch('/api/find-silent-sections', { method: 'POST', body: JSON.stringify(args) });
    case 'transcribe_clip':       return bridgeFetch('/api/transcribe', { method: 'POST', body: JSON.stringify(args) });
    case 'extract_frame':         return bridgeFetch('/api/extract-frame', { method: 'POST', body: JSON.stringify(args) });
    case 'extract_video_clip':    return bridgeFetch('/api/extract-video-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'add_clip':              return bridgeFetch('/api/add-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'add_audio_clip':        return bridgeFetch('/api/add-audio-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'delete_clip':           return bridgeFetch('/api/delete-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'trim_clip':             return bridgeFetch('/api/trim-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'move_clip':             return bridgeFetch('/api/move-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'split_at_time':         return bridgeFetch('/api/split-at-time', { method: 'POST', body: JSON.stringify(args) });
    case 'replace_clip':          return bridgeFetch('/api/replace-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'update_clip':           return bridgeFetch('/api/update-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'update_audio_clip':     return bridgeFetch('/api/update-audio-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'add_text_clip':         return bridgeFetch('/api/add-text-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'update_text_clip':      return bridgeFetch('/api/update-text-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'delete_text_clip':      return bridgeFetch('/api/delete-text-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'add_caption':           return bridgeFetch('/api/add-caption', { method: 'POST', body: JSON.stringify(args) });
    case 'add_overlay':           return bridgeFetch('/api/add-overlay', { method: 'POST', body: JSON.stringify(args) });
    case 'set_volume':            return bridgeFetch('/api/set-volume', { method: 'POST', body: JSON.stringify(args) });
    case 'set_track_muted':       return bridgeFetch('/api/set-track-muted', { method: 'POST', body: JSON.stringify(args) });
    case 'set_clip_speed':        return bridgeFetch('/api/set-clip-speed', { method: 'POST', body: JSON.stringify(args) });
    case 'set_audio_fade':        return bridgeFetch('/api/set-audio-fade', { method: 'POST', body: JSON.stringify(args) });
    case 'trim_audio_clip':       return bridgeFetch('/api/trim-audio-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'remove_silence':        return bridgeFetch('/api/remove-silence', { method: 'POST', body: JSON.stringify(args) });
    case 'apply_color_grade':     return bridgeFetch('/api/apply-color-grade', { method: 'POST', body: JSON.stringify(args) });
    case 'set_transition':        return bridgeFetch('/api/set-transition', { method: 'POST', body: JSON.stringify(args) });
    case 'add_track':             return bridgeFetch('/api/add-track', { method: 'POST', body: JSON.stringify(args) });
    case 'delete_track':          return bridgeFetch('/api/delete-track', { method: 'POST', body: JSON.stringify(args) });
    case 'update_track':          return bridgeFetch('/api/update-track', { method: 'POST', body: JSON.stringify(args) });
    case 'reorder_track':         return bridgeFetch('/api/reorder-track', { method: 'POST', body: JSON.stringify(args) });
    case 'seek_to':               return bridgeFetch('/api/seek-to', { method: 'POST', body: JSON.stringify(args) });
    case 'set_in_point':          return bridgeFetch('/api/set-in-point', { method: 'POST', body: JSON.stringify(args) });
    case 'set_out_point':         return bridgeFetch('/api/set-out-point', { method: 'POST', body: JSON.stringify(args) });
    case 'set_aspect_ratio':      return bridgeFetch('/api/set-aspect-ratio', { method: 'POST', body: JSON.stringify(args) });
    case 'undo':                  return bridgeFetch('/api/undo', { method: 'POST', body: '{}' });
    case 'batch_edit':            return bridgeFetch('/api/batch-edit', { method: 'POST', body: JSON.stringify(args) });
    default: throw new Error(`Unknown tool: ${name}`);
  }
}

// ---------------------------------------------------------------------------
// MCP Server factory — new instance per request (stateless HTTP mode)
//
// The MCP SDK's Server only supports one active transport at a time.
// For stateless HTTP we must create a fresh Server + Transport pair per
// incoming request; the overhead is negligible since handlers are cheap closures.
// ---------------------------------------------------------------------------

/** What an agent is offered. `mode` comes from the address it connects to, see `editorMcpUrl`. */
export function toolsForMode(mode: string | null): Tool[] {
  return TOOLS.filter((t) => (mode === 'explore' ? LOOKING_TOOLS.has(t.name) : t.name !== PLAN_TOOL));
}

function createMcpServer(mode: string | null): Server {
  const lookOnly = mode === 'explore';
  const server = new Server(
    { name: 'sam-editor', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: toolsForMode(mode).map((t) => ({
      ...t,
      // Claude Code looks most tools up when it needs them. These two it needs nearly every time.
      ...(t.name === PLAN_TOOL || t.name === 'get_timeline' ? { _meta: { 'anthropic/alwaysLoad': true } } : {}),
      annotations: { readOnlyHint: LOOKING_TOOLS.has(t.name) },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    try {
      if (lookOnly && CHANGING_TOOLS.has(name)) {
        throw new Error('SAM is in Plan mode, so nothing can be changed. The person can switch to Edit.');
      }
      const result = await executeTool(name, args as Record<string, unknown>);
      return { content: [{ type: 'text' as const, text: result }] };
    } catch (err) {
      return {
        content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
        isError: true,
      };
    }
  });

  return server;
}

/**
 * Handle an incoming HTTP request at /mcp.
 * Called from the bridge for any request whose pathname starts with /mcp.
 */
export async function handleMcpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  body: unknown
): Promise<void> {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const server = createMcpServer(new URL(req.url ?? '/', BASE).searchParams.get('mode'));
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
