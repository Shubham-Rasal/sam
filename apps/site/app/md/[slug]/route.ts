import { guideMarkdown, markdown } from "@/lib/agent-docs";
import { SITE_URL } from "@/lib/links";
import { slugs } from "@/lib/slugs";

// Served at /blog/<slug>.md, and at /blog/<slug> to a client that asks for Markdown (next.config.ts).
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => slugs().map((slug) => ({ slug }));

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return markdown(await guideMarkdown(slug), `${SITE_URL}/blog/${slug}`);
}
