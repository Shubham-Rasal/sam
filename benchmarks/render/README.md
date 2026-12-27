# Render and edit benchmark

Times SAM, HyperFrames and Remotion making the same films on the same computer.

```bash
cd benchmarks/render
node run.mjs            # about 1 to 2 hours; waits for a quiet computer
node verify.mjs         # are the pictures the same?
node report.mjs         # the table
```

It needs `media.json` (paths to a talking clip with word timings, four 4K clips and sixteen small clips; not in git
because the footage is not ours to publish), and `gsap.min.js` and `sans.ttf` in `.work/assets`. `SAM_DIR` picks which
checkout of SAM is timed, `BENCH_WORK` where the work files go.

## What SAM is here

SAM has no renderer of its own, so it is timed in the two ways people use it:

- **SAM (agent tools)**: the MCP server. `cut_video` cuts with ffmpeg, `render_composition` draws graphics with
  HyperFrames.
- **SAM Mac app**: the export button, which is Remotion's `renderMedia` on SAM's own timeline component.

Where a film has no cuts and is rendered in full, SAM's agent tools and HyperFrames do the same work, and a gap between
them is SAM's overhead or noise.

## Films

| Name | What makes it hard |
| --- | --- |
| `launch` | 260 glowing particles, three 90 px blurs, 14 cards in 3D, letters that blur in one by one |
| `talk` | 11 cuts from 1080p60, punch-ins, word-timed captions, music |
| `grade4k` | 4K camera footage: grade, crossfades, 3D picture-in-picture, moving grain |
| `wall` | sixteen videos at once under a 3D camera move |
| `roughcut` | the edit alone: 11 cuts, no graphics |
| `music` | the finished talk with other music |

`scene.js` draws the picture for both HyperFrames and Remotion, so they paint the same DOM.

## Rules

- 1920x1080, 30 fps, H.264, every tool on its default quality and worker settings.
- The time is the whole command, from start to finished file. Remotion's includes its bundle step, as in
  `npx remotion render`. The Mac app's does not, because the app ships its bundle.
- One render at a time. A run starts once the rest of the computer uses under 2 of its cores, and counts only if that
  stayed true on average; it also waits for enough free disk. Disturbed runs are kept in `results.jsonl`, marked, and repeated.
- The tool that goes first changes every round. The table shows the median.
- Every run is a first render: HyperFrames' cache of extracted frames and SAM's record of finished pictures are
  emptied before it. The music swap keeps what the talk left, as in real use.
- Waiting for another program's render (SAM's job queue, HyperFrames' lock) is turned off, so it is never counted.
- SAM's voice clean-up and loudness steps are off, because the other two leave the sound alone.
- The Mac app cannot make `launch` and `wall`. Its `grade4k` has no grain, vignette, tilt or animated titles, so it does
  less work there than the others.
