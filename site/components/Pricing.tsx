import Link from "next/link";

export function Pricing() {
  return (
    <section id="beta" className="scroll-mt-24 border-t border-black/[0.06] bg-[#ebeae8] px-4 py-24 md:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cap-blue">Public beta</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">
            SAM isn&apos;t publicly released yet
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-neutral-600">
            We&apos;re onboarding testers in waves. There is no app store release yet, no public download, and{" "}
            <strong className="font-medium text-neutral-800">SAM is not open source</strong> — join the beta for
            updates when your cohort is invited.
          </p>
        </div>

        <div className="mx-auto mt-14 grid max-w-3xl gap-8 lg:grid-cols-1">
          <div className="flex flex-col rounded-[28px] border border-black/[0.06] bg-white p-8 shadow-[0_20px_60px_rgba(0,0,0,0.06)] md:p-10">
            <h3 className="text-xl font-semibold">Join the public beta</h3>
            <p className="mt-2 text-neutral-600">
              SAM is proprietary desktop software (not open source). Beta builds are shared directly with invited testers.
            </p>

            <ul className="mt-8 flex-1 space-y-3 text-sm text-neutral-700">
              <li className="flex gap-2">
                <span className="text-cap-blue">✓</span> macOS and Windows (Electron)
              </li>
              <li className="flex gap-2">
                <span className="text-cap-blue">✓</span> Explore + Edit workflows with an agent that runs real tools
              </li>
              <li className="flex gap-2">
                <span className="text-cap-blue">✓</span> Local workspace, Remotion preview, FFmpeg pipeline
              </li>
              <li className="flex gap-2">
                <span className="text-cap-blue">✓</span> Bring your own keys for optional providers where configured
              </li>
            </ul>

            <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href="/beta"
                className="inline-flex justify-center rounded-full bg-neutral-900 px-6 py-3 text-center text-sm font-semibold text-white hover:bg-neutral-800"
              >
                How beta works
              </Link>
              <Link
                href="/contact"
                className="inline-flex justify-center rounded-full border border-neutral-200 bg-neutral-50 px-6 py-3 text-center text-sm font-semibold text-neutral-900 hover:bg-neutral-100"
              >
                Contact the team
              </Link>
            </div>
            <p className="mt-4 text-xs text-neutral-500">
              Add your real beta signup URL or email in <code className="rounded bg-neutral-100 px-1">/contact</code>{" "}
              and marketing copy when you wire forms.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
