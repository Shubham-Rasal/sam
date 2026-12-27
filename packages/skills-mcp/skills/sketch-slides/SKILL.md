---
name: sketch-slides
description: Make Excalidraw-style hand-drawn slides that a pencil draws on screen, stroke by stroke - architecture diagrams, flows, state loops, timelines and comparisons on a whiteboard. Use when the person asks for Excalidraw, sketch, whiteboard or hand-drawn slides or diagrams, a diagram that draws itself, or an animated explainer of how a system works.
---

# Sketch slides

A whiteboard film: each slide is a page of one wide board, and a pencil outlines, hatches and letters every part in
the order you wrote it. When a page is done the view moves across to the next. You write what is on the page; the
kit works out every stroke. For cards, screenshots or clips use `motion-film`.

## Set up

`new_project` with `template: "sketch-slides"` and no `sources`. The kit lands in `work/sketch`, a HyperFrames
project with two example slides. Edit `slides.js`; leave the other files alone.

## Plan the pages

- One idea a page, and a title that says it: "A cache answers before the database has to", not "Caching".
- Three to five pages. If a page needs more than about 10 shapes, split it.
- Write calls in the order you would explain them. Draw a shape first, then the arrow into it. The order is the story.
- Give each colour one meaning for the whole film (blue for audio, red for what goes wrong).
- Say it if numbers are examples, on the page. Never invent a measurement.

## Write `slides.js`

```js
slide(() => {
  title('What this page claims');
  const app = box(465, 325, 200, 115, 'blue', 'App\nlooks in the\ncache first');
  const cache = box(1010, 180, 215, 105, 'green', 'Cache\nfast, may be old');
  arrow([[app, 'top', .7], [700, 235], [cache, 'left']], { label: '1. ask' });
}, { draw: 8, hold: 4 });
```

A page is 1371x771 units with a 60 unit margin; keep the drawing between y 130 and y 740. The units are Excalidraw's
pixels, and the page is enlarged 1.4 times to fill 1920x1080. `\n` breaks a line.

| Call | Draws |
| --- | --- |
| `title(words)` | the page's claim, top left, one line |
| `box(x, y, w, h, colour, words)` | a rounded box from its top-left corner |
| `oval(cx, cy, w, h, colour, words)` | a state, from its centre |
| `diamond(cx, cy, w, h, colour, words)` | a decision, from its centre |
| `arrow(points, { label, at, dash, color, head })` | two points make a straight arrow, three or more one loose curve through them. The label sits on the line and cuts it; `at` moves it along, from 0 to 1. `head: false` leaves off the arrowhead |
| `line(from, to, { color, dash })` | a plain line: a divider or an axis |
| `strike(text)` | crosses out what `text` returned |
| `region(x, y, w, h, name)` | a dashed area around several shapes |
| `person(cx, cy)` | a stick figure, about 146 units tall |
| `text(x, y, words, { size, anchor, color })` | free text, centred on `y`; `anchor` is `'start'`, `'middle'` or `'end'` |

Every shape returns itself, so an arrow's end can be `[shape, side, along]`: `side` is `'left'`, `'right'`, `'top'` or
`'bottom'`, `along` is 0 to 1 (.5 is the middle). That leaves the gap Excalidraw leaves. A plain `[x, y]` works too.

Colours: `blue`, `violet`, `green`, `yellow`, `orange`, `red`, `pink`, `teal`, `gray`, `black`. `color` takes one of these or
`MUTE`. A shape's last argument can be `{ fill: 'solid' }` for a flat fill or `{ fill: 'none' }` for an outline.

## Keep it looking like Excalidraw

- The kit fixes line width, hatching, corners, roughness and arrowheads together. Do not change one of them, or scale one
  part of a page: the proportions are what make it look right.
- One font, one weight, no bold. A heading is only larger. Sizes are 20 for almost everything, 28 for a sub-heading and
  40 for the title.
- Words in a shape are one block at one size: the name on the first line, a few words under it. Leave empty space around
  them.
- Put side notes in `MUTE`, straight on the page, in lower case.
- Leave the layout a little loose: let boxes differ in size and sit a few units off each other's line. Curve an arrow that
  has to turn; do not build right angles.
- Leave 90 units between shapes for an arrow, and its label's width plus 90 if it has one.

## Time it

- `draw` is how long the page takes to draw: about 0.7 s a shape and 0.4 s an arrow, usually 8-15 s.
- `hold` is how long the finished page stays: 0.5 s plus 0.3 s for each word of the last line, at least 3 s.
- Set `data-duration` on `#root` in `index.html` to 0.5 + every `draw` and `hold` + 0.75 between pages. The check
  prints the right number when it is off.
- `window.PENCIL = false` in `index.html` hides the pencil and keeps the drawing.

## Check and look

1. `check_composition` on `work/sketch`. An error starting `sketch:` names words that do not fit or a wrong duration.
   A `canvas_overflow` note is only the next page waiting off screen.
2. `render_composition` at `draft`, then `view_frames` at the end of each page's hold. Look for labels touching lines,
   arrows that miss their shape and anything past the margin.
3. Fix, then render `looks` at 60 fps; quick strokes need the frames.

The film is silent. Add music or a voice with `sound` if the person wants it.

The lettering is Excalifont (SIL Open Font License, `Excalifont.LICENSE.txt`) and the shapes are drawn with rough.js (MIT,
`rough.LICENSE.txt`), both as in Excalidraw. The font covers Latin letters; other scripts fall back to a system font.
