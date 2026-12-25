---
name: motion-film
description: Make a motion-graphics film from scratch - a product demo, launch or "how it works" video built as one HyperFrames composition from real material (screen facts, a session log, before/after clips), with generated sound effects and a contact-sheet review. Use when there is no talking video to cut, or the graphics are the film.
---

# Motion film

For graphics on top of a talking clip use `explainer-graphics`. For a narrated reel about a famous person or company use
`known-face-reel`. This is for a film that is all graphics.

## Plan from real material

List what is true and on disk first: the clips before and after, the words, the cut ranges (`*.edit.json`), the
numbers, the timings. Every figure and result on screen comes from that list. Write 5-8 beats of 2-4 s each, and
pick **one thing that stays on screen** (the clip, a timeline, a card) so beats hand over to each other instead of
cutting between title cards.

## Build

One `work/build.py` that writes `work/hf/index.html` with a single paused GSAP timeline (see
`explainer-graphics/references/hyperframes-rules.md`; read it with the skill). Re-running it rebuilds the film.

- The root has `data-composition-id`, `data-start="0"`, `data-duration`, `data-width`, `data-height`; register
  the timeline as `window.__timelines["main"]`.
- A moving video frame is a `<div>` you animate with muted `<video class="clip" data-start data-duration
  data-media-start data-track-index>` children; re-encode them with short keyframe gaps (`-g 15`). Play a
  clip's voice through a separate `<audio>`.
- Words on screen: few, 48 px or more at 1920x1080 for anything that must be read on a phone or a narrow page,
  and it must work with the sound off.
- `make_sfx` gives a whoosh, pop, click, impact and riser; put them on the moves as `<audio>` elements, each
  overlapping one on its own track.
- A panel leaves just before the next arrives (no two headings crossfading over each other), and nothing sits
  still for more than a second.

## Check and look

`check_composition`, `render_composition` at `draft`, then `view_frames` with `every: 0.5` for contact sheets of
the whole film, and exact `times` in the middle of each transition. Look for empty frames, overlapped or clipped
text, small type and jumps. Fix, render, look again: at least two rounds, then render `looks`.
