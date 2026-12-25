import { AbsoluteFill, random, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

/** Grain + vignette over the whole reel: this is what glues photos, stock and type into one film. */
export const Film = ({ grain = 0.2 }: { grain?: number }) => {
  const f = useCurrentFrame();
  const t = Math.floor(f / 2); // grain on twos
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 50%, transparent 52%, rgba(0,0,0,.34) 100%)" }} />
      <AbsoluteFill style={{ opacity: grain, mixBlendMode: "overlay", backgroundImage: `url(${staticFile("fx/grain.png")})`, backgroundPosition: `${Math.floor(random(`gx${t}`) * 720)}px ${Math.floor(random(`gy${t}`) * 720)}px` }} />
    </AbsoluteFill>
  );
};

/** Vignetted off-white paper with drifting dust: the reel's home base between images. */
export const Paper = ({ tone = "#f1efe9" }: { tone?: string }) => {
  const f = useCurrentFrame();
  const { width: w, height: h } = useVideoConfig();
  const t = Math.floor(f / 5);
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 46%, #fbfaf6 0%, ${tone} 48%, #d3d0c8 100%)` }}>
      <svg width={w} height={h} style={{ position: "absolute" }}>
        {Array.from({ length: 16 }, (_, i) => {
          const r = (k: string) => random(`dust${i}${k}${i < 10 ? "" : t}`);
          const x = r("x") * w, y = r("y") * h, a = r("a") * 6.28, l = 5 + r("l") * 20;
          return <path key={i} d={`M${x} ${y}q${Math.cos(a) * l} ${Math.sin(a) * l} ${Math.cos(a + 0.7) * l * 1.6} ${Math.sin(a + 0.7) * l * 1.6}`} stroke="#4a473f" strokeWidth={1 + r("s") * 1.6} opacity={0.12 + r("o") * 0.3} fill="none" strokeLinecap="round" />;
        })}
      </svg>
    </AbsoluteFill>
  );
};
