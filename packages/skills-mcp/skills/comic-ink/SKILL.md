---
name: comic-ink
description: Vertical films in a hand-inked comic look - flat illustrations on one loud colour, retro OS windows on grid paper, torn-paper stickers, chunky butter-yellow captions, starbursts, paper grain and a 12 fps line wiggle, ending in a glitch to an end card. Use for "comic / zine / hand-drawn / sticker / retro window / digital spaghetti style" videos, illustrated inserts for a reel, sticker-type hooks and end cards, or when someone asks for this style by name.
---

# Comic ink

1080x1920 at 24 fps, no gradients, no soft shadows, nothing perfectly still. The kit holds the colours, type, springs,
wiggle, grain and glitch, so you spend your time on the idea and the drawings.

## Start

`new_project` with `template: "comic-ink"` puts the kit in `work/comic-ink` (if that template is not offered, copy this skill's
`templates/comic-ink` there). `film.py` is a starter with all three kinds of shot; `python3 film.py` writes `hf/`. Read
the docstrings in `ink_kit.py` once: they are the reference. `examples/` has three finished films, one for each kind of shot
(`python3 examples/snip.py` writes `hf-snip/`): read the one nearest to your idea, but do not reuse its duck, which is Sam's own.

## Pick the shot

| Shot | Use it for | Built from |
| --- | --- | --- |
| **A. Illustrated insert** | one idea as one picture; a cutaway in a talking reel | `field`, `add` (your drawing), `lettering`, `burst` |
| **B. Window card** | footage, a face, a screen or a demo with captions | `field(grid=True)`, `window`, `captions`, `arrow` |
| **C. Stickers + end card** | a hook or a confession, then where to go | `sticker`, `glitch`, `end_card` |

Write the film as one sentence first ("two hours of film, two snips, one good bit"). Then find the **one object that
stays on screen** while the field changes behind it. Make the form do the explaining: in a film about dead air, the
captions and the music really stop in the gaps.

## Rules of the look

- **One field colour a shot** (`yellow`, `tomato`, `blue`, `grid`, `brick`, `oxblood`), 3-4 flat fills on it. Dark field: `butter` or
  `cream` lettering. Yellow field: `tomato` with `cream`. `lime` is for the logo tile only.
- **Ink:** outlines 6-8 px, hard shadow 12-16 px down-right. Use `ink(path, fill, 8, 14)` for the main shape and 5-7 with no
  shadow for details inside it.
- **Type:** `lettering` for the two or three words that matter (display 200-220, comic 110-120 for the line above it),
  `caption` for speech (1-3 words, about 0.3-0.5 s each, hard cut), `tag` lowercase, `sticker` sentence case with the
  ellipse on the first words only.
- **Stickers** touch at the corners, tilted 1-7 degrees, 0.25 s apart, and never cover each other's letters.
- **Motion:** props pop, stickers slap, windows slide up, fields wipe from the left, everything else is a hard cut. No fades.
  Drawings run on twos; windows and captions on ones. The kit does this.
- **Pace:** something new every 0.5-1 s; a shot holds 1.5-4 s; the end card holds at least 2 s once it is built.
- A **burst** marks the punchline or sits half behind a window. One per shot, two at most.

## Draw

Drawings are SVG centred on (0, 0): `rr`, `ell`, `poly` make paths, `ink` fills and outlines them, `inkline` makes cables and
steam, `g(svg, x, y, rot, s, id=...)` groups a part so `js()` can move it. Aim for 8-20 shapes: a bold silhouette first, then
two or three telling details. Draw parts back to front.

`js()` runs every frame with `t` and must depend on `t` alone. Use `K.twos(t)` for drawn motion: reels turning, a jaw, a
playhead. Keep timings in one list that drives the picture, the captions and the cues together.

Give a scene's first elements an `at` about 0.3 s before the scene starts. They are then already in motion on the cut,
instead of the cut opening on an empty field. Do the same at time 0, so the first frame works as a thumbnail.

Real footage goes under or over the film, not inside the SVG: render it as its own layer, or use `cut_video` clips
between these shots.

## Sound

`write()` saves `hf/cues.json` from the same numbers that drive the moves. Then:

1. `make_score` with `out_dir: hf/score`, `cues_json: hf/cues.json`, `bpm: 120` (12 frames a beat) and sections that go up a level at
   each new shot, with a beat or less of 0 right before the payoff or during the glitch. `end` is the beat the last words land.
2. Run `film.py` again: it adds the score once `hf/score/score.wav` exists.

Changed a timing? Run `film.py`, `make_score`, `film.py`.

## Check, then look

1. `check_composition` must have no errors. Ignore `rotation_pivot_drift` on things that fall away and `text_occluded` during the
   glitch. The comic letters are left out of its text checks, so judging those is on you.
2. `render_composition` with `fps: 24`, then `view_frames` with `every: 0.25`, and `every: 0.042` across the glitch.
   Look for: a sticker over another's letters (even the foot of an "a"), a scene opening empty, a burst over words, two things that
   land at once, a last line under 2 s.
3. Captions sit at y 1520, as in the source style. TikTok, Reels and Shorts can draw their own text there: when a platform is named,
   move them up (`y=1400`) and lift the window to make room.

## Whose style this is

The look was studied from the public reels of digital_spaghetti, through a style sheet that measured colours, type and
motion; the fonts are close free matches, not theirs. Make new ideas, words and characters in it. Do not copy their drawings,
logo, name or "watch the full episode" card, and do not present a film as theirs.
