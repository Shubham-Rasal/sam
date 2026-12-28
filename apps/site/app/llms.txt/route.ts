import { llmsTxt, markdown } from "@/lib/agent-docs";
import { SITE_URL } from "@/lib/links";

// Also the homepage, for a client that asks for Markdown (next.config.ts).
export const dynamic = "force-static";

export const GET = async () => markdown(await llmsTxt(), SITE_URL);
