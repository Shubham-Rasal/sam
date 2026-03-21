"use client";

import { useState } from "react";

const modes = [
  {
    id: "explore",
    label: "Explore",
    icon: (
      <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 19.5A2.5 2.5 0 016.5 17H20" strokeLinecap="round" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" strokeLinecap="round" />
        <path d="M8 7h8M8 11h6" strokeLinecap="round" />
      </svg>
    ),
    description:
      "Turn a script into a storyboard: segments, visual intent, stock queries, and workspace clips — before you touch the timeline.",
  },
  {
    id: "edit",
    label: "Edit",
    icon: (
      <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 16h4l10-10a2 2 0 00-3-3L5 13v3zM12 6l2 2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M3 20h18" strokeLinecap="round" />
      </svg>
    ),
    description:
      "Ask the agent to add clips, split, captions, voiceover, and overlays — it uses real timeline tools with approval, not fake edits.",
  },
  {
    id: "ship",
    label: "Ship",
    icon: (
      <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 3v12M8 11l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5 19h14" strokeLinecap="round" />
      </svg>
    ),
    description:
      "Preview with Remotion, tune your spec, then export — your project and assets stay in a local workspace you control.",
  },
] as const;

export function ModeTabs() {
  const [active, setActive] = useState<(typeof modes)[number]["id"]>("explore");

  const current = modes.find((m) => m.id === active) ?? modes[0];

  return (
    <section id="workflows" className="scroll-mt-24 border-y border-black/[0.06] bg-[#ebeae8] px-4 py-20 md:px-6">
      <div className="mx-auto max-w-4xl text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neutral-500">3 workflows</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">
          Plan, edit, ship — without leaving the app
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-neutral-600">
          Explore mode for story planning, Edit mode for agent-driven timeline work, Ship for preview and export.
        </p>

        {/* Outer track: full pill. Inner segments: equal stadium pills (rounded-full + fixed height) so curvature matches the track. */}
        <div className="mx-auto mt-10 max-w-xl rounded-full border border-black/[0.06] bg-white p-1.5 shadow-sm">
          <div className="grid grid-cols-3 gap-1.5 sm:gap-1">
            {modes.map((mode) => {
              const isActive = active === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setActive(mode.id)}
                  className={`flex min-h-[4.5rem] w-full flex-col items-center justify-center gap-1.5 rounded-full border-2 px-2 py-2 text-xs font-semibold transition sm:min-h-[3.25rem] sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${
                    isActive
                      ? "border-cap-blue/45 bg-neutral-100 text-neutral-900"
                      : "border-transparent text-neutral-500 hover:bg-neutral-50 hover:text-neutral-800"
                  }`}
                >
                  <span
                    className={`flex size-10 shrink-0 items-center justify-center rounded-full sm:size-9 ${
                      isActive ? "bg-white text-cap-blue" : "bg-neutral-100 text-neutral-500"
                    }`}
                  >
                    {mode.icon}
                  </span>
                  <span className="leading-tight">{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="mx-auto mt-8 max-w-2xl text-neutral-600">{current.description}</p>
      </div>
    </section>
  );
}
