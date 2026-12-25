import { AbsoluteFill } from "remotion";
import { Media } from "../components/Media.tsx";
import { Pin, Stage, typedText } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { inOut, mix, ramp, useShot } from "../lib/shot.tsx";

type P = { panels: { img: string; text: string; on: string; pos?: string }[] };
/** Three dark signs, one cursor. The camera moves to each as it is named, then pulls back to show all three. */
export const Outcomes = ({ panels }: P) => {
  const { f, w, h, portrait, at, dur } = useShot();
  const on = panels.map((p, i) => (i ? at(p.on) : 0)), cur = Math.max(0, on.findLastIndex((s) => f >= s));
  const k = ramp(f, on[cur], 10), back = ramp(f, dur - 13, 12, inOut);
  const n = panels.length, cam = cur ? mix(cur - 1, cur, k) : 0;
  const step = portrait ? h * 0.62 : w * 0.72, pw = portrait ? w : w * 0.72, ph = portrait ? h * 0.62 : h;
  const pos = mix(cam, (n - 1) / 2, back), z = mix(1, 1 / (portrait ? 1.9 : 2.16), back), blur = Math.sin(k * Math.PI) * (cur ? 16 : 0);
  const cx = Math.sin(f * 0.07) * 60 + 120, cy = 130 + Math.cos(f * 0.09) * 26, click = f - (on[cur] + 13), press = click >= 0 && click < 5;
  return (
    <AbsoluteFill style={{ background: "#0a0b0b" }}>
      <AbsoluteFill style={{ filter: blur > 0.6 ? `blur(${blur.toFixed(1)}px)` : undefined, transform: `scale(${z})` }}>
        {panels.map((p, i) => {
          const d = (i - pos) * step, lit = i === cur && back < 0.3;
          return (
            <div key={p.text} style={{ position: "absolute", left: portrait ? 0 : (w - pw) / 2 + d, top: portrait ? (h - ph) / 2 + d : 0, width: pw, height: ph, overflow: "hidden", clipPath: portrait ? "polygon(0 5%,100% 0,100% 95%,0 100%)" : "polygon(6% 0,100% 0,94% 100%,0 100%)" }}>
              <AbsoluteFill style={{ transform: `scale(${1.08 + f * 0.0008})` }}><Media src={`img/${p.img}`} grade="bw" pos={p.pos} style={{ filter: `brightness(${lit ? 0.62 : 0.42})` }} /></AbsoluteFill>
              <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}><div style={{ fontFamily: FONT.mono, fontWeight: 700, fontSize: portrait ? 82 : 74, letterSpacing: "-0.05em", color: "#fff", whiteSpace: "nowrap", textShadow: "0 0 22px rgba(255,255,255,.5), 0 4px 16px #000" }}>{typedText(p.text, f, on[i], on[i] + 12)}</div></AbsoluteFill>
            </div>
          );
        })}
      </AbsoluteFill>
      <Stage>
        {click >= 0 && click < 12 ? <Pin x={cx} y={cy}><div style={{ width: 30 + click * 13, height: 30 + click * 13, border: "5px solid #fff", borderRadius: "50%", opacity: 1 - click / 12 }} /></Pin> : null}
        <svg width={90} height={110} viewBox="0 0 24 30" style={{ position: "absolute", left: cx, top: cy, transform: `scale(${press ? 0.8 : 1})`, transformOrigin: "0 0", filter: "drop-shadow(0 6px 8px #000)" }}><path d="M1 1V22L6.5 17 10 26 14 24.5 10.5 15.5H18Z" fill="#0c0c0c" stroke="#fff" strokeWidth={1.7} strokeLinejoin="round" /></svg>
      </Stage>
    </AbsoluteFill>
  );
};
