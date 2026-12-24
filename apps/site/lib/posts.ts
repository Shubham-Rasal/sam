import fs from "node:fs";
import path from "node:path";
import { POSTS_DIR, slugs } from "@/lib/slugs";

export const TOPICS = {
  agents: { name: "AI agents and MCP", blurb: "Edit video from Claude Code, Codex, Cursor and ChatGPT." },
  clipping: { name: "Clipping", blurb: "Turn long videos into clips, and what clipping pays." },
  editing: { name: "How to edit", blurb: "Cuts, pacing, b-roll and sound, step by step." },
  specs: { name: "Captions, sizes and export", blurb: "Exact numbers for every platform, with calculators." },
  tools: { name: "Tools compared", blurb: "What each editor costs, and what to use instead." },
  growth: { name: "Scripts and business", blurb: "Hooks, timing and rates." },
} as const;

export type Topic = keyof typeof TOPICS;

/** What every post exports as `meta`. */
export type PostMeta = {
  /** Browser and search title, up to 60 characters. */
  title: string;
  /** Search description, up to 155 characters. */
  description: string;
  topic: Topic;
  /** The one search this post answers. */
  keyword: string;
  /** YYYY-MM-DD */
  date: string;
  updated?: string;
};

export type Heading = { id: string; text: string };
export type Post = PostMeta & { slug: string; minutes: number; headings: Heading[] };

/** Same ids as rehype-slug for the plain headings the posts use. */
function headingId(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
}

export async function getPost(slug: string): Promise<Post> {
  const { meta } = (await import(`@/content/blog/${slug}.mdx`)) as { meta: PostMeta };
  const body = fs.readFileSync(path.join(POSTS_DIR, `${slug}.mdx`), "utf-8").replace(/```[\s\S]*?```/g, "");
  const headings = [...body.matchAll(/^## (.+)$/gm)].map(([, raw]) => {
    const text = raw.replace(/[`*]/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
    return { id: headingId(text), text };
  });
  return { ...meta, slug, headings, minutes: Math.max(2, Math.round(body.split(/\s+/).length / 220)) };
}

export async function getPosts(): Promise<Post[]> {
  const posts = await Promise.all(slugs().map(getPost));
  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}
