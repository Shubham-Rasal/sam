import { AbsoluteFill, random } from "remotion";
import { Pin, Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { inOut, mix, ramp, useShot } from "../lib/shot.tsx";

type P = { title: string[]; labels: { text: string; on: string }[]; icon?: "castle" | "rack" };
export const RedBook = ({ title, labels, icon = "castle" }: P) => {
  const { f, portrait, at } = useShot();
  const push = ramp(f, at(labels[1]?.on, 20) - 4, 14, inOut), W = 560, H = 780, D = 74;
  const gold = "#e8b54a";
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 62% 30%, #d9a55a, #6f4420 45%, #1b0e06 88%)" }}>
      <Stage scale={(portrait ? 1.22 : 1) + push * 0.32 + f * 0.0012}>
        <div style={{ position: "absolute", transform: `translate(${mix(portrait ? 0 : -160, portrait ? -110 : -430, push)}px, ${mix(portrait ? -80 : 0, 50, push)}px)` }}>
          {[[-430, -300, -12], [330, -360, 9], [360, 240, -7], [-420, 330, 11]].map(([x, y, r], i) => (
            <Pin key={i} x={x} y={y} rot={r}><div style={{ width: 460, height: 560, background: "#e4cfa3", padding: 34, boxShadow: "0 12px 30px rgba(0,0,0,.45)", filter: "blur(2.5px)" }}>{Array.from({ length: 13 }, (_, k) => <div key={k} style={{ height: k ? 9 : 30, width: `${60 + random(`p${i}${k}`) * 40}%`, background: "rgba(60,35,10,.5)", marginBottom: 24 }} />)}</div></Pin>
          ))}
          <div style={{ position: "absolute", perspective: 2000 }}>
            <div style={{ transformStyle: "preserve-3d", transform: `rotateX(${mix(62, 16, ramp(f, 0, 14))}deg) rotateY(${mix(38, -20, ramp(f, 0, 16)) + f * 0.25}deg) rotateZ(4deg) translateY(${(1 - ramp(f, 0, 9)) * -300}px)` }}>
              <div style={{ position: "absolute", left: -W / 2 + 14, top: -H / 2 + 24, width: W, height: H, background: "#000", opacity: 0.55, filter: "blur(28px)", transform: `translateZ(${-D}px)` }} />
              <div style={{ position: "absolute", left: W / 2 - D / 2, top: -H / 2 + 8, width: D, height: H - 16, background: "repeating-linear-gradient(90deg,#f2e6c9 0 3px,#cdb98f 3px 5px)", transform: `translateZ(${-D / 2}px) rotateY(90deg)` }} />
              <div style={{ position: "absolute", left: -W / 2 - D / 2, top: -H / 2, width: D, height: H, background: "linear-gradient(90deg,#5e0410,#a80c1e)", transform: `translateZ(${-D / 2}px) rotateY(-90deg)` }} />
              <div style={{ position: "absolute", left: -W / 2, top: H / 2 - D / 2, width: W, height: D, background: "repeating-linear-gradient(0deg,#f2e6c9 0 3px,#cdb98f 3px 5px)", transform: `translateZ(${-D / 2}px) rotateX(90deg)` }} />
              <div style={{ position: "absolute", left: -W / 2, top: -H / 2, width: W, height: H, borderRadius: "4px 12px 12px 4px", background: "linear-gradient(105deg,#7f0514 0 4%,#c9142a 7%,#b30d21 60%,#8d0817)", color: gold, textAlign: "center", fontFamily: FONT.news, overflow: "hidden" }}>
                <div style={{ position: "absolute", inset: 28, border: `3px solid ${gold}`, opacity: 0.75 }} />
                <div style={{ marginTop: 92, fontWeight: 700, fontSize: 80, letterSpacing: ".02em" }}>{title[0]}</div><div style={{ fontSize: 45, letterSpacing: ".06em" }}>{title[1]}</div>
                <svg width={330} height={300} viewBox="0 0 330 300" fill="none" stroke={gold} strokeWidth={5} style={{ marginTop: 50 }}>
                  {icon === "castle" ? <><path d="M20 290V120H34V104H50V120H66V104H82V120H96V170H124V150H140V170H156V150H174V170H190V150H206V170H234V120H248V104H264V120H280V104H296V120H310V290Z" /><path d="M140 290V240a25 25 0 0 1 50 0V290M58 104V40M58 40l44 14-44 16" /><path d="M20 210H124M206 210H310M20 250H124M206 250H310" opacity={0.45} /></> : [0, 1, 2, 3].map((r) => <g key={r} transform={`translate(45 ${16 + r * 68})`}><rect width={240} height={54} /><path d="M22 18H128M22 36H128" opacity={0.55} /><circle cx={176} cy={27} r={7} /><circle cx={208} cy={27} r={7} /></g>)}</svg>
                <div style={{ position: "absolute", inset: 0, background: `linear-gradient(115deg, transparent ${20 + f}%, rgba(255,235,190,.26) ${32 + f}%, transparent ${46 + f}%)` }} />
              </div>
            </div>
          </div>
        </div>
      </Stage>
      <Stage>{labels.map((l, i) => { const on = at(l.on), k = ramp(f, on, 6); return f < on ? null : <Pin key={l.text} x={portrait ? 60 : 300} y={(portrait ? 210 : 40) + i * (portrait ? 170 : 140)} scale={1.3 - 0.3 * k}><div style={{ background: "#0c0b0a", color: "#fff", fontFamily: FONT.sans, fontWeight: 600, fontSize: portrait ? 132 : 108, lineHeight: 1, letterSpacing: "-0.055em", padding: "10px 26px 20px", opacity: k }}>{l.text}</div></Pin>; })}</Stage>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 60% 35%, rgba(255,210,130,.18), rgba(0,0,0,.5) 88%)" }} />
    </AbsoluteFill>
  );
};
