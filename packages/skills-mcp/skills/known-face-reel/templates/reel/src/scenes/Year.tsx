import { AbsoluteFill, random } from "remotion";
import { Media } from "../components/Media.tsx";
import { Pin, Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { mix, ramp, useShot } from "../lib/shot.tsx";

type P = { year: string; on: string; clip: string };
/** Black. Then the year, torn apart by RGB glitch, digits flying open over red. */
export const Year = ({ year, on, clip }: P) => {
  const { f, portrait, at } = useShot();
  const s = at(on), t = f - s, hit = t >= 0, k = ramp(f, s + 2, 18), burst = hit ? Math.max(0, 1 - t / 13) : 0;
  const tear = burst > 0 ? burst : random(`q${Math.floor(f / 2)}`) > 0.82 ? 0.3 : 0;
  const size = portrait ? 520 : 560, gap = mix(0, portrait ? 22 : 90, k);
  const Digits = ({ c, dx, clipY }: { c: string; dx: number; clipY?: [number, number] }) => (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", transform: `translateX(${dx}px)`, mixBlendMode: c === "#fff" ? undefined : "screen", clipPath: clipY ? `inset(${clipY[0]}% 0 ${100 - clipY[1]}% 0)` : undefined }}>
      <div style={{ display: "flex", gap, fontFamily: FONT.key, fontWeight: 700, fontSize: size, lineHeight: 1, letterSpacing: "-0.04em", color: c }}>{[...year].map((d, i) => <span key={i}>{d}</span>)}</div>
    </AbsoluteFill>
  );
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {hit ? (
        <AbsoluteFill style={{ transform: `scale(${1 + burst * 0.16 + t * 0.002}) translate(${(random(`a${f}`) - 0.5) * burst * 60}px,${(random(`b${f}`) - 0.5) * burst * 60}px)` }}>
          <AbsoluteFill style={{ background: t < 2 ? "#fff" : "#d3000f" }} />
          <AbsoluteFill style={{ opacity: t < 2 ? 0 : 0.85, mixBlendMode: "multiply", filter: "invert(1)" }}><Media src={`clips/${clip}`} grade="threshold" /></AbsoluteFill>
          <Digits c="#ff0030" dx={-tear * 70} /><Digits c="#00f0ff" dx={tear * 70} />
          {tear > 0.05 ? Array.from({ length: 7 }, (_, i) => <Digits key={i} c="#fff" dx={(random(`d${i}${f}`) - 0.5) * tear * 240} clipY={[(i * 100) / 7, ((i + 1) * 100) / 7]} />) : <Digits c="#fff" dx={0} />}
        </AbsoluteFill>
      ) : (
        <Stage><Pin><div style={{ fontFamily: FONT.sans, fontWeight: 800, fontSize: portrait ? 104 : 84, letterSpacing: "-0.055em", color: "#fff", opacity: f < 1 ? 0 : 1 }}>Then</div></Pin></Stage>
      )}
      <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,.2) 0 2px, transparent 2px 6px)", opacity: hit ? 1 : 0 }} />
    </AbsoluteFill>
  );
};
