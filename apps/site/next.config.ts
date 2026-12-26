import createMDX from "@next/mdx";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  // Reuse compiled modules between builds. Vercel restores .next/cache each time.
  experimental: { turbopackFileSystemCacheForBuild: true },
  images: {
    unoptimized: true,
  },
};

// Plugins are named as strings because Turbopack can't take functions.
const withMDX = createMDX({ options: { remarkPlugins: ["remark-gfm"], rehypePlugins: ["rehype-slug"] } });

export default withMDX(nextConfig);
