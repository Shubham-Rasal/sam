"use client";

import { useState } from "react";

const faqs: { q: string; a: string }[] = [
  {
    q: "Is SAM open source?",
    a: "No. SAM is proprietary software. This site describes a public beta for early access — there is no public source repository.",
  },
  {
    q: "Can I download SAM today?",
    a: "Not as a general release. Join the public beta to request access; we onboard testers in waves and share builds directly with invited participants.",
  },
  {
    q: "What does “agentic” mean in SAM?",
    a: "The assistant proposes actions that map to real editor operations — timeline mutations, media import, captions, TTS, and perception jobs. Many steps ask for your approval before they run.",
  },
  {
    q: "How is Explore different from Edit?",
    a: "Explore focuses on story planning: script, segments, and sourcing clips into your workspace. Edit mode uses timeline tools to change the composition directly.",
  },
  {
    q: "Where do my files live?",
    a: "Projects use a local workspace on disk. Media you add or download is stored alongside your project — SAM is built for a local-first workflow.",
  },
  {
    q: "Do I need API keys?",
    a: "Some features (e.g. certain model providers or stock search) expect keys in your environment. Beta onboarding materials list what you need to configure.",
  },
  {
    q: "Which platforms are supported?",
    a: "Beta builds target desktop via Electron, primarily macOS and Windows. Linux is not a focus for the beta unless we announce otherwise.",
  },
  {
    q: "Can I undo agent edits?",
    a: "Yes — agent-driven mutations support undo where implemented, and destructive steps often go through approval first.",
  },
  {
    q: "Is SAM a cloud video editor?",
    a: "No. Preview and timeline are local. Optional network calls are for things you configure (e.g. stock APIs, model providers), not a mandatory hosted timeline.",
  },
  {
    q: "How does preview work?",
    a: "The player uses Remotion-style composition from your edit spec so you can scrub and validate before export.",
  },
];

export function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="scroll-mt-24 px-4 py-24 md:px-6">
      <div className="mx-auto max-w-3xl">
        <h2 className="text-center text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">
          Questions? We&apos;ve got answers.
        </h2>
        <div className="mt-10 divide-y divide-black/[0.08] rounded-2xl border border-black/[0.06] bg-white">
          {faqs.map((item, i) => {
            const open = openIndex === i;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-neutral-900 hover:bg-neutral-50 sm:px-6 sm:text-base"
                  onClick={() => setOpenIndex(open ? null : i)}
                  aria-expanded={open}
                >
                  {item.q}
                  <svg
                    className={`size-5 shrink-0 text-neutral-400 transition ${open ? "rotate-180" : ""}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden
                  >
                    <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                {open && (
                  <div className="border-t border-black/[0.06] bg-neutral-50 px-5 py-4 text-sm text-neutral-600 sm:px-6">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
