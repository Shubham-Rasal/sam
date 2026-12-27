---
name: short-form
description: Turn a clip into a vertical short for Reels, TikTok or YouTube Shorts in a named look - bold, pop, stack, native, karaoke, serif or neon captions timed to the words, plus a hook card, two stacked speakers, numbered steps, question card, chalkboard working, lower third, on-air badge and a live waveform. Use for "make a reel / short / TikTok", podcast clips, UGC, cooking, coaching, teaching, street interviews, vlogs, or captions in a certain style on a vertical clip. For wide explainers use explainer-graphics.
---

# Short-form

One idea, 15-45 seconds (less when the clip is short: never pad), readable with the sound off. The kit does the layout: it keeps text off the face and out
of the area the apps cover. You choose the moment, the look and the words that matter.

## 1. Find the short

1. `new_project`, then `transcribe`. Read all of it. (No sound, or no speech: skip to the cut.)
2. Choose **one** moment that makes sense to someone who has seen nothing else: a claim, a story with a turn, a
   how-to. From a long recording, pick the best one, make it, and list one or two others with their times.
3. **Start on the strongest line.** Cut "so, um, okay, let me think", greetings and set-up. If the best line comes
   later, put it first, as long as it is not then heard twice in a row.
4. **End on the payoff**, right after its last word. Do not trail into "anyway, yeah".
5. Cut fillers (um, uh, "like" as a filler), restarts and repeats by leaving them out of the ranges. Do not change
   what the person means: never join half of one answer to half of another. A repeat
   someone asks for ("say that again") is not a mistake.
6. Start and end ranges at a pause. A word that runs straight into the next one cannot be lifted out cleanly: keep both.

## 2. Cut

`cut_video` to `work/base.mp4` with `words_json`, `max_pause: 0.3`, `max_shot: 5`, and `focus_x`/`focus_y` left out so
the crop finds the face:

- **One person:** `aspect: "9:16"`. If the face already fills the frame, `punch_in: 1`.
- **Two people in one wide shot:** `aspect: "16:9"`, `punch_in: 1`, `max_shot: 0`. Then `stack_speakers` (below).
- **No speech** (cooking, a process): find each step with `view_frames` (`every: 1`, then `times` at `width: 1280`
  where the hands are small), cut out the
  waiting (`punch` in on the hands where they are small), and leave `words_json` out. Cut `aspect: "4:5"`, `punch_in: 1`, then `make_room` (below), so the step cards never
  cover the hands.
- **Teaching with a board:** the same `4:5`, with `words_json`, then `make_room(..., top=420)`.
- **Sound from a separate mic or phone:** pass it as `audio: {path}`; `cut_video` lines it up. **Picture that gets lighter and
  darker by itself:** `steady_exposure: true`.
- **Dark or flat picture:** add a `grade`: `curves=all='0/0 0.25/0.33 0.5/0.72 1/1',eq=saturation=1.05` lifts it and keeps
  the contrast (gamma alone turns it grey). Look at a frame: the bright parts should look bright, because captions make
  a dim picture look dimmer. `write()` says when it is still dim. Say you did.

Then `analyze_clip` on `work/base.mp4`. It writes `work/base.analysis.json`, which the layout needs. With `make_room`, run
that first (`python3 -c`, in `work/`) and analyse `base.room.mp4` instead. Stacked speakers need no analysis.

## 3. Choose the look

Pick from what the clip is, unless the person named a style. One look for the whole short.

| The clip | Look | Add |
| --- | --- | --- |
| Business or money advice | `bold` | `hook`, colour the figure or the offer |
| Story time | `pop` | `hook`, `punch` on each turn |
| Coach, motivation: few words, heavy | `stack` | `behind` once, on the line that matters |
| UGC, routine, review | `native` | `hook`, `steps` when it is a routine |
| Vlog, fast talk, "light up as I talk" | `karaoke` | `hook`, unless the first line is one |
| Quote, reflective, cinematic | `serif` | nothing else |
| Gaming, reaction | `neon` | `punch(scale=1.35)` on the reaction |
| Podcast, one speaker | `pop` | `wave`, `badge('ON AIR')` only if it is a show |
| Podcast, two speakers | `pop` | `stack_speakers` |
| Tips, "three rules" | `bold` | `steps` |
| Cooking or how-to, no speech | `pop` | `make_room`, `steps` |
| Teaching with working | `pop` | `make_room(top=420)`, `board` from the first line said to the end |
| Street interview, Q&A | `pop` | `question`, up while it is answered |
| News, expert | `pop`, `accent='#ffffff'` | `lower_third` with the real name and role |

## 4. Build

`new_project` put `short_kit.py` and `overlay_kit.py` in `work/`. Write `work/build.py`, and run it with `python3`
(`sam_status` names the Python command; on Windows it is usually `python`):

```python
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
from short_kit import Short, stack_speakers, make_room

f = Short('base.edit.json', 'hf', look='bold', analysis='base.analysis.json')
f.hook('One offer beats five', e=2.8)                 # on the first frame, 3-8 words
f.captions(hot=['one offer', 'a year'],               # 1 word in 6 or so: the ones that carry the point
           fix={'cloud code': 'Claude Code'})         # what the transcriber misheard
f.punch(f.at('sell it'))                              # push in on a turn
f.fill_gaps()                                         # push in wherever the picture has stood still too long
f.write()
```

`f.at('phrase', after=0)` is the second a phrase is said, spelled as in the transcript ("90", not "ninety").

| Call | What it puts on |
| --- | --- |
| `hook(text, e=, kicker=)` | the promise on a card, from the first frame |
| `captions(hot=, fix=, breaks=, max_words=, size=)` | the look's captions; figures are coloured without asking; um and uh are dropped. `breaks=['who changed']` starts a new caption after that phrase |
| `question(text, e=)` | a question card at the top, up while it is answered |
| `steps(title, [(text, t)], e=)` | a numbered card at the top that changes with each step |
| `steps(..., grow=True)` | the whole list building up over the lower half, in place of captions: only when nothing is happening there |
| `board([('2x = 6', t)], e=)` | chalkboard, line by line, 3-4 lines at most. To name the operation write `2x = 6 ← take 4`, short: the longest line sets the size of all of them. After a `hook` it waits for the card to leave. Above the head when there is room, with captions still running below; otherwise it takes the captions' place |
| `lower_third(name, role, s=)` | who is speaking |
| `title(id, s, text)` | 1-4 key words at the top |
| `badge(text, live=)`, `wave()`, `progress()` | corner label, waveform of the real sound, progress line; at most two of the three |
| `behind(id, s, 'WORD')` (captions wait while it is up, so it says all of that line; not with a `badge`), `punch(s, e, scale)`, `broll(...)`, `number(...)` | from the overlay kit |

Two speakers: look at the wide cut with `view_frames` (`every: 2`) and read off where each face is, 0-1 across and
0-1 down. The one who speaks first goes on top. If the camera or the people move, give several points, `(seconds, x, y)`, and the crop follows:

```python
f = Short(stack_speakers('base.edit.json', top=(.22, .32), bottom=[(0, .70, .36), (12, .64, .36)], zoom=1.1), 'hf', look='pop')
```

Captions sit on the bar between them. A `hook` goes there too, so the captions wait for it: keep it to 3-6
words, about 2.5 s, so the first frame says what the clip is about.

Room for cards above a person who fills the frame, or whose hands matter: cut `4:5`, then

```python
room = make_room('base.edit.json')                    # writes base.room.mp4: the picture lower, a soft band above it
f = Short(room, 'hf', look='pop', analysis='base.room.analysis.json')   # from analyze_clip on base.room.mp4
```

`accent='#ff5a3c'` changes the colour. `platform='tiktok' | 'reels' | 'shorts'` when it is for one app only.
For sound effects run `make_sfx` and pass `sfx_kit={'whoosh': 'sfx/whoosh.wav', 'pop': 'sfx/pop.wav'}`: cards then make a
soft sound. None on `serif`. The default caption size is the look's; raise `size` only with a smaller `max_words`.

**The words on screen**
- The hook says what the viewer gets, using what is really said in the clip. No claim, figure or name the speaker
  did not give. It is not the first caption again: if the first line is already the hook, leave `hook` out.
- Steps are 2-5 words each, timed at the moment the step is announced ("step two"). Every step shown must be said, or be visible.
- A claim the person asks for ("as seen on ...") goes on in plain words, never a logo, and you tell them it must be true.
- Never invent a name or a role for `lower_third`: ask, or leave it out and
  tell the person what you need. A name alone is fine: `lower_third('Maya', '')`.

## 5. Check, render, look

1. Read what `write()` prints. Act on each `pacing:` line, and **proofread the caption list** against the
   transcript: names, figures, words that make no sense in context. If a word is unclear, re-listen with `transcribe`
   `from`/`to`; then use `fix`. Keep a list of what you corrected for step 6.
2. `check_composition` on `work/hf` (it can take some minutes). Fix errors, re-check with `quick: true` and `at` set to the
   reported times, then once more in full. An `outside_safe_zone` warning about a badge, a
   name tag or a word behind the speaker is fine. On captions or a card it is real: `write()` will have said that the
   face left no room.
3. `render_composition` to `exports/v1.mp4`, then look at all of it: `view_frames` with `every: 1`. Check that the first
   frame works as a cover, no text is on a face, no word is cut off, the last line is up long enough to read,
   and stacked speakers are both framed.
4. Listen the only way you can: `transcribe` the export. Its words must match what you meant to keep; a word that comes
   back damaged or missing was clipped, so widen that range by 0.1-0.2 s and cut again.
5. `measure_loudness`: about -14 LUFS (not for a clip with no sound).
6. Show it: the path, the length, the look and why, what you cut, **every word you changed on screen from what
   the transcriber heard** ("it heard 'not odd', I wrote 'not hot'"), any figure or name to confirm, a caption to
   paste, and other moments worth making. "Another style" is one word in `build.py` (`look=`): offer it.

## What it does not do

It does not post: give them the file and a caption to paste. No tracking of a moving hand or object, no more than two stacked speakers, no music unless asked (then lay one
under the finished short with `add_music`: their track, or one from `make_score`; never a commercial song: the person adds a trending one in the app). A face that fills
the frame leaves little room: captions get small and `wave` is dropped. Say so, and suggest a wider take.
