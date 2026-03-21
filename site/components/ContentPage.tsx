import type { SitePage } from "@/lib/site-content";
import Link from "next/link";

export function ContentPage({ page }: { page: SitePage }) {
  return (
    <div className="bg-cap-bg px-4 pb-20 pt-8 md:px-6 md:pt-12">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm font-medium text-neutral-500 transition hover:text-neutral-900"
        >
          <span aria-hidden>←</span> Back to home
        </Link>
        <header className="mt-8 border-b border-black/[0.06] pb-10">
          <h1 className="text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">{page.title}</h1>
          <p className="mt-4 text-lg text-neutral-600">{page.description}</p>
        </header>
        <div className="mt-10 space-y-12">
          {page.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-xl font-semibold text-neutral-950">{section.heading}</h2>
              <div className="mt-4 space-y-4 text-neutral-600 leading-relaxed">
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
