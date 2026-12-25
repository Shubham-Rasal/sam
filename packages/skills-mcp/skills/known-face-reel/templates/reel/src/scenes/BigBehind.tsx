import { AbsoluteFill } from "remotion";
import { Media } from "../components/Media.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { fitKey, ramp, useShot } from "../lib/shot.tsx";

type P = { img: string; words: { text: string; on: string }[]; /** skyline as fractions of the photo: everything under it covers the type */ roof: [number, number][] };
/** Giant red type standing behind a building. The photo is drawn twice; the front copy is clipped along the roof. */
export const BigBehind = ({ img, words, roof }: P) => {
  const { f, w, h, portrait, at } = useShot();
  const ar = 3000 / 2041, ih = portrait ? h * 0.62 : (w * 1.02) / ar, iw = ih * ar, left = (w - iw) / 2, top = portrait ? h * 0.4 : h * 0.64 - ih * Math.min(...roof.map((r) => r[1]));
  const roofY = top + ih * Math.min(...roof.map((r) => r[1])), z = 1 + f * 0.0022;
  const S = fitKey(words.map((x) => x.text).sort((a, b) => b.length - a.length)[0], w * (portrait ? 0.9 : 0.6), portrait ? 330 : 400);
  const photo = <div style={{ position: "absolute", left, top, width: iw, height: ih }}><Media src={`img/${img}`} grade="archive" style={{ filter: "saturate(.45) contrast(1.1)" }} /></div>;
  const clip = `polygon(${[...roof.map(([x, y]) => [left + x * iw, top + y * ih]), [left + iw, h * 1.2], [left, h * 1.2]].map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
  return (
    <AbsoluteFill style={{ background: "linear-gradient(#9aa0a6, #cfd2d4 60%)", transform: `scale(${z})`, transformOrigin: "50% 70%" }}>
      <div style={{ position: "absolute", inset: 0, maskImage: `linear-gradient(transparent ${((top / h) * 100).toFixed(1)}%, #000 ${((top / h) * 100 + 12).toFixed(1)}%)` }}>{photo}</div>
      {words.map((l, i) => { const on = at(l.on), k = ramp(f, on, 9); return f < on ? null : <div key={l.text} style={{ position: "absolute", left: 0, right: 0, textAlign: "center", top: roofY - S * (portrait ? 1.42 : 1.5) + i * S * 0.86 + (1 - k) * S * 0.9, fontFamily: FONT.key, fontWeight: 700, fontSize: S, lineHeight: 0.86, letterSpacing: "-0.035em", color: COLOR.red, filter: k < 0.95 ? `blur(${(1 - k) * 12}px)` : undefined, textShadow: "0 0 50px rgba(0,0,0,.18)" }}>{l.text}</div>; })}
      <AbsoluteFill style={{ clipPath: clip }}>{photo}</AbsoluteFill>
    </AbsoluteFill>
  );
};
