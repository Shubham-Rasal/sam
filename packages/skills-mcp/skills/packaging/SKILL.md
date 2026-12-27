---
name: packaging
description: YouTube packaging for a finished video - a click-worthy thumbnail built from a real frame of the speaker (cut out, outlined, big text), plus titles, description, tags and chapters. Use when the person asks for any of them, or for "everything I need to upload".
---

# Packaging

An upload kit is all of these, in the message itself, each ready to paste: 3 titles, the description, **tags**, chapters
(or why there are none), and the thumbnail as a file with its full path. If you cannot make the thumbnail, give a prompt
for one. Do not wait to be asked for the missing piece.

## Title and thumbnail are one idea

Decide the promise first, then make the title and thumbnail say different halves of it: the thumbnail shows
the hook in 2-4 words, the title explains it. Example: thumbnail "AI CRACKED RSA-260"; title "How an AI Agent
Cracked RSA-260 (And Why Your Encryption Is Still Safe)".

Offer 3 title options (under 60 characters where possible; the key words in the first 40), say which you would
pick and why.

## Thumbnail (1280x720)

1. **Pick the frame.** `view_frames` with 12 times spread over the video, then closer around the best: open
   eyes, a strong expression (surprise, conviction), mouth not mid-syllable, sharp. Save it with ffmpeg:
   `ffmpeg -ss <t> -i work/base.mp4 -frames:v 1 work/thumb/frame.png`.
2. **Cut them out.** `remove_background` to `work/thumb/cutout.png`. Check it: chairs, mic arms and hair edges
   can stay attached. Fix with a mask in Python (PIL) if needed. Brighten dark footage (brightness 1.3-1.5,
   contrast 1.1).
3. **Lay it out** in `work/thumb/thumb.html` from `templates/thumb.html`: person on one side, large and cropped
   at the chest, with a white outline; 2-4 words in a heavy font, the key word in the accent colour with a black
   stroke; one supporting element (a tag, an icon, a number). Dark or saturated background that contrasts with
   the person.
4. `render_still` to `exports/thumbnail.png` and look at it, then check it small: it must read at 320x180
   (`ffmpeg -i exports/thumbnail.png -vf scale=320:180 work/thumb/small.png`). Under 2 MB.

Rules: no more than 4 words; no tiny text; faces at least a third of the height; no clickbait the video does
not pay off.

## Description

- First two lines: what the viewer gets, with the main search terms. They show above "more".
- A short paragraph of context and the sources (links from `CREDITS.md` / the references used).
- Chapters from the cut's structure, `0:00 Intro` first, at least three, each 10 s or longer, using export-clock
  times from `base.edit.json`.
- Credits for b-roll and music as their licences ask. 3-5 hashtags at most.

## Tags

One line, comma separated, under 500 characters in all: the exact topic first, then how people would type it, names
and near-synonyms, then the wider field. 8-15 tags, all true of this video. `sourdough starter, how to make sourdough,
wild yeast, bread for beginners, ...`
