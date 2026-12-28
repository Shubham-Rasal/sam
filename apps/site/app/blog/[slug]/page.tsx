import type { Metadata } from "next";
import Link from "next/link";
import { Closing, Nav } from "@/components/Chrome";
import { Samples } from "@/components/Samples";
import { TrySam } from "@/components/blog/TrySam";
import { SITE_URL } from "@/lib/links";
import { getPost, getPosts, TOPICS } from "@/lib/posts";
import { TOPIC_SAMPLES } from "@/lib/samples";
import { slugs } from "@/lib/slugs";
import "../blog.css";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => slugs().map((slug) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getPost((await params).slug);
  const url = `/blog/${p.slug}`;
  return {
    title: p.title,
    description: p.description,
    alternates: { canonical: url, types: { "text/markdown": `${url}.md` } },
    openGraph: { type: "article", title: p.title, description: p.description, url, publishedTime: p.date, modifiedTime: p.updated ?? p.date, images: ["/images/og.png"] },
  };
}

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const [{ default: Body }, post, all] = await Promise.all([import(`@/content/blog/${slug}.mdx`), getPost(slug), getPosts()]);
  // Neighbours in the same topic, so every post in a topic is linked from others.
  const same = all.filter((p) => p.topic === post.topic).sort((a, b) => a.slug.localeCompare(b.slug));
  const at = same.findIndex((p) => p.slug === slug);
  const related = [1, 2, 3, 4].map((i) => same[(at + i) % same.length]).filter((p, i, list) => p.slug !== slug && list.indexOf(p) === i);
  const url = `${SITE_URL}/blog/${slug}`;
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.title,
      description: post.description,
      datePublished: post.date,
      dateModified: post.updated ?? post.date,
      image: `${SITE_URL}/images/og.png`,
      mainEntityOfPage: url,
      author: { "@type": "Organization", name: "Sam", url: SITE_URL },
      publisher: { "@type": "Organization", name: "Sam", url: SITE_URL, logo: { "@type": "ImageObject", url: `${SITE_URL}/sam-logo.png` } },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Guides", item: `${SITE_URL}/blog` },
        { "@type": "ListItem", position: 2, name: post.title, item: url },
      ],
    },
  ];
  return (
    <>
      <Nav />
      <main>
        <article className="post">
          <header>
            <nav aria-label="Breadcrumb"><Link href="/blog">Guides</Link><span aria-hidden>/</span><Link href={`/blog#${post.topic}`}>{TOPICS[post.topic].name}</Link></nav>
            <h1>{post.title}</h1>
            <p>Updated <time dateTime={post.updated ?? post.date}>{day(post.updated ?? post.date)}</time> · {post.minutes} min read</p>
          </header>
          {post.headings.length > 2 && (
            <aside className="post-toc">
              <nav aria-label="On this page">
                <p>On this page</p>
                <ol>{post.headings.map((h) => <li key={h.id}><a href={`#${h.id}`}>{h.text}</a></li>)}</ol>
              </nav>
            </aside>
          )}
          <div className="post-body">
            <Body />
            <TrySam title="Try it on your own video" />
          </div>
        </article>
        <section className="post-samples">
          <h2>Made with Sam</h2>
          <Samples ids={TOPIC_SAMPLES[post.topic]} />
          <p className="note">Stock footage by Pexels creators. The words are examples, not what the people said.</p>
        </section>
        {related.length > 0 && <section className="post-more">
          <h2>Keep reading</h2>
          <ul className="post-cards">
            {related.map((p) => (
              <li key={p.slug}><Link href={`/blog/${p.slug}`} prefetch={false}><h3>{p.title}</h3><p>{p.description}</p></Link></li>
            ))}
          </ul>
        </section>}
      </main>
      <Closing />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
    </>
  );
}
