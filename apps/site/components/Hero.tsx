import Image from "next/image";
import Link from "next/link";
import { TrustedBy } from "./TrustedBy";

function HeroMockup() {
  return (
    <div className="relative w-full max-w-xl">
      <div className="overflow-hidden rounded-[20px] border border-black/[0.08] bg-white shadow-[0_24px_80px_rgba(0,0,0,0.12)]">
        <div className="relative aspect-[16/10] w-full">
          <Image
            src="/images/sam/hero-editor.png"
            alt="SAM desktop video editor with dark preview, blue play control, and timeline"
            fill
            className="object-cover object-top"
            priority
            sizes="(max-width: 1024px) 100vw, 560px"
          />
        </div>
      </div>
    </div>
  );
}

export function Hero() {
  return (
    <section id="hero" className="px-4 pb-16 pt-6 md:px-6 md:pb-24 md:pt-10">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight text-neutral-950 sm:text-5xl lg:text-[3.25rem] lg:leading-[1.08]">
            An agentic video editor that actually edits
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-neutral-600">
            <strong className="font-semibold text-neutral-800">SAM</strong> is a desktop workspace where an AI
            assistant doesn&apos;t just chat — it runs tools: timeline edits, storyboard planning, stock footage,
            voiceover, captions, and perception over your media. Local-first, Remotion-powered preview, your files stay
            yours.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/beta"
              className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800"
            >
              <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M12 7a4 4 0 100 8 4 4 0 000-8z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Join public beta
            </Link>
            <Link
              href="/workflows"
              className="inline-flex items-center gap-2 rounded-full bg-cap-blue px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-cap-blue/25 transition hover:bg-blue-600"
            >
              <span className="flex size-6 items-center justify-center rounded-full bg-white/20 text-xs">
                ✦
              </span>
              See workflows
            </Link>
          </div>
          <p className="mt-4 text-sm text-neutral-500">
            Public beta · Electron · Local workspace · Not open source
          </p>
          <p className="mt-2 text-sm text-neutral-600">
            <Link href="/beta" className="font-medium text-cap-blue underline decoration-cap-blue/30 underline-offset-4 hover:decoration-cap-blue">
              How beta access works
            </Link>
          </p>
          <TrustedBy />
        </div>
        <div className="flex justify-center lg:justify-end">
          <HeroMockup />
        </div>
      </div>
    </section>
  );
}
