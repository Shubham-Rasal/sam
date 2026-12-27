---
name: sound
description: Sound effects, music beds and loudness for an edited video - whooshes on transitions, clicks and pops on text, impacts on big numbers, a ducked music bed, -14 LUFS delivery. Use when a video needs sound design or its audio levels checked.
---

# Sound

## Sources

If the person has no effects of their own, call `make_sfx`: it synthesizes `whoosh`, `pop`, `click`, `impact`
and `riser` into a folder, downloads nothing and is free to publish. Otherwise use only sounds the person has
the right to use:

- their own library, or files they give you;
- Pixabay sound effects and music (free for commercial use, no attribution needed; do not redistribute the
  files on their own);
- Freesound files under CC0 (check each file; CC-BY needs credit, avoid NC for client work).

Ask before downloading. Keep them in `<project>/work/sfx/` and list each in `CREDITS.md`. A small kit covers
most explainers: `whoosh-short`, `whoosh-long`, `pop`, `click-soft`, `impact-bass`, `typing`, `riser`,
`glitch`.

For a reel where effects carry the edit, those five sounds are too plain: `known-face-reel` comes with a kit of 27
layered effects and how to place them.

## A film with no voice

`make_score` composes an original bed on the film's beat grid and places effects on its cues; nothing is
downloaded. Sections in beats set the energy (0 silence to 4 full tune): start low, go up a level every 8-16
beats, use a beat or less of 0 right before the biggest cut, and give `end` the beat of the last line. If the
effects bury the music or vanish, change `sfx_db` by 2-3 dB. You cannot hear it: check `music.wav` against
`sfx.wav` with `measure_loudness`, and say it was measured, not listened to.

## Placement

| Moment | Sound | Volume (0-1) |
| --- | --- | --- |
| a full-frame card wipes in | whoosh, starting 0.05 s before the wipe | 0.22-0.28 |
| a panel or b-roll slides in | short whoosh | 0.2 |
| a word or item lands | pop or soft click | 0.15-0.25 |
| a highlighter sweep | soft click | 0.2 |
| a big number or the answer line | bass impact | 0.28-0.32 |
| a counter running | typing / ticks, cut to the count | 0.15 |

No more than one effect every half second, never over the first syllable of an important word, and none at
all under an emotional line. The voice is always the loudest thing.

With the kit: `Film(..., sfx_kit={'whoosh': 'work/sfx/whoosh-short.mp3', ...})` places these automatically on every
scene; `f.sfx('work/sfx/whoosh-short.mp3', t - 0.05, 0.25)` adds one by hand.

## Music

`add_music` lays a bed under a finished video: `under_db` 28 by default, measured on the loudest part of the track,
the picture untouched. Do not mix by hand and do not go under 25 unless the person asks for louder music: beds at
18-24 dB have come back as "too loud" again and again. Say the number when you show it ("the music is 28 dB under
your voice"), and that it was measured, not heard. "Lower" is 6 dB more; asked a second time, offer a version
without music. Keep the video without music: every new level starts from it.

Placed inside a composition instead, call `measure_loudness` with the track and `voice`: it gives the
`data-volume`. Pick instrumental only, start on the hook's last word or after the first card, end at the last line.
For long videos change track or energy at chapter breaks.

## Loudness

`cut_video` normalises the voice to -14 LUFS. After the final render, `measure_loudness`: -14 ±1 LUFS
integrated and true peak at or under -1 dBFS is right for YouTube, Instagram and TikTok. If effects made it
peak, lower their volumes, not the voice. A mono file is measured as it plays (from both speakers), so a mono voice
normalised with `loudnorm` needs `dual_mono=true` to land on -14. `export_for` re-normalises for each platform.
