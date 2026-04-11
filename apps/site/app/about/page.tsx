import Link from "next/link";
import type { Metadata } from "next";
import { SamLogo } from "@/components/SamLogo";
import { WallpaperBackdrop } from "@/components/WallpaperBackdrop";
import { earlyAccessHref } from "@/lib/x-early-access";

const DEMO_VIDEO_URL = "https://www.youtube.com/watch?v=PbdPzC5BN9s";

export const metadata: Metadata = {
  title: "About — Sam",
  description:
    "Sam is a desktop AI-native video editor. Describe edits in natural language; the agent runs real timeline tools on your machine.",
};

export default function AboutPage() {
  const accessUrl = earlyAccessHref();

  return (
    <div className="relative min-h-[100svh] min-h-dvh overflow-x-hidden bg-[#080c14] font-[var(--font-geist-sans)] text-white supports-[min-height:100dvh]:min-h-[100dvh]">
      <WallpaperBackdrop />

      <nav className="relative z-10 grid min-h-[3rem] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-4 sm:min-h-[3.25rem] sm:gap-3 sm:px-6 sm:py-5 md:px-10 md:py-6 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex min-w-0 items-center justify-start">
          <span className="text-[12px] font-medium text-white/70 sm:text-[13px]">About</span>
        </div>

        <div className="flex min-w-0 justify-center">
          <Link
            href="/"
            className="inline-flex max-w-full touch-manipulation items-center gap-1.5 rounded-md py-1 opacity-90 transition hover:opacity-100 min-[400px]:gap-2"
          >
            <SamLogo className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" priority />
            <span className="truncate text-[14px] font-semibold tracking-tight text-white/80 sm:text-[15px]">Sam</span>
          </Link>
        </div>

        <div className="flex min-w-0 items-center justify-end">
          <a
            href={DEMO_VIDEO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="touch-manipulation rounded-md py-2.5 text-right text-[12px] font-medium text-white/40 transition hover:text-white/80 sm:text-[13px]"
          >
            <span className="sm:hidden">Demo</span>
            <span className="hidden sm:inline">Watch demo</span>
          </a>
        </div>
      </nav>

      <main className="relative z-10 mx-auto w-full max-w-2xl px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 sm:px-8 sm:pb-24 sm:pt-10 md:px-10">
        <h1 className="text-[clamp(1.5rem,4vw+0.75rem,2.25rem)] font-semibold leading-tight tracking-tight text-white sm:text-4xl">
          About Sam
        </h1>
        <div className="mt-6 space-y-5 text-[15px] leading-relaxed text-white/55 sm:mt-8 sm:text-base">
          <p>
            Sam is a <strong className="font-medium text-white/80">desktop video editor</strong> where an AI
            assistant doesn&apos;t just chat — it runs real tools: timeline edits, captions, voiceover, media
            search, and more. Your project stays on your machine.
          </p>
          <p>
            We&apos;re building for people who want to <strong className="font-medium text-white/80">edit by
            describing what they want</strong>, with a local workspace and a preview that matches what you
            export.
          </p>
          <p className="text-white/40">
            Sam is in early access. DM on{" "}
            <a
              href={accessUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="touch-manipulation text-white/55 underline decoration-white/20 underline-offset-4 hover:text-white/80"
            >
              X
            </a>{" "}
            if you&apos;d like to try it.
          </p>
        </div>
      </main>
    </div>
  );
}
