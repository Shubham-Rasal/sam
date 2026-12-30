---
name: miniature-film
description: Make an animated story in 3D that looks like a hand-built miniature set - faceted paper-like characters, real-looking soil, grass, rocks and trees, low warm sun, painted sky - drawn with Blender from Python, with a score. Use when the person asks for an animated story, characters acting out a voice-over, a parable or a poem, a low-poly, diorama or stop-motion look, or a film made with Blender.
---

# Miniature film

The person gives you a story, a voice-over or one line; you make 5-60 s of characters acting it out. Everything is made in
code: no models, no textures, nothing downloaded. For an idea or a system use `manim-film`; for flat drawings
`comic-ink`; for graphics over a talking clip `explainer-graphics`.

## Set up

1. `new_project` with `template: "miniature-film"`. The kit lands in `work/miniature`. Work there. If there is a voice
   recording, pass it in `sources`.
2. It needs Blender 4.3 or newer (about 1 GB). Without it, `render.py` says how to install it on this computer. Ask the
   person before you install. There is nothing else: `render.py` runs on any Python 3.9+, and Blender brings its own.
3. Prove it: `python3 render.py film.py --still 1 3.6 --height 720 --samples 24` (`python` on Windows), and look at the stills.

| File | What it is |
| --- | --- |
| [film.py](templates/miniature/film.py) | A working 4 s starter. Replace it |
| [examples/shade.py](templates/miniature/examples/shade.py) | A finished 10 s film: two shots, four characters, a match cut. Read it before you write yours |
| [people.py](templates/miniature/people.py) | `Person`: build, clothes and hair as arguments; `at walk kneel sit reach foot r face` to pose |
| [nature.py](templates/miniature/nature.py) | `ground turf clump stones rock shrub agave tree sapling hang rail pot hills`, and `Geo` for your own props |
| [engine.py](templates/miniature/engine.py) | `World`: `person light look sky`, and the timing helpers `step ease blink shake` |
| [render.py](templates/miniature/render.py) | Character sheet, stills, parallel render, finish, cues, mix |

## Plan

- One sentence for each shot: who does what, and what changes. A shot is 1.5-5 s. Three good shots beat ten thin ones.
- With a voice-over, `transcribe` it first, and put the cuts and the key poses on its words. Then show the person the plan
  (`show_storyboard`) and one finished shot before you draw the rest.
- Two characters at most in a shot, and give each one a single clear action: reach, kneel, look up. Hands and heads do the acting.
- Clothes are how people tell characters apart from far away. Pick colours that the set does not have.
- Say it in a caption or show it, not both.

## The look

These are what make it work. Most were learned by getting them wrong.

- **People must stand out.** They are flat facets in two or three clear tones; the set is soft and detailed. Keep the
  background pale, quiet and out of focus (`look(..., f=1.6)`), and heads against sky, not against hills. `--still` prints a
  score: aim for 35 or more, with under 15% of the outline lost. Under 30, change the clothes, the light or the camera height.
- **Shadows need somewhere to land.** Bare ground or very short grass where people stand, and a camera about 1 m up. Call
  `light()` after the people are made: `across` shines nearly sideways so shadows lie across the picture, while `d` is free to
  light the faces. For a face that looks right, use something like `d=(.66, .50, -.45)`.
- Near-black shade, warm middle, clean picture. No haze, light rays or film grain. `render.py` does the finish; do not add another.
- Dark leaves out of focus in one corner (`hang`, `shrub` close to the camera) give depth. Never in front of a face, and not in a wide shot.
- Poses change 12 times a second (`q = step(t)`), the camera 24. Keep something alive in a held pose: a blink, a breath, a leaf.

## Make it

```bash
python3 render.py film.py --sheet                                   # broken knees and bad colours show here first
python3 render.py film.py --still 0.5 1.8 3.2 --height 720 --samples 24
python3 render.py film.py --height 540 --samples 16 --out proxy1.mp4
python3 render.py film.py --out picture1.mp4                        # about 5 minutes for 10 s on an M4 Pro
python3 render.py film.py --cues cues.json
python3 render.py --mix picture1.mp4 ../score/score.wav ../../exports/v1.mp4
```

`make_score` with `cues_json`, `out_dir` `<project>/work/score`, the film's length, and quiet sections (levels 1 and 2). With a
voice, use `add_music` instead, which keeps the music under the words. `--only 2 3.5` redraws those seconds and keeps the
other frames, as long as nothing earlier changed. Frames stay in `out/` (about 80 MB a second); delete it when the film is approved.

## Write a shot

A shot is a function that builds the set once and returns `update(t)`. `update` poses everything from `t` alone, because
several Blenders draw different frames at once: no state between frames, and random numbers only while building.

- Give one height function `hf(x, y)` to the ground and to all that grows or lies on it, and set feet with it.
- Start each person's pose with `rest()` and `at()`, then `walk`, `kneel` or `sit`, then `r()` for spine, neck and head,
  then `reach()`, then `face()`. `rest()` puts everything back, so the order matters.
- `p.w(x, y, z)` turns a point beside the person into a world point: x their left, -y in front, z up.
- Two shots in the same place: the same name in `SEEDS` gives them the same stones and grass.

## Look

`view_frames` with `every: 0.3` on the proxy, then full-size stills of every face and hand. What goes wrong most:

- A hand that stops short. `p.gap("L", point)` must be under `p.reach_max()`. Lean the spine or move the person closer.
- A hand on someone's throat instead of their shoulder; a hand hidden behind a skirt or a knee.
- A foot in the air or in the ground after a walk. Stop at a whole number of strides.
- In profile, the far eye sticks out past the nose. Call `hide_far(camera)` each frame.
- The head cut off on the first frame after a cut. Check the first and last frame of every shot.
- A sky or hills more colourful than the clothes.

`measure_loudness` on the export. If you cannot hear, say the sound was measured and not listened to.

## Whose style

Low-poly people on a miniature set is a way of working, and anyone can use it. When the person brings a film or stills as a
reference, match the light, the contrast and the mood, and design your own characters, clothes and places. Do not rebuild
someone's character, shot or set, and do not put their picture in the film as a sky or a texture. A voice-over belongs to
whoever spoke it: ask if the person may use it before they post.
