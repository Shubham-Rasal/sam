---
name: auto-edit
description: Put effects and captions across a talking-head cut automatically - a planned effect about every 4 seconds, keyed to what is said and kept clear of the speaker's head, with words behind the speaker, punch-ins, key-word titles, number cards, b-roll, chin-level captions and sound, then a look-and-fix loop on the render. Use for "auto edit this" or any cut that should feel edited without a brief for each graphic. For a vertical short in a caption style use short-form.
---

# Auto edit

You are the planner. Sam's tools measure the clip, the overlay kit places and checks, and you look at the
result and put right what is wrong. The loop: **read, plan, place, check, render, look, fix**.

## 1. Read the clip

1. `transcribe` and `cut_video` first (`talking-cut` skill). For a reel: `aspect: "9:16"`, `max_pause: 0.3`,
   `max_shot: 5`, and leave `focus_x`/`focus_y` out so the crop finds the face.
2. `analyze_clip` on `work/base.mp4`. It writes `work/base.analysis.json` and tells you: the head box and
   which side has room, shot changes, **numbers that are said**, words a second, and **how many effects to
   aim for**. Look at the stills sheet it returns.

## 2. Plan (rules a plan must meet)

- About **15 effects a minute** (one every 4 s); use the count `analyze_clip` gives.
- The **first effect inside 1.5 s** (the hook), and **one on the last line**.
- **Never more than 5 s** with only the speaker.
- Effects do not overlap. The same kind does not come three times running; **two full-frame cards never
  back to back**; the speaker's face stays on screen at least 40 % of the time.
- Every **number said** gets shown (`number`, a panel, or a `title`). Never show a figure that is not said.
- **Text on screen adds to the speech; it does not repeat it.** The person is already heard saying it. Show the
  figure, the comparison, the name, the consequence, a 1-4 word label or a picture of the idea; never the sentence
  being spoken. Every fact still comes from the speech. No sample text.
- **Captions only when asked for**, or on a vertical reel. Leave `f.captions()` out of anything else and offer them.
- An effect starts on (or 0.1-0.2 s before) the word it is about, and holds long enough to read.

Pick the effect by what the line is doing:

| The line | Effect |
| --- | --- |
| the big idea, once or twice a video | `behind` - huge words behind the speaker |
| a question, a turn, a label | `title` - key words clear of the head |
| a figure | `number` (count-up card) or a panel that builds as figures are said |
| a list or comparison | `bullets`, `compare`, custom `panel` |
| a thing or place being described | `broll` (see `broll` skill) |
| emphasis with nothing to show | `punch` |
| the close | `headline` to the end of the video |

## 3. Place

Write `work/build.py` with the overlay kit (see `explainer-graphics`):

```python
f = Film(f'{W}/base.edit.json', f'{W}/hf', style='edge', analysis=f'{W}/base.analysis.json',
         sfx_kit={'whoosh': ..., 'pop': ..., 'click': ..., 'impact': ...})
f.punch(0.05, 1.6)                                    # something inside 1.5 s
f.behind('idea', f.at('outperform') - 0.15, 'OUT|PERFORM')   # '|' breaks the line
f.title('why', f.at('you know why') - 0.05, 'YOU KNOW WHY?')
...
f.fill_gaps()            # punch-ins and key-word titles wherever 5 s is still empty
f.captions(keys=['providing value', 'great profit'])   # about 1 word in 7, the ones that carry the point
f.write()                # prints the plan and any "pacing:" problem
```

With `analysis` loaded: panels take the side with room (above the head or under the chin in a vertical
frame), titles keep off the face, captions sit just under the chin and switch off where a card or a low
title needs the space. `write()` prints `pacing:` lines for every rule above that is broken: fix them all.

## 4. Check, render, look, fix

1. `check_composition` on `work/hf`. Fix errors and warnings; `text_over_face` over 10 % needs a move.
   Re-check a fix with `quick: true` and `at` set to the reported times, then check once more in full.
2. `render_composition` to `exports/v1.mp4`.
3. `review_effects` with the render and `work/hf/timing.json`: three frames of every effect. For each ask:
   is the text inside the frame? readable? clear of eyes and mouth? does it say what is being said? is
   anything empty, doubled or covered?
4. Fix in `build.py` (move, shorten the words, change the kind). **Swap, do not delete**: an effect that does
   not work is replaced by another kind at that moment, or `fill_gaps()` covers it.
5. Render again and review only the changed ids. Stop after **four rounds**; tell the person what is left.

## What Sam does not do

Hand tracking (effects that follow a finger or a throw) and two-person layouts are not built. A brand kit
is colours, fonts and a logo passed as `Film(..., brand={...})`.
