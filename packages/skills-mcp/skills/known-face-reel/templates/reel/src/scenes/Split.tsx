import { AbsoluteFill } from "remotion";
import { Media } from "../components/Media.tsx";
import { FONT } from "../lib/fonts.ts";
import { fitKey, ramp, useShot } from "../lib/shot.tsx";

type Side = { src: string; text: string[]; on: string; textOn?: string; pos?: string };
/** A | B. Side by side in 16:9, stacked in 9:16. */
export const Split = ({ a, b }: { a: Side; b: Side }) => {
  const { f, w, h, portrait, at } = useShot();
  const k = ramp(f, at(b.on), 9), size = portrait ? 190 : 150;
  const big = portrait ? h : w, cut = big * (1 - 0.5 * k);
  const pane = (from: number, len: number) => (portrait ? { left: 0, top: from, width: w, height: len } : { left: from, top: 0, width: len, height: h });
  const Label = ({ side, from }: { side: Side; from: number }) => (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      {side.text.map((t, i) => { const on = at(side.textOn ?? side.on, from) + i * 5, s = ramp(f, on, 6); return <div key={t} style={{ fontFamily: FONT.key, fontWeight: 700, fontSize: fitKey(t, (portrait ? w : w / 2) * 0.84, size), lineHeight: 0.9, letterSpacing: "-0.035em", color: "#fff", opacity: f < on ? 0 : s, transform: `scale(${1.4 - 0.4 * s})`, textShadow: "0 6px 26px rgba(0,0,0,.6)" }}>{t}</div>; })}
    </div>
  );
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <div style={{ position: "absolute", overflow: "hidden", ...pane(0, cut) }}><AbsoluteFill style={{ transform: `scale(${1.05 + f * 0.0012})` }}><Media src={a.src} pos={a.pos} grade="archive" style={{ filter: "brightness(.78)" }} /></AbsoluteFill><Label side={a} from={0} /></div>
      <div style={{ position: "absolute", overflow: "hidden", ...pane(cut, big / 2) }}><AbsoluteFill style={{ transform: `scale(${1.05 + f * 0.0012})` }}><Media src={b.src} pos={b.pos} grade="archive" style={{ filter: "brightness(.74)" }} /></AbsoluteFill><Label side={b} from={at(b.on)} /></div>
      <div style={{ position: "absolute", background: "#fff", ...(portrait ? { left: 0, right: 0, top: cut - 4, height: 8 } : { top: 0, bottom: 0, left: cut - 4, width: 8 }) }} />
    </AbsoluteFill>
  );
};
