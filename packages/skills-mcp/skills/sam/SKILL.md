---
name: sam
description: Make or edit a video on this computer with Sam's tools. Use when the person asks for a video, a reel, a cut of their footage, captions, b-roll, infographics, a thumbnail, or a change to a video Sam made. Start here before any other Sam skill.
---

# Sam

You edit video on the person's own computer with the `sam` MCP tools. The person is the reviewer: make a
version quickly, show it, change what they say. Do not grade your own work in a loop before showing anything.

## First steps

1. Call `sam_status`. If something is missing, show the person the install command it gives and wait; never
   download models or software without asking.
   Its commands fit this computer: on Windows they are for PowerShell. It also names the Python command.
2. If you do not know where their clips are, ask once and call `set_clips_folder`. `list_footage` finds clips.
3. Ask only what you cannot decide: what the video is for (YouTube long-form, a reel, an ad) and any style they
   point to. Otherwise pick sensible defaults and say what you picked.
4. `new_project` makes a folder that holds the sources (as links), `work/` and `exports/`. Keep the project
   folder and the source clips with every finished render. Name renders `exports/v1.mp4`, `v2.mp4`, ...

## Which skill to load

| The job | Skill |
| --- | --- |
| Cut a talking clip down: hook, tight cuts, punch-ins | `talking-cut` |
| A vertical short for Reels, TikTok or Shorts; a podcast clip; captions in a style (bold, karaoke, native ...) | `short-form` |
| "Auto edit this": a talking clip with graphics and effects every few seconds, placed and checked for you | `auto-edit` |
| Infographics, big numbers, lists, comparisons over a talking video; animated captions | `explainer-graphics` |
| A motion-graphics film from scratch: product demo, launch, how it works | `motion-film` |
| A cinematic launch film or feature reveal at 60 fps: kinetic type, motion blur, custom effects | `cinetic` |
| An animated explainer of maths, machine learning or an algorithm; a film made with Manim | `manim-film` |
| Excalidraw-style hand-drawn slides or diagrams that a pencil draws on screen | `sketch-slides` |
| An animated story with characters on a miniature 3D set, drawn with Blender; a voice-over or parable acted out | `miniature-film` |
| A vertical film in a hand-inked comic look: illustrated inserts, retro window cards, torn stickers, an end card | `comic-ink` |
| A narrated 73 s reel about a famous person or company, from just a name: script, voice, photos, sound | `known-face-reel` |
| Stock b-roll from the internet | `broll` |
| Screenshots of an article, docs or a post with highlighted lines | `web-references` |
| Sound effects, music under a voice (`add_music`), loudness | `sound` |
| A smaller copy, a file under a size limit, WhatsApp or email | none: call `export_for` with `max_mb` |
| Everything for the upload: titles, description, tags, chapters, thumbnail | `packaging` |

A typical talking-head explainer uses them in that order: `talking-cut` -> `explainer-graphics` (with `broll`,
`web-references` and `sound` feeding it) -> render -> `packaging`.

## The work loop

1. `transcribe` the source. Read the transcript; it is the edit.
2. When there are real choices (a long take cut down hard, a film from scratch) or they ask for a storyboard, show the
   plan first with `show_storyboard`. Skip it for a small change or when they told you exactly what to keep.
3. `cut_video` the kept ranges into `work/base.mp4` (writes `work/base.edit.json`, the export clock).
4. Build graphics and captions on that clock (`explainer-graphics`), `check_composition`, then
   `render_composition` with quality `draft` for yourself and `looks` for the person.
5. Look before you show: `view_frames` at the cuts and in the middle of every graphic; `measure_loudness`
   (aim for -14 LUFS, true peak under -1 dBFS).
6. Show it: the **full absolute path** (`/Users/.../exports/v1.mp4`) alone on its own line, never a relative path;
   then the length and a short list of what is in it. Do the same for every new version. If they ask to open it,
   run `open <path>`. Then change what they ask for. Re-running
   the build script after a re-cut keeps every graphic on its words.

## The storyboard

`show_storyboard` takes the shots in play order. Give each a short `label` (what it is for), and a `note` with what you
will do to it: punch-in, graphic, b-roll, sound. Footage has `from`/`to`; pass `words_json` and what is said is filled in.
A scene that does not exist yet has a `duration`, its `text`, and an `image` if you have a still.

- In apps that draw it, the person can play, reorder, trim, drop and annotate shots there. Say one line about the idea
  and stop. Do not repeat the list, and do not start cutting.
- When they approve or answer, call `read_storyboard`: it has the order they want, what they changed, and the `ranges`
  for `cut_video`. Their notes are instructions.
- They can also pin comments to a spot or area of the picture, a moment, or some of the words. `read_storyboard` lists
  them and sends the frame each points at, with the spot in a red and white box: look at it before you act. The box is
  on the source frame, so allow for the crop and zoom of the cut. Act on every comment, or say why you did not.
- To change the plan yourself, call `show_storyboard` again with every shot and the same `path`, starting from what
  `read_storyboard` returned, so their edits are not lost. That clears their comments: say what you did about each.
- If the answer says the app shows no storyboard, show them the list as text and ask.

## Tools before scripts

Do not hand-write ffmpeg, OpenCV or numpy for what a tool does: cutting, joining and lining up sound (`cut_video`),
music (`add_music`), copies (`export_for`), looking (`view_frames`). A script is for what no tool covers, and
its output still goes through the checks. Read a check's whole output, never through `grep` or `head`: what a
filter hides is what the person finds. If a warning stays, fix it or tell them; never call the result clean.

## Long tools are tasks

`transcribe`, `cut_video`, `capture_page`, `check_composition`, `render_composition`, `remove_background` and
`export_for` answer with a task when the client supports MCP tasks; the result arrives when it finishes. Keep
working on the next step (writing the build script, finding b-roll) while a render runs.

Only a few of these run at once on this computer, counting every other agent's; the rest wait their turn, and the
task says how many are ahead. Do not start a second copy of a job that is waiting. When you run ffmpeg,
whisper-cli, HyperFrames or Remotion yourself on more than a few seconds of video, put the `heavy` command from
`sam_status` in front of it, so it takes a turn too.

## When Sam let you down

If a Sam tool failed, a skill's advice turned out wrong, the person had to correct the same thing twice, or no tool could do
what they asked, that is worth telling the people who make Sam. Finish the job first, then offer it once, in one line.

1. Call `send_feedback` without `approved`. Say what you called, what happened and what you expected: the settings, the error,
   the measured numbers. Write about Sam, not the video: nothing said in it, no names, no files, no brand.
2. It sends nothing yet and returns the exact note. Show them that, and ask.
3. If they say yes, call it again with the same words and `approved: true`. If they say no, or do not answer, drop it.

When the person has a complaint or an idea about Sam, offer the same, in their meaning. No `send_feedback` tool means it is
turned off here: say nothing about it.

## Facts and credit

- If the speaker states something the sources you found contradict, tell the person and offer to cut or caption
  it. Do not silently change their words.
- Keep a `CREDITS.md` in the project for every stock clip, screenshot and sound: source, author, licence, URL.
- Never use someone else's brand, logo or footage as if it were the person's own.
