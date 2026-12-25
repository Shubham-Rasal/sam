# Sound for a known-face reel

Stock whooshes and synthesized pops sound cheap here, so `make_sfx` is not enough. The kit stacks layers instead.

## Why the kit works

- **Layers.** A hit is a felt mallet, a damped steel plate and a book thud, lined up on their attacks. The low layer
  gives weight; the middle one survives a phone speaker.
- **One palette.** Paper, steel, wood, tape and sub. Real objects, dark and dry, in one small shared room.
- **Takes.** Most effects have 2-4 versions that rotate, so a repeated cue is never the same file twice in a row.
- **Levels by role.** A hero hit is loud, a shutter is not. Change the role, not twenty gains.

## Placing cues

| Moment | Effect |
| --- | --- |
| the name, the turn, the logo (3-4 in the whole reel) | `hit-hero` |
| a word that punches | `hit`, or `hit-soft` when the line matters more |
| into the name and into the turn | `riser` with `on: "end"` |
| a change of place | `whoosh`; `whoosh-big` two or three times at most |
| photos, papers, stamps, pens, books on screen | the matching object, on the frame it lands |
| money | `bills`, `register` |
| a machine or a room | `modem`, `servers`, `powerdown`, `phone`, quiet and long |

- 50-60 cues. A first version with 97 felt busy; cutting to 51 made the hits land.
- Most cuts get no sound. A cue needs something on screen that would make it.
- Silence is a cue. Stop the music 0.3-0.6 s before the turn.
- Nothing on the character line except music pushed under water (`lowpass: 320`, `gain: -11`).

## Music

One generated track on a steady 120 BPM, cut on its beats in `music.edit`: `src` is the second in the track, `at` the
second in the film. Ask the prompt for sections at known times (sparse pulse, full beat, one-beat stop then slam,
quiet pulse, rebuild, drone, last push, one final hit) so there is something to cut to. The drop goes under the name
and again under the turn. `ride` lowers whole sections by 2-3 dB so the loud ones have somewhere to go.

## Checking without ears

- `npm run audio` prints loudness and range. -14 LUFS with a range of 4-6 LU was right for both reels made so far.
- `transcribe` the full mix: words that come back wrong are being masked.
- `docs/CUE_SHEET.<id>.md` lists every cue with its time. Then ask the person to listen.
