/** Keep the mobile crop small even on high-density screens. */
export function Landscape({ name, eager = false }: { name: "field" | "night" | "dusk"; eager?: boolean }) {
  const base = `/landscapes/${name}`;
  return (
    <div className="canvas" aria-hidden>
      <picture>
        <source type="image/avif" media="(max-width: 740px)" srcSet={`${base}-1200.avif`} />
        <source type="image/avif" srcSet={`${base}-1920.avif 1920w, ${base}-2560.avif 2560w`} sizes="100vw" />
        <source media="(max-width: 740px)" srcSet={`${base}-small.webp`} />
        {/* Static exports have no image optimization server. */}
        <img
          className="landscape"
          src={`${base}.webp`}
          alt=""
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
        />
      </picture>
    </div>
  );
}
