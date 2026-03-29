/**
 * Timeline tools for the SAM video editor. Call the Electron HTTP bridge.
 */
import { tool } from '@opencode-ai/plugin';

const BRIDGE = process.env.SAM_BRIDGE_URL ?? 'http://127.0.0.1:7824';

async function bridgeFetch(path: string, init?: RequestInit): Promise<string> {
  const res = await fetch(`${BRIDGE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${text}`);
  return text;
}

export const get_timeline_state = tool({
  description:
    'Get full timeline state: `spec` includes `tracks` (video/audio), `clips` (each has `trackId` and `timelineStart`), `audioClips`, captions, overlays. Use this before placing media so you pick the correct `trackId`.',
  args: {},
  async execute(_args, _context) {
    return bridgeFetch('/api/timeline');
  },
});

export const add_clip = tool({
  description:
    'Add a video or image clip to a **video** track. Call `timeline_get_timeline_state` first; use a `trackId` from a track where `type === "video"`. If `trackId` is omitted, the editor picks a default video track. `timelineStart` is where the clip begins on the timeline (seconds); omit to append after the last clip on that track.',
  args: {
    path: tool.schema.string().describe('Absolute path to the video or image file'),
    start: tool.schema.number().optional().describe('Trim: start time in source file (seconds)'),
    end: tool.schema.number().optional().describe('Trim: end time in source file (seconds)'),
    trackId: tool.schema
      .string()
      .optional()
      .describe('Video track id from spec.tracks (type "video").'),
    timelineStart: tool.schema
      .number()
      .optional()
      .describe('Position on the timeline (seconds). Omit to append at end of that track.'),
  },
  async execute(args) {
    const body = JSON.stringify(args);
    return bridgeFetch('/api/add-clip', { method: 'POST', body });
  },
});

export const add_audio_clip = tool({
  description:
    'Add an audio clip to an **audio** track. Timeline `start` / `end` are absolute timeline seconds (not source trim). Call `timeline_get_timeline_state` and use a `trackId` where `type === "audio"`. Omit `start` to use current playhead; omit `end` to use a placeholder duration (extend after add if needed).',
  args: {
    path: tool.schema.string().describe('Absolute path to the audio file'),
    trackId: tool.schema
      .string()
      .optional()
      .describe('Audio track id from spec.tracks (type "audio").'),
    start: tool.schema
      .number()
      .optional()
      .describe('Timeline start time (seconds). Default: current playhead.'),
    end: tool.schema
      .number()
      .optional()
      .describe('Timeline end time (seconds). Default: start + 10s if unknown.'),
  },
  async execute(args) {
    const body = JSON.stringify(args);
    return bridgeFetch('/api/add-audio-clip', { method: 'POST', body });
  },
});

export const delete_clip = tool({
  description: 'Delete a clip from the timeline. Requires approval.',
  args: {
    clipId: tool.schema.string().describe('ID of the clip to delete'),
  },
  async execute(args) {
    return bridgeFetch('/api/delete-clip', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const split_at_time = tool({
  description: 'Split the clip at the given time (seconds). Requires approval.',
  args: {
    time: tool.schema.number().describe('Time in seconds to split at'),
  },
  async execute(args) {
    return bridgeFetch('/api/split-at-time', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const add_caption = tool({
  description: 'Add a caption. Requires approval.',
  args: {
    text: tool.schema.string().describe('Caption text'),
    start: tool.schema.number().describe('Start time in timeline seconds'),
    end: tool.schema.number().describe('End time in timeline seconds'),
  },
  async execute(args) {
    return bridgeFetch('/api/add-caption', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const add_overlay = tool({
  description: 'Add title or lower-third overlay. Requires approval.',
  args: {
    type: tool.schema.enum(['title', 'lower-third']).describe('Overlay type'),
    text: tool.schema.string().describe('Overlay text'),
    start: tool.schema.number().describe('Start time in timeline seconds'),
    end: tool.schema.number().describe('End time in timeline seconds'),
  },
  async execute(args) {
    return bridgeFetch('/api/add-overlay', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const add_text_clip = tool({
  description:
    'Add a text clip to a **text** track. Use mode "block" for full text displayed for the whole duration, or "word_timed" for one-word-per-second (or custom timing). For word_timed, provide a `words` array with { text, start, end } for each word. Call get_timeline_state first to get a text trackId.',
  args: {
    text: tool.schema.string().describe('Text content (full block or phrase for word_timed)'),
    start: tool.schema.number().describe('Start time in timeline seconds'),
    end: tool.schema.number().describe('End time in timeline seconds'),
    mode: tool.schema
      .enum(['block', 'word_timed'])
      .optional()
      .describe('block: show full text for duration. word_timed: show one word at a time.'),
    trackId: tool.schema
      .string()
      .optional()
      .describe('Text track id from spec.tracks (type "text").'),
    words: tool.schema
      .array(
        tool.schema.object({
          text: tool.schema.string(),
          start: tool.schema.number(),
          end: tool.schema.number(),
        })
      )
      .optional()
      .describe('For word_timed mode: array of { text, start, end } in timeline seconds.'),
    position: tool.schema
      .enum(['top', 'center', 'bottom'])
      .optional()
      .describe('Vertical position of text on screen.'),
    align: tool.schema
      .enum(['left', 'center', 'right'])
      .optional()
      .describe('Horizontal alignment.'),
    fontSize: tool.schema.number().optional().describe('Font size in pixels.'),
    animation: tool.schema
      .object({
        type: tool.schema
          .enum(['fade', 'slide-up', 'slide-down', 'scale', 'typewriter'])
          .describe('Entrance/exit style in Remotion preview'),
        durationFrames: tool.schema
          .number()
          .describe('Entrance animation length in frames (30 fps composition)'),
        exitDurationFrames: tool.schema
          .number()
          .optional()
          .describe('Exit animation length in frames (optional)'),
      })
      .optional()
      .describe('Optional text entrance/exit animation for Remotion preview'),
  },
  async execute(args) {
    return bridgeFetch('/api/add-text-clip', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const add_word_timed_text = tool({
  description:
    'Add a word-timed text clip where each word appears for ~1 second. Splits the phrase into words and assigns start/end times. Use when you want karaoke-style or one-word-per-second captions synced to narration.',
  args: {
    phrase: tool.schema.string().describe('Full phrase to split into words (e.g. "Hello world")'),
    start: tool.schema.number().describe('Start time in timeline seconds'),
    durationPerWord: tool.schema
      .number()
      .optional()
      .describe('Seconds per word. Default 1.'),
    trackId: tool.schema
      .string()
      .optional()
      .describe('Text track id from spec.tracks (type "text").'),
    position: tool.schema
      .enum(['top', 'center', 'bottom'])
      .optional()
      .describe('Vertical position.'),
    align: tool.schema
      .enum(['left', 'center', 'right'])
      .optional()
      .describe('Horizontal alignment.'),
    fontSize: tool.schema.number().optional().describe('Font size.'),
  },
  async execute(args) {
    const words = args.phrase.trim().split(/\s+/).filter(Boolean);
    const secPerWord = args.durationPerWord ?? 1;
    const start = args.start;
    const wordItems = words.map((text, i) => ({
      text,
      start: start + i * secPerWord,
      end: start + (i + 1) * secPerWord,
    }));
    const end = wordItems.length > 0 ? wordItems[wordItems.length - 1].end : start + secPerWord;
    return bridgeFetch('/api/add-text-clip', {
      method: 'POST',
      body: JSON.stringify({
        text: args.phrase,
        start,
        end,
        mode: 'word_timed',
        words: wordItems,
        trackId: args.trackId,
        position: args.position,
        align: args.align,
        fontSize: args.fontSize,
      }),
    });
  },
});

export const update_text_clip = tool({
  description:
    'Update a text clip. Use to change text, timing, position, style, or Remotion preview animation.',
  args: {
    textClipId: tool.schema.string().describe('ID of the text clip to update'),
    updates: tool.schema
      .object({})
      .passthrough()
      .describe(
        'Partial updates: text, start, end, mode, words, position, align, fontSize, x, y, captionStyle, animation ({ type, durationFrames, exitDurationFrames? })'
      ),
  },
  async execute(args) {
    return bridgeFetch('/api/update-text-clip', {
      method: 'POST',
      body: JSON.stringify({ textClipId: args.textClipId, updates: args.updates }),
    });
  },
});

export const delete_text_clip = tool({
  description: 'Delete a text clip from the timeline.',
  args: {
    textClipId: tool.schema.string().describe('ID of the text clip to delete'),
  },
  async execute(args) {
    return bridgeFetch('/api/delete-text-clip', {
      method: 'POST',
      body: JSON.stringify({ textClipId: args.textClipId }),
    });
  },
});

export const trim_clip = tool({
  description:
    'Trim a video clip’s source in/out points (seconds in the source file). Requires approval.',
  args: {
    clipId: tool.schema.string().describe('Clip ID'),
    start: tool.schema.number().describe('Source trim start (seconds)'),
    end: tool.schema.number().describe('Source trim end (seconds)'),
  },
  async execute(args) {
    return bridgeFetch('/api/trim-clip', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const move_clip = tool({
  description:
    'Move a clip **along the timeline** (when it plays): `timelineStart` and optional `trackId`. Does **not** change where the clip appears in the preview frame (canvas). For x/y position and scale in the frame, use `set_clip_preview_transform`. Requires approval.',
  args: {
    clipId: tool.schema.string().describe('Clip ID'),
    timelineStart: tool.schema.number().describe('New timeline start (seconds)'),
    trackId: tool.schema.string().optional().describe('Optional video track id'),
  },
  async execute(args) {
    return bridgeFetch('/api/move-clip', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const set_clip_preview_transform = tool({
  description:
    'Position and scale a clip **in the preview frame** (canvas): horizontal/vertical center and zoom. Works for **video clips, still images** (`kind: clip`, id from `spec.clips`) and **text clips** (`kind: text`, id from `spec.textClips`). Coordinates are `previewX` / `previewY` from 0–100 (50 = center). `previewScale` is uniform scale (1 = default). Optional `crop` applies to video/image only. This is not timeline timing — use `move_clip` for `timelineStart`.',
  args: {
    kind: tool.schema
      .enum(['clip', 'text'])
      .describe(
        '`clip`: video or image clip in `spec.clips`. `text`: text clip in `spec.textClips`.'
      ),
    id: tool.schema.string().describe('Video/image clip id, or text clip id when kind is text'),
    previewX: tool.schema.number().optional().describe('Horizontal center of layer in frame, 0–100 (50 = middle)'),
    previewY: tool.schema.number().optional().describe('Vertical center of layer in frame, 0–100 (50 = middle)'),
    previewScale: tool.schema.number().optional().describe('Uniform scale around center (1 = full layout box)'),
    crop: tool.schema
      .object({})
      .passthrough()
      .optional()
      .describe('Video/image only: partial crop insets as % of frame (ClipCrop: top, right, bottom, left)'),
  },
  async execute(args) {
    const updates: Record<string, unknown> = {};
    if (args.previewX !== undefined) updates.previewX = args.previewX;
    if (args.previewY !== undefined) updates.previewY = args.previewY;
    if (args.previewScale !== undefined) updates.previewScale = args.previewScale;
    if (args.kind === 'clip' && args.crop !== undefined) updates.crop = args.crop;
    if (Object.keys(updates).length === 0) {
      throw new Error(
        'set_clip_preview_transform: set at least one of previewX, previewY, previewScale, or crop (crop for clip only)'
      );
    }
    if (args.kind === 'clip') {
      return bridgeFetch('/api/update-clip', {
        method: 'POST',
        body: JSON.stringify({ clipId: args.id, updates }),
      });
    }
    return bridgeFetch('/api/update-text-clip', {
      method: 'POST',
      body: JSON.stringify({ textClipId: args.id, updates }),
    });
  },
});

export const replace_clip = tool({
  description:
    'Replace a clip’s video file with another path (same clip id). Requires approval.',
  args: {
    clipId: tool.schema.string().describe('Clip ID'),
    videoPath: tool.schema.string().describe('Absolute path to replacement video or image'),
    start: tool.schema.number().optional().describe('Optional source trim start'),
    end: tool.schema.number().optional().describe('Optional source trim end'),
  },
  async execute(args) {
    return bridgeFetch('/api/replace-clip', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const reorder_track = tool({
  description:
    'Change the vertical stacking order of a track (swap order with adjacent track). Requires approval.',
  args: {
    trackId: tool.schema.string().describe('Track ID'),
    direction: tool.schema.enum(['up', 'down']).describe('Move track up or down in the stack'),
  },
  async execute(args) {
    return bridgeFetch('/api/reorder-track', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const update_clip = tool({
  description:
    'Update a video or image clip with partial fields: timelineStart, trackId, start/end (source trim), speed, mediaType, previewX, previewY, previewScale, crop, colorGrade, outTransition. For **canvas** position/scale only, prefer `set_clip_preview_transform`. Prefer `trim_clip` / `move_clip` for source trim and timeline position.',
  args: {
    clipId: tool.schema.string().describe('Video or image clip id'),
    updates: tool.schema
      .object({})
      .passthrough()
      .describe(
        'Partial Clip fields: timelineStart, trackId, start, end, speed, mediaType, previewX, previewY, previewScale, crop, colorGrade, outTransition'
      ),
  },
  async execute(args) {
    return bridgeFetch('/api/update-clip', {
      method: 'POST',
      body: JSON.stringify({ clipId: args.clipId, updates: args.updates }),
    });
  },
});

export const update_audio_clip = tool({
  description:
    'Update an audio clip: timeline start/end, volume, fades, trimBefore/trimAfter, linkedClipId, trackId.',
  args: {
    audioClipId: tool.schema.string().describe('Audio clip id'),
    updates: tool.schema
      .object({})
      .passthrough()
      .describe(
        'Partial AudioClip: start, end, volume, fadeInDuration, fadeOutDuration, trimBefore, trimAfter, linkedClipId, trackId'
      ),
  },
  async execute(args) {
    return bridgeFetch('/api/update-audio-clip', {
      method: 'POST',
      body: JSON.stringify({ audioClipId: args.audioClipId, updates: args.updates }),
    });
  },
});

export const add_track = tool({
  description:
    'Create a new empty video, audio, or text track. Response JSON includes trackId when ok. Call get_timeline_state after to see tracks.',
  args: {
    type: tool.schema
      .enum(['video', 'audio', 'text'])
      .describe('Track type to create'),
    name: tool.schema.string().optional().describe('Optional display name; default is "Video N" / "Audio N" / "Text N"'),
  },
  async execute(args) {
    return bridgeFetch('/api/add-track', {
      method: 'POST',
      body: JSON.stringify({ type: args.type, name: args.name }),
    });
  },
});

export const delete_track = tool({
  description:
    'Delete a track (same rules as the UI: cannot delete last video/audio/text track; locked tracks blocked). Clips on the track are removed.',
  args: {
    trackId: tool.schema.string().describe('Track id from spec.tracks'),
  },
  async execute(args) {
    return bridgeFetch('/api/delete-track', {
      method: 'POST',
      body: JSON.stringify({ trackId: args.trackId }),
    });
  },
});

export const update_track = tool({
  description:
    'Partial update to a track: name, hidden, locked, muted, volume (audio).',
  args: {
    trackId: tool.schema.string().describe('Track id'),
    updates: tool.schema
      .object({})
      .passthrough()
      .describe('Partial Track: name, hidden, locked, muted, volume'),
  },
  async execute(args) {
    return bridgeFetch('/api/update-track', {
      method: 'POST',
      body: JSON.stringify({ trackId: args.trackId, updates: args.updates }),
    });
  },
});

export const batch_edit = tool({
  description:
    'Run multiple bridge edit operations in one request (sequential). Each op has path (e.g. /api/seek-to) and optional JSON body string.',
  args: {
    operations: tool.schema
      .array(
        tool.schema.object({
          path: tool.schema.string().describe('Bridge path, e.g. /api/add-clip'),
          body: tool.schema.string().optional().describe('JSON string body for POST'),
        })
      )
      .describe('Ordered list of operations'),
  },
  async execute(args) {
    return bridgeFetch('/api/batch-edit', {
      method: 'POST',
      body: JSON.stringify({ operations: args.operations }),
    });
  },
});
