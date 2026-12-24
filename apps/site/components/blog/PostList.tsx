"use client";

import Link from "next/link";
import { useState } from "react";

type Item = { slug: string; title: string; description: string; topic: string; minutes: number; keyword: string };

export function PostList({ posts, topics }: { posts: Item[]; topics: Record<string, { name: string; blurb: string }> }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const found = posts.filter((p) => !q || `${p.title} ${p.description} ${p.keyword}`.toLowerCase().includes(q));
  return (
    <div className="blog-list">
      <div className="blog-find">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the guides" aria-label="Search the guides" />
        <nav aria-label="Topics">
          {Object.entries(topics).map(([id, t]) => <a key={id} href={`#${id}`}>{t.name}</a>)}
        </nav>
      </div>
      <p className="sr-only" aria-live="polite">{q ? `${found.length} guides found` : ""}</p>
      {found.length === 0 && <p className="blog-none">Nothing matches “{query}”.</p>}
      {Object.entries(topics).map(([id, t]) => {
        const items = found.filter((p) => p.topic === id);
        return items.length > 0 && (
          <section key={id} id={id}>
            <header><h2>{t.name}</h2><p>{t.blurb}</p></header>
            <ul>
              {items.map((p) => (
                <li key={p.slug}>
                  <Link href={`/blog/${p.slug}`} prefetch={false}>
                    <h3>{p.title}</h3>
                    <p>{p.description}</p>
                    <span>{p.minutes} min read</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
