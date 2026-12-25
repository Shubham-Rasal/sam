import { AbsoluteFill, Img, random, staticFile } from "remotion";
import { Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { ramp, useShot } from "../lib/shot.tsx";

type P = { headline: string[]; kicker: string; clips: { img: string; title: string; date: string }[]; stamp: string; /** second headline line + stamp land on this word */ on?: string };
const torn = (s: string) => `polygon(${[...Array.from({ length: 13 }, (_, i) => [(i / 12) * 100, random(`t${s}${i}`) * 2.6]), ...Array.from({ length: 13 }, (_, i) => [100 - (i / 12) * 100, 100 - random(`b${s}${i}`) * 2.6])].map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`).join(",")})`;
/** Torn-paper front page. The headline is ours; the clippings must be true. */
export const Newspaper = ({ headline, kicker, clips, stamp, on = "two" }: P) => {
  const { f, portrait, asset, at } = useShot();
  const spots = portrait ? [[-190, -560, -5], [190, 570, 4]] : [[-560, -250, -5], [540, 300, 4]];
  const st = at(on) + 4;
  return (
    <AbsoluteFill style={{ background: "#262523" }}>
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile("fx/grain.png")})`, opacity: 0.35, mixBlendMode: "overlay" }} />
      <Stage scale={0.96 + 0.06 * ramp(f, 0, 30) + f * 0.001}>
        {Array.from({ length: 6 }, (_, i) => <Pin key={i} x={(portrait ? [-420, 400, -430, 420, -100, 380] : [-880, 250, 860, -760, -120, 820])[i]} y={(portrait ? [-120, -300, 330, 180, 900, -860] : [330, -470, -330, -10, 470, 20])[i]} rot={(random(`r${i}`) - 0.5) * 22}><div style={{ width: 420, height: 520, background: "#c9c5b9", clipPath: torn(`x${i}`), padding: 30, filter: "brightness(.62)", columnCount: 2, columnGap: 18 }}>{Array.from({ length: 34 }, (_, k) => <div key={k} style={{ height: 7, background: "#4a4842", marginBottom: 8, width: `${70 + random(`w${i}${k}`) * 30}%` }} />)}</div></Pin>)}
        {clips.map((c, i) => { const k = ramp(f, 3 + i * 4, 8); return (
          <Pin key={c.title} x={spots[i][0]} y={spots[i][1] + (1 - k) * (i ? 300 : -300)} rot={spots[i][2] + (1 - k) * 12}>
            <div style={{ filter: "drop-shadow(0 16px 20px rgba(0,0,0,.6))" }}><div style={{ width: 640, background: "#e9e6db", clipPath: torn(c.img), padding: "34px 36px 40px", whiteSpace: "normal" }}>
              <Img src={asset(`img/${c.img}`)} style={{ width: "100%", height: 250, objectFit: "cover", filter: "grayscale(1) contrast(1.35)" }} />
              <div style={{ font: `600 22px ${FONT.sans}`, letterSpacing: ".06em", marginTop: 16, color: "#55524a" }}>{c.date}</div>
              <div style={{ fontFamily: FONT.news, fontWeight: 900, fontSize: 56, lineHeight: 1, letterSpacing: "-0.02em", color: "#161512", marginTop: 6 }}>{c.title}</div>
            </div></div>
          </Pin>); })}
        <Pin y={-140}><div style={{ background: "#f4f2ea", font: `700 32px ${FONT.key}`, letterSpacing: ".02em", padding: "6px 18px", color: "#161512" }}>{kicker}</div></Pin>
        {headline.map((l, i) => { const k = ramp(f, i ? at(on) : 1, 6); return i && f < at(on) ? null : <Pin key={l} x={i ? 40 : -20} y={-20 + i * 148} rot={i ? 0.8 : -1} scale={1.25 - 0.25 * k}><div style={{ background: "#f4f2ea", fontFamily: FONT.news, fontWeight: 900, fontSize: 138, lineHeight: 1, letterSpacing: "-0.03em", color: "#121110", padding: "0 28px 14px", boxShadow: "0 14px 34px rgba(0,0,0,.55)" }}>{l}</div></Pin>; })}
        {f >= st ? <Pin x={portrait ? 260 : 620} y={portrait ? 290 : -20} rot={-13} scale={2 - ramp(f, st, 5)}><div style={{ border: `12px solid ${COLOR.red}`, color: COLOR.red, fontFamily: FONT.poster, fontSize: 150, lineHeight: 1, padding: "10px 30px 18px", opacity: 0.92, mixBlendMode: "multiply", background: "rgba(244,242,234,.82)" }}>{stamp}</div></Pin> : null}
      </Stage>
    </AbsoluteFill>
  );
};
