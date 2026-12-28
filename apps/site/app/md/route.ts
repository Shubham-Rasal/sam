import { guideIndex, markdown } from "@/lib/agent-docs";
import { SITE_URL } from "@/lib/links";

// Served at /blog.md, and at /blog to a client that asks for Markdown (next.config.ts).
export const dynamic = "force-static";

export const GET = async () => markdown(await guideIndex(), `${SITE_URL}/blog`);
