import { AbsoluteFill, Img } from "remotion";
import { Paper } from "../components/Film.tsx";
import { Key, Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { fitKey, ramp, useShot } from "../lib/shot.tsx";

type P = { img: string; small: string; word: string };
export const HalftoneEarth = ({ img, small, word }: P) => {
  const { f, portrait, asset } = useShot();
  const d = portrait ? 940 : 900, size = fitKey(word, portrait ? (word.length > 6 ? 900 : 960) : 1240, 520);
  const n = Math.min(word.length, 1 + Math.floor(f / 2));
  return (
    <AbsoluteFill>
      <Paper />
      <Stage>
        <Pin scale={1.06 - 0.06 * ramp(f, 0, 10) + f * 0.002} rot={f * 0.3}>
          <div style={{ position: "relative", width: d, height: d, borderRadius: "50%", overflow: "hidden", isolation: "isolate" }}>
            <div style={{ position: "absolute", inset: 0, filter: "contrast(14)", background: "#fff" }}>
              <Img src={asset(`img/${img}`)} style={{ width: "100%", height: "100%", filter: "grayscale(1) contrast(.95) brightness(.98) blur(.6px)" }} />
              <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(circle, #000 0%, #fff 75%)", backgroundSize: "9px 9px", mixBlendMode: "hard-light", opacity: 0.5 }} />
            </div>
            <div style={{ position: "absolute", inset: 0, background: "#2a6f9c", mixBlendMode: "lighten" }} />
          </div>
        </Pin>
        <Key text={word.slice(0, n)} size={size} color={COLOR.ink} shadow={false} on={-9} />
        <Pin x={portrait ? -400 : -500} y={-size * 0.5 - (word.length > 6 ? 34 : 0)}><div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: 92, letterSpacing: "-0.06em", color: COLOR.ink }}>{small}</div></Pin>
      </Stage>
    </AbsoluteFill>
  );
};
