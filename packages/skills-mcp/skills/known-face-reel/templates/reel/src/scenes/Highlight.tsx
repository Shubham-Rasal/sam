import { AbsoluteFill, random } from "remotion";
import { Paper } from "../components/Film.tsx";
import { Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { inOut, ramp, useShot } from "../lib/shot.tsx";

type P = { phrase: string; on: string; pages: [string, string, string][] };
/** Macro of a printed page; a marker sweeps the phrase. Two pages, hard cut between them. */
export const Highlight = ({ phrase, on, pages }: P) => {
  const { f, portrait, at, dur } = useShot();
  const cut = Math.round(dur * 0.56), i = f >= cut ? 1 : 0, [before, after, next] = pages[Math.min(i, pages.length - 1)], t = i ? f - cut : f;
  const sweep = i ? ramp(t, 0, 4, inOut) : ramp(f, Math.max(3, at(on)), 9, inOut);
  const size = portrait ? 74 : 88, serif = i === 1;
  return (
    <AbsoluteFill>
      <Paper tone="#e7e5df" />
      <Stage>
        <div style={{ position: "absolute", left: portrait ? -445 : -800, top: portrait ? -430 : -330, width: portrait ? 890 : 1600, transformOrigin: "50% 45%", transform: `perspective(1600px) rotateX(9deg) rotateZ(${i ? 2 : -2}deg) scale(${1.05 + t * 0.005})`, fontFamily: serif ? FONT.news : FONT.sans, fontWeight: serif ? 400 : 600, fontSize: size, lineHeight: 1.34, letterSpacing: "-0.025em", color: "#1d1c1a" }}>
          <Lines n={2} seed={`a${i}`} />
          <div>{before} <span style={{ position: "relative", whiteSpace: portrait ? "normal" : "nowrap", fontWeight: serif ? 900 : 800, backgroundImage: "linear-gradient(#7cc4e6,#7cc4e6)", backgroundRepeat: "no-repeat", backgroundSize: `${sweep * 100}% 82%`, backgroundPosition: "0 60%", boxDecorationBreak: "clone" }}>{phrase}</span>{after} <span style={{ opacity: 0.8 }}>{next}</span></div>
          <Lines n={3} seed={`b${i}`} />
        </div>
      </Stage>
      <AbsoluteFill style={{ backdropFilter: "blur(5px)", maskImage: "linear-gradient(#000, transparent 26%, transparent 76%, #000)" }} />
    </AbsoluteFill>
  );
};
/** Out-of-focus body copy: greeked bars, so no invented sentences pretend to be a source. */
const Lines = ({ n, seed }: { n: number; seed: string }) => <div style={{ filter: "blur(3px)", margin: "44px 0" }}>{Array.from({ length: n }, (_, i) => <div key={i} style={{ display: "flex", gap: 20, marginBottom: 46 }}>{Array.from({ length: 6 }, (_, k) => <i key={k} style={{ height: 30, borderRadius: 6, background: "rgba(30,28,26,.42)", flex: `${1 + random(`${seed}${i}${k}`) * 3} 0 0` }} />)}</div>)}</div>;
