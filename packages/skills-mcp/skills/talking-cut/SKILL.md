---
name: talking-cut
description: Cut a talking-head recording into a tight, engaging edit - a hook taken from the recording itself, no dead air or fumbles, punch-in jump cuts, graded and loudness-matched. Use for YouTube explainers, podcasts clips, founder videos, reels cut from a long take.
---

# Talking cut

The transcript is the edit. Choose ranges of the source to keep, in the order they should play, and let
`cut_video` render them in one pass.

## 1. Listen

- `transcribe` the source (it writes `<clip>.words.json`, or `work/` inside a project).
- If a separate, better audio file exists (phone, lav, recorder), pass it to `cut_video` as `audio: {path}` and leave
  `offset` out: it lines the two up from the speech and reports the offset, how good the match is, and any drift.
  Transcribe the **camera** clip: words and ranges stay on its clock. Do not write a sync script. If it cannot line
  them up: `find_phrase` in both word files, `offset = time in the audio file - time in the camera file`.
- Words that look wrong (a name, a number, a repeated word) are often the transcriber. Re-listen with
  `transcribe` `from`/`to` on a few seconds before cutting them.

## 2. Choose

Read the whole transcript once before choosing anything. Then:

- **Hook (first 5-10 s).** Take the strongest line from anywhere in the recording: the surprising claim, the
  question the video answers, the result. Put it first. It must make sense with no context; trim its lead-in
  words ("so", "and basically"). If the speaker set it up with a question, keep the question.
- **After the hook, go straight into the argument.** Drop greetings, "in this video I'm going to", housekeeping.
- **Cut:** false starts, repeated sentences (keep the cleaner take, usually the last), "um/uh/you know"
  between thoughts, long breaths, tangents that do not pay off, and a sentence that only restates the one before.
- **Keep:** the speaker's natural rhythm inside a thought. Do not chop mid-phrase to save 0.2 s.
- **Where to cut:** inside pauses (`transcribe` lists them). Give each range as the start of its first word to the
  start of its last word: with `words_json`, `cut_video` snaps it out to whole words (a little air before and after,
  never into a neighbouring word), so no syllable is clipped. Ranges must not overlap.
- **Dead air inside a kept thought** is handled by `max_pause` (default 0.5 s, natural): longer pauses become
  jump cuts. 0.3 for a snappy reel; 0 keeps every pause as spoken.
- **Long shots** are broken up by `max_shot` (default 8 s): the framing changes at a word gap, nothing removed.
- **Unheard stretches** (`transcribe` reports them) are speech whisper did not write down: `view_frames` and
  re-transcribe that span with `from`/`to` before keeping or cutting it.
- **Length:** a talking explainer usually loses 25-45 % of the raw take. A reel is 30-60 s: one idea, hook first.

For a cut with real choices, show the plan with `show_storyboard` before rendering (source, `words_json`, one shot per
range with a label and a note), and take the `ranges` from `read_storyboard` once the person answers.

Write the ranges in a small script in the project (`work/make_cut.py` or `.json`) with a comment per range
saying what it is, so changes are easy.

## 3. Render

`cut_video` with:

- `ranges` in play order, `words_json` (so `base.edit.json` gets every kept word on the export clock),
- `punch_in` 1.12-1.18 (every other cut zooms in, so jump cuts read as deliberate; 1 turns it off),
- `focus_y` around 0.35-0.45 to keep the face in the upper part of the frame when zoomed,
- `steady_exposure: true` when the picture keeps getting lighter and darker by itself (the camera's auto exposure).
  People call this a "contrast issue" or "flicker". Look first: `view_frames` with `every: 0.5`. A `grade` cannot fix it,
- `grade` when the footage is dark or flat, e.g. `eq=gamma=1.25:contrast=1.06:saturation=1.08`
  (check with `view_frames` before and after; skin should not go orange or grey),
- `aspect` `9:16` for reels/shorts (crop follows `focus_x`), `16:9` for YouTube,
- `lufs` -14 (default), `compress` true (default: one steady voice level; turn off for music or acting),
- `denoise` 1 (default) for a normal room, 2 for fans or hiss, 0 for a clean studio mic.

Output to `work/base.mp4`. It is the base track for graphics. If no graphics are wanted, render straight to
`exports/v1.mp4`.

## 4. Check

- `view_frames` at a few cut points (the segment table in `base.edit.json` gives `start`s): framing, no
  half-blinks frozen on a cut, the zoom keeps the head in frame.
- Read the export-clock words in `base.edit.json` in order: the story must still make sense, with no word
  cut in half and no repeated phrase across a join.
- `measure_loudness`: about -14 LUFS.

## Changes

"Tighter" means cut more pauses and restatements, not speed up. "Keep X" means find X in the source words
and add its range back in order. Re-render and re-run the graphics build script: everything keyed to phrases
follows the new clock.
