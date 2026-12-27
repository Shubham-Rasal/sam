---
name: manim-film
description: Explain an idea as one continuous 3D shot drawn with Manim at 1080p60, with a score timed to the picture - a machine learning architecture, a proof, an algorithm, a data structure. Use when the person asks for Manim, a 3Blue1Brown-style animation, or an animated explainer of a technical concept from scratch.
---

# Manim film

The person names a topic; you make a 5-20 s film in which the same objects tell the whole story. For cards, screenshots
or a product demo use `motion-film`. For a launch film built on type use `cinetic`. For graphics over a talking clip use
`explainer-graphics`.

## Set up

1. `new_project` with `template: "manim-film"` and no `sources`. The kit lands in `work/manim`. Work there.
2. Ask the person before installing. It needs `ffmpeg` and Python 3.12; on a Mac also `brew install cairo pkg-config`.

```bash
cd <project>/work/manim && uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -r requirements.txt
```

   On Windows the environment's Python is `.venv\Scripts\python.exe`, everywhere this skill says `.venv/bin/python`.
3. Prove it: `.venv/bin/python render.py film.py --height 540 --still 0.2 1.5 2.6 3.9`, and look at the stills.

| File | What it is |
| --- | --- |
| [engine.py](templates/manim/engine.py) | Camera, depth sorting, easing, text, equations, a word made of tiles. Read it first; it is short |
| [film.py](templates/manim/film.py) | A working 4 s starter. Replace it |
| [render.py](templates/manim/render.py) | Stills, parallel render, glow, cues, mix |
| [examples/jepa.py](templates/manim/examples/jepa.py) | A finished 10 s film. Read it for how scenes hand over to each other |

LaTeX is not needed: use `equation()`, not Manim's `Tex` or `MathTex`.

## Plan

- **Get the idea right first.** Write down what is true: the parts, what goes in and out of each, what is compared with
  what. Check it against the paper or docs if you are not sure. Viewers who know the topic will look for the detail that
  is usually drawn wrong (in JEPA, the target encoder sees the whole picture and the loss is between embeddings).
- **One set of objects, start to end.** In the JEPA film the tiles are the picture, then the patches, then the
  embeddings, then the letters of the title. Do not cut between diagrams.
- Four or five beats of 1.5-2.5 s, each with one caption of two to five words. Something is moving on frame 0.
- Show the parts up close, then pull back once to the whole labelled system. End on the name, still enough to read, for
  1.5-2 s.
- Put the beats on a tempo: 120 bpm is 30 frames at 60 fps.

## Draw

`Film.draw(t)` lists every shape for time `t` and remembers nothing. That is what lets slices render in parallel, so no
state between frames, and random numbers only from a seeded generator at the top of the file.

- Work out positions with numpy for all objects at once, project them with `self.cam`, then `add_item(depth, points, ...)`.
- `KEYS` is the camera. Keep it moving slightly all the time, with big moves only between beats.
- Stagger arrivals by row or by chance. Things that land together look like a slide.
- Colour carries meaning: one colour per role, kept for the whole film, and the label in the same colour.

## Make it

```bash
P=.venv/bin/python
$P render.py film.py --height 540 --still 0.4 1.5 2.6 3.9            # seconds each, no glow; fix layout here
$P render.py film.py --fps 10 --height 540 --out proxy1.mp4
$P render.py film.py --out picture1.mp4                              # a minute or so for 10 s on a recent Mac
$P render.py film.py --cues cues.json
$P render.py --mix picture1.mp4 ../score/score.wav ../../exports/v1.mp4
```

`make_score` with `cues_json`, `out_dir` `<project>/work/score`, the film's length, and `end` on the beat where the name
lands. After a small change, `--only 7.4 10` redraws those seconds and keeps the other frames, as long as nothing earlier
changed. Frames stay in `out/` (about 25 MB a second); delete it when the film is approved.

## Look

`view_frames` with `every: 0.3` on the proxy, then `every: 0.1` across each hand-over. What goes wrong most:

- A label or a caption on top of a moving part. Check it at the start and the end of the camera move, not only the middle.
- Two copies of an object crossing at the same depth: they interleave tile by tile. Move one back in z while they cross.
- A sweep or flash that has not left the picture on the last frame.
- A signal that comes too early, such as "matched" rings before the points have met.
- A small far-away shape at a beat change. Bring the camera in sooner.

`measure_loudness` on the export. If you cannot hear, say the sound was measured and not listened to.

When you hand it over, say what is real and what is only drawn: a falling loss curve is an illustration unless it comes
from a run.
