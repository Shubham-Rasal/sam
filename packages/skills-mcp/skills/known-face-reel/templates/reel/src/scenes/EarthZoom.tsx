import { AbsoluteFill, Img, interpolate, random } from "remotion";
import { Caret, Pin, Stage, typedText } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { clamp, mix, outExpo, useShot } from "../lib/shot.tsx";

type P = { img: string; text: string; endOn: string };
export const EarthZoom = ({ img, text, endOn }: P) => {
  const { f, w, h, portrait, at, asset, dur } = useShot();
  const k = interpolate(f, [0, 20], [0, 1], { ...clamp, easing: outExpo }), d = mix(2400, 250, k) - interpolate(f, [20, dur], [0, 60], clamp), y = portrait ? -110 : -90;
  const typed = typedText(text, f, 3, at(endOn, dur - 12) + 9), size = portrait ? 47 : 44;
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 40%, #0a1530, #02040a 75%)" }}>
      <svg width={w} height={h} style={{ position: "absolute" }}>
        {Array.from({ length: 260 }, (_, i) => { const a = random(`a${i}`) * 6.283, r = random(`r${i}`) * Math.hypot(w, h) * 0.62 * mix(2.4, 1, k) * (1 - f * 0.0008); return <circle key={i} cx={w / 2 + Math.cos(a) * r} cy={h / 2 + Math.sin(a) * r} r={0.8 + random(`s${i}`) * 2.1} fill="#fff" opacity={0.25 + random(`o${i}`) * 0.7} />; })}
      </svg>
      <Stage>
        <Pin y={y}><Img src={asset(`img/${img}`)} style={{ width: d, height: d, maxWidth: "none", transform: `rotate(${f * 0.35}deg)`, filter: "drop-shadow(0 0 40px rgba(90,160,255,.45))" }} /></Pin>
        <Pin y={portrait ? 130 : 130}><div style={{ fontFamily: FONT.mono, fontWeight: 700, fontSize: size, letterSpacing: "-0.05em", color: "#fff", textShadow: "0 0 12px #000" }}>{typed}<Caret f={f} /></div></Pin>
      </Stage>
    </AbsoluteFill>
  );
};
