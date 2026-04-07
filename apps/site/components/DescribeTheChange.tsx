"use client";

import { useState } from "react";

function CursorBracketIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M4 7V4h3M4 17v3h3M20 7V4h-3M20 17v3h-3" />
      <path d="M9 12h6" />
    </svg>
  );
}

function ArrowUpIcon({ className }: { className?: string }) {
  return (
    <svg className={className} width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 4l8 8h-5v8h-6v-8H4l8-8z" />
    </svg>
  );
}

const cardShell =
  "rounded-xl border border-white/15 bg-[#0c101a]/95 p-3 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-md ring-1 ring-white/[0.06]";

/** README: Effects — color grading (brightness, contrast, saturation) */
function CardColorGrade() {
  return (
    <div className={cardShell}>
      <div className="flex items-center gap-2 text-[11px] font-semibold text-white/95">
        <span className="flex size-5 items-center justify-center rounded-md bg-emerald-500/20 text-emerald-400">✓</span>
        Color grade
      </div>
      <p className="mt-0.5 text-[9px] leading-tight text-white/60">Brightness · contrast · saturation</p>
      <div className="mt-2 flex gap-1.5">
        <span className="size-6 rounded-full border border-white/20 bg-gradient-to-br from-amber-200/40 to-rose-500/30 animate-describe-hue" />
        <span
          className="size-6 rounded-full border border-white/20 bg-gradient-to-br from-sky-400/40 to-indigo-600/40 animate-describe-hue"
          style={{ animationDelay: "-2.5s" }}
        />
        <span
          className="size-6 rounded-full border border-white/20 bg-gradient-to-br from-neutral-200/30 to-neutral-900/50 animate-describe-hue"
          style={{ animationDelay: "-5s" }}
        />
      </div>
    </div>
  );
}

/** README: Timeline — trim, move, split at playhead */
function CardTrimSplit() {
  return (
    <div className={cardShell}>
      <div className="flex items-center gap-2 text-[11px] font-semibold text-white/95">
        <span className="flex size-5 items-center justify-center rounded-md bg-orange-500/20 text-orange-300">⌁</span>
        Trim &amp; split
      </div>
      <p className="mt-0.5 text-[9px] leading-tight text-white/60">Clips on the timeline</p>
      <div className="relative mt-2 h-8 overflow-hidden rounded-md bg-black/55 px-1 ring-1 ring-white/10">
        <div className="flex h-full items-center gap-0.5">
          <div className="h-4 flex-1 rounded-sm bg-white/10" />
          <div className="h-4 flex-[1.2] rounded-sm bg-orange-500/50" />
          <div className="h-4 flex-1 rounded-sm bg-white/10" />
          <div className="h-4 flex-[0.8] rounded-sm bg-orange-500/35" />
        </div>
        <div className="pointer-events-none absolute inset-y-1 w-0.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)] animate-describe-playhead" />
      </div>
    </div>
  );
}

/** README: Transitions — crossfade, fade, wipe, etc. */
function CardTransitions() {
  return (
    <div className={cardShell}>
      <div className="flex items-center gap-2 text-[11px] font-semibold text-white/95">
        <span className="flex size-5 items-center justify-center rounded-md bg-fuchsia-500/20 text-fuchsia-200">◇</span>
        Transitions
      </div>
      <p className="mt-0.5 text-[9px] leading-tight text-white/60">Crossfade, slide, wipe…</p>
      <div className="relative mt-2 h-10 overflow-hidden rounded-md bg-black/55 ring-1 ring-white/10">
        <div className="absolute inset-0 bg-gradient-to-br from-white/15 to-white/5 animate-describe-crossfade-a" />
        <div className="absolute inset-0 bg-gradient-to-tl from-violet-500/35 to-transparent animate-describe-crossfade-b" />
        <div className="absolute bottom-1 left-1 right-1 flex justify-center text-[9px] text-white/65">A ↔ B</div>
      </div>
    </div>
  );
}

/** README: Captions & overlays — timed text, presets */
function CardCaptions() {
  return (
    <div className={cardShell}>
      <div className="flex items-center gap-2 text-[11px] font-semibold text-white/95">
        <span className="flex size-5 items-center justify-center rounded-md bg-sky-500/20 text-sky-300">T</span>
        Captions
      </div>
      <p className="mt-0.5 text-[9px] leading-tight text-white/60">Word-timed · presets</p>
      <div className="mt-2 space-y-1 font-mono text-[10px] text-white/70">
        <div className="flex justify-between rounded px-1 py-0.5 animate-describe-caption-line-0">
          <span className="text-white/80">02:21</span>
          <span>Welcome back…</span>
        </div>
        <div className="flex justify-between rounded px-1 py-0.5 animate-describe-caption-line-1">
          <span className="text-white/80">02:31</span>
          <span>Here&apos;s the cut.</span>
        </div>
      </div>
    </div>
  );
}

/** README: Voiceover — TTS + timeline + captions */
function CardVoiceover() {
  const heights = [
    0.35, 0.55, 0.4, 0.7, 0.45, 0.85, 0.5, 0.65, 0.4, 0.55, 0.35, 0.6, 0.45, 0.5, 0.4, 0.55, 0.45, 0.5, 0.4, 0.35,
  ];
  return (
    <div className={`${cardShell} shadow-[0_16px_48px_rgba(0,0,0,0.6)]`}>
      <div className="flex items-center gap-2 text-[11px] font-semibold text-white">
        <span className="flex size-5 items-center justify-center rounded-md bg-violet-500/25 text-violet-200">✦</span>
        Voiceover
      </div>
      <p className="mt-0.5 text-[9px] leading-tight text-white/65">TTS → timeline + captions</p>
      <div className="mt-2 flex h-7 items-end gap-px">
        {heights.map((h, i) => (
          <div
            key={i}
            className="w-0.5 flex-1 origin-bottom rounded-t bg-violet-400/70 animate-describe-wave-bar"
            style={{
              height: `${h * 100}%`,
              animationDelay: `${i * 0.06}s`,
            }}
          />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-white/75">
        <span className="truncate text-white/90">Narrator_1.wav</span>
        <span className="shrink-0 tabular-nums text-white/85">00:12</span>
      </div>
    </div>
  );
}

export function DescribeTheChange() {
  const [value, setValue] = useState("Add a narrator voiceover.");

  return (
    <section className="relative w-full max-w-5xl pb-4" aria-labelledby="describe-heading">
      {/* inset-0 tracks section height; parent page must not use overflow-y-hidden */}
      <div className="pointer-events-none absolute inset-0 hidden md:block" aria-hidden>
        <div className="animate-describe-float absolute left-0 top-[10%] w-[150px] scale-90 lg:left-[-4%]">
          <CardColorGrade />
        </div>
        <div className="animate-describe-float-delay-1 absolute left-1/2 top-[8%] w-[158px] -translate-x-1/2 scale-90">
          <CardTrimSplit />
        </div>
        <div className="animate-describe-float-delay-2 absolute right-0 top-[12%] w-[158px] scale-90 lg:right-[-4%]">
          <CardTransitions />
        </div>
        <div className="animate-describe-float-delay-3 absolute bottom-[8%] left-[2%] w-[158px] scale-90 lg:left-[-2%]">
          <CardCaptions />
        </div>
        <div className="animate-describe-float-delay-4 absolute bottom-[4%] right-[2%] w-[178px] scale-95 lg:right-[-2%]">
          <CardVoiceover />
        </div>
      </div>

      <div className="relative z-10 mx-auto max-w-xl px-1 pt-2 md:pt-0">
        <div className="mb-8 flex flex-col items-center rounded-2xl bg-black/45 px-5 py-6 text-center shadow-[0_8px_48px_rgba(0,0,0,0.6)] ring-1 ring-white/10 backdrop-blur-md md:items-start md:text-left">
          <div className="mb-3 flex items-center gap-2 text-white">
            <span className="flex size-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06]">
              <CursorBracketIcon className="text-white" />
            </span>
          </div>
          <h2
            id="describe-heading"
            className="text-2xl font-bold tracking-tight text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.85)] sm:text-3xl"
          >
            Describe the change
          </h2>
          <p className="mt-2 max-w-lg text-[15px] leading-relaxed text-white/80">
            The OpenCode agent runs timeline edits from chat: trim and split clips, captions and overlays, transitions,
            color grade, voiceover — same operations as in the README, routed through the bridge.
          </p>
        </div>

        <div className="relative rounded-2xl border border-white/15 bg-[#0a0e14]/95 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.55)] ring-1 ring-white/[0.07] backdrop-blur-xl">
          <label htmlFor="describe-prompt" className="sr-only">
            Editing prompt
          </label>
          <textarea
            id="describe-prompt"
            rows={3}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-white placeholder:text-white/40 focus:outline-none focus:ring-0"
            placeholder="Describe what you want to change…"
          />
          <div className="mt-2 flex justify-end">
            <button
              type="button"
              className="flex size-10 items-center justify-center rounded-full bg-white text-[#0a0f14] shadow-lg transition hover:bg-white/95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/50"
              aria-label="Send prompt"
            >
              <ArrowUpIcon className="-translate-y-px" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
