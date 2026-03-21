import Image from "next/image";
import Link from "next/link";

const cards = [
  {
    title: "Agent chat that executes",
    body: "Natural language maps to timeline and media tools — add clips, generate voiceover with captions, search transcripts, and undo agent steps when you need a rewind.",
    graphic: "devices",
  },
  {
    title: "Remotion preview you can trust",
    body: "See the composition update as the spec changes. Built on Remotion so what you preview maps to what you export.",
    graphic: "quality",
  },
  {
    title: "Workspace-first assets",
    body: "Search local footage by keyword, attach Pexels downloads into your tree, and keep everything under a project workspace — not scattered browser tabs.",
    graphic: "storage",
  },
  {
    title: "Perception without uploading your life",
    body: "Analyze clips, pull transcripts, extract frames, and slice subclips — with caching where it makes sense so repeat work stays fast.",
    graphic: "privacy",
  },
  {
    title: "Storyboard before the timeline",
    body: "Explore mode plans segments, visuals, and sourcing strategy. When you are ready, move into Edit mode without losing the narrative.",
    graphic: "collab",
  },
  {
    title: "Open toolchain",
    body: "Electron desktop, SQLite for state, FFmpeg for media — the boring parts are standard so you can inspect, extend, or script around SAM.",
    graphic: "oss",
  },
  {
    title: "TTS & captions that land on the timeline",
    body: "Generate voiceover and lock word-timed captions to the same range — fewer round trips between audio and text.",
    graphic: "ai",
  },
] as const;

function FeatureGraphic({ type }: { type: (typeof cards)[number]["graphic"] }) {
  if (type === "devices") {
    return (
      <div className="flex h-40 items-end justify-center gap-4 text-neutral-300">
        <svg className="h-24 w-32" viewBox="0 0 120 80" fill="none" aria-hidden>
          <rect x="8" y="12" width="64" height="44" rx="4" stroke="currentColor" strokeWidth="2" />
          <path d="M32 56h16v6H32z" fill="currentColor" />
          <rect x="52" y="4" width="56" height="36" rx="3" stroke="currentColor" strokeWidth="2" />
          <path d="M72 40h16v4H72z" fill="currentColor" />
        </svg>
      </div>
    );
  }
  if (type === "quality") {
    return (
      <div className="relative h-48 w-full overflow-hidden bg-neutral-100">
        <Image
          src="/images/sam/hero-editor.png"
          alt=""
          fill
          className="object-cover object-center"
          sizes="(max-width: 768px) 100vw, 50vw"
        />
      </div>
    );
  }
  return (
    <div className="flex h-40 items-center justify-center rounded-xl bg-gradient-to-br from-neutral-100 to-neutral-50">
      <div className="rounded-full px-4 py-2 text-xs font-medium text-neutral-400">SAM</div>
    </div>
  );
}

export function Features() {
  return (
    <section id="features" className="scroll-mt-24 border-t border-black/[0.06] bg-[#ebeae8] px-4 py-20 md:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">
            Built for how you actually edit
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-neutral-600">
            Agentic where it helps, deterministic where it matters — timeline state, local files, and previewable output.
          </p>
        </div>

        <div className="mt-14 grid gap-6 md:grid-cols-2">
          {cards.map((card) => (
            <article
              key={card.title}
              className="overflow-hidden rounded-[24px] border border-black/[0.06] bg-white shadow-[0_16px_50px_rgba(0,0,0,0.05)]"
            >
              <FeatureGraphic type={card.graphic} />
              <div className="p-8 pt-4">
                <h3 className="text-xl font-semibold tracking-tight text-neutral-950">{card.title}</h3>
                <p className="mt-3 text-neutral-600">{card.body}</p>
              </div>
            </article>
          ))}
        </div>

        <div className="mt-14 text-center">
          <Link
            href="/docs"
            className="inline-flex rounded-full border border-neutral-200 bg-white px-6 py-3 text-sm font-semibold text-neutral-900 shadow-sm hover:bg-neutral-50"
          >
            Documentation overview
          </Link>
        </div>
      </div>
    </section>
  );
}
