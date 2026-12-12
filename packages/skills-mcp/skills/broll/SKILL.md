---
name: broll
description: Find, download and prepare free-licence stock b-roll (Pexels, Pixabay, Wikimedia Commons) that matches what the speaker is saying, with credits. Use when a video needs cutaway footage from the internet.
---

# B-roll

## Choose moments

Go through the export-clock words (`base.edit.json`) and mark lines that describe something visible: a place
("the trading floor"), an object ("your phone"), an action ("prices falling"), a crowd, a time ("years ago").
Abstract lines get a graphic instead. Aim for one insert every 15-25 s, 2.5-4.5 s each, never two in a row.

## Find footage

Sources, in order (all allow free commercial use without attribution, but credit anyway):

1. **Pexels** (pexels.com/license): search `https://www.pexels.com/search/videos/<terms>/`. The page lists
   video ids; a video page `https://www.pexels.com/video/<slug>-<id>/` links files on
   `videos.pexels.com/video-files/<id>/...`. Take the link with that same id (pages also link related videos)
   and the size closest to 1920x1080 (or 1080x1920 for vertical).
2. **Pixabay** videos (pixabay.com/service/license-summary).
3. **Wikimedia Commons** for real places, people and events (check each file's licence; many need attribution).

Pick shots that are horizontal for 16:9 (vertical for 9:16), steady, at least 1080p, no visible logos or
watermarks, no faces that dominate the frame unless that is the point, and the right mood (offices, not
stock-photo smiles). Search a few phrasings ("stock exchange floor", "traders screens", "ticker board").

**Ask the person before downloading** (say how many clips and the source). Put each in
`<project>/work/broll/<key>.mp4` and add a line to `<project>/CREDITS.md`: key, title, author, source URL, licence.

## Prepare

Re-encode every clip to the film's size and frame rate so the render seeks cleanly:

```
ffmpeg -i in.mp4 -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30" \
  -an -c:v libx264 -crf 18 -g 30 -pix_fmt yuv420p work/broll/<key>.mp4
```

`probe_media` to check, `view_frames` to pick `media_start` (skip shaky starts and fades).

## Place

`f.broll('<key>', f.at('trading floor') - 0.05, 'work/broll/<key>.mp4', media_start=1.0, label='THE TRADING FLOOR')`
in the explainer build. A short label names what we are looking at when it is not obvious.
