import { AbsoluteFill } from "remotion";
import { Media } from "../components/Media.tsx";
import { Paper } from "../components/Film.tsx";
import { Key, Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { fitKey, inOut, mix, ramp, useShot } from "../lib/shot.tsx";

type P = { top: string; bottom: string; clip: string; topOn: string; bottomOn: string; panOn: string; words: { text: string; on: string }[] };
/** HOUSING [picture] PRICES, then the camera whips to the line the voice says can never fall. */
export const HousingGraph = ({ top, bottom, clip, topOn, bottomOn, panOn, words }: P) => {
  const { f, portrait, at, dur } = useShot();
  const p0 = at(panOn) - 3, pan = ramp(f, p0, 11, inOut), blur = Math.sin(pan * Math.PI) * 22;
  const S = fitKey(top, portrait ? 920 : 900, 330), dx = portrait ? 1250 : 1500;
  const steps = words.map((w, i) => ({ ...w, x: (portrait ? -300 : -330) + i * (portrait ? 175 : 210), y: -330 + i * 190 }));
  const pts = [[-480, -250], [-330, -40], [-200, -90], [-40, 110], [60, 60], [220, 320], [330, 290], [500, 560]];
  const len = 1750, draw = ramp(f, p0 + 5, Math.max(14, dur - p0 - 8), (t) => t);
  return (
    <AbsoluteFill>
      <Paper />
      <AbsoluteFill style={{ filter: blur > 0.5 ? `blur(${blur.toFixed(1)}px)` : undefined }}>
        <Stage scale={mix(1, 1.04, ramp(f, 0, dur))}>
          <div style={{ position: "absolute", transform: `translate(${-pan * dx}px, ${pan * 60}px)` }}>
            <Key text={top} size={S} on={at(topOn)} x={portrait ? 0 : -140} y={-370} color={COLOR.ink} shadow={false} from="left" />
            <Pin scale={0.8 + 0.2 * ramp(f, 4, 8)} x={30}><div style={{ position: "relative", width: portrait ? 640 : 700, height: 400, overflow: "hidden", boxShadow: "0 16px 40px rgba(0,0,0,.3)" }}><Media src={`clips/${clip}`} grade="archive" style={{ filter: "brightness(1.35)" }} /></div></Pin>
            <Key text={bottom} size={S} on={at(bottomOn)} x={portrait ? 40 : 180} y={370} color={COLOR.ink} shadow={false} from="right" />
            <div style={{ position: "absolute", left: dx, top: 0 }}>
              <svg width={1100} height={1200} viewBox="-550 -500 1100 1200" style={{ position: "absolute", left: -550, top: -500, overflow: "visible" }}>
                {[-300, -100, 100, 300, 500].map((y) => <line key={y} x1={-520} x2={540} y1={y} y2={y} stroke="#000" strokeWidth={1.5} opacity={0.13} />)}
                <polyline points={pts.map((q) => q.join(",")).join(" ")} fill="none" stroke={COLOR.red} strokeWidth={11} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
              </svg>
              {steps.map((s) => { const k = ramp(f, at(s.on), 6); return f < at(s.on) ? null : <Pin key={s.text} x={s.x + 90} y={s.y - (1 - k) * 60}><div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: portrait ? 142 : 130, letterSpacing: "-0.06em", color: s === steps.at(-1) ? COLOR.red : COLOR.ink, opacity: k }}>{s.text}</div></Pin>; })}
            </div>
          </div>
        </Stage>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
