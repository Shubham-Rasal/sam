import createMDX from "@next/mdx";
import type { NextConfig } from "next";

/** Clients that would rather have Markdown than a web page, such as Claude Code and Cursor. */
const wantsMarkdown = [{ type: "header" as const, key: "accept", value: "(.*)text/markdown(.*)" }];
const vary = [{ key: "Vary", value: "Accept" }];

const nextConfig: NextConfig = {
  // Before the pages, or the page at the same address would win. vercel.json rewrites come too late for this.
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/blog/:slug([a-z0-9-]+).md", destination: "/md/:slug" },
        { source: "/blog.md", destination: "/md" },
        { source: "/index.md", destination: "/llms.txt" },
        { source: "/blog/:slug", has: wantsMarkdown, destination: "/md/:slug" },
        { source: "/blog", has: wantsMarkdown, destination: "/md" },
        { source: "/", has: wantsMarkdown, destination: "/llms.txt" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  // The old address still serves a full copy of the site. Never add www here: Vercel sends samedits.dev to www today, so it would loop.
  async redirects() {
    return [{ source: "/:path*", has: [{ type: "host", value: "sam.shubhamrasal.com" }], destination: "https://samedits.dev/:path*", permanent: true }];
  },
  async headers() {
    return [
      { source: "/", headers: vary },
      { source: "/blog", headers: vary },
      { source: "/blog/:slug", headers: vary },
    ];
  },
  images: {
    unoptimized: true,
  },
};

// Plugins are named as strings because Turbopack can't take functions.
const withMDX = createMDX({ options: { remarkPlugins: ["remark-gfm"], rehypePlugins: ["rehype-slug"] } });

export default withMDX(nextConfig);
