import Image from "next/image";
import { SamLogo } from "@/components/SamLogo";
import { DescribeTheChange } from "@/components/DescribeTheChange";
import { HomeFooter } from "@/components/HomeFooter";

/** Full-viewport stack: photo stays visible; overlays stay light except a soft bottom fade into #080c14. */
function FullBleedBackdrop({ imagePriority = false }: { imagePriority?: boolean }) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 h-dvh w-full overflow-hidden"
      aria-hidden
    >
      <Image
        src="/sam-home-bg.png"
        alt=""
        fill
        priority={imagePriority}
        className="object-cover object-[55%_22%] sm:object-[52%_18%] lg:object-[48%_14%]"
        sizes="100vw"
      />
      {/* Narrow left read lane only — was washing out the whole scene at /85 */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(90deg, rgba(5, 7, 12, 0.72) 0%, rgba(5, 7, 12, 0.18) 32%, transparent 58%)",
        }}
      />
      {/* Light top haze for nav / sky */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#05070c]/25 from-0% to-transparent to-[28%]" />
      {/* Vertical fade — slightly lighter mid band so UI below the fold stays legible */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, rgba(8, 12, 20, 0) 0%, rgba(8, 12, 20, 0.1) 38%, rgba(8, 12, 20, 0.38) 68%, rgba(8, 12, 20, 0.82) 90%, rgb(8, 12, 20) 100%)",
        }}
      />
    </div>
  );
}

export default function Home() {
  return (
    /* No bg here — avoids painting over z-0 backdrop in some stacks; below-fold sections set bg explicitly */
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-hidden">
      <FullBleedBackdrop imagePriority />

      {/* First fold: title sits a bit higher; editor peeks (~20% of its height) into the viewport */}
      <div className="relative z-10 flex min-h-dvh shrink-0 flex-col pt-0 pb-0">
        <nav className="flex shrink-0 items-center justify-between px-8 py-4 sm:py-5">
          <SamLogo className="h-11 w-11 sm:h-12 sm:w-12" priority />
        </nav>

        <main className="flex flex-1 flex-col items-center justify-start px-6 pb-6 pt-2 sm:pt-4">
          <h1 className="max-w-3xl text-center text-5xl font-bold tracking-tight text-white sm:text-6xl lg:text-[72px] lg:leading-[1.08]">
            Video editor for noobs.
          </h1>

          <p className="mt-5 max-w-md text-center text-lg text-white/45 sm:mt-6">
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

      {/* No solid bg — fixed backdrop shows through; only the screenshot + chrome read as “the editor” */}
      <div
        className="relative z-10 w-full px-4 pb-10 sm:px-8 -mt-96"
      >
        <div className="mx-auto w-full max-w-6xl">
          <div className="overflow-hidden">
            <div className="flex h-10 shrink-0 items-center gap-2 border-b border-white/10 bg-black/25 px-4 backdrop-blur-md">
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
              className="block h-auto w-full object-cover object-[50%_0%] -translate-y-10 sm:-translate-y-3"
              priority
              sizes="(min-width: 1280px) 1280px, 100vw"
            />
          </div>
        </div>
      </div>

      {/* No overflow-y clip (was cutting floating cards). No min-h void — height follows content + padding. */}
      <div className="relative z-10 shrink-0 overflow-x-hidden bg-gradient-to-b from-transparent via-[#080c14]/12 to-[#080c14] pb-16 pt-20 sm:pb-20 sm:pt-24">
        <div className="relative mx-auto flex w-full max-w-5xl justify-center px-6">
          <DescribeTheChange />
        </div>
      </div>

      <div className="relative z-10 bg-[#080c14]">
        <HomeFooter />
      </div>
    </div>
  );
}
