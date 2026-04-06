import Link from "next/link";

export function CTABanner() {
  return (
    <section className="border-t border-black/[0.06] bg-neutral-950 px-4 py-20 text-white md:px-6">
      <div className="mx-auto max-w-4xl text-center">
        <p className="text-sm font-medium uppercase tracking-[0.35em] text-neutral-400">Plan · Edit · Ship</p>
        <h2 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
          Ready to edit with an agent that uses your timeline?
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-neutral-400">
          SAM is in public beta — proprietary software, not open source. Join the waitlist for install access; we onboard
          testers in waves.
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/beta"
            className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-neutral-900 hover:bg-neutral-100"
          >
            Join public beta
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-transparent px-6 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            Contact
          </Link>
        </div>
        <p className="mt-6 text-sm text-neutral-500">
          See <Link href="/docs" className="underline underline-offset-2 hover:text-white">documentation</Link> for how
          the beta is structured.
        </p>
      </div>
    </section>
  );
}
