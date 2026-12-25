import { AbsoluteFill, interpolate } from "remotion";
import { Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { clamp, ramp, useShot } from "../lib/shot.tsx";

/** Neutral placeholder mark (a play triangle with a record dot). Swap the path (and set brand.name) for your own. */
export const Logo = () => {
  const { f, subject, dur } = useShot();
  const draw = (from: number) => ({ strokeDasharray: 1, strokeDashoffset: 1 - ramp(f, from, 9) });
  const out = interpolate(f, [dur - 7, dur - 1], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: "#000", opacity: out }}>
      <Stage scale={1.06 - 0.06 * ramp(f, 0, 20)}>
        <svg width={420} height={420} viewBox="-210 -210 420 420" style={{ position: "absolute", left: -210, top: subject.brand.showName ? -290 : -210 }} fill="none" stroke="#fff" strokeWidth={30} strokeLinecap="butt">
          <path pathLength={1} d="M-105 0V150L150 0L-105 -150V0" strokeLinejoin="miter" style={draw(0)} /><circle cx={-22} cy={0} r={34 * ramp(f, 8, 6)} fill={COLOR.red} stroke="none" />
        </svg>
        {subject.brand.showName ? <Pin y={210}><div style={{ fontFamily: FONT.sans, fontWeight: 800, fontSize: 82, letterSpacing: "-0.05em", color: "#fff", opacity: ramp(f, 8, 8) }}>{subject.brand.name}</div></Pin> : null}
      </Stage>
    </AbsoluteFill>
  );
};
