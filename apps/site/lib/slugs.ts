import fs from "node:fs";
import path from "node:path";

export const POSTS_DIR = path.join(process.cwd(), "content/blog");

export function slugs(): string[] {
  return fs.readdirSync(POSTS_DIR).filter((f) => f.endsWith(".mdx")).map((f) => f.slice(0, -4)).sort();
}
