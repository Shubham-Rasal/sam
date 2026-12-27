# What kept going wrong (sessions up to 27 December 2026)

Read: 270 Claude Code transcripts on this Mac (every tool error and every message from the person; about 14 long Sam
sessions in detail), 8 Codex sessions about Sam, OpenCode's two (nothing in them). Not read: Cursor and Gemini stores,
which exist on this Mac, and any other machine.

| Failure | How often | Cause found | Case |
| --- | --- | --- | --- |
| "Where is the video? Give me the full path" | 9 messages | relative paths; the skill said only "the path" | every `sam` case |
| Music too loud, again and again | about 8 messages | skill said 18-24 dB under the voice; nothing measured music against voice | `quiet-music`, `music-lower` |
| Sam's tools passed over for hand-written ffmpeg, OpenCV, numpy | most long sessions | agents saw tool names only; no tool for sync, exposure or music | `sync-clean-contrast`, `small-copy`, `quiet-music` |
| Pacing: too fast, or nothing moving | 6 messages | no reading-time rule | `cold-viewer`, `film-build` |
| A film only insiders follow | 4 messages | no rule about a viewer with no background | `cold-viewer`, `film-build` |
| Too much text; text that repeats the voice; captions nobody asked for | 3 and 2 messages | two skills asked for the speaker's own words | `screen-text`, `cold-viewer` |
| Overlapping elements called clean | 2 messages | `check_composition` reached the agent as `{"exitCode":1}` and nothing else: Claude Code shows only the structured part of an answer. Agents ran the CLI by hand and cut its output with grep or head | `tool-answers-seen`, `layout-errors`, `film-build` |
| "No silence detected", then about 40 edits by hand | 1 session | the bridge read `silentSections`, the detector returns `sections`; fixed -50 dB level | `editor-cut-silences` |
| Gaps closed by moving clips one at a time | 2 sessions | closing a gap was never offered to agents | `editor-delete-and-close`, `editor-timed-comments` |
| Word times of a re-listened stretch run away | 1 session | the start offset was added again for every word | `tool-relisten-clock` |
| Voice 3 dB hotter after a render | 1 session | a mono file was measured as one speaker | `tool-voice-level` |
| Upload kit without tags | 3 messages | not in the skill | `upload-kit` (did not fail again) |

Not covered: taste ("not this style"), b-roll downloads refused with 429 (needs the network), ragged background removal,
"cut this word" in the editor (needs transcripts), OpenCode shown as ready with an expired key.

## Scores (27 December 2026, medium effort; old = 8a67c4d, new = 3252895)

| | Old | New |
| --- | --- | --- |
| Checks passed, Opus 5.6, all cases | 173 of 242 (71%) | 239 of 242 (99%) |
| The same without the "full path" check | 173 of 218 (79%) | 215 of 218 (99%) |
| Trials with every check passed | 4 of 46 | 44 of 46 |
| Opus 5.5, seven cases twice | 52 of 72 (72%), 1 of 14 trials | 71 of 72 (99%), 13 of 14 trials |

Three trials a case (tool cases once), so a difference of one trial is noise. `upload-kit` never failed on the old
tooling, and `screen-text`, `layout-errors` and `music-lower` failed only on the path: those complaints were not reproduced.

The changes were then moved onto a newer master (6a9cbde), which had already fixed `remove_silence` on its own. One trial
a case there: `results/master.json` is that master on the 12 quicker cases, `results/merged.json` the same code with these
changes on all 18.
Commits 3252895 and 6213675816, named in the result files, were squashed into the one that added this folder.
