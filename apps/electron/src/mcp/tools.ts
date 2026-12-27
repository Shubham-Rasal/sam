/**
 * SAM's editor tools, shared by the two MCP servers: the one inside the app (bridge-mcp.ts, over HTTP) and
 * the standalone one other agents start (packages/mcp-server, over stdio). Each tool is one bridge request.
 */
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { compactTimeline } from './compact-timeline';
import { CAPTION_STYLE_IDS, TEXT_UPDATE_FIELDS } from '../shared/text-style';

/** The look of text, shared by every tool that adds some. */
const TEXT_LOOK = {
  align: { type: 'string', enum: ['left', 'center', 'right'] },
  fontSize: { type: 'number', description: 'Font size in pixels (default 48) of a 1280 × 720 frame, 720 × 1280 when vertical, 1080 × 1080 when square. Exports scale it up' },
  fontFamilyId: {
    type: 'string',
    description: 'Name of any font installed on this computer or added to the project, e.g. "Didot", "Baskerville", "Avenir Next". list_fonts shows them',
  },
  fontWeight: { type: 'number', description: '100 (thin) to 900 (black). Overrides the preset' },
  italic: { type: 'boolean' },
  letterSpacing: { type: 'number', description: 'Space between letters in em, e.g. 0.12. Overrides the preset' },
  lineHeight: { type: 'number', description: 'Multiple of the font size, e.g. 1.1' },
  captionStyle: { type: 'string', enum: CAPTION_STYLE_IDS, description: 'Visual style preset' },
  textColor: { type: 'string', description: 'Hex or CSS color for the text (e.g. "#ff0000"). Overrides the preset' },
  highlightColor: { type: 'string', description: 'Hex or CSS color behind the text. Overrides the preset' },
};

export const TOOLS: Tool[] = [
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
        noiseThresholdDb: { type: 'number', description: 'Peak level under which sound counts as silence, dB. Leave out: it is set from this recording.' },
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
    description: 'Delete a video clip from the timeline by id. Set closeGap to close the space it leaves.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Clip ID' },
        closeGap: { type: 'boolean', description: 'Slide everything after the clip back so no hole is left (default false: the space stays empty). Never close a gap by moving the clips one by one.' },
      },
      required: ['clipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'remove_range',
    description:
      'Cut a stretch of time out of the whole timeline in one step: splits what crosses its edges, removes everything between them on every unlocked track, and slides the rest back so no gap is left. Use it for "cut from 0:12 to 0:15"; no split, delete or move calls are needed.',
    inputSchema: {
      type: 'object',
      properties: {
        start: { type: 'number', description: 'Timeline seconds where the cut starts' },
        end: { type: 'number', description: 'Timeline seconds where the cut ends' },
        closeGap: { type: 'boolean', description: 'Slide everything after it back (default true). false leaves the space empty.' },
      },
      required: ['start', 'end'],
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
        ...TEXT_LOOK,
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
    description: 'Change a text clip. Only the fields given change; null takes a style setting away again.',
    inputSchema: {
      type: 'object',
      properties: {
        textClipId: { type: 'string', description: 'ID of the text clip' },
        updates: {
          type: 'object',
          additionalProperties: true,
          description: `Any of ${TEXT_UPDATE_FIELDS.join(', ')}. They mean the same as in add_text_clip.`,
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
      properties: { textClipId: { type: 'string', description: 'ID of the text clip' } },
      required: ['textClipId'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_fonts',
    description:
      'Fonts that text can use: recommended ones with what they suit, fonts added to the project, and everything else installed. Pass a name as fontFamilyId.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'add_font',
    description:
      'Add a font file (.ttf, .otf, .woff, .woff2) to the project, for a font that is not installed. Returns the fontFamilyId to use. The file is copied into the project.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Absolute path to the font file' } },
      required: ['path'],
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
        ...TEXT_LOOK,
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
        ...TEXT_LOOK,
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
    description: 'Detect and remove the silent sections of a video clip in one step, closing the gaps. Also handles linked audio clips. The silence level is set from the recording itself, so call it with the clip id alone first.',
    inputSchema: {
      type: 'object',
      properties: {
        clipId: { type: 'string', description: 'Timeline video clip id' },
        noiseThresholdDb: { type: 'number', description: 'Peak level under which sound counts as silence, dB. Leave out: it is set from this recording (between its room noise and its speech). Raise it (e.g. -25) if pauses are left, lower it if quiet words are cut.' },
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
    name: 'preview_frame',
    description:
      'See the finished video at up to 8 moments: clips, text, fonts, colors and layout together, drawn as in the export. Use it after changing how something looks, at a moment when animations have settled. It takes a few seconds, longer the first time. Put several moments in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        times: { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: 8, description: 'Seconds on the timeline' },
      },
      required: ['times'],
      additionalProperties: false,
    },
  },
  {
    name: 'extract_frame',
    description: 'Extract a JPEG frame from a source video file, without the edit, at a given time. Saves to workspace downloads/frames.',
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

type BridgeFetch = (path: string, init?: RequestInit) => Promise<string>;

/** Tools that read with a GET request, with the arguments that go in the query string. */
const GET_TOOLS: Record<string, { path: string; params: string[] }> = {
  list_fonts: { path: '/api/fonts', params: [] },
  get_timeline: { path: '/api/timeline', params: [] },
  get_editor_context: { path: '/api/editor-context', params: [] },
  get_clip_details: { path: '/api/clip-details', params: ['clipId'] },
  get_clips_in_range: { path: '/api/clips-in-range', params: ['start', 'end'] },
  get_audio_clips: { path: '/api/audio-clips', params: [] },
  get_transcript: { path: '/api/transcript', params: ['path'] },
  get_clip_transcript: { path: '/api/clip-transcript', params: ['clipId'] },
  search_transcript: { path: '/api/search-transcript', params: ['query'] },
  get_media_info: { path: '/api/media-info', params: ['path'] },
  search_local_assets: { path: '/api/search-assets', params: ['query'] },
};

/** Everything else is a POST to /api/<tool-name>, apart from this one. */
const POST_PATHS: Record<string, string> = { transcribe_clip: '/api/transcribe' };

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  bridgeFetch: BridgeFetch
): Promise<string> {
  if (!TOOLS.some((t) => t.name === name)) throw new Error(`Unknown tool: ${name}`);
  const get = GET_TOOLS[name];
  if (!get) {
    const path = POST_PATHS[name] ?? `/api/${name.replace(/_/g, '-')}`;
    return bridgeFetch(path, { method: 'POST', body: JSON.stringify(args) });
  }
  const missing = get.params.filter((key) => args[key] == null);
  if (missing.length) throw new Error(`${name} needs ${missing.join(' and ')}`);
  const query = get.params.map((key) => `${key}=${encodeURIComponent(String(args[key]))}`).join('&');
  const text = await bridgeFetch(query ? `${get.path}?${query}` : get.path);
  return name === 'get_timeline' ? compactTimeline(text) : text;
}

/** What a tool answers to the agent: text, or for preview_frame the pictures, each after the moment it shows. */
export async function callTool(name: string, args: Record<string, unknown>, bridgeFetch: BridgeFetch) {
  const text = await executeTool(name, args, bridgeFetch);
  if (name !== 'preview_frame') return [{ type: 'text' as const, text }];
  const { frames } = JSON.parse(text) as { frames: { time: number; data: string }[] };
  return frames.flatMap(({ time, data }) => [
    { type: 'text' as const, text: `At ${time}s:` },
    { type: 'image' as const, data, mimeType: 'image/jpeg' },
  ]);
}
