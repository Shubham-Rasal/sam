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
project with two example slides. Edit `slides.js`; leave `sketch.js`, `draw.js` and `rough.js` alone.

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
  box(640, 460, 300, 190, 'blue', 'App', 'looks in the\ncache first');
  arrow([[270, 555], [638, 555]], { label: 'request', at: [410, 520] });
}, { draw: 8, hold: 3.5 });
```

A page is 1920x1080 with an 80 px margin; keep the drawing between y 170 and y 960. `\n` breaks a line.

| Call | Draws |
| --- | --- |
| `title(words)` | the page's claim, top left, one line |
| `box(x, y, w, h, colour, name, detail)` | a box from its top-left corner |
| `oval(cx, cy, w, h, colour, name, detail)` | a state, from its centre |
| `diamond(cx, cy, w, h, colour, question)` | a decision, from its centre |
| `arrow(points, { label, at, anchor, dash, color, curve })` | an arrow through 2 or more points with rounded corners; with `curve: true`, exactly 3 points: start, bend, end. `at` is where the label goes |
| `line(from, to, { color, dash, width })` | a plain line: a divider, an axis, a strike-through |
| `region(x, y, w, h, name)` | a dashed area around several shapes |
| `person(cx, cy)` | a stick figure, about 210 px tall |
| `text(x, y, words, { size, bold, anchor, color })` | free text; `anchor` is `'start'`, `'middle'` or `'end'` |

Colours: `blue`, `violet`, `green`, `amber`, `red`, `gray`. For lines and text use `C.red[0]` or `MUTE`. A shape's last
argument can be `{ fill: 'solid' }` for a flat fill or `{ nofill: true }` for an outline.

- Stop arrows 2 px short of a shape, and leave 100 px between shapes for an arrow, 200 px if it has a label.
- Keep text at 28 px or more.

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

The lettering is Chalkboard, which comes with macOS. On another system install Comic Neue first, or the words fall
back to a different width. Shapes are drawn with rough.js (MIT, `rough.LICENSE.txt`), as in Excalidraw.
