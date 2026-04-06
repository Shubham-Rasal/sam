import Image from "next/image";
import { SamLogo } from "@/components/SamLogo";
import { DescribeTheChange } from "@/components/DescribeTheChange";
import { HomeFooter } from "@/components/HomeFooter";

function SamuraiBackdrop({ imagePriority = false }: { imagePriority?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      <Image
        src="/sam-home-bg.png"
        alt=""
        fill
        priority={imagePriority}
        className="object-cover object-[center_24%] sm:object-[center_20%] lg:object-center"
        sizes="100vw"
      />
      {/* Left / top: keep text readable without hiding the whole scene */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#05070c]/88 via-[#080c14]/45 to-[#060912]/35" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#05070c]/50 via-transparent to-transparent" />
      {/* Long vertical fade so the art reads across the hero, then blends fully into #080c14 */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent from-20% via-[#080c14]/35 via-50% to-[#080c14]" />
    </div>
  );
}

export default function Home() {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-[#080c14]">
      {/* 1 — Hero: headline on samurai (tall enough for full-bleed art + gradual fade) */}
      <div className="relative min-h-[min(78dvh,820px)] shrink-0 overflow-hidden pb-12 pt-0 sm:min-h-[min(82dvh,900px)]">
        <SamuraiBackdrop imagePriority />
        <nav className="relative z-20 flex items-center justify-between px-8 py-5">
          <SamLogo className="h-11 w-11 sm:h-12 sm:w-12" priority />
        </nav>

        <main className="relative z-10 flex flex-col items-center px-6 pb-4 pt-2 sm:pt-4">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-1.5 text-[13px] font-medium text-white/60 backdrop-blur-sm">
            <span className="size-1.5 shrink-0 rounded-full bg-emerald-400/90" />
            Only in beta
          </div>

          <h1 className="max-w-3xl text-center text-5xl font-bold tracking-tight text-white sm:text-6xl lg:text-[72px] lg:leading-[1.08]">
            Video editor for noobs.
          </h1>

          <p className="mt-6 max-w-md text-center text-lg text-white/45">
            An AI-native video editor. DM{" "}
            <a
              href="https://x.com/bluequbit"
              target="_blank"
              rel="noopener noreferrer"
              className="text-white/70 underline decoration-white/30 underline-offset-2 transition-colors hover:text-white hover:decoration-white/50"
            >
              me
            </a>{" "}
            on&nbsp;X for early access.
          </p>
        </main>
      </div>

      {/* 2 — Editor preview (first “product” beat) */}
      <div className="relative z-10 w-full bg-[#080c14] px-4 pb-10 pt-2 sm:px-8">
        <div className="mx-auto w-full max-w-6xl">
          <div className="overflow-hidden rounded-t-xl shadow-[0_-8px_80px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.06)]">
            <div className="flex h-10 shrink-0 items-center gap-2 border-b border-white/[0.07] bg-[#1c1c1e] px-4">
              <span className="size-3 rounded-full bg-[#ff5f57]" aria-hidden />
              <span className="size-3 rounded-full bg-[#febc2e]" aria-hidden />
              <span className="size-3 rounded-full bg-[#28c840]" aria-hidden />
              <span className="flex-1 text-center text-[11px] font-medium tracking-wide text-white/25">
                SAM — Video Editor
              </span>
            </div>
            <Image
              src="/images/editor.png"
              alt="SAM video editor interface"
              width={1920}
              height={1080}
              className="block h-auto w-full object-cover object-top"
              priority
              sizes="(min-width: 1280px) 1280px, 100vw"
            />
          </div>
        </div>
      </div>

      {/* 3 — Describe the change + floating feature illustration */}
      <div className="relative min-h-[min(100dvh,720px)] shrink-0 overflow-hidden bg-[#080c14] py-16 sm:py-20">
        <div className="relative z-10 mx-auto flex w-full max-w-5xl justify-center px-6">
          <DescribeTheChange />
        </div>
      </div>

      <HomeFooter />
    </div>
  );
}
