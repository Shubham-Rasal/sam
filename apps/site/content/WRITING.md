# Writing a guide

One file per guide: `content/blog/<slug>.mdx`. The full list, with the one search each guide answers, is
`content/topics.txt` (`topic|slug|main search|other searches`). A guide may only target its own searches.

## What makes a guide worth publishing

Ten other pages already answer the same search. Ours goes live only if it has something they don't:
a test we ran, exact current numbers with a source, a tool the reader can use on the page, or a clearer explanation.
If a guide would only repeat the others, find the thing to add before writing.

1. **Look first.** Open the current results for the search. Note what people really want, what every page covers,
   and what they get wrong or leave out.
2. **Check every fact that can change** (prices, limits, features, dates, steps, policies) on the official page this
   week, and link that page next to the claim. If you can't confirm it, leave it out or say so.
   Write prices with the month you checked: "as of December 2026".
3. **Run it.** Every command must have been run. Every measurement must be ours or linked. Say how it was measured.
4. **Never invent** a test, quote, person, customer, statistic, review or experience. No "we have seen" or "in our experience"
   unless it happened. No fake authors.

## Shape

- `export const meta` first (see the example). `title` up to 60 characters with the main search near the front, made
  for a person to click, no "Ultimate guide". `description` up to 155 characters, says what the reader gets.
- Then `<Answer>`: the direct answer in 40 to 70 words. Someone who reads only this should be helped.
- Then `##` sections in the order the reader needs them. Use the words people search in headings where natural.
  Use `###` sparingly. Never use `#`.
- 1,200 to 2,200 words, as long as the question needs and no longer. Calculators and spec guides can be shorter
  (900+), with the tool right after the answer.
- At least one diagram and one interactive tool that help with this question. Put them where they explain something.
  Real footage (`<Clip>`) only when it shows the point.
- 3 to 6 links to our other guides, in sentences, with words that say what is behind the link. Only slugs in `topics.txt`.
- End with `## Common questions` (3 to 5 real ones, `###` each, short answers) when the search has them, or with the
  next step. No "Conclusion" section.

## Voice

Plain words, short sentences, talks to "you". Specific beats clever. Say who something is not for.
No em dashes, no emoji, no hype ("game-changer", "unlock", "seamless", "effortless", "revolutionize", "dive in",
"in today's world", "look no further", "whether you're a X or a Y"), no "it's not just X, it's Y", no rows of three adjectives.
Start sections with the point, not a warm-up. Vary how sections open.

## Fairness

Competitors: say what they do well, use their own pricing pages, no insults. Say plainly that Sam is our tool. Sam is
one option in a list and is described with its limits; it is not always first. Don't tell readers to break a platform's rules, a
licence or copyright: clipping someone else's video needs permission.

## What is true about Sam (don't go beyond this)

- Sam is a video editor you talk to, in two forms. **MCP:** added to Claude Code, Codex, Cursor, Antigravity or OpenCode with
  `npx -y https://samedits.dev/mcp`. Free, no login, runs on your computer. Needs Node 22.19+,
  ffmpeg, whisper.cpp with a model, Python 3, and HyperFrames for graphics; its `sam_status` tool checks them.
  Supports Mac, Windows and Linux, and does not need the Mac app. Windows and Linux support is new (December 2026). You pay only for the agent you use.
- It can: transcribe with word timings, cut ranges on whole words, tighten pauses, punch in, crop to vertical around the face, grade,
  denoise and level the voice to -14 LUFS, add captions, graphics and sound effects, find stock b-roll, screenshot web pages
  with a line marked, remove a background, put text behind a person, make motion graphics films, make thumbnails, and
  export per platform with an optional size limit.
- It can't: judge taste for you, record video, publish to social accounts, or work inside the ChatGPT website or phone app, claude.ai chat, CapCut,
  Premiere Pro or DaVinci Resolve. It works best with one person talking to a camera. We tested most on a Mac.
- The AI model sees the transcript and still frames, through the agent you chose. Transcribing and rendering are local.
- **Mac app:** timeline plus chat, Apple silicon, macOS 14+, free download. Its chat needs Claude Code or Codex installed.
  macOS asks you to allow it the first time, because it is not notarized. Don't call it polished or complete.
- **The recorded test you may cite:** Claude Code (Sonnet 5.6) with Sam turned a 15.7 s take into a 7.8 s vertical reel in 2 min 25 s.
  It transcribed 35 words, cut 9, removed long pauses, added b-roll on "in small circles", captions and sound effects, and took the
  loudness from -17.6 to -14.1 LUFS. The clips were stock and the voice was a computer voice. One b-roll cut failed on the way (that clip had
  no sound) and has since been fixed. Film: `<Clip name="demo" .../>`.

## Diagrams (props are plain data)

```mdx
<Answer>Text. **Bold** works.</Answer>
<Note title="Optional title">Text</Note>
<Flow caption="…" steps={[{ title: "Transcribe", text: "Words with times" }, { title: "Cut" }]} />            {/* 3 to 6 steps */}
<Timeline length={10} caption="…" tracks={[{ name: "Video", clips: [{ from: 0, to: 4, label: "Wide" }, { from: 4, to: 5, label: "pause", tone: "cut" }] }]} />
<Bars caption="…" source="our test, December 2026" unit=" MB" rows={[{ label: "H.264", value: 12.1 }, { label: "H.265", value: 7.4, strong: true }]} />
{/* money: prefix="$" and no unit */}
<Sides caption="…" items={[{ title: "MP4", points: ["…"], pick: true }, { title: "MOV", points: ["…"] }]} />     {/* 2 or 3 */}
<Layers caption="…" items={[{ title: "You", text: "…" }, { title: "Agent" }, { title: "Tools" }]} />
<Frames caption="…" items={[{ label: "Reel", w: 1080, h: 1920 }]} />
<Clip name="take" caption="…" />    {/* take, cut, trim, drip, demo */}
<TrySam title="…">Text</TrySam>     {/* one is added at the end of every guide; add at most one more, and only where it fits */}
```

Markdown tables, lists, code blocks and links work. In MDX, `{`, `}` and `<` in text need code marks or a backslash.

## Interactive tools

Numbers and texts in these tools are rules of thumb where they say so. Don't quote a tool's own estimates as facts.

```mdx
<AspectCalculator ratio="4:5" />
<FileSizeCalculator limitMb={25} minutes={3} presets={[{ label: "Email", mb: 25 }]} />
<ScriptTimer wpm={150} />                      {/* words to speaking time */}
<ClipEarnings rate={1} views={10000} clips={60} />   {/* rate per 1,000 views; use a rate you can source */}
<EditCost />                                   {/* hours and price of an edit */}
<SrtMaker />  <FillerWords />  <TranscriptCut />
<HookBuilder topic="home coffee" />            {/* a short noun phrase */}
<FfmpegBuilder op="compress" />                {/* trim, vertical, compress, subtitles, extract, mute, join, speed, gif, loudness */}
<McpConfig name="sam" command="npx" args={["-y", "https://samedits.dev/mcp"]} env={{ KEY: "value" }} />   {/* setup for five agents, any local MCP server */}
<Picker questions={[{ q: "Do you type commands?", options: [{ label: "Yes", points: { a: 1 } }, { label: "No", points: { b: 1 } }] }]} results={{ a: { title: "FFmpeg", body: "Free." }, b: { title: "Sam", body: "Ask in words.", href: "/" } }} />
<Checklist title="A title used nowhere else" items={["Captions checked", "Sound level"]} />
<DataTable columns={["Tool", "Price", "Free"]} rows={[["FFmpeg", "$0", true]]} filterBy="Free" note="Checked December 2026." />   {/* sortable, filterable */}
```

Visual demos:

```mdx
<SafeZones platform="tiktok" />        {/* tiktok, reels, shorts. Approximate, from ad guidance */}
<FrameRates />
<CutSilence threshold={-38} minPause={0.5} padding={0.1} />
<SplitEdit mode="j" />                 {/* j, l, straight */}
<JumpCut mode="jump" />                {/* jump, punch, broll */}
<KenBurns seconds={5} />
<CaptionLab preset="bold" />           {/* bold, karaoke, boxed, minimal */}
<MatchCut />
<Reframe mode="crop" />                {/* crop, blur, split */}
<TextBehind text="TALK" />
<Loudness target="youtube" />          {/* youtube, spotify, apple, ebu */}
<BrollTimeline covered={[2, 4]} />
```

Use the tool that helps the reader do the thing the guide is about. A `Checklist` or `Picker` is fine when it is the honest best fit, but
not in every guide.

Agents read each guide as Markdown at `/blog/<slug>.md`, where a diagram becomes a list or table and most tools become one line. Don't
leave a fact only inside a tool. A new component also needs a Markdown version in `lib/mdx-to-md.ts`.

## Before you hand it in

`node scripts/check-posts.mjs <slug> [slug…]` must pass. `node scripts/fetch-pages.mjs --posts <slug> [slug…]` opens every link and
lists the ones that fail; some sites refuse scripts, so open those by hand. Then read the page once as a reader.

To read several sources, fetch them together: `node scripts/fetch-pages.mjs --save <folder> <url> <url>…` keeps each as text.
