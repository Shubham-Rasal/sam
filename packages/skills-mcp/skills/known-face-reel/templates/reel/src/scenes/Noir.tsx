import { AbsoluteFill, random } from "remotion";
import { Media } from "../components/Media.tsx";
import { Pin, Stage } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { inOut, ramp, useShot } from "../lib/shot.tsx";

type P = { clip: string; title: string[]; sub: string; subOn: string };

/** Low-key film moment: carved title, scratches, then small subtitles for the quote line. */
export const Noir = ({ clip, title, sub, subOn }: P) => {
  const { f, fps, w, h, portrait, words, shot, at, subject } = useShot();
  const quote = words.filter((x) => x.s >= shot.start && x.s < shot.end && subject.segments.find((s) => s.id === x.seg)?.voice);
  const qStart = quote.length ? Math.round(quote[0].s * fps) - shot.from : 9999;
  const word = quote.findLast((x) => Math.round(x.s * fps) - shot.from - 1 <= f);
  const out = 1 - ramp(f, qStart - 5, 9, inOut), s = portrait ? 1 : 0.95;
  const line = (i: number) => ({ opacity: ramp(f, i * 4, 5), transform: `translateX(${(1 - ramp(f, i * 4, 8)) * -70}px)` });
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 60% 40%, #1c120a, #050302 75%)" }}>
      <AbsoluteFill style={portrait ? { transform: `scale(${1.04 + f * 0.0012})` } : { left: "34%", right: 0, width: "66%", transform: `scale(${1.02 + f * 0.0012})`, maskImage: "linear-gradient(90deg, transparent, #000 32%)" }}>
        <Media src={`clips/${clip}`} pos="50% 34%" style={{ filter: "blur(2.2px) brightness(3.1) contrast(1.16) sepia(.55) saturate(1.3)" }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: portrait ? "linear-gradient(0deg, rgba(5,3,2,.9), transparent 45%)" : "linear-gradient(90deg, rgba(5,3,2,.85), transparent 60%)" }} />
      <svg width={w} height={h} style={{ position: "absolute", opacity: 0.35 }}>{[0, 1, 2].map((i) => { const x = random(`s${i}${Math.floor(f / 3)}`) * w; return random(`v${i}${Math.floor(f / 3)}`) > 0.45 ? <line key={i} x1={x} x2={x + 3} y1={0} y2={h} stroke="#fff" strokeWidth={1.2} opacity={0.5} /> : null; })}</svg>
      <Stage scale={s}>
        <div style={{ position: "absolute", left: portrait ? -480 : -860, top: portrait ? 210 : -210, opacity: out, whiteSpace: "nowrap", fontFamily: FONT.news, fontWeight: 900, color: "#f4efe6", lineHeight: 0.86, letterSpacing: "-0.045em", textShadow: "0 6px 30px rgba(0,0,0,.8)" }}>
          <div style={{ fontSize: 118, ...line(0) }}>{title[0]}</div>
          <div style={{ fontSize: 200, ...line(1) }}>{title[1]}</div>
          <div style={{ fontSize: 74, fontWeight: 400, letterSpacing: "0", marginTop: 34, color: COLOR.yellow, opacity: ramp(f, at(subOn) - 6, 8) }}>{sub}</div>
        </div>
        {word ? <Pin y={portrait ? 430 : 330}><div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: portrait ? 76 : 56, letterSpacing: "-0.05em", color: subject.highlights[word.w.toLowerCase().replace(/[^a-z]/g, "")] ? "#ff4452" : "#f7f3ea", textShadow: "0 2px 10px #000" }}>{word.w.replace(/[.,]$/, "")}</div></Pin> : null}
      </Stage>
    </AbsoluteFill>
  );
};
