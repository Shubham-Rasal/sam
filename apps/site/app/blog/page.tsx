import type { Metadata } from "next";
import { Closing, Nav } from "@/components/Chrome";
import { PostList } from "@/components/blog/PostList";
import { getPosts, TOPICS } from "@/lib/posts";
import "./blog.css";

const title = "Video editing guides, tools and calculators";
const description = "Practical guides to editing video with AI agents, clipping, captions, export settings and free tools, with calculators you can use.";

export const metadata: Metadata = {
  title: `${title} | Sam`,
  description,
  alternates: { canonical: "/blog", types: { "text/markdown": "/blog.md" } },
  openGraph: { title, description, url: "/blog", images: ["/images/og.png"] },
};

export default async function BlogPage() {
  const posts = (await getPosts()).map(({ slug, title, description, topic, minutes, keyword }) => ({ slug, title, description, topic, minutes, keyword }));
  return (
    <>
      <Nav />
      <main>
        <section className="mist blog-head">
          <h1>Learn to edit <em>faster</em></h1>
          <p className="lead">Guides, comparisons and calculators for people who make videos.</p>
        </section>
        <PostList posts={posts} topics={TOPICS} />
      </main>
      <Closing />
    </>
  );
}
