import Link from "next/link";

const sections = [
  {
    eyebrow: "Explore",
    eyebrowColor: "text-orange-500",
    title: "Script to storyboard, then source footage",
    body: "Break a script into segments with visual intent, search your workspace first, then pull from stock when needed. The agent uses story tools — not timeline mutations — so your plan stays clean.",
    features: [
      "Story segments & search queries",
      "Workspace asset matching",
      "Pexels download into workspace",
      "Overlays and motion notes",
      "Save plans as markdown",
    ],
  },
  {
    eyebrow: "Edit",
    eyebrowColor: "text-cap-blue",
    title: "Timeline edits driven by tools, not vibes",
    body: "The assistant calls the same operations the UI would: add clips, split, captions, TTS with word-timed captions, perception over media, and undo — with approval when it matters.",
    features: [
      "Tracks, clips, split, delete",
      "Captions & overlays",
      "TTS / voiceover placement",
      "Transcript search & analysis",
      "Pexels → download → place",
    ],
  },
  {
    eyebrow: "Ship",
    eyebrowColor: "text-emerald-600",
    title: "Preview and export with confidence",
    body: "Remotion-backed preview keeps edits honest. Export when you are ready; assets and timelines live in your project folder — no mystery cloud lock-in.",
    features: [
      "Live composition preview",
      "Spec-driven timeline",
      "Render & export flows",
      "Local workspace paths",
      "FFmpeg-backed media ops",
    ],
  },
] as const;

export function ModeDetails() {
  return (
    <section className="px-4 py-20 md:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-24">
        {sections.map((section) => (
          <div
            key={section.eyebrow}
            className="grid gap-10 rounded-[28px] border border-black/[0.06] bg-white p-8 shadow-[0_20px_60px_rgba(0,0,0,0.06)] md:grid-cols-2 md:items-center md:p-12"
          >
            <div>
              <p className={`text-xs font-bold uppercase tracking-widest ${section.eyebrowColor}`}>
                {section.eyebrow}
              </p>
              <h3 className="mt-3 text-2xl font-semibold tracking-tight text-neutral-950 sm:text-3xl">
                {section.title}
              </h3>
              <p className="mt-4 text-neutral-600">{section.body}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/docs"
                  className="rounded-full border border-neutral-200 bg-neutral-50 px-5 py-2.5 text-sm font-semibold text-neutral-900 hover:bg-neutral-100"
                >
                  Read the docs
                </Link>
                <Link
                  href="/beta"
                  className="rounded-full bg-cap-blue px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-600"
                >
                  Join public beta
                </Link>
              </div>
            </div>
            <div className="rounded-2xl bg-neutral-50 p-6">
              <ul className="space-y-3">
                {section.features.map((f) => (
                  <li key={f} className="flex items-start gap-3 text-sm text-neutral-700">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-cap-blue/15 text-cap-blue">
                      <svg className="size-3" viewBox="0 0 12 12" fill="none" aria-hidden>
                        <path
                          d="M2.5 6l2 2 5-5"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
