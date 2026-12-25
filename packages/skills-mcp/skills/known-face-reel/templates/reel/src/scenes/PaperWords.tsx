import { AbsoluteFill, Img } from "remotion";
import { Media } from "../components/Media.tsx";
import { Paper } from "../components/Film.tsx";
import { Key, Pin, Stage } from "../components/Type.tsx";
import { COLOR, color as pick, FONT } from "../lib/fonts.ts";
import { inOut, ramp, useShot } from "../lib/shot.tsx";

type Item = { text: string; on: string; size: number; x: number; y: number; color?: string; /** giant condensed keyword */ black?: boolean };
type P = { items: Item[]; slit?: { clip: string; on: string }; images?: { img: string; on: string; x?: number; y?: number; w?: number; h?: number; full?: boolean }[] };

/** Small black words sliding onto paper, with photos popping beside them. */
export const PaperWords = ({ items, slit, images = [] }: P) => {
  const { f, at, asset, portrait } = useShot();
  const slitOn = slit ? at(slit.on) : 0;
  const live = images.filter((i) => f >= at(i.on)).at(-1);
  const s = portrait ? 1 : 0.92;
  return (
    <AbsoluteFill>
      <Paper />
      {live?.full ? <AbsoluteFill style={{ transform: `scale(${1.24 - 0.14 * ramp(f, at(live.on), 8) + f * 0.001})` }}><Media src={`img/${live.img}`} grade="bw" pos="56% 50%" /></AbsoluteFill> : null}
      <Stage scale={s}>
        {live && !live.full ? (
          <Pin x={live.x} y={live.y} scale={0.7 + 0.3 * ramp(f, at(live.on), 5) + f * 0.002}>
            <Img src={asset(`img/${live.img}`)} style={{ width: live.w, height: live.h, objectFit: "cover", filter: "contrast(1.1) saturate(.85)", boxShadow: "0 14px 34px rgba(0,0,0,.28)" }} />
          </Pin>
        ) : null}
        {slit && f >= slitOn ? (
          <Pin x={-75} y={150} rot={5 - ramp(f, slitOn, 12) * 2}>
            <div style={{ position: "relative", width: 250 * ramp(f, slitOn, 7), height: 116 + ramp(f, slitOn + 6, 14, inOut) * 40, overflow: "hidden" }}><Media src={`clips/${slit.clip}`} pos="50% 34%" style={{ filter: "brightness(6) contrast(1.15) sepia(.35)" }} /></div>
          </Pin>
        ) : null}
        {items.map((it) => {
          const on = at(it.on), k = ramp(f, on, 6);
          if (f < on) return null;
          if (it.black) return <Key key={it.text} text={it.text} size={it.size} on={on} x={it.x} y={it.y} color={pick(it.color, COLOR.ink)} shadow={false} />;
          const side = it.x < 0 ? -1 : 1;
          return <Pin key={it.text + it.on} x={it.x + side * (1 - k) * 190} y={it.y}><div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: it.size, letterSpacing: "-0.055em", wordSpacing: "0.1em", color: live?.full ? "#fff" : pick(it.color, COLOR.ink), textShadow: live?.full ? "0 2px 14px rgba(0,0,0,.8)" : undefined, filter: k < 0.95 ? `blur(${((1 - k) * 9).toFixed(1)}px)` : undefined }}>{it.text}</div></Pin>;
        })}
      </Stage>
    </AbsoluteFill>
  );
};
