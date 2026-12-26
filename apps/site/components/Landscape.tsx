/** A photo behind a section. Files: public/landscapes/<name>.webp and <name>-small.webp; credits in the README. */
export function Landscape({ name, eager = false }: { name: "field" | "night" | "dusk"; eager?: boolean }) {
  return (
    <div className="canvas" aria-hidden>
      {/* A plain img, because next/image writes no srcset for a static export. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="landscape"
        src={`/landscapes/${name}.webp`}
        srcSet={`/landscapes/${name}-small.webp 1200w, /landscapes/${name}.webp 2560w`}
        sizes="(max-width: 740px) 1200px, max(130vw, 1700px)"
        alt=""
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
      />
    </div>
  );
}
