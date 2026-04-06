import type { SitePage } from "@/lib/site-content";
import Link from "next/link";

export function ContentPage({ page }: { page: SitePage }) {
  return (
    <div className="px-4 pb-24 pt-8 md:px-6 md:pt-12">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm font-medium text-white/45 transition hover:text-white/80"
        >
          <span aria-hidden>←</span> Back to home
        </Link>
        <header className="mt-8 border-b border-white/[0.08] pb-10">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">{page.title}</h1>
          <p className="mt-4 text-lg text-white/45">{page.description}</p>
        </header>
        <div className="mt-10 space-y-12">
          {page.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-xl font-semibold text-white">{section.heading}</h2>
              <div className="mt-4 space-y-4 leading-relaxed text-white/55">
                {section.paragraphs.map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
