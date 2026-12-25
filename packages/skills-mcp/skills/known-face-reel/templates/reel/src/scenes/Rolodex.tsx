import type { CSSProperties } from "react";
import { AbsoluteFill } from "remotion";
import { Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { mix, useShot } from "../lib/shot.tsx";

type P = { from: number; to: number; startOn: string; endOn: string };
export const Rolodex = ({ from, to, startOn, endOn }: P) => {
  const { f, portrait, at } = useShot();
  const a = at(startOn), b = at(endOn, 30), n = to - from;
  // first year is already up; the rest land evenly between the two spoken years
  const flips = Array.from({ length: n }, (_, i) => Math.round(mix(a, b, n === 1 ? 1 : i / (n - 1))));
  const idx = flips.filter((x) => f >= x).length, since = idx ? f - flips[idx - 1] : 99, t = Math.min(1, since / 4);
  const cw = portrait ? 960 : 1240, ch = portrait ? 760 : 720;
  const Card = ({ y, style }: { y: number; style?: CSSProperties }) => (
    <div style={{ position: "absolute", left: -cw / 2, top: -ch / 2, width: cw, height: ch, borderRadius: 34, background: "linear-gradient(175deg,#f3f2ee,#bdbbb5)", boxShadow: "0 0 90px rgba(255,255,255,.12), 0 30px 60px #000", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT.digits, fontSize: portrait ? 440 : 420, letterSpacing: "-0.02em", color: "#111", transformOrigin: "50% 108%", backfaceVisibility: "hidden", ...style }}>
      <div style={{ position: "absolute", left: "26%", top: -56, width: 230, height: 58, background: "#33322f", color: "#c9c6bf", borderRadius: "8px 8px 0 0", font: `600 34px/58px ${FONT.sans}`, textAlign: "center", letterSpacing: "0.02em" }}>{String(y).slice(2)}</div>
      <span style={{ marginTop: -60 }}>{y}</span>
      {[-1, 1].map((s) => <i key={s} style={{ position: "absolute", left: `calc(50% + ${s * 150}px)`, marginLeft: -20, bottom: -70, width: 40, height: 210, borderRadius: 22, background: "linear-gradient(90deg,#222,#ddd 45%,#444)", boxShadow: "0 6px 12px rgba(0,0,0,.5)" }} />)}
    </div>
  );
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, #34332f, #060606 72%)" }}>
      <Stage scale={1 + f * 0.0016 + (since < 5 ? 0.03 * (1 - t) : 0)}>
        <div style={{ perspective: 1800, transformStyle: "preserve-3d" }}>
          <Card y={from + idx} />
          {idx && t < 1 ? <Card y={from + idx - 1} style={{ transform: `rotateX(${t * -100}deg)`, filter: `blur(${t * 7}px) brightness(${1 - t * 0.4})` }} /> : null}
        </div>
      </Stage>
    </AbsoluteFill>
  );
};
