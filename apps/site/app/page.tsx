import Image from "next/image";
import { SamLogo } from "@/components/SamLogo";
import { HomeFooter } from "@/components/HomeFooter";

function SamuraiBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 h-dvh w-full overflow-hidden" aria-hidden>
      <Image
        src="/sam-home-bg.png"
        alt=""
        fill
        priority
        className="object-cover object-[55%_22%] sm:object-[52%_18%] lg:object-[48%_14%]"
        sizes="100vw"
      />
      {/* Dark vignette so cards stay readable over the art */}
      <div className="absolute inset-0 bg-[#080c14]/70" />
    </div>
  );
}

export default function Home() {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-hidden">
      <SamuraiBackdrop />

      {/* Nav */}
      <nav className="relative z-10 flex shrink-0 items-center justify-between px-6 py-4 sm:px-8">
        <SamLogo className="h-9 w-9 sm:h-10 sm:w-10" priority />
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-[13px] text-white/35 backdrop-blur-sm sm:flex">
            <svg className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
            </svg>
            Search projects…
          </div>
          <a
            href="https://x.com/bluequbit"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-[13px] font-medium text-white/50 backdrop-blur-sm transition-colors hover:text-white/80"
          >
            Early access
          </a>
        </div>
      </nav>

      {/* Project grid */}
      <main className="relative z-10 flex-1 px-6 pt-6 pb-16 sm:px-8 sm:pt-8">
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">

          {/* Primary card — editor screenshot */}
          <div className="group col-span-1 cursor-pointer">
            <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.04] shadow-lg transition-all duration-200 group-hover:border-white/20 group-hover:shadow-[0_0_0_1px_rgba(255,255,255,0.12),0_8px_32px_rgba(0,0,0,0.5)]">
              {/* Fake window chrome */}
              <div className="flex h-7 shrink-0 items-center gap-1.5 border-b border-white/[0.07] bg-white/[0.04] px-3">
                <span className="size-2 rounded-full bg-[#ff5f57]" aria-hidden />
                <span className="size-2 rounded-full bg-[#febc2e]" aria-hidden />
                <span className="size-2 rounded-full bg-[#28c840]" aria-hidden />
              </div>
              <Image
                src="/images/editor.png"
                alt="SAM video editor"
                width={640}
                height={360}
                className="block h-auto w-full object-cover object-top"
                priority
                sizes="(min-width: 1280px) 256px, (min-width: 768px) 200px, 50vw"
              />
            </div>
            <p className="mt-2.5 text-[13px] font-semibold text-white/85">SAM — Video Editor</p>
            <p className="mt-0.5 text-[12px] text-white/35">AI-native. Currently in beta.</p>
          </div>

        </div>
      </main>

      <div className="relative z-10 bg-transparent">
        <HomeFooter />
      </div>
    </div>
  );
}
