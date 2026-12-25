import { AbsoluteFill, Img, random } from "remotion";
import { Media } from "../components/Media.tsx";
import { Pin, Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { inOut, mix, ramp, useShot } from "../lib/shot.tsx";

type P = { img: string; tiles: string[]; cardOn: string; lines: { text: string; on: string }[]; /** picture behind the card */ bg?: string };

/** Star tunnel, then a black-white-red collage card tumbles out of it and fills the frame. */
export const Warp = ({ img, tiles, cardOn, lines, bg = "img/floor-bw" }: P) => {
  const { f, w, h, portrait, at, asset } = useShot();
  const c0 = at(cardOn, 14), k = ramp(f, c0, 20), full = ramp(f, at(lines[1]?.on, c0 + 16), 12, inOut);
  const R = Math.hypot(w, h) / 2;
  const cw = portrait ? 900 : 1500, ch = portrait ? 1420 : 860;
  const spots = portrait ? [[0.64, 0.04, 0.3, 0.17], [0.03, 0.43, 0.26, 0.13], [0.08, 0.82, 0.36, 0.14], [0.68, 0.66, 0.28, 0.12]] : [[0.72, 0.05, 0.24, 0.3], [0.02, 0.4, 0.15, 0.24], [0.16, 0.72, 0.28, 0.25], [0.82, 0.46, 0.13, 0.2]];
  return (
    <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 48%, #7f94ff 0%, #35245f 14%, #1a0d22 36%, #050308 78%)" }}>
      <svg width={w} height={h} style={{ position: "absolute" }}>
        <g transform={`translate(${w / 2} ${h * 0.48}) rotate(${f * 2.6})`}>
          {Array.from({ length: 170 }, (_, i) => {
            const a = random(`a${i}`) * 6.283, t = (random(`t${i}`) + f * (0.016 + random(`v${i}`) * 0.02)) % 1, r = t * t * R, l = 14 + t * 210, tw = a + 0.16 * t;
            return <line key={i} x1={Math.cos(a) * r} y1={Math.sin(a) * r} x2={Math.cos(tw) * (r + l)} y2={Math.sin(tw) * (r + l)} stroke={["#fff", "#8fb4ff", "#ff6a7d", "#fff"][i % 4]} strokeWidth={1 + t * 4} opacity={0.15 + t * 0.75} strokeLinecap="round" />;
          })}
        </g>
      </svg>
      {f >= c0 ? (
        <Stage>
          <Pin rot={mix(-112, mix(-13, -3, full), k)} scale={mix(0.08, mix(0.86, portrait ? 1.16 : 1.3, full), k) + f * 0.0006}>
            <div style={{ position: "relative", width: cw, height: ch, overflow: "hidden", background: "#0c0c0d", boxShadow: "0 40px 120px #000" }}>
              <Media src={bg} grade="bw" style={{ opacity: 0.42, filter: "blur(3px)" }} />
              {tiles.map((t, i) => <div key={t} style={{ position: "absolute", left: `${spots[i][0] * 100}%`, top: `${spots[i][1] * 100}%`, width: `${spots[i][2] * 100}%`, height: `${spots[i][3] * 100}%` }}><Media src={`img/${t}`} grade="red" /></div>)}
              <Img src={asset(`img/${img}`)} style={{ position: "absolute", bottom: 0, left: portrait ? "-52%" : "16%", height: portrait ? "68%" : "104%", filter: "grayscale(1) contrast(1.45) brightness(1.08) drop-shadow(0 0 30px #000)" }} />
              {lines.map((l, i) => {
                const last = i === lines.length - 1, on = at(l.on);
                if (f < on) return null;
                const s = ramp(f, on, 6);
                return <div key={l.text} style={{ position: "absolute", whiteSpace: "nowrap", fontFamily: FONT.key, fontWeight: 700, color: "#fff", letterSpacing: "-0.04em", lineHeight: 0.86, fontSize: portrait ? 172 : 172, opacity: s, transform: `translateX(${(1 - s) * (last ? 160 : -160)}px)`, textShadow: "0 6px 30px rgba(0,0,0,.65)", ...(last ? { right: "8%", bottom: portrait ? "13%" : "12%" } : { left: "8%", top: `${(portrait ? 10 : 11) + i * (portrait ? 11.5 : 18)}%` }) }}>{l.text}</div>;
              })}
            </div>
          </Pin>
        </Stage>
      ) : null}
    </AbsoluteFill>
  );
};
