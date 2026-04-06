/** Illustrative social proof — not attributed to real individuals. */
const highlights = [
  {
    title: "Editors",
    body: "“I describe the cut; the agent places clips and captions. I still approve the risky stuff.”",
  },
  {
    title: "Creators",
    body: "“Storyboard mode turned a messy script into something I could actually shoot against.”",
  },
  {
    title: "Teams",
    body: "“Everything stays in a workspace folder — we’re not juggling five cloud tabs to find a shot.”",
  },
];

export function Testimonials() {
  return (
    <section className="overflow-hidden px-4 py-24 md:px-6">
      <div className="mx-auto max-w-6xl text-center">
        <h2 className="text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">
          Why people reach for an agentic timeline
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-neutral-600">
          SAM is for builders who want automation without giving up control — approvals, undo, and local files.
        </p>
      </div>

      <div className="mx-auto mt-14 grid max-w-5xl gap-6 md:grid-cols-3">
        {highlights.map((item, i) => {
          const rotations = ["-rotate-1", "rotate-1", "-rotate-1"] as const;
          return (
            <figure
              key={item.title}
              className={`rounded-2xl border border-black/[0.06] bg-white p-6 text-left shadow-[0_12px_40px_rgba(0,0,0,0.06)] ${rotations[i]}`}
            >
              <figcaption className="text-xs font-bold uppercase tracking-widest text-cap-blue">{item.title}</figcaption>
              <blockquote className="mt-3 text-sm leading-relaxed text-neutral-700">{item.body}</blockquote>
            </figure>
          );
        })}
      </div>

      <p className="mx-auto mt-10 max-w-lg text-center text-xs text-neutral-400">
        Illustrative quotes for positioning only — not testimonials from named customers.
      </p>
    </section>
  );
}
