# HyperFrames rules that bite

HyperFrames renders an HTML page frame by frame in headless Chrome by seeking GSAP timelines. These are the
rules a composition must follow (the kit already does; keep them when adding scene types).

- **Clips.** Every timed element has `class="clip"` (video) or is a composition host with `data-start`,
  `data-duration`, `data-track-index`. Two elements on the same track must not overlap in time.
- **Sub-compositions** live in `compositions/<id>.html` inside a `<template>`. The root element's id is `root`
  with `data-composition-id="<id>"`; the host in `index.html` has the same `data-composition-id` and
  `data-composition-src`.
- **Timelines.** Each composition creates `gsap.timeline({ paused: true })` and registers it as
  `window.__timelines["<id>"]`. Times inside a sub-composition are local (0 = its `data-start`).
- **Seek-safe only.** No `setTimeout`, `requestAnimationFrame`, CSS animations or `Math.random()` at play
  time: a frame must look the same however it is reached. Counters use a tween's `onUpdate`.
- **Do not put CSS `transform` in the style of an element GSAP tweens** (GSAP owns its transform). Use
  `transform-origin` freely. Initial states go in the tween's `from`.
- **Scope selectors** to the scene wrapper (`#<id>-all ...`), never bare tag or class selectors that would hit
  another composition.
- **Hidden at start:** an element that appears later needs its hidden state at time 0 (a `fromTo` from
  opacity 0, or inline `opacity:0`), otherwise it flashes on the first frame.
- **Text size:** keep on-screen text at 28 px or more at 1920x1080 (check warns below that). Mark tiny
  decorative text `data-layout-ignore`.
- **Media:** videos are muted except the base (`data-has-audio="true"`). Audio clips are `<audio>` with
  `data-start`, `data-duration`, `data-volume`, each on its own track when they overlap.
- **Fonts:** load from Google Fonts with `display=block` so the first frames are not in a fallback face.
- `check_composition` reports layout overflow, contrast and runtime errors; it is the gate before a render.
