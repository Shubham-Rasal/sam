import { AbsoluteFill, Img } from "remotion";
import { Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { inOut, mix, ramp, useShot } from "../lib/shot.tsx";

type P = { img: string; masthead: string; date: string; lines: string[]; /** the marker sweeps the cover line on this phrase */ on: string; source: string };
/** A cover on a news-stand table. Our own masthead, a cover line that really ran, and its source printed underneath. */
export const Magazine = ({ img, masthead, date, lines, on, source }: P) => {
  const { f, portrait, at, asset } = useShot();
  const m = at(on), push = ramp(f, m - 6, 14, inOut), W = 760, H = 1000;
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 40%, #6d4b30, #2a1a10 60%, #0c0704)" }}>
      <Stage scale={(portrait ? 1.16 : 0.94) + push * (portrait ? 0.16 : 0.2) + f * 0.001}>
        <div style={{ position: "absolute", transform: `translateY(${mix(portrait ? -60 : 0, portrait ? -150 : -120, push)}px)` }}>
          {[[-60, 26, -9, "#7c8b92"], [54, 14, 6, "#b9a67f"]].map(([x, y, r, c], i) => <Pin key={i} x={x as number} y={y as number} rot={r as number}><div style={{ width: W, height: H, background: c as string, boxShadow: "0 30px 60px rgba(0,0,0,.5)", filter: "brightness(.55)" }} /></Pin>)}
          <Pin rot={mix(14, -2, ramp(f, 0, 9))} y={(1 - ramp(f, 0, 8)) * -900}>
            <div style={{ width: W, height: H, position: "relative", overflow: "hidden", background: "linear-gradient(#e9e4d8, #c9c2b2)", boxShadow: "0 40px 90px rgba(0,0,0,.65)" }}>
              <div style={{ position: "absolute", left: 0, right: 0, top: 14, textAlign: "center", fontFamily: FONT.poster, fontSize: 168, lineHeight: 1, color: COLOR.red }}>{masthead}</div>
              <Img src={asset(`img/${img}`)} style={{ position: "absolute", bottom: 0, left: "50%", height: 830, transform: "translateX(-50%)", filter: "contrast(1.12) saturate(.75)" }} />
              <div style={{ position: "absolute", right: 26, top: 200, font: `700 24px ${FONT.sans}`, color: "#1b1a18" }}>{date}</div>
              <div style={{ position: "absolute", inset: 0, background: "linear-gradient(transparent 52%, rgba(0,0,0,.72))" }} />
              <div style={{ position: "absolute", left: 40, bottom: 56, fontFamily: FONT.news, fontWeight: 900, fontSize: 124, lineHeight: 1.02, letterSpacing: "-0.03em", color: "#fff" }}>
                {lines.map((l, i) => <div key={l} style={{ position: "relative", display: "table", padding: "0 14px", marginLeft: -14 }}><span style={{ position: "absolute", left: 0, top: "10%", bottom: "2%", width: `${(i === lines.length - 1 ? ramp(f, m, 9, inOut) : 0) * 100}%`, background: COLOR.red }} /><span style={{ position: "relative" }}>{l}</span></div>)}
              </div>
              <div style={{ position: "absolute", inset: 0, background: `linear-gradient(115deg, transparent ${10 + f * 1.4}%, rgba(255,255,255,.22) ${22 + f * 1.4}%, transparent ${34 + f * 1.4}%)` }} />
            </div>
          </Pin>
        </div>
      </Stage>
      <Stage><Pin y={portrait ? 700 : 480}><div style={{ font: `500 ${portrait ? 28 : 24}px ${FONT.mono}`, color: "rgba(255,255,255,.75)", letterSpacing: "-0.02em", textShadow: "0 0 8px #000, 0 0 8px #000" }}>{source}</div></Pin></Stage>
    </AbsoluteFill>
  );
};
