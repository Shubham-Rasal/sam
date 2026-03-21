import Link from "next/link";

/** Anchor target for nav "Docs" — beta docs ship with the app. */
export function DocsTeaser() {
  return (
    <section
      id="docs"
      className="scroll-mt-24 border-t border-black/[0.06] bg-cap-bg px-4 py-12 text-center md:px-6"
    >
      <p className="mx-auto max-w-2xl text-sm leading-relaxed text-neutral-600">
        <span className="font-semibold text-neutral-800">Documentation</span> for beta testers is included with the
        app (setup, agent behavior, and editor context).{" "}
        <Link href="/docs" className="font-medium text-cap-blue underline decoration-cap-blue/30 underline-offset-2 hover:decoration-cap-blue">
          Read the overview
        </Link>{" "}
        on this site — full detail arrives with your beta invite.
      </p>
    </section>
  );
}
