---
name: explainer-graphics
description: Motion infographics, big numbers, lists, comparisons, document zooms with highlighter, b-roll inserts and word-by-word animated captions over a talking video, built as a HyperFrames project from the cut's word timings. Use for explainer / infotainment style videos (news-explainer or bold square-edged looks) and for animated captions on any talking video.
---

# Explainer graphics

Graphics are placed on spoken words, not on seconds. `templates/overlay_kit.py` turns a cut's
`base.edit.json` (from `cut_video`) into a HyperFrames project: the base video, full-frame cards, side
panels, b-roll, captions and sound effects, each keyed to a phrase.

## Set up

1. `new_project` already put the kit at `<project>/work/overlay_kit.py` (for an older project, copy
   `templates/overlay_kit.py` from this skill there). Import it; do not retype it.
2. Write `<project>/work/build.py` that imports `Film`, places beats, calls `captions()` and `write()`.
   Run it with `python3 work/build.py` (`sam_status` names the Python command; on Windows it is usually
   `python`). It prints every graphic's window; fix any it rejects.
3. `check_composition` on `work/hf`, fix what it reports, then `render_composition` (`draft` first).
4. `view_frames` on the render in the middle of several graphics before showing the person.

## The grammar (what makes it feel like a good explainer)

- **Frequency:** something changes on screen every 4-8 s. Over a 3-minute talk that is 15-25 graphics and
  b-roll inserts together, with the speaker visible in between so the face carries the trust.
- **Duration:** a graphic stays only as long as it takes to read: about 0.5 s + 0.3 s per word, 3-5 s for a
  card, 2.5-4.5 s for b-roll. `Film.hold()` enforces this; retention drops when a card outstays its words.
- **Timing:** a graphic starts on the word it illustrates (`f.at('phrase')`), a beat earlier for a card that
  wipes in (`- 0.1`). An answer line lands when the answer is said (`sub_at=`).
- **Placement mix:** full-frame cards for the big moments (claims, numbers, the "why"); side panels
  (`side='right'`) when the face matters; b-roll when the speaker describes a place, a crowd, an object; a
  document zoom when quoting a source. Do not use the same kind three times in a row.
- **Movement:** everything moves: grounds drift, cards wipe in and out, numbers count, bars race, items land
  when said. Nothing sits still for more than a second.
- **Words on screen are short and add something:** 2-6 words a card that name, count or compare what is being said,
  not the sentence itself ("RENT +38%" with a bar, over "rents have gone up by thirty-eight percent"). A card that
  repeats the voice defeats its purpose. Every fact still comes from the speech. Numbers as digits.
- **Prefer showing to writing:** a bar that dwarfs another, a diagram that builds, an object. If the picture says it,
  drop the words.
- **Captions:** only when asked for, or on a vertical reel. Word by word, the word being said on the accent colour, hidden under full-frame cards.
- **Sound:** a whoosh on every wipe, a click when a highlight lands, an impact on a big number (see `sound`).
  Pass `sfx_kit={'whoosh': ..., 'pop': ..., 'click': ..., 'impact': ...}` to `Film(...)` and every scene places its
  own sounds (whoosh on each full card, panel and b-roll; pops on bullets; clicks on highlights; impacts on numbers).
  Give only the kinds you are not placing by hand, or each lands twice. Expect roughly one sound every 3 s.

## Styles

`Film(..., style='edge')`: square corners, black borders, hard offset shadows, light-blue grid ground,
yellow accent, Archivo Black. Bold, fast, good for business and finance talk. `style='news'`: navy ground,
yellow highlighter, rounded paper with soft shadow, Montserrat; good for documentary and tech explainers.
Change tokens in `STYLES` for a brand (colours, fonts) and keep it consistent for the whole video.

## Scene types in the kit

| Call | Use it for |
| --- | --- |
| `headline(id, s, e, title, sub=, sub_at=, kicker=)` | the question, the claim, the twist |
| `number(id, s, '$400K', 'label')` | any figure worth remembering; counts up |
| `bullets(id, s, title, [(text, t_said)], side=None/'right')` | steps, reasons, a list said aloud |
| `compare(id, s, title, [(label, value, t_said)])` | this vs that, before vs after |
| `doc(id, s, key, [(mark, t_said)], manifest)` | a screenshot from `capture_page`, zooming to each highlighted line |
| `broll(key, s, path, label=)` | stock footage over the voice (from `broll`) |
| `sfx(path, t, vol)` | a sound effect at a time |
| `punch(s, e)` | a push in on the speaker (towards the head) |
| `title(id, s, text)` | 1-4 key words clear of the head; speaker stays visible |
| `behind(id, s, 'BIG|WORDS')` | huge words behind the speaker (local cut-out, cached) |
| `fill_gaps()` | punch-ins and key-word titles wherever 5 s is still empty |
| `captions()` | animated word-by-word captions |
| `captions(keys=[...])` | key phrases shown bigger on their own line |

`Film(..., analysis='work/base.analysis.json')` (from `analyze_clip`) makes panels, titles and captions keep
clear of the speaker's head, and `write()` then prints `pacing:` problems. `brand={'accent','ink','paper',
'bg','display','body','font_css','logo'}` restyles everything. For a hands-off edit follow `auto-edit`.

For a graphic the kit does not have (a diagram, a timeline, a map), write a new method in the same pattern:
inner HTML plus a list of GSAP tweens, then `self._full(...)` or `self._panel(...)`. Read
`references/hyperframes-rules.md` first.

## Checks before showing

- `timing.json` (written by `write()`): no two graphics touching without a gap of speaker, none longer than 5 s
  unless it is a document zoom following several quoted lines.
- `view_frames` at the middle of each graphic: text inside the frame, readable, not under captions.
- Every phrase you keyed exists (the kit stops with "phrase not found": numbers may be spelled out in the
  transcript, so search the words file).
