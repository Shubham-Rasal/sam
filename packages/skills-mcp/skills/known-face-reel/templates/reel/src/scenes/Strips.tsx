import { AbsoluteFill, Img, interpolate } from "remotion";
import { Media } from "../components/Media.tsx";
import { inOut, mix, ramp, useShot } from "../lib/shot.tsx";

type P = { img: string; crowd: string };
/** Subject sliced into vertical blinds that turn in 3D, walking away from a green-tinted crowd. */
export const Strips = ({ img, crowd }: P) => {
  const { f, w, h, portrait, dur, asset } = useShot();
  const n = 9, ih = portrait ? w * 1.51 : h * 1.02, iw = ih * 1.2588, sw = (portrait ? w : iw) / n;
  const x0 = portrait ? 0 : (w - iw) / 2, off = portrait ? w * 0.86 : 0;
  return (
    <AbsoluteFill style={{ background: "#020604" }}>
      <AbsoluteFill style={{ transform: `scale(1.12) translateX(${interpolate(f, [0, dur], [40, -60])}px)`, filter: "invert(1) hue-rotate(180deg)" }}><Media src={`clips/${crowd}`} grade="threshold" style={{ opacity: 0.9 }} /></AbsoluteFill>
      <AbsoluteFill style={{ background: "#17d667", mixBlendMode: "multiply" }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 50%, transparent 20%, rgba(0,0,0,.8) 90%)" }} />
      <div style={{ position: "absolute", inset: 0, perspective: 1700 }}>
        {Array.from({ length: n }, (_, i) => {
          const k = ramp(f, i * 1.1, 16), out = ramp(f, dur - 10 + (n - i) * 0.5, 12, inOut);
          return (
            <div key={i} style={{ position: "absolute", left: x0 + i * sw, bottom: portrait ? h * 0.02 : 0, width: sw + 1, height: ih, overflow: "hidden", transform: `translate3d(${out * 240}px, ${(i % 2 ? 1 : -1) * (1 - k) * 260 + Math.sin(f * 0.1 + i) * 6}px, ${(i % 2 ? 60 : -60) * (1 - k * 0.6)}px) rotateY(${mix(84, i % 2 ? -11 : 11, k) - out * 70}deg)` }}>
              <Img src={asset(`img/${img}`)} style={{ position: "absolute", width: iw, height: ih, maxWidth: "none", left: -i * sw - off, bottom: 0, filter: `contrast(1.2) saturate(.75) brightness(${i % 2 ? 0.8 : 1.05})` }} />
              <div style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, rgba(0,0,0,.35), transparent 20%, transparent 85%, rgba(255,255,255,.13))", maskImage: "linear-gradient(transparent 25%, #000 60%)", opacity: 0.6 }} />
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
