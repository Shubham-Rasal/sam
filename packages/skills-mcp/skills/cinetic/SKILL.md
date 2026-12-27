---
name: cinetic
description: Direct and render a launch film, feature reveal or product update at 1920x1080 and 60 fps with Cinetic Studio - expressive type, real motion blur, custom transitions and visual effects drawn frame by frame in Python. Use when the person asks for Cinetic, a cinematic or premium launch film, kinetic type, or motion that HTML graphics cannot do.
---

# Cinetic

Cinetic Studio v3 by Leonxlnx, bundled here (MIT). It is a director's brief plus small Python tools; there are no
ready-made scenes, so you draw the film yourself, usually 300-600 lines. For a quicker film from cards, screenshots
or clips use `motion-film`. For graphics over a talking clip use `explainer-graphics`.

## Set up

1. `new_project` with `template: "cinetic"` and no `sources`. The kit lands in `work/cinetic`: `film.py` (a working
   4 s starter), `fonts/`, and `studio/` (Cinetic's brief, guides and scripts). Work there.
2. It needs `ffmpeg`, Python 3.13 and about 220 MB of packages. Ask the person before installing, then:

```bash
cd <project>/work/cinetic && uv venv --python 3.13 .venv && uv pip install --python .venv/bin/python -r requirements.txt
```

   Without `uv`: `python3.13 -m venv .venv && .venv/bin/pip install -r requirements.txt`. On Windows the environment's
   Python is `.venv\Scripts\python.exe`, everywhere this skill says `.venv/bin/python`; without `uv` make it with
   `py -3.13 -m venv .venv`.
3. Prove the install before designing: `.venv/bin/python film.py --still 20 100 --out stills`, and look at them.

## Read before you storyboard

The guides are long. Read the brief and the effects, then only what the film needs. They are also in `work/cinetic/studio`.

| File | Read it for |
| --- | --- |
| [BRIEF.md](templates/cinetic/studio/BRIEF.md) | Always: Cinetic's own instructions |
| [effects.md](templates/cinetic/studio/references/effects.md) | Always for a new film: transitions and weak seconds |
| [launch.md](templates/cinetic/studio/references/launch.md) | Launches and ads: openings, one visual rule, transitions |
| [directing.md](templates/cinetic/studio/references/directing.md) | Showing a real product's interface |
| [type-and-vfx.md](templates/cinetic/studio/references/type-and-vfx.md) | Moving words, words near moving things |
| [tools.md](templates/cinetic/studio/references/tools.md) | How to call each script; search it, do not read it through |

What matters most:

- **One visual rule.** Pick one thing that stands for the story (one dot is one signup) and make the same objects do
  every job: arrive, get picked, regroup, become the logo.
- Something specific is already moving on frame 0. One short line to read at a time, sans serif, still while it is read.
- Keep the hard join and the opening for a proof first. End on a still logo for 1-1.5 s; the "nothing sits still" rule
  in `motion-film` does not apply to that ending.
- Real product: use its real mark, screens and numbers. Invented product: say so when you hand it over.

## Make it

Replace the drawing in `film.py`. Keep its shape: an event map in frames at the top that every move and sound reads
from, and `scene(t, i)` where `t` drives motion and `i` drives cuts and text changes. Run from `work/cinetic`:

```bash
P=.venv/bin/python; S=studio/scripts
$P film.py --width 960 --out proxy1.mp4                       # quick silent proxy
$P $S/tempo.py proxy1.mp4 --out pace1.json --tail 1.4         # finds the slow stretches
$P film.py --out picture1.mp4                                 # full size, a few frames a second to about 20
$P film.py --cues cues.json                                   # sound cues from the event map
```

Then `make_score` with `cues_json`, the film's length and a tempo whose beat is a whole number of frames (120 bpm is
30 frames at 60 fps), and:

```bash
$P film.py --mix picture1.mp4 score/score.wav ../../exports/v1.mp4
```

Scripts refuse to overwrite a file, so number each version. `S/fx_preview.py --sheet fx.png` shows the eight built-in
effects.

## Look

1. `view_frames` on the proxy with `every: 0.5`, then a small `every` across each busy passage. The scripts do not
   notice bad layout: look for moving things crossing words, labels arriving early, ghosted fast motion (raise
   `samples`) and an empty first frame.
2. Show the person the proxy, or v1, and change what they say. Do not chase `tempo.py` scores first.
3. Check the export with Cinetic's review. Use the film's real length:

```bash
$P $S/review.py ../../exports/v1.mp4 --fps 60 --size 1920x1080 --seconds 4 --max-peak -1 --web --auto --html --out review1
```

`errors: []` means the file is sound, not that the film is good. "Local flashes" on fast objects are usually harmless.

Cinetic asks you to choose music by ear. If you cannot hear, use `make_score`, measure it, and say it was not listened
to. Its music catalogue is links only: check the licence of each track and credit it in `CREDITS.md`.
