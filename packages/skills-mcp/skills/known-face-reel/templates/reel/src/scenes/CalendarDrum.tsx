import { AbsoluteFill, interpolate } from "remotion";
import { Key, Pin, Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { clamp, outExpo, ramp, useShot } from "../lib/shot.tsx";

type P = { big: string; small: string; bigOn: string; smallOn: string; spin: string[] };
/** Mechanical date window: the month drum ratchets round and stops on the last entry. */
export const CalendarDrum = ({ big, small, bigOn, smallOn, spin }: P) => {
  const { f, portrait, at } = useShot();
  const end = at(smallOn, 14) + 4, p = interpolate(f, [2, end], [0, spin.length - 1], { ...clamp, easing: outExpo });
  const speed = Math.abs(interpolate(f + 1, [2, end], [0, spin.length - 1], { ...clamp, easing: outExpo }) - p);
  const Drum = ({ x, items, pos, blur }: { x: number; items: string[]; pos: number; blur: number }) => (
    <div style={{ position: "absolute", left: x - 140, top: -190, width: 280, height: 380, overflow: "hidden", borderRadius: 10, background: "linear-gradient(#1b1b1b,#8d8c88 26%,#e9e7e1 50%,#8d8c88 74%,#1b1b1b)", boxShadow: "inset 0 0 40px #000" }}>
      {items.map((m, i) => { const a = (i - pos) * 0.62; return Math.abs(a) > 1.5 ? null : <div key={i} style={{ position: "absolute", left: 0, right: 0, top: 190 - 55 + Math.sin(a) * 210, height: 110, textAlign: "center", font: `700 100px/110px ${FONT.key}`, color: "#151515", transform: `scaleY(${Math.cos(a)})`, filter: `blur(${Math.min(9, blur * 16)}px)` }}>{m}</div>; })}
    </div>
  );
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 40%, #4c4e4a, #0b0c0b 78%)" }}>
      <Stage scale={(portrait ? 1.06 : 1.2) + f * 0.002}>
        <div style={{ position: "absolute", left: -500, top: -320, width: 1000, height: 640, borderRadius: 60, background: "linear-gradient(160deg,#3b3d3a,#131413 60%,#2a2b29)", boxShadow: "0 40px 90px #000, inset 0 3px 2px rgba(255,255,255,.28), inset 0 -20px 40px #000" }} />
        {["DAY", "MONTH", "DATE"].map((l, i) => <Pin key={l} x={(i - 1) * 305} y={-248}><div style={{ font: `600 38px ${FONT.sans}`, letterSpacing: ".16em", color: "#d6d4cd" }}>{l}</div></Pin>)}
        <Drum x={-305} items={["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]} pos={(f * 0.9) % 7} blur={0.5} /><Drum x={0} items={spin} pos={p} blur={speed} /><Drum x={305} items={Array.from({ length: 31 }, (_, i) => String(i + 1))} pos={(f * 1.4) % 31} blur={0.6} />
      </Stage>
      <Stage>
        <Key text={big} size={portrait ? 620 : 500} on={at(bigOn)} x={portrait ? -250 : -230} y={40} />
        {f >= at(smallOn) ? <Pin x={portrait ? 160 : 130} y={portrait ? 200 : 170} scale={1.3 - 0.3 * ramp(f, at(smallOn), 5)}><div style={{ fontFamily: FONT.sans, fontWeight: 800, fontSize: portrait ? 170 : 140, letterSpacing: "-0.06em", color: "#fff", textShadow: "0 6px 24px #000" }}>{small}</div></Pin> : null}
      </Stage>
      {f < 4 ? <AbsoluteFill style={{ background: "linear-gradient(90deg,#bbb 0 14%,#bb0 14% 28%,#0bb 28% 42%,#0b0 42% 57%,#b0b 57% 71%,#b00 71% 85%,#00b 85%)", filter: "saturate(1.2)", clipPath: f % 2 ? "inset(0 0 40% 0)" : undefined }} /> : null}
    </AbsoluteFill>
  );
};
