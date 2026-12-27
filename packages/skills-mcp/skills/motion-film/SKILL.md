---
name: motion-film
description: Make a motion-graphics film from scratch - a product demo, launch or "how it works" video built as one HyperFrames composition from real material (screen facts, a session log, before/after clips), with generated sound effects and a contact-sheet review. Use when there is no talking video to cut, or the graphics are the film.
---

# Motion film

For graphics on top of a talking clip use `explainer-graphics`. For a narrated reel about a famous person or company use
`known-face-reel`. For a concept shown in 3D with Manim use `manim-film`. This is for a film that is all graphics.

## Plan from real material

List what is true and on disk first: the clips before and after, the words, the cut ranges (`*.edit.json`), the
numbers, the timings. Every figure and result on screen comes from that list. Write 5-8 beats of 2-4 s each, and
pick **one thing that stays on screen** (the clip, a timeline, a card) so beats hand over to each other instead of
cutting between title cards.

## Write for someone who has never heard of it

The viewer arrives cold: no brief, no chat, no voice to explain. Before building, write the beats as a list (`from`, `to`,
exact words, picture) and read only that list as a stranger would.

- **Say what it is first**, inside the first 10 s, in everyday words or a picture anyone knows: for a film
  on sourdough starters, a jar of flour and water that rises by itself. The term comes after the thing it names, if at all.
- **No unexplained word.** Every technical term, acronym, product or event name is shown or explained at the moment it
  appears, or left out. People who know the subject do not notice their own jargon: go through the words one by one.
- **Follow one example** (one jar, one customer, one file) from the first beat to the last, and hang every fact on it.
  A list of news items is not a film.
- **Little text, long enough.** At most 1.5 words a second over the whole film (60 words in 40 s), under 9 words a beat,
  and each beat holds for a third of a second per word plus half a second. Count every word on screen, labels and
  units in the picture too. Too long: cut words, not time.

Show the beats with `show_storyboard` (one shot per beat: `duration`, `text` for the words on screen, `note` for the move;
`path` in the project's `work/`) and build once the person answers. Changing a beat there costs nothing; after a render it does.

## Build

`new_project` with no `sources` makes the folder for a film drawn from scratch.

One `work/build.py` that writes `work/hf/index.html` with a single paused GSAP timeline (see
`explainer-graphics/references/hyperframes-rules.md`; read it with the skill). Re-running it rebuilds the film.

- The root has `data-composition-id`, `data-start="0"`, `data-duration`, `data-width`, `data-height`; register
  the timeline as `window.__timelines["main"]`.
- A moving video frame is a `<div>` you animate with muted `<video class="clip" data-start data-duration
  data-media-start data-track-index>` children; re-encode them with short keyframe gaps (`-g 15`). Play a
  clip's voice through a separate `<audio>`.
- Words on screen: few, 48 px or more at 1920x1080 for anything that must be read on a phone or a narrow page,
  and it must work with the sound off.
- **No voice:** put the film on a beat grid (125 BPM is 12 frames a beat at 25 fps), start every scene on a beat,
  and have the build script write its cues (`[{t, name, gain, step}]`, t in seconds) from the same numbers that
  drive the moves. `make_score` turns them into one `score.wav`: music that builds, drops out on a hard cut and
  resolves on the last line, with the effects on the cues. Place it as the film's one `<audio>`.
- **With a voice:** `make_sfx` gives a whoosh, pop, click, impact and riser; put them on the moves as `<audio>`
  elements, each overlapping one on its own track.
- A panel leaves just before the next arrives (no two headings crossfading over each other), and nothing sits
  still for more than a second.

## Check and look

`check_composition`, `render_composition` at `draft`, then `view_frames` with `every: 0.5` for contact sheets of
the whole film (over 48 s, call it in halves with `from` and `to`), and a small `every` such as 0.08 across a
transition to step through it. Look for empty frames, overlapped or clipped
text, small type and jumps. Fix, render, look again: at least two rounds, then render `looks`.
