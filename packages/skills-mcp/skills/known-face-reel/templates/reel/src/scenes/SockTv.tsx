import { AbsoluteFill, random } from "remotion";
import { Key, Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { fitKey, mix, ramp, useShot } from "../lib/shot.tsx";

type P = { words: { text: string; on: string }[]; note: string; noteOn: string };
/** A sock puppet on a tube television. Drawn from scratch: it is nobody's mascot. */
export const SockTv = ({ words, note, noteOn }: P) => {
  const { f, portrait, at } = useShot();
  const talk = Math.abs(Math.sin(f * 0.75)) * 34, sway = Math.sin(f * 0.22) * 7, bob = Math.abs(Math.sin(f * 0.3)) * -18;
  const n0 = at(noteOn), cur = words.findLast((x) => f >= at(x.on));
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 42%, #5a3a22, #1d110a 62%, #080403)" }}>
      <AbsoluteFill style={{ background: "repeating-linear-gradient(90deg, rgba(255,220,170,.05) 0 60px, rgba(0,0,0,.12) 60px 120px)" }} />
      <Stage scale={mix(1.7, portrait ? 1.06 : 0.94, ramp(f, 0, 16)) + f * 0.0012}>
        <Pin y={portrait ? -130 : -20}>
          <div style={{ width: 960, height: 800, borderRadius: 46, background: "linear-gradient(160deg,#3a3835,#171614 70%)", boxShadow: "0 60px 120px #000, inset 0 4px 0 rgba(255,255,255,.14)", position: "relative" }}>
            <div style={{ position: "absolute", left: 50, top: 46, width: 860, height: 640, borderRadius: "70px / 60px", overflow: "hidden", background: "radial-gradient(circle at 50% 45%, #59c8f5, #1767b8 62%, #0a2c5c)", boxShadow: "inset 0 0 90px rgba(0,0,0,.75), 0 0 80px rgba(80,170,255,.35)" }}>
              <svg width={860} height={640} viewBox="-430 -320 860 640">
                {Array.from({ length: 16 }, (_, i) => <path key={i} d="M0 0L-60 -900L60 -900Z" fill="#fff" opacity={i % 2 ? 0.1 : 0} transform={`rotate(${i * 22.5 + f * 0.8})`} />)}
                <g transform={`translate(0 ${bob}) rotate(${sway} 0 330)`}>
                  <path d="M-96 360 C-92 200 -118 110 -112 10 C-108 -96 -44 -150 34 -150 C140 -150 214 -108 214 -46 C214 0 170 18 96 20 C84 90 92 200 96 360Z" fill="#f3efe6" stroke="#2a2622" strokeWidth={7} />
                  <path d="M-103 210H93 M-100 262H94" stroke="#d3172c" strokeWidth={30} /><path d="M-104 236H92" stroke="#1f4fb0" strokeWidth={14} />
                  <path d={`M66 ${2} C120 ${24 + talk} 180 ${10 + talk} 206 ${-22 + talk * 0.4} L212 -34 C180 -6 120 2 66 2Z`} fill="#8e1020" stroke="#2a2622" strokeWidth={6} />
                  <path d="M206 -72a17 17 0 1 1 .1 0Z" fill="#2a2622" />
                  {[[-8, -128, 34], [70, -138, 38]].map(([x, y, r], i) => <g key={i}><circle cx={x} cy={y} r={r} fill="#fff" stroke="#2a2622" strokeWidth={6} /><circle cx={x + Math.cos(f * 0.35 + i) * 12} cy={y + Math.sin(f * 0.5 + i) * 11} r={14} fill="#111" /></g>)}
                </g>
              </svg>
              <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,.24) 0 2px, transparent 2px 6px)" }} />
              <AbsoluteFill style={{ background: "linear-gradient(130deg, rgba(255,255,255,.26), transparent 32%)", opacity: 0.7 + random(`fl${f}`) * 0.3 }} />
            </div>
            <div style={{ position: "absolute", left: 90, bottom: 34, font: `700 30px ${FONT.sans}`, letterSpacing: ".18em", color: "rgba(255,255,255,.42)" }}>TV</div>
            {[0, 1].map((i) => <div key={i} style={{ position: "absolute", right: 90 + i * 80, bottom: 26, width: 54, height: 54, borderRadius: "50%", background: "radial-gradient(circle at 35% 30%, #8b857a, #2b2926)" }} />)}
          </div>
        </Pin>
      </Stage>
      <Stage>
        {cur ? <Key key={cur.text} text={cur.text} size={fitKey(cur.text, portrait ? 960 : 1240, 300)} on={at(cur.on)} y={portrait ? 440 : 300} color={cur === words.at(-1) ? COLOR.yellow : COLOR.white} /> : null}
        {f >= n0 ? <Pin y={portrait ? 600 : 445} scale={1.25 - 0.25 * ramp(f, n0, 5)}><div style={{ background: "#000", color: "#fff", font: `700 ${portrait ? 44 : 40}px ${FONT.mono}`, letterSpacing: "-0.03em", padding: "8px 22px" }}>{note}</div></Pin> : null}
      </Stage>
    </AbsoluteFill>
  );
};
