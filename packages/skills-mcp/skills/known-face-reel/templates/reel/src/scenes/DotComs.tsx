import { AbsoluteFill, random } from "remotion";
import { Pin, Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { ramp, useShot } from "../lib/shot.tsx";

type P = { sites: { name: string; note: string }[]; /** frames between windows */ every?: number };
/** A 1999 desktop filling up with company windows, each with a line that only goes up. Names and dates must be real. */
export const DotComs = ({ sites, every = 7 }: P) => {
  const { f, portrait } = useShot();
  const spots = portrait
    ? [[-130, -690, -2], [130, -480, 2], [-130, -270, 1], [130, -60, -2], [-110, 150, 2], [0, 0, 0]]
    : [[-500, -240, -2], [430, -270, 2], [-120, -50, 1], [560, 190, -1], [-560, 260, 2], [60, -40, 0]];
  const bevel = "inset 3px 3px 0 #fff, inset -3px -3px 0 #6b6b6b", W = 760, H = 460;
  return (
    <AbsoluteFill style={{ background: "#0a7373" }}>
      <Stage scale={1 + f * 0.0012}>
        {sites.map((s, i) => {
          const on = i * every, k = ramp(f, on, 5), t = f - on;
          if (t < 0) return null;
          const pts = Array.from({ length: 13 }, (_, n) => `${n * 52 + 12},${150 - n * 10.5 - random(`${s.name}${n}`) * 26}`), n = Math.min(13, 2 + Math.floor(t / 1.2));
          return (
            <Pin key={s.name} x={spots[i][0]} y={spots[i][1]} rot={spots[i][2] * 0.6} scale={0.82 + 0.18 * k}>
              <div style={{ width: W, height: H, background: "#c3c3c3", boxShadow: `${bevel}, 0 26px 60px rgba(0,0,0,.45)`, padding: 10, boxSizing: "border-box" }}>
                <div style={{ height: 46, background: "linear-gradient(90deg,#0a0a80,#2a7fd0)", color: "#fff", font: `700 28px/46px ${FONT.sans}`, paddingLeft: 14, position: "relative" }}>{s.note}
                  {[0, 1, 2].map((b) => <span key={b} style={{ position: "absolute", right: 8 + b * 42, top: 6, width: 36, height: 34, background: "#c3c3c3", boxShadow: bevel, color: "#000", font: `700 24px/32px ${FONT.sans}`, textAlign: "center" }}>{"×□–"[b]}</span>)}
                </div>
                <div style={{ height: H - 76, marginTop: 10, background: "#fff", boxShadow: "inset 3px 3px 0 #6b6b6b", position: "relative", overflow: "hidden" }}>
                  <div style={{ fontFamily: FONT.key, fontWeight: 700, fontSize: Math.min(150, 1330 / s.name.length), letterSpacing: "-0.04em", lineHeight: 1, color: "#0b0b0c", padding: "26px 0 0 28px" }}>{s.name}</div>
                  <svg width={W - 40} height={170} viewBox="0 0 680 160" style={{ position: "absolute", left: 10, bottom: 12 }}><polyline points={pts.slice(0, n).join(" ")} fill="none" stroke="#0f9d3a" strokeWidth={12} strokeLinejoin="round" strokeLinecap="round" /></svg>
                </div>
              </div>
            </Pin>
          );
        })}
      </Stage>
      <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,.14) 0 2px, transparent 2px 5px)" }} />
    </AbsoluteFill>
  );
};
