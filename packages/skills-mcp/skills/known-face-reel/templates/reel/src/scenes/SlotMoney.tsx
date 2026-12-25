import { AbsoluteFill, interpolate } from "remotion";
import { Media } from "../components/Media.tsx";
import { Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { clamp, outExpo, ramp, useShot } from "../lib/shot.tsx";

type P = { clip: string; amount: string; small: string; smallOn: string };
export const SlotMoney = ({ clip, amount, small, smallOn }: P) => {
  const { f, portrait, at, dur } = useShot();
  const size = Math.min(portrait ? 235 : 270, (portrait ? 1010 : 1500) / (amount.length * 0.43)), row = size * 1.12;
  let col = 0;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill style={{ transform: `scale(${1.1 + f * 0.003})` }}><Media src={`clips/${clip}`} grade="teal" style={{ filter: `brightness(${0.62 + 0.9 * (1 - ramp(f, 0, 8))})` }} /></AbsoluteFill>
      <Stage>
        <Pin>
          <div style={{ display: "flex", fontFamily: FONT.didone, fontSize: size, lineHeight: `${row}px`, height: row, letterSpacing: "-0.05em", color: "#fff", textShadow: "0 5px 26px rgba(0,0,0,.8)", transform: "scaleX(.88)", overflow: "hidden", padding: "0 20px" }}>
            {[...amount].map((c, i) => {
              if (!/\d/.test(c)) return <span key={i}>{c}</span>;
              const n = col++, stop = Math.min(dur - 4, 8 + n * 3), turns = 14 + n * 3;
              const p = interpolate(f, [0, stop], [turns, 0], { ...clamp, easing: outExpo }), v = p - interpolate(f + 1, [0, stop], [turns, 0], { ...clamp, easing: outExpo });
              const lo = Math.floor(p), digit = (k: number) => (((Number(c) + k) % 10) + 10) % 10;
              return <span key={i} style={{ position: "relative", width: "0.56em", height: row, textAlign: "center", filter: v > 0.25 ? `blur(${Math.min(8, v * 4)}px)` : undefined }}>{[lo, lo + 1].map((k) => <span key={k} style={{ position: "absolute", left: 0, right: 0, top: (p - k) * row }}>{digit(k)}</span>)}</span>;
            })}
          </div>
        </Pin>
        {f >= at(smallOn) ? <Pin x={portrait ? 270 : 430} y={size * 0.72} scale={1.3 - 0.3 * ramp(f, at(smallOn), 5)}><div style={{ fontFamily: FONT.sans, fontWeight: 800, fontSize: portrait ? 104 : 84, letterSpacing: "-0.055em", color: COLOR.yellow, textShadow: "0 3px 12px #000" }}>{small}</div></Pin> : null}
      </Stage>
    </AbsoluteFill>
  );
};
