import { AbsoluteFill, interpolate, random } from "remotion";
import { Media, type Grade } from "../components/Media.tsx";
import { Caret, Key, Pin, Stage, typedText } from "../components/Type.tsx";
import { color as pick, FONT } from "../lib/fonts.ts";
import { clamp, fitKey, inOut, ramp, useShot } from "../lib/shot.tsx";

type Src = string | { portrait: string; landscape: string };
type P = {
  /** One picture, or a different one per format */ src?: Src;
  /** Several pictures cut on words inside one shot */ seq?: { src: Src; on: string; pos?: string; tall?: boolean }[];
  grade?: Grade; pos?: string; zoom?: number; shake?: number; tilt?: boolean; steady?: boolean;
  keyword?: string; keywordColor?: string; on?: string; serif?: boolean; sub?: string; fall?: boolean; fadeOut?: number; /** portrait-shaped photo(s), see Media */ tall?: boolean;
  headline?: { date: string; mark: string; rest: string }; typed?: string; typedOn?: string;
};

/** The workhorse: footage or photo + grade + camera creep, with optional keyword / headline / typed line on top. */
export const Clip = ({ src, seq, grade = "archive", pos, zoom = 1.06, shake = 0, tilt, steady, keyword, keywordColor, on, serif, sub, fall, fadeOut, headline, typed, typedOn, tall }: P) => {
  const { f, w, portrait, dur, at, shot, fps } = useShot();
  const choose = (s: Src) => (typeof s === "string" ? s : portrait ? s.portrait : s.landscape);
  const items = seq ?? [{ src: src!, on: "", pos, tall }];
  const i = Math.max(0, items.findLastIndex((s) => f >= at(s.on)));
  const cur = items[i], t0 = i ? at(cur.on) : 0;
  const dir = shot.index % 2 ? 1 : -1;
  const z = zoom + (f - t0) * 0.0032 + (i ? 0.1 * (1 - ramp(f, t0, 6)) : 0);
  const jx = shake ? (random(`x${f}`) - 0.5) * 22 * shake : 0, jy = shake ? (random(`y${f}`) - 0.5) * 22 * shake : 0;
  const start = on ? at(on) : 0, max = w * (portrait ? 0.9 : 0.64);
  const size = keyword ? (serif ? Math.min(portrait ? 210 : 190, max / (keyword.length * (portrait && keyword.includes(" ") ? 0.36 : 0.62))) : fitKey(keyword, max, portrait ? 330 : 300)) : 0;
  const drop = fall ? ramp(f, start + 9, Math.max(10, dur - start - 9), inOut) : 0;
  const dark = fadeOut ? interpolate(f, [dur - fadeOut * fps, dur - 3], [1, 0], clamp) : 1;
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <AbsoluteFill style={{ opacity: dark, transform: `translate(${dir * (f - t0) * 0.5 + jx}px,${jy}px) rotate(${tilt ? -4 + f * 0.05 : 0}deg) scale(${tilt ? z * 1.1 : z})`, transformOrigin: (cur.tall ?? tall) && !portrait ? "50% 30%" : (cur.pos ?? pos ?? "50% 50%") }}>
        <Media key={choose(cur.src)} src={choose(cur.src)} grade={grade} pos={cur.pos ?? pos} tall={cur.tall ?? tall} />
      </AbsoluteFill>
      {keyword ? <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,.36), transparent 62%)" }} /> : null}
      <Stage>
        {keyword && !serif ? (
          <div style={{ position: "absolute", transform: fall ? `rotate(${drop * 7}deg) translateY(${drop * 70}px)` : undefined, transformOrigin: "-300px 0" }}>
            <Key text={keyword} size={size} on={steady ? -20 : start} color={pick(keywordColor)} />
          </div>
        ) : null}
        {keyword && serif ? keyword.split(" ").map((word, n, all) => {
          const s0 = at(word.toLowerCase()), k = ramp(f, s0, 7);
          if (f < s0) return null;
          const p = portrait ? { x: 0, y: (n - (all.length - 1) / 2) * size * 1.02 } : { x: (n - (all.length - 1) / 2) * size * 4.1, y: 0 };
          return <Pin key={word} {...p} scale={1.18 - 0.18 * k + f * 0.001}><div style={{ fontFamily: FONT.didone, fontSize: size, letterSpacing: "-0.06em", lineHeight: 1, color: "#fff", opacity: k, transform: "scaleX(.86)", textShadow: "0 4px 24px rgba(0,0,0,.7)" }}>{word}</div></Pin>;
        }) : null}
        {sub ? <Pin y={size * 0.5 + 62}><div style={{ fontFamily: FONT.sans, fontWeight: 800, fontSize: portrait ? 104 : 84, letterSpacing: "-0.055em", color: "#fff", textShadow: "0 3px 6px rgba(0,0,0,.6)" }}>{sub}</div></Pin> : null}
        {typed ? <Pin y={portrait ? 60 : 20}><div style={{ fontFamily: FONT.sans, fontWeight: 600, fontSize: portrait ? 128 : 104, letterSpacing: "-0.055em", color: "#fff", textShadow: "0 3px 8px rgba(0,0,0,.6)" }}>{typedText(typed, f, at(typedOn), at(typedOn) + 13)}<Caret f={f} ch="_" /></div></Pin> : null}
        {headline ? (
          <Pin y={portrait ? 40 : 60}>
            <div style={{ fontFamily: FONT.news, color: "#fff", transform: `translateX(${(1 - ramp(f, 0, 9)) * -90}px)` }}>
              <div style={{ font: `700 ${portrait ? 30 : 28}px ${FONT.sans}`, letterSpacing: ".02em", opacity: 0.85, marginBottom: 14 }}>{headline.date}</div>
              <div style={{ position: "relative", display: "inline-block", fontWeight: 900, fontSize: portrait ? 100 : 92, lineHeight: 1.16, letterSpacing: "-0.02em", padding: "0 16px", marginLeft: -16 }}>
                <span style={{ position: "absolute", left: 0, top: "8%", bottom: "2%", width: `${ramp(f, 4, 11, inOut) * 100}%`, background: "#ef2f45" }} /><span style={{ position: "relative" }}>{headline.mark}</span>
              </div>
              <div style={{ fontWeight: 900, fontSize: portrait ? 84 : 78, lineHeight: 1.2, letterSpacing: "-0.02em", opacity: ramp(f, 8, 8) }}>{headline.rest}</div>
            </div>
          </Pin>
        ) : null}
      </Stage>
    </AbsoluteFill>
  );
};
