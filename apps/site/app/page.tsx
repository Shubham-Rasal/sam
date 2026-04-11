import Image from "next/image";
import Link from "next/link";
import { SamLogo } from "@/components/SamLogo";
import { WallpaperBackdrop } from "@/components/WallpaperBackdrop";
import { earlyAccessHref } from "@/lib/x-early-access";

const DEMO_VIDEO_URL = "https://www.youtube.com/watch?v=PbdPzC5BN9s";

function EditorMockup() {
  return (
    <div className="relative mx-auto w-full max-w-[min(100%,100vw-1.5rem)] overflow-hidden rounded-t-xl border border-b-0 border-white/[0.1] shadow-[0_-24px_100px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.07)] sm:max-w-none sm:rounded-t-2xl">
      <div className="flex h-9 min-h-[36px] shrink-0 items-center gap-1.5 border-b border-white/[0.07] bg-[#0f0f0f] px-2.5 sm:h-10 sm:gap-2 sm:px-4">
        <span className="size-[9px] shrink-0 rounded-full bg-[#ff5f57] sm:size-[10px]" aria-hidden />
        <span className="size-[9px] shrink-0 rounded-full bg-[#febc2e] sm:size-[10px]" aria-hidden />
        <span className="size-[9px] shrink-0 rounded-full bg-[#28c840] sm:size-[10px]" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-center font-geist-sans text-[9px] font-medium tracking-wide text-white/20 sm:text-[11px]">
          Sam — Video Editor
        </span>
      </div>
      <Image
        src="/images/editor.png"
        alt="Sam video editor — agent panel, assets, and timeline"
        width={1920}
        height={1080}
        className="block h-auto w-full max-w-full"
        priority
        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 100vw, 1200px"
      />
    </div>
  );
}

export default function Home() {
  const accessUrl = earlyAccessHref();

  return (
    <section
      className="relative isolate box-border flex min-h-0 flex-col overflow-x-hidden overflow-y-hidden bg-[#080c14] font-[var(--font-geist-sans)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] [height:100svh] supports-[height:100dvh]:[height:100dvh]"
    >
      <WallpaperBackdrop />

      <nav className="relative z-10 grid min-h-[3rem] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 sm:min-h-[3.25rem] sm:gap-3">
        <div className="flex min-w-0 items-center justify-start">
          <Link
            href="/about"
            className="touch-manipulation rounded-md py-2.5 text-[12px] font-medium text-white/40 transition hover:text-white/80 sm:text-[13px]"
          >
            About
          </Link>
        </div>

        <div className="flex min-w-0 justify-center">
          <Link
            href="/"
            className="touch-manipulation inline-flex max-w-full items-center gap-1.5 rounded-md py-1 opacity-90 transition hover:opacity-100 min-[400px]:gap-2"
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

      <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center px-1 text-center sm:px-2">
        <h1 className="max-w-[min(20ch,100%)] text-balance text-[clamp(1.65rem,5.4vw+0.6rem,4.25rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:max-w-[18ch] sm:leading-[1.05] md:text-6xl lg:text-[4.25rem]">
          The AI-native video editor
        </h1>
        <div className="mt-4 flex w-full min-w-0 justify-center sm:mt-5">
          <div className="max-w-full overflow-x-auto overflow-y-visible [scrollbar-width:none] sm:overflow-visible [&::-webkit-scrollbar]:hidden">
            <p className="mx-auto w-max whitespace-nowrap px-3 text-center text-[clamp(0.625rem,2.25vw+0.125rem,1.0625rem)] leading-snug tracking-[-0.015em] text-white/38 sm:px-4 sm:text-[clamp(0.8125rem,1.2vw+0.5rem,1.0625rem)]">
              Describe the cut — the agent runs real timeline edits — local-first — on your machine.
            </p>
          </div>
        </div>

        <a
          href={accessUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative mt-7 inline-flex min-h-[48px] min-w-[min(100%,280px)] max-w-full touch-manipulation items-center justify-center overflow-hidden rounded-full border border-[#e8e2d8]/14 bg-[#0a0b0e]/55 px-6 py-3 text-[14px] font-medium leading-snug tracking-wide text-[#f2ede6]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_12px_40px_-16px_rgba(0,0,0,0.75)] backdrop-blur-[10px] transition-[border-color,box-shadow,transform,color,background-color] duration-300 ease-out before:pointer-events-none before:absolute before:inset-0 before:rounded-full before:bg-gradient-to-b before:from-white/[0.07] before:to-transparent before:opacity-80 before:content-[''] active:scale-[0.98] sm:mt-10 sm:min-h-0 sm:min-w-0 sm:px-9 sm:py-3.5 hover:border-[#ebe4d9]/28 hover:bg-[#0c0d10]/75 hover:text-white hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(235,228,217,0.06),0_24px_56px_-20px_rgba(0,0,0,0.65),0_0_48px_-12px_rgba(232,220,200,0.08)]"
        >
          <span className="relative px-1">DM for access</span>
        </a>
      </div>

      <div className="relative z-10 h-4 shrink-0 sm:h-8 md:h-10" />

      <div className="relative z-10 h-[min(38svh,260px)] shrink-0 sm:h-[40dvh] md:h-[44dvh]">
        <div className="h-full px-0 sm:px-3 md:px-6 lg:px-10">
          <EditorMockup />
        </div>
      </div>
    </section>
  );
}
