---
name: known-face-reel
description: Make a fast 73-second documentary reel about a famous person or company from nothing but a name - researched script, ElevenLabs or recorded narration, licensed photos and clips, kinetic captions, a cut every 1-2 seconds, layered sound effects and music, in 9:16 and 16:9. Use for "make a reel about <known person>", viral business or history explainers in the Dimon/Bezos style, or a new subject on this template. No talking clip needed.
---

# Known-face reel

A finished Remotion project where one file holds the whole story. Every shot starts on a spoken phrase, so a new
script or voice re-times the cuts, captions, effects and music by itself. It is the one Sam job that renders with
Remotion instead of HyperFrames: `check_composition` and `render_composition` do not apply.

## Start

1. `sam_status`, then `new_project` with `template: "known-face-reel"` and no `sources`. The reel is in
   `<project>/work/reel`. (Older Sam: copy this skill's `templates/reel` folder there.)
2. Ask once, before spending or downloading anything:
   - `npm install` and the first render download about 700 MB (Remotion and its browser).
   - Photos come from Wikimedia Commons, clips from Mixkit's free licence.
   - The real voice, the music and the first set of effects need an ElevenLabs key and spend credits. A free draft
     with the computer's own voice comes first either way.
   - Remotion is free for individuals and companies of up to three people; larger companies need its licence.
3. `npm install`, `npm run sfx`, then `npm run new -- <id> "<Full Name>"`. Read the project's `README.md` for every
   command and `src/subjects/jeff-bezos.ts` as the worked example.

## 1. The story decides everything

Do not touch a shot until these hold. They are the `preflight` block, and `npm run check` refuses the reel without them.

| Test | Pass |
| --- | --- |
| Known face | Someone scrolling recognises them in half a second |
| Stakes | Money, power or ruin, with a number and a year |
| Tension | The same trait that made them is the one they were mocked for |
| Hook | Two of three: paradox, contrarian take, curiosity gap |
| Name | Withheld from the hook; it lands at 9-10 s on the biggest hit |
| Slippery slide | One line after the name that makes stopping feel like missing out |
| What, not how | What they did gets the time. How gets one line |
| Open loop | The last line makes it bigger than them, and does not close |

Shape: hook 0-6 s, character line 6-9, name 9-16, the party everyone joined 16-30, the crash and the other way 30-42,
"boring" 42-50, the payoff year 50-60, today 60-68, open loop, logo. About 215-240 words.

**Every fact gets looked up.** Find a source for each number, date and quote before it goes in, and keep the list.
If a source disagrees with the script, change the script.

## 2. People and pictures

- The subject appears only in real, licensed photos. Never generate or alter a real person, or place them somewhere
  they were not. Grading, cropping and a cutout on a drawn background are fine.
- No invented quotes or headlines. A made newspaper carries the narrator's line, and a real cover line carries its
  source and date. The `quote` voice is an invented character: do not imitate the subject's voice.
- Set Commons file names and Mixkit slugs in `<id>.assets.json`, then `npm run assets -- <id>`. It refuses clips that
  are not under the free licence and writes the credits to paste into the post.
- You need about 4 portraits (2 with `cutout`), 12 photos and 15 clips. Name every photo of the subject `portrait-*`
  so `check` can catch one left over from another reel. Look at each cutout: the matte can leave holes in pale shirts.

## 3. Shots

Rewrite `segments`, then point each `cue` and `on:` at words in the new script. Pick scenes from
`references/scenes.md`.

- A cut every 1-2 s, about 55 shots. Half are `Clip`; never two designed scenes of the same kind in a row.
- Captions are 1-2 words, centred. Colour about one word in six: red for danger, cyan for places and things, yellow
  for money and the turn.
- When a scene draws the line itself, set `caption: false`. Never show the same words twice.

## 4. Sound

Read `references/sound.md` before placing cues. The short version: 50-60 effects, most of them quiet; three or four
big hits; music that stops dead before the turn; nothing at all on the character line.

## 5. Draft, look, then pay

```
npm run voice  -- <id> --draft     # free computer voice (Linux needs espeak-ng)
npm run audio  -- <id>             # time the words, mix, write the cue sheet
npm run check  -- <id> --draft
npm run stills -- <id>             # contact sheets in out/stills
```

If a hit lands off its word, nudge that cue with `off`, or add the two small speech models the README names.

Open every contact sheet, in both formats. Look for type over a face, a face cropped at the eyes, two designed scenes
that look alike, a caption repeating the scene's own words, and a picture that does not match its word. Show the person
the sheets and the script, and change what they say.

When they agree to the credits: `npm run voice -- <id> --force`, re-point `music.edit` at the new track, then
`npm run audio`, `check` and `render`. Pick voices the person's account can use; the IDs in the example are a start.

## 6. Before you hand it over

- `measure_loudness` on both files: -14 LUFS, true peak under -1.
- `transcribe` the finished 9:16 file and compare it with the script. A line that comes back wrong is usually buried
  under an effect: lower the effect, not the voice.
- `view_frames` with `every: 0.5` over the finished file.
- Copy the renders to `exports/v1-9x16.mp4` and `exports/v1-16x9.mp4`, and `docs/CREDITS.<id>.md` to `CREDITS.md`.
- You cannot hear it. Say it was measured, not listened to, and ask for a listen to the hook, the name and the turn.
