import { ContentPage } from "@/components/ContentPage";
import { SiteChrome } from "@/components/SiteChrome";
import { mainPageSlugs, mainPages } from "@/lib/site-content";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return mainPageSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = mainPages[slug];
  if (!page) return { title: "Not found" };
  return {
    title: `${page.title} — SAM`,
    description: page.description,
  };
}

export default async function MarketingSubPage({ params }: Props) {
  const { slug } = await params;
  const page = mainPages[slug];
  if (!page) notFound();

  return (
    <SiteChrome>
      <ContentPage page={page} />
    </SiteChrome>
  );
}
