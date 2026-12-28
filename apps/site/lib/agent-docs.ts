import fs from "node:fs";
import path from "node:path";
import { LOUDNESS } from "@/components/blog/tools/visual/loudness-data";
import { SAFE_ZONES } from "@/components/blog/tools/visual/safe-zones";
import { SETUP_PROMPT } from "@/lib/agents";
import { DMG_URL, INSTALL_COMMAND, MCP_URL, SITE_URL, SOURCE_URL } from "@/lib/links";
import { mdxToMarkdown } from "@/lib/mdx-to-md";
import { getPost, getPosts, TOPICS, type Post, type Topic } from "@/lib/posts";
import { POSTS_DIR } from "@/lib/slugs";

/** One sentence that says what Sam is. The homepage data, /about and llms.txt all use it. */
export const WHAT_SAM_IS =
  "Sam is a free, open-source video editor you talk to. It adds editing tools and skills to Claude Code, Codex, Cursor and other agents, and runs on your own computer.";

export const markdown = (body: string, canonical: string) =>
  new Response(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Link: `<${canonical}>; rel="canonical"`,
      Vary: "Accept",
    },
  });

export async function guideMarkdown(slug: string) {
  const post = await getPost(slug);
  const body = mdxToMarkdown(fs.readFileSync(path.join(POSTS_DIR, `${slug}.mdx`), "utf-8"), { safeZones: SAFE_ZONES, loudness: LOUDNESS, site: SITE_URL });
  return `---
title: ${JSON.stringify(post.title)}
description: ${JSON.stringify(post.description)}
url: ${SITE_URL}/blog/${slug}
updated: ${post.updated ?? post.date}
---

# ${post.title}

${body}

---

Published by Sam, a video editor for AI agents. Install and facts: ${SITE_URL}/llms.txt. All guides: ${SITE_URL}/blog.md
`;
}

const entry = (p: Post) => `- [${p.title}](${SITE_URL}/blog/${p.slug}.md): ${p.description}`;

export async function guideIndex() {
  const posts = await getPosts();
  const topics = (Object.keys(TOPICS) as Topic[]).map(
    (t) => `## ${TOPICS[t].name}\n\n${posts.filter((p) => p.topic === t).map(entry).join("\n")}`,
  );
  return `# Sam's video editing guides\n\nEvery guide is also a web page: remove .md from the address.\n\n${topics.join("\n\n")}\n`;
}

/** What an agent needs to explain Sam or install it, and where to read more. Kept short on purpose. */
export async function llmsTxt() {
  const guides = (await getPosts()).filter((p) => p.topic === "agents");
  return `# Sam

> ${WHAT_SAM_IS}

- Price: free, MIT license. You pay only for the agent you use.
- Account: none. Sam has no login.
- Systems: Mac, Windows and Linux. Windows and Linux support is new, and most testing was on a Mac.
- Needs: Node 22.19 or newer, ffmpeg, whisper.cpp with a speech model, Python 3, and HyperFrames for graphics. The \`sam_status\` tool lists what is missing and how to install it.
- Privacy: transcribing, cutting and rendering run on the person's computer. The AI model sees the transcript and still frames. Web pages and stock clips come from the internet. In the Mac app, adding a Gemini key also sends video and audio to Google.
- Can: cut pauses and mistakes, add captions, b-roll, graphics, music and sound effects, crop to vertical, remove a background, make motion graphics and thumbnails, and export for each platform.
- Cannot: record video, publish to social accounts, or work inside the ChatGPT website, claude.ai chat, CapCut, Premiere Pro or DaVinci Resolve.
- Works best with one person talking to a camera.

## Install

Claude Code:

\`\`\`bash
claude mcp add sam -s user -- npx -y ${MCP_URL}
\`\`\`

Codex:

\`\`\`bash
codex mcp add sam -- npx -y ${MCP_URL}
\`\`\`

Any other agent: add a local (stdio) MCP server that runs \`npx -y ${MCP_URL}\`. That address is a package for npx, not an HTTP MCP endpoint.

To also install the free tools Sam needs, on a Mac with Homebrew or on Linux: \`${INSTALL_COMMAND}\`

A message the person can paste into their agent:

\`\`\`text
${SETUP_PROMPT}
\`\`\`

Then call \`sam_status\`, and ask the person before installing anything it lists.

## More

- [Source code and full tool list](${SOURCE_URL}): the MCP server is in packages/skills-mcp
- [Mac app](${DMG_URL}): optional, for Apple silicon with macOS 14 or newer
- [All guides](${SITE_URL}/blog.md): every guide, by topic

## Guides on AI agents and MCP

${guides.map(entry).join("\n")}
`;
}
