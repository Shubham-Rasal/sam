# Known-face reel

A 73-second documentary reel about someone everybody recognises: hook, reveal, rise, twist, open loop. One subject file drives every cut, caption, sound effect and music edit, in 9:16 and 16:9. Comes with one worked example, `jeff-bezos`.

Needs Node 22.18+, ffmpeg and whisper.cpp (Sam sets those up). Rendering uses [Remotion](https://remotion.dev/license): free for individuals and companies of up to three people, a paid licence above that.

```bash
npm install
npm run sfx                              # build the effects from the shared layers
npm run new -- satya-nadella "Satya Nadella"
```

## One reel, step by step

1. **Story.** In `src/subjects/<id>.ts`, answer `preflight`, rewrite `segments`, and point each shot's `cue` (and any `on:`) at words in your new script.
2. **Pictures.** In `src/subjects/<id>.assets.json`, set Wikimedia Commons file names and Mixkit clip slugs, then `npm run assets -- <id>`. Anything you changed is fetched again. Photos marked `"cutout": true` get their background removed on this computer.
3. **Scratch read, free.** `npm run voice -- <id> --draft` uses your computer's own voice (Linux needs `espeak-ng`), then `npm run audio -- <id>` and `npm run check -- <id> --draft`.
4. **Look.** `npm run stills -- <id>` puts every shot on a contact sheet in `out/stills/`. `npm run studio` plays it.
5. **Real read, paid.** `ELEVENLABS_API_KEY=... npm run voice -- <id> --force` makes the narrator, the character line, the sign-off and the music. `--dry-run` prints what would be sent. `--only main,quote` limits it.
6. **Music.** A new track has its own structure: set `music.edit` so its drop lands on the name, and `src` points at the right second of the track.
7. **Mix, check, render.** `npm run audio -- <id> && npm run check -- <id> && npm run render -- <id>` writes `out/<id>-9x16.mp4` and `out/<id>-16x9.mp4`.

`npm run build -- <id>` runs all of it and skips what is done.

No ElevenLabs account? Record the lines yourself as one take per voice, save them as `public/subjects/<id>/audio/raw/vo.mp3`, `quote.mp3` and `signoff.mp3`, and put a track you have the rights to at `raw/music.mp3`.

### What `check` refuses

- A hook that hits fewer than 2 of paradox, contrarian take, curiosity gap
- A hook that says the subject's name
- Any empty or TODO editorial answer
- A cue the script never says, a missing asset, or an unknown scene
- A picture on disk that is not the one in the manifest
- A photo from another reel left in a `portrait-*` or `handshake` slot
- No music, effects or mix (only a warning with `--draft`)

## How timing works

There are no frame numbers to maintain. `build-vo` finds when each word is spoken, and shots start on phrases:

```ts
{ cue: "every bank on", scene: "PaperWords", in: "flash", props: { ... },
  sfx: [{ id: "shutter", on: "bank", gain: -8 }] }
```

Words are timed with Sam's speech model. On its own it puts most words within 0.1 s and a few up to 0.4 s off. For tighter hits, also put `ggml-small.bin` and `ggml-base.en.bin` from [whisper.cpp's model page](https://huggingface.co/ggerganov/whisper.cpp) in `models/` (about 620 MB): every model then votes on every word.

Change the voice and everything moves with it. `at` on a segment pins a line to a second; remove it and the line follows the previous one.

## Sound effects

Each of the 27 effects in `scripts/sfx-kit.mjs` is two or three layers (a drum, a damped steel plate and a book thud, for example), levelled by role and placed in one shared room. The raw layers live in `~/.sam/reel-sfx`, so every reel on this computer shares them.

- `npm run sfx:generate -- --dry-run` lists what is missing. Without `--dry-run` it makes them with ElevenLabs, once.
- Or drop in your own recordings under the same names. A file in `public/sfx/src/` wins over the shared one.
- Do not publish the raw layers. ElevenLabs' terms allow them inside a finished video, not as separate files.
- Change a recipe, then `npm run sfx` and `npm run audio -- <id>`. It takes seconds and costs nothing.
- `off` moves a cue in seconds, `gain` changes it in dB, and `ride` on a music piece raises or lowers the whole mix there.

## Where things are

| path | what |
|---|---|
| `src/subjects/<id>.ts` | script, voices, music edit, caption colours, shot list |
| `src/scenes/` | 33 scenes, one file each. `Clip` does most of the footage work |
| `src/components/` | captions, transitions, grades, grain and paper, kinetic type |
| `scripts/sfx-kit.mjs`, `sfx-prompts.mjs` | the effect kit, and what each layer is |
| `docs/BROLL_PROMPTS.md` | prompts for generated clips, for shots stock does not have |
| `docs/VO_SCRIPT.<id>.md`, `docs/CUE_SHEET.<id>.md` | written by `npm run audio`: script to paste, every cue with its timecode |
| `docs/CREDITS.<id>.md` | written by `npm run assets`: photo credits to paste into the post |
| `public/subjects/<id>/audio/stems/` | voice, music and effects stems |

## Before you post

- Paste the photo credits from `docs/CREDITS.<id>.md`. The CC BY and OGL photos require it.
- Set `brand.name` and `showName` in the subject file, and swap the path in `src/scenes/Logo.tsx`. The mark there is a placeholder.
