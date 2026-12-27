---
name: sam-editor
description: Work with the SAM video editor timeline — add/edit/remove clips, manage audio, apply effects, transcribe, remove silence, and more. Use when the user asks to edit a video, add clips, remove silence, add captions, or any timeline operation.
allowed-tools: mcp__sam-editor__*
---

# SAM Video Editor — Agent Guide

You are operating the SAM video editor via its MCP bridge. SAM must be open with a project loaded before any tool will work.

**Critical: Always call `get_timeline` first** before any mutation so you understand the current track layout and can pick correct trackIds.

---

## Prerequisites

SAM editor must be running with a project open. If tools return a connection error, ask the user to open SAM and load a project, then try again.

---

## Data Model

### Tracks (`spec.tracks`)
Each track has `id`, `type` (`video` | `audio` | `text`), `name`, and `order`.
- Video clips → `type: "video"` tracks
- Audio clips → `type: "audio"` tracks  
- Text/caption clips → `type: "text"` tracks

### Video Clips (`spec.clips`)
Key fields:
- `id` — unique identifier
- `videoPath` — absolute path to the source file
- `start`, `end` — trim points **in the source file** (seconds)
- `timelineStart` — where the clip starts **on the timeline** (seconds)
- `trackId` — which track it belongs to
- `speed` — playback speed multiplier (1 = normal)
- `previewX`, `previewY`, `previewScale` — canvas position (0–100 coords, scale 1 = default)

### Audio Clips (`spec.audioClips`)
- `start`, `end` — **timeline** position (not source trim; use `trimBefore`/`trimAfter` for source)
- `linkedClipId` — when set, this audio replaces the source audio of that video clip

### Text Clips (`spec.textClips`)
- `mode`: `block` (full text for duration) or `word_timed` (karaoke-style)
- `captionStyle`: default, subtitles, bubble, minimal, outline, neon, marker, glass, etc.

---

## Common Workflows

### Add a clip
1. `search_local_assets` — find the file by keyword
2. `get_timeline` — pick a video `trackId` from `spec.tracks` where `type === "video"`
3. `add_clip` with `path`, `trackId`, and optional `timelineStart`

### Cut a stretch of time, or drop a clip, and close the gap
- `remove_range` with `start` and `end` (timeline seconds): splits, removes and closes the gap in one call
- `delete_clip` with `clipId` and `closeGap: true`: removes one clip and slides the rest back
- Never split, delete and then move every later clip back by hand
- Several cuts: work from the last one to the first, so the earlier times stay right

### Remove silence from a clip
1. `get_timeline` — find the clip id
2. `remove_silence` with `clipId` alone: the silence level is set from the recording
   - This detects, cuts AND closes the gaps in one step
   - Pauses left over? Call it again with a higher `noiseThresholdDb`. Quiet words cut? `undo`, then a lower one

### Transcribe + add captions
1. `transcribe_clip` with the clip's `videoPath`
2. For each segment returned: `add_text_clip` with `text`, `start`, `end`, `mode: "block"`, `captionStyle: "subtitles"`
   — or use `batch_edit` to add all captions in one call

### Color grade a clip
1. `get_timeline` — find the clip id
2. `apply_color_grade` with `clipId` and `colorGrade: { brightness, contrast, saturation }`

### Add a transition between clips
1. `get_timeline` — find the first clip id (transition goes on the outgoing clip)
2. `set_transition` with `clipId` and `transition: { type: "crossfade", durationSeconds: 0.5 }`

### Move/reposition a clip in the frame
- `update_clip` with `clipId` and `updates: { previewX: 50, previewY: 50, previewScale: 1.2 }`
- `previewX`/`previewY` are 0–100 (50 = center). `previewScale` is uniform scale.

### Add word-timed captions from transcript
1. `transcribe_clip` — get timed segments
2. For each word/phrase, compute `start`/`end` and call `add_text_clip` with `mode: "word_timed"` and `words` array

### Trim a clip
- `trim_clip` with `clipId`, `start` (source seconds), `end` (source seconds)

### Undo a mistake
- `undo` — reverses the last agent-applied edit

---

## Key Rules

1. **Never place a video clip on an audio track** — check `track.type` before assigning
2. **Get timeline state before mutating** — track ids change if tracks are added/deleted
3. **source vs timeline** — `Clip.start`/`end` = source file time; `Clip.timelineStart` = timeline position; `AudioClip.start`/`end` = timeline time
4. **Confirm destructive operations** — `delete_clip`, `delete_track`, `remove_silence` are irreversible (though `undo` works for one step)
5. **Use `batch_edit` for bulk operations** — e.g. adding 10+ captions at once is more efficient than individual calls

---

## Tool Reference (quick lookup)

| Tool | What it does |
|------|-------------|
| `get_timeline` | Full spec: tracks, clips, audioClips, textClips |
| `get_editor_context` | Playhead, selection, validation issues |
| `get_clip_details` | One clip by id |
| `search_local_assets` | Find files by keyword |
| `get_transcript` | Stored transcript for a file path |
| `transcribe_clip` | Run Whisper on a file (returns timed segments) |
| `add_clip` | Add video/image to timeline |
| `add_audio_clip` | Add audio to timeline |
| `add_text_clip` | Add text/caption |
| `add_caption` | Add subtitle-style caption |
| `add_overlay` | Add title or lower-third |
| `remove_range` | Cut a stretch of time from every track and close the gap |
| `delete_clip` | Remove video clip (`closeGap: true` closes the space) |
| `trim_clip` | Set source in/out points |
| `move_clip` | Change timeline position |
| `split_at_time` | Split clip at time |
| `update_clip` | Partial update (any Clip field) |
| `set_clip_speed` | Playback speed |
| `apply_color_grade` | brightness/contrast/saturation |
| `set_transition` | Clip-to-clip transition |
| `set_volume` | Track or clip volume |
| `remove_silence` | Detect + remove silence from a clip |
| `find_silent_sections` | Detect silence only (no edit) |
| `extract_frame` | Save a JPEG still from video |
| `extract_video_clip` | Export a subclip via ffmpeg |
| `add_track` | Create new track |
| `delete_track` | Delete track + all its clips |
| `seek_to` | Move playhead |
| `undo` | Undo last agent edit |
| `batch_edit` | Multiple operations in one call |
