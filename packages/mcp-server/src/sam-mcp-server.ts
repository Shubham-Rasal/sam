/**
 * SAM Video Editor — MCP Server
 *
 * Thin adapter that exposes the SAM editor bridge (http://127.0.0.1:7824) as a
 * standard Model Context Protocol server over stdio. Works with any MCP client:
 * Claude Code, Claude Desktop, OpenCode, Gemini CLI, Cursor, etc.
 *
 * Prerequisites: SAM editor must be open with a project loaded.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';

const BRIDGE = process.env.SAM_BRIDGE_URL ?? 'http://127.0.0.1:7824';

// ---------------------------------------------------------------------------
// Bridge fetch helper
// ---------------------------------------------------------------------------

async function bridgeFetch(path: string, init?: RequestInit): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${BRIDGE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new Error(
      `SAM editor is not reachable at ${BRIDGE}. Please open SAM and load a project first.`
    );
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${text}`);
  return text;
}

function bridgeResult(text: string) {
  return { content: [{ type: 'text' as const, text }] };
}

// ---------------------------------------------------------------------------
// Tool definitions (JSON Schema)
// ---------------------------------------------------------------------------

const TOOLS: Tool[] = [
  // ─── Timeline queries ───────────────────────────────────────────────────
  {
    name: 'get_timeline',
    description:
      'Get full timeline state: tracks (video/audio/text), clips (each has trackId, timelineStart, start, end, videoPath), audioClips, textClips. Call this before any mutation to pick correct trackIds.',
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
      properties: {
        clipId: { type: 'string', description: 'Clip id from timeline state' },
      },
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

  // ─── Search / Perception ────────────────────────────────────────────────
  {
    name: 'search_local_assets',
    description: 'Search the workspace for video/audio files by keyword. Returns matching asset paths.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search keywords' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_transcript',
    description:
      'Get stored transcript segments for a video file path (from library index). Returns timed segments with text.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the video file' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_clip_transcript',
    description: 'Get transcript segments for the file referenced by a timeline clip id.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Video or audio clip id' },
      },
      required: ['clipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_transcript',
    description: 'Search indexed assets by phrase; returns matching transcript segments for relevant videos.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Phrase to search for in transcripts / indexed text' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_media_info',
    description: 'Run ffprobe on a media file; returns JSON with format and stream metadata (duration, resolution, codecs).',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to video or audio file' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_silent_sections',
    description:
      'Detect silent regions in a media file using ffmpeg silencedetect (read-only inspection). Use remove_silence to detect AND apply cuts.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the video or audio file' },
        clipId: { type: 'string', description: 'Timeline clip id (alternative to path)' },
        minSilenceDuration: { type: 'number', description: 'Minimum silence length in seconds (default 0.5)' },
        noiseThresholdDb: { type: 'number', description: 'dB threshold below which audio is silence (default -50)' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'fetch_url',
    description: 'Fetch and extract text from a URL (articles, web pages).',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL to fetch' },
      },
      required: ['url'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_web',
    description: 'Search the web for research (b-roll ideas, facts). Requires TAVILY_API_KEY env var.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },

  // ─── Clip mutations ──────────────────────────────────────────────────────
  {
    name: 'add_clip',
    description:
      'Add a video or image clip to a video track. Call get_timeline first to pick a trackId where type === "video". timelineStart is where the clip begins on the timeline (seconds); omit to append after the last clip.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the video or image file' },
        start: { type: 'number', description: 'Trim: start time in source file (seconds)' },
        end: { type: 'number', description: 'Trim: end time in source file (seconds)' },
        trackId: { type: 'string', description: 'Video track id from spec.tracks (type "video")' },
        timelineStart: { type: 'number', description: 'Position on the timeline (seconds). Omit to append.' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_audio_clip',
    description:
      'Add an audio clip to an audio track. start/end are absolute timeline seconds. Call get_timeline first and pick a trackId where type === "audio".',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the audio file' },
        trackId: { type: 'string', description: 'Audio track id from spec.tracks (type "audio")' },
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
      properties: {
        clipId: { type: 'string', description: 'ID of the clip to delete' },
      },
      required: ['clipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'trim_clip',
    description: 'Trim a video clip\'s source in/out points (seconds in the source file).',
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
    description:
      'Move a clip along the timeline (when it plays). Does NOT change canvas position — use update_clip for previewX/Y/Scale.',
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
    description: 'Split the clip under the playhead at the given timeline time (seconds).',
    inputSchema: {
      type: 'object',
      properties: {
        time: { type: 'number', description: 'Timeline time in seconds to split at' },
      },
      required: ['time'],
      additionalProperties: false,
    },
  },
  {
    name: 'replace_clip',
    description: 'Replace a clip\'s video file with another path (same clip id, preserves timing).',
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
    description:
      'Partial update to a video or image clip. Settable fields: timelineStart, trackId, start, end, speed, mediaType, previewX, previewY, previewScale, crop, colorGrade, outTransition.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Video or image clip id' },
        updates: {
          type: 'object',
          description: 'Partial Clip fields to update',
          additionalProperties: true,
        },
      },
      required: ['clipId', 'updates'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_audio_clip',
    description:
      'Partial update to an audio clip. Settable: start, end, volume, fadeInDuration, fadeOutDuration, trimBefore, trimAfter, linkedClipId, trackId.',
    inputSchema: {
      type: 'object',
      properties: {
        audioClipId: { type: 'string', description: 'Audio clip id' },
        updates: {
          type: 'object',
          description: 'Partial AudioClip fields to update',
          additionalProperties: true,
        },
      },
      required: ['audioClipId', 'updates'],
      additionalProperties: false,
    },
  },

  // ─── Text / Caption mutations ────────────────────────────────────────────
  {
    name: 'add_text_clip',
    description:
      'Add a text clip to a text track. mode "block" shows full text for duration; "word_timed" shows one word at a time (provide words array). Call get_timeline first to get a text trackId.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text content' },
        start: { type: 'number', description: 'Start time in timeline seconds' },
        end: { type: 'number', description: 'End time in timeline seconds' },
        mode: { type: 'string', enum: ['block', 'word_timed'], description: 'Display mode' },
        trackId: { type: 'string', description: 'Text track id from spec.tracks (type "text")' },
        words: {
          type: 'array',
          description: 'For word_timed mode: [{text, start, end}] in timeline seconds',
          items: {
            type: 'object',
            properties: {
              text: { type: 'string' },
              start: { type: 'number' },
              end: { type: 'number' },
            },
            required: ['text', 'start', 'end'],
          },
        },
        position: { type: 'string', enum: ['top', 'center', 'bottom'], description: 'Vertical position' },
        align: { type: 'string', enum: ['left', 'center', 'right'], description: 'Horizontal alignment' },
        fontSize: { type: 'number', description: 'Font size in pixels' },
        animation: {
          type: 'object',
          description: 'Optional Remotion entrance/exit animation',
          properties: {
            type: { type: 'string', enum: ['fade', 'slide-up', 'slide-down', 'scale', 'typewriter'] },
            durationFrames: { type: 'number', description: 'Entrance length in frames (30fps)' },
            exitDurationFrames: { type: 'number', description: 'Exit length in frames (optional)' },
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
    description: 'Update a text clip: text, timing, position, style, captionStyle, animation.',
    inputSchema: {
      type: 'object',
      properties: {
        textClipId: { type: 'string', description: 'ID of the text clip to update' },
        updates: {
          type: 'object',
          description: 'Partial updates: text, start, end, mode, words, position, align, fontSize, x, y, captionStyle, animation',
          additionalProperties: true,
        },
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
      properties: {
        textClipId: { type: 'string', description: 'ID of the text clip to delete' },
      },
      required: ['textClipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_caption',
    description: 'Add a caption (subtitle-style text) at a timeline range.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Caption text' },
        start: { type: 'number', description: 'Start time in timeline seconds' },
        end: { type: 'number', description: 'End time in timeline seconds' },
      },
      required: ['text', 'start', 'end'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_overlay',
    description: 'Add a title or lower-third overlay text at a timeline range.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['title', 'lower-third'], description: 'Overlay type' },
        text: { type: 'string', description: 'Overlay text' },
        start: { type: 'number', description: 'Start time in timeline seconds' },
        end: { type: 'number', description: 'End time in timeline seconds' },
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
        trackId: { type: 'string', description: 'Audio track id (mutually exclusive with audioClipId)' },
        audioClipId: { type: 'string', description: 'Single audio clip id' },
      },
      required: ['volume'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_track_muted',
    description: 'Mute or unmute a track (independent of volume).',
    inputSchema: {
      type: 'object',
      properties: {
        trackId: { type: 'string', description: 'Track id' },
        muted: { type: 'boolean', description: 'True to mute' },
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
        clipId: { type: 'string', description: 'Video clip id' },
        speed: { type: 'number', description: 'Speed multiplier, must be > 0' },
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
        audioClipId: { type: 'string', description: 'Audio clip id' },
        fadeInDuration: { type: 'number', description: 'Fade-in duration from clip start (seconds)' },
        fadeOutDuration: { type: 'number', description: 'Fade-out duration before clip end (seconds)' },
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
        audioClipId: { type: 'string', description: 'Audio clip id' },
        trimBefore: { type: 'number', description: 'Source trim start offset (seconds)' },
        trimAfter: { type: 'number', description: 'Source trim end offset (seconds)' },
      },
      required: ['audioClipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'remove_silence',
    description:
      'Detect and remove silent sections from a video clip in one step. Runs ffmpeg silencedetect, applies cuts to the timeline, and also handles linked audio clips. Use when the user asks to "remove silence", "cut out pauses", or "tighten the edit".',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Timeline video clip id' },
        noiseThresholdDb: { type: 'number', description: 'dB threshold for silence (default -30)' },
        minSilenceDuration: { type: 'number', description: 'Minimum silence length in seconds (default 0.5)' },
        padding: { type: 'number', description: 'Seconds to keep around each cut edge (default 0.1)' },
      },
      required: ['clipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'transcribe_clip',
    description:
      'Transcribe speech in a video or audio file using local Whisper. Returns timed segments and full text. First run may download the Whisper model (~140 MB).',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to a video or audio file' },
        clipStart: { type: 'number', description: 'Start time in seconds within the file (default 0)' },
        clipEnd: { type: 'number', description: 'End time in seconds (exclusive); omit to transcribe to end' },
        modelName: { type: 'string', description: 'Whisper GGML model name (e.g. ggml-base.en); omit for default' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'extract_frame',
    description:
      'Extract a single JPEG frame from a video at a given time (seconds). Saves to workspace downloads/frames. Returns the saved file path.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the video file' },
        timeSeconds: { type: 'number', description: 'Time in seconds within the source file' },
      },
      required: ['path', 'timeSeconds'],
      additionalProperties: false,
    },
  },
  {
    name: 'extract_video_clip',
    description:
      'Cut a time range from a source video (ffmpeg stream copy) and save a new file under workspace downloads/clips. Then use add_clip with the returned path.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute path to the source video file' },
        startSeconds: { type: 'number', description: 'Start time in seconds (inclusive)' },
        endSeconds: { type: 'number', description: 'End time in seconds (exclusive)' },
        outputBasename: { type: 'string', description: 'Optional output filename without extension' },
      },
      required: ['path', 'startSeconds', 'endSeconds'],
      additionalProperties: false,
    },
  },

  // ─── Effects & Transitions ───────────────────────────────────────────────
  {
    name: 'apply_color_grade',
    description:
      'Apply color grade to a video clip. Fields: brightness (-1..1), contrast (0..2, default 1), saturation (0..2, default 1).',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Video clip id' },
        colorGrade: {
          type: 'object',
          description: 'Partial ColorGrade: brightness, contrast, saturation',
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
    description:
      'Set the outgoing transition from a clip to the next clip on the same track. Types: none, crossfade, fade, dissolve, slide_left, slide_right, slide_up, slide_down, wipe_left, wipe_right, wipe_up, wipe_down, zoom, rotate, flip. On a clip with nothing right after it, fade takes the picture to black over the last durationSeconds and the other types do nothing. The sound does not fade with it: fade the audio clip as well.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Video clip id' },
        transition: {
          type: 'object',
          properties: {
            type: { type: 'string', description: 'Transition type (see description for options)' },
            durationSeconds: { type: 'number', description: 'Transition duration in seconds' },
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
        type: { type: 'string', enum: ['video', 'audio', 'text'], description: 'Track type' },
        name: { type: 'string', description: 'Optional display name' },
      },
      required: ['type'],
      additionalProperties: false,
    },
  },
  {
    name: 'delete_track',
    description:
      'Delete a track and all its clips. Cannot delete the last video, audio, or text track.',
    inputSchema: {
      type: 'object',
      properties: {
        trackId: { type: 'string', description: 'Track id from spec.tracks' },
      },
      required: ['trackId'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_track',
    description: 'Partial update to a track: name, hidden, locked, muted, volume (audio tracks).',
    inputSchema: {
      type: 'object',
      properties: {
        trackId: { type: 'string', description: 'Track id' },
        updates: {
          type: 'object',
          description: 'Partial Track fields: name, hidden, locked, muted, volume',
          additionalProperties: true,
        },
      },
      required: ['trackId', 'updates'],
      additionalProperties: false,
    },
  },
  {
    name: 'reorder_track',
    description: 'Move a track up or down in the visual stacking order.',
    inputSchema: {
      type: 'object',
      properties: {
        trackId: { type: 'string', description: 'Track ID' },
        direction: { type: 'string', enum: ['up', 'down'], description: 'Move track up or down in the stack' },
      },
      required: ['trackId', 'direction'],
      additionalProperties: false,
    },
  },

  // ─── Navigation ──────────────────────────────────────────────────────────
  {
    name: 'seek_to',
    description: 'Move the playhead to a specific time (seconds).',
    inputSchema: {
      type: 'object',
      properties: {
        time: { type: 'number', description: 'Time in seconds to seek to' },
      },
      required: ['time'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_in_point',
    description: 'Set the in point (trim start) at the given timeline time.',
    inputSchema: {
      type: 'object',
      properties: {
        time: { type: 'number', description: 'Time in seconds' },
      },
      required: ['time'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_out_point',
    description: 'Set the out point (trim end) at the given timeline time.',
    inputSchema: {
      type: 'object',
      properties: {
        time: { type: 'number', description: 'Time in seconds' },
      },
      required: ['time'],
      additionalProperties: false,
    },
  },

  // ─── Utility ─────────────────────────────────────────────────────────────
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
    description: 'Undo the last timeline change applied by the agent (one step).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'batch_edit',
    description:
      'Run multiple bridge edit operations sequentially in one call. Each operation specifies a bridge path and optional JSON body string. More efficient than individual calls when making several related edits.',
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          description: 'Ordered list of operations to run sequentially',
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

// ---------------------------------------------------------------------------
// Tool execution router
// ---------------------------------------------------------------------------

async function executeTool(name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    // Queries (GET)
    case 'get_timeline':
      return bridgeFetch('/api/timeline');
    case 'get_editor_context':
      return bridgeFetch('/api/editor-context');
    case 'get_clip_details':
      return bridgeFetch(`/api/clip-details?clipId=${encodeURIComponent(args.clipId as string)}`);
    case 'get_clips_in_range':
      return bridgeFetch(
        `/api/clips-in-range?start=${encodeURIComponent(String(args.start))}&end=${encodeURIComponent(String(args.end))}`
      );
    case 'get_audio_clips':
      return bridgeFetch('/api/audio-clips');
    case 'get_transcript':
      return bridgeFetch(`/api/transcript?path=${encodeURIComponent(args.path as string)}`);
    case 'get_clip_transcript':
      return bridgeFetch(`/api/clip-transcript?clipId=${encodeURIComponent(args.clipId as string)}`);
    case 'search_transcript':
      return bridgeFetch(`/api/search-transcript?query=${encodeURIComponent(args.query as string)}`);
    case 'get_media_info':
      return bridgeFetch(`/api/media-info?path=${encodeURIComponent(args.path as string)}`);
    case 'search_local_assets':
      return bridgeFetch(`/api/search-assets?query=${encodeURIComponent(args.query as string)}`);

    // Search / web
    case 'fetch_url':
      return bridgeFetch('/api/fetch-url', { method: 'POST', body: JSON.stringify(args) });
    case 'search_web':
      return bridgeFetch('/api/search-web', { method: 'POST', body: JSON.stringify(args) });

    // Media processing
    case 'find_silent_sections':
      return bridgeFetch('/api/find-silent-sections', { method: 'POST', body: JSON.stringify(args) });
    case 'transcribe_clip':
      return bridgeFetch('/api/transcribe', { method: 'POST', body: JSON.stringify(args) });
    case 'extract_frame':
      return bridgeFetch('/api/extract-frame', { method: 'POST', body: JSON.stringify(args) });
    case 'extract_video_clip':
      return bridgeFetch('/api/extract-video-clip', { method: 'POST', body: JSON.stringify(args) });

    // Clip mutations
    case 'add_clip':
      return bridgeFetch('/api/add-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'add_audio_clip':
      return bridgeFetch('/api/add-audio-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'delete_clip':
      return bridgeFetch('/api/delete-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'trim_clip':
      return bridgeFetch('/api/trim-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'move_clip':
      return bridgeFetch('/api/move-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'split_at_time':
      return bridgeFetch('/api/split-at-time', { method: 'POST', body: JSON.stringify(args) });
    case 'replace_clip':
      return bridgeFetch('/api/replace-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'update_clip':
      return bridgeFetch('/api/update-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'update_audio_clip':
      return bridgeFetch('/api/update-audio-clip', { method: 'POST', body: JSON.stringify(args) });

    // Text / Caption
    case 'add_text_clip':
      return bridgeFetch('/api/add-text-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'update_text_clip':
      return bridgeFetch('/api/update-text-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'delete_text_clip':
      return bridgeFetch('/api/delete-text-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'add_caption':
      return bridgeFetch('/api/add-caption', { method: 'POST', body: JSON.stringify(args) });
    case 'add_overlay':
      return bridgeFetch('/api/add-overlay', { method: 'POST', body: JSON.stringify(args) });

    // Audio
    case 'set_volume':
      return bridgeFetch('/api/set-volume', { method: 'POST', body: JSON.stringify(args) });
    case 'set_track_muted':
      return bridgeFetch('/api/set-track-muted', { method: 'POST', body: JSON.stringify(args) });
    case 'set_clip_speed':
      return bridgeFetch('/api/set-clip-speed', { method: 'POST', body: JSON.stringify(args) });
    case 'set_audio_fade':
      return bridgeFetch('/api/set-audio-fade', { method: 'POST', body: JSON.stringify(args) });
    case 'trim_audio_clip':
      return bridgeFetch('/api/trim-audio-clip', { method: 'POST', body: JSON.stringify(args) });
    case 'remove_silence':
      return bridgeFetch('/api/remove-silence', { method: 'POST', body: JSON.stringify(args) });

    // Effects & Transitions
    case 'apply_color_grade':
      return bridgeFetch('/api/apply-color-grade', { method: 'POST', body: JSON.stringify(args) });
    case 'set_transition':
      return bridgeFetch('/api/set-transition', { method: 'POST', body: JSON.stringify(args) });

    // Tracks
    case 'add_track':
      return bridgeFetch('/api/add-track', { method: 'POST', body: JSON.stringify(args) });
    case 'delete_track':
      return bridgeFetch('/api/delete-track', { method: 'POST', body: JSON.stringify(args) });
    case 'update_track':
      return bridgeFetch('/api/update-track', { method: 'POST', body: JSON.stringify(args) });
    case 'reorder_track':
      return bridgeFetch('/api/reorder-track', { method: 'POST', body: JSON.stringify(args) });

    // Navigation
    case 'seek_to':
      return bridgeFetch('/api/seek-to', { method: 'POST', body: JSON.stringify(args) });
    case 'set_aspect_ratio':
      return bridgeFetch('/api/set-aspect-ratio', { method: 'POST', body: JSON.stringify(args) });
    case 'set_in_point':
      return bridgeFetch('/api/set-in-point', { method: 'POST', body: JSON.stringify(args) });
    case 'set_out_point':
      return bridgeFetch('/api/set-out-point', { method: 'POST', body: JSON.stringify(args) });

    // Utility
    case 'undo':
      return bridgeFetch('/api/undo', { method: 'POST', body: '{}' });
    case 'batch_edit':
      return bridgeFetch('/api/batch-edit', { method: 'POST', body: JSON.stringify(args) });

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ---------------------------------------------------------------------------
// MCP Server setup
// ---------------------------------------------------------------------------

const server = new Server(
  { name: 'sam-editor', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;
  try {
    const result = await executeTool(name, args as Record<string, unknown>);
    return bridgeResult(result);
  } catch (err) {
    return {
      content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }],
      isError: true,
    };
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Log to stderr so it doesn't pollute the MCP stdio protocol
  process.stderr.write('[SAM MCP] Server started. SAM editor must be open with a project loaded.\n');
}

main().catch((err) => {
  process.stderr.write(`[SAM MCP] Fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
