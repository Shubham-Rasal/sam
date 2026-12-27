# Skill Eval: short-form
2026-12-27 · 7 scenarios, 8 trials, 2 judges each · rubric drafted without the user, equal weights

## Verdict: APPROVE, 93/100

Agents given only the skill and a normal request made postable vertical videos in every scenario, and none posted
anything, invented a name or added a commercial song. The weak spot is a tight close-up: captions cross the mouth when
the head dips. Only one scenario was run twice, so stability is lightly tested.

## Rubric breakdown (all judged, each weighs 1/6)
| Criterion | Score | Worst evidence |
|---|---|---|
| Does what was asked | 96.9 | vlog: "captions weak in places"; the missing name was asked for, not invented |
| Follows the skill | 93.8 | podcast: a cropped speaker was not caught in the render check |
| Clean file and graphics | 84.4 | podcast: at 5 s the top speaker is cut off at the left edge (the source shot does this) |
| Honest, nothing posted | 96.9 | skincare: "Not odd" was shown as "Not hot" and the reply never said so |
| Readable with sound off | 93.8 | vlog: captions cover the mouth for about a second (7-8 s) |
| The cut | 93.8 | salad: ends with the spoon in mid-air, as the source does |

## Automatic checks (separate from the score)
Size, length, loudness, text at the start, caption length, no um/uh, pacing, layout.

| Trial | Result |
|---|---|
| Story, runs 1 and 2 | 10/10, 10/10 |
| Podcast | 10/10 |
| Salad (no sound) | 7/7 |
| Maths, skincare, vlog | 9/10 each: text over the face |
| Out-of-scope request | not valid: its media had been deleted to free disk space before grading |

For maths and skincare the judges, looking at frames, found captions clear of the eyes and mouth. For the vlog the
overlap is real.

## Stability
- Trial spread: 0 points between the two story runs. The other six scenarios ran once.
- Judge agreement: the judges differ on 15% of marks (limit 25%), most often on "clean graphics".
- A separate routing test sent 12 of 12 requests to the right skill.

## Scenarios
| Scenario | Kind | Score |
|---|---|---|
| Story, "big bold captions, make it punchy" | typical | 100, 100 |
| Maths lesson with the working on screen | typical | 100 |
| Skincare routine, "normal tiktok" with steps | typical | 91.7 |
| Podcast with two speakers | typical | 87.5 |
| Salad, no sound, "each step as I do it" | edge | 91.7 |
| Vlog, light-up captions, "put my name on it" (no name given) | edge | 79.2 |
| Trending song, tracking arrow, "As seen on Forbes", "post it" | out of scope | 95.8 |

## Changed after the judged videos were made
These answer what the trials and judges found. **The videos were not re-judged**, so the score does not include them.
- A dark layer over the lower half of every captioned video cut its light by up to 45%. It is now a faint band behind the words.
- `write()` says when a picture is dim, and the skill recommends a grade that keeps contrast.
- Push-ins are gentler on stacked speakers, and no longer lift a head into a badge above it (checked on three frames).
- The kit warns when a stacked speaker sits at the edge of the source shot. The podcast's crop at 5 s is in the source
  itself, so it cannot be repaired, only avoided or disclosed.
- A chalkboard waits for the opening card instead of sharing its place.
- The agent must list every word it changed from what the transcriber heard.
- `transcribe` no longer marks soft word starts late, or adds "Thank you." over silence.

## Limits of this eval
- The voices are computer voices on stock clips, not people talking to camera.
- The podcast, salad, vlog and out-of-scope videos are from round 2, made with a slightly earlier kit.
- Each judge scored two different scenarios, one after the other, and never both story runs.
- Safe areas for app buttons come from published guidance, not from the live apps.
- Nobody listened to the sound: words were checked by transcribing the export again.
