import Image from "next/image";
import { SamLogo } from "@/components/SamLogo";

function XIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.747l7.73-8.835L1.254 2.25H8.08l4.259 5.631 5.905-5.631Zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="relative min-h-dvh flex flex-col overflow-hidden bg-[#080c14]">
      {/* Ambient background */}
      <div className="pointer-events-none absolute inset-0 select-none">
        <div className="absolute inset-0 bg-gradient-to-b from-[#0c1526] via-[#080c14] to-[#080c14]" />
        <div className="absolute -top-32 left-1/2 h-[640px] w-[900px] -translate-x-1/2 rounded-full bg-blue-900/20 blur-[120px]" />
        <div className="absolute top-40 left-1/4 h-72 w-72 rounded-full bg-indigo-900/15 blur-[80px]" />
        <div className="absolute top-20 right-1/4 h-64 w-64 rounded-full bg-sky-900/15 blur-[80px]" />
      </div>

      {/* Navbar */}
      <nav className="relative z-20 flex items-center justify-between px-8 py-5">
        <div className="flex items-center gap-2.5">
          <SamLogo className="h-7 w-7" />
          <span className="text-[15px] font-semibold text-white/90">SAM</span>
        </div>
      </nav>

      {/* Hero */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-start px-6 pt-14 sm:pt-16">
        {/* Beta pill */}
        <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-1.5 text-[13px] font-medium text-white/60 backdrop-blur-sm">
          <span className="size-1.5 shrink-0 rounded-full bg-emerald-400/90" />
          Only in beta
        </div>

        <h1 className="max-w-3xl text-center text-5xl font-bold tracking-tight text-white sm:text-6xl lg:text-[72px] lg:leading-[1.08]">
          Edit video at the<br className="hidden sm:block" /> speed of thought.
        </h1>

        <p className="mt-6 max-w-md text-center text-lg text-white/45">
          An AI-native video editor. DM{" "}
          <a
            href="https://x.com/bluequbit"
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/70 underline decoration-white/30 underline-offset-2 transition-colors hover:text-white hover:decoration-white/50"
          >
            @bluequbit
          </a>{" "}
          on&nbsp;X for early access.
        </p>

        <a
          href="https://x.com/bluequbit"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[15px] font-semibold text-neutral-950 shadow-lg transition-all hover:bg-white/90 hover:shadow-white/10 active:scale-[0.98]"
        >
          <XIcon />
          Message @bluequbit
        </a>

        {/* Editor screenshot floating up from bottom */}
        <div className="mt-16 w-full max-w-6xl px-4 sm:px-8">
          <div className="overflow-hidden rounded-t-xl shadow-[0_-8px_80px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.06)]">
            {/* macOS title bar */}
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
      </main>

      {/* Bottom fade into screenshot */}
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 h-48 bg-gradient-to-t from-[#080c14] via-[#080c14]/60 to-transparent" />
    </div>
  );
}
