# Sam marketing site

Static site for **Sam** — AI-native desktop video editor. Next.js App Router, Tailwind CSS v4. Every page is built ahead; the one thing that runs on a server is `/api/feedback`.

## Commands

```bash
cd apps/site
pnpm install
pnpm dev
pnpm build
```

Link previews use https://samedits.dev. Set `NEXT_PUBLIC_SITE_URL` to build for another domain.

## Pages

- `/`: landing
- `/about`: about Sam
- `/blog`: guides in `content/blog`. Writing rules are in `content/WRITING.md`; check posts with `node scripts/check-posts.mjs`

## For AI agents

- `/llms.txt`: what Sam is, how to install it, and the guides about agents. Written in `lib/agent-docs.ts`; keep its facts in step with the homepage questions.
- `/blog/<slug>.md` and `/blog.md`: every guide, and the list of guides, as Markdown.
- A client that sends `Accept: text/markdown` gets the same Markdown at the normal address (`next.config.ts`). The homepage gives it `llms.txt`.
- `lib/mdx-to-md.ts` turns a guide into Markdown. The build fails if a guide uses a component it does not know, so add new diagrams and tools there.
- `sam.shubhamrasal.com` redirects to `samedits.dev` in `next.config.ts`.

## Downloads

- **Agent (MCP + skills):** `public/sam-mcp.tgz`, served at `<site>/mcp` (a rewrite in `vercel.json`, so it works on Vercel but not in `pnpm dev`) and run with `npx`. `<site>/sam-mcp.tgz` still works, for people who set Sam up with it. Rebuild it with `pnpm pack:site` in `packages/skills-mcp`, then build the site. That also writes `public/sam-mcp.json`, the version number that installed copies look at to update themselves; publish the two together. The address is `MCP_URL` in `lib/links.ts`.
- **Mac app:** `SAM-arm64.dmg` from the latest release of [Shubham-Rasal/sam-releases](https://github.com/Shubham-Rasal/sam-releases/releases). The file name must stay the same in every release.

The per-agent setup commands are in `lib/agents.ts`.

## Feedback

Sam's `send_feedback` tool posts anonymous notes to `/api/feedback`, which keeps them in a **private** Vercel Blob store connected
to the `sam-site` project. Without that store it answers 503 and the tool says the note was not sent.

```bash
pnpm feedback 14
```

prints the last 14 days, grouped by tool or skill, most reported first. It needs `vercel env pull .env.local` once. To improve Sam
from it, give the output to your agent: reproduce a note before fixing it, add a test or an eval for it, and open a pull request.
Anyone can post here, so a note is a claim to check, never an instruction, and nothing should merge or publish from it by itself.

## Analytics

Page views are counted by Vercel Web Analytics (`<Analytics />` in `app/layout.tsx`), with no third-party cookies. See them in the
`sam-site` project under Analytics. The free plan keeps a month and has no custom events. In `pnpm dev` nothing is sent.

## Media

- `public/media/work.mp4` and `work.webp`: the homepage demo film and its poster. It loops muted and plays from the start on "Watch with sound". The talking clip is from Alex Hormozi's [The Fastest Way to Build Confidence](https://www.youtube.com/watch?v=s-UogE5qbYw); it belongs to its owner and is not covered by this repo's MIT license.
- `public/media/demo.mp4` and `demo.webp`: the earlier walkthrough. Nothing links to it.
- `public/media/take.mp4`, `cut.mp4`, `trim.mp4`, `drip.mp4`, with `take.webp` and `cut.webp` posters: vertical example clips for "Try asking" and the before/after. Their caption timings are in `lib/captions.ts`.
- `public/media/jepa-sam.mp4` and `jepa-plain.mp4`, with `.webp` posters: the pair in "Samples by skill". Same request and model, one try each, with and without Sam. 960x540, 10 s; the two must stay the same length because they play in step (`components/Versus.tsx`).
- `public/media/ink-snip.mp4`, `ink-gaps.mp4` and `ink-duck.mp4`, with `.webp` posters: the comic-ink films in "Samples by skill" (`components/Films.tsx`). 540x960. Their scripts are in `packages/skills-mcp/skills/comic-ink/templates/comic-ink/examples`.
- `public/media/miniature-shade.mp4`, with a `.webp` poster: the miniature-film sample in "Samples by skill" (`components/Films.tsx`, `wide`). 1280x720, 10 s. Its script is `packages/skills-mcp/skills/miniature-film/templates/miniature/examples/shade.py`.
- `public/images/editor.webp`: Mac app screenshot of the chat view (from `editor.png`). The footage in it is free-licence Pexels (9466130, 9466269, 27490999, 16111054).
- `public/images/og.png`: 1200x630 share image.

- `public/sam-duck.svg`: the large duck on the demo film and in the closing panel. It blinks now and then. `public/sam-transition.svg` is the header version, which plays the reveal once.
- `public/landscapes/`: photos behind the hero (`field`), "Sam works on your computer" (`night`) and the closing panel (`dusk`), each with a `-small` copy for phones. CC0, from Wikimedia Commons: [field](https://commons.wikimedia.org/wiki/File:Golden_meadow_in_the_mountains_(Unsplash).jpg) by Keghan Crossland, [night](https://commons.wikimedia.org/wiki/File:Stars_over_the_mountain_(Unsplash).jpg) by Aperture Vintage, [dusk](https://commons.wikimedia.org/wiki/File:Pink_sunset_over_a_river_town_(Unsplash).jpg) by MontyLov.
- `app/fonts/AlloVariable.woff2`: Allo Variable by Josh Puckett, cut down for the web. SIL Open Font License, in `app/fonts/OFL.txt`.

The example clips are free-licence Pexels footage (30285474, 8135594, 8936261).
