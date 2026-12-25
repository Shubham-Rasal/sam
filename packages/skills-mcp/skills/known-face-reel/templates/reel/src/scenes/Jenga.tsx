import { AbsoluteFill, interpolate, random } from "remotion";
import { Media } from "../components/Media.tsx";
import { Key, Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { clamp, fitKey, useShot } from "../lib/shot.tsx";

type P = { rows: string[]; lines: { text: string; on: string }[]; bg?: string; /** frames after the last line before it falls */ hold?: number };

/** CSS-3D block tower: every layer is a real box, so it can turn, wobble and come apart. */
export const Jenga = ({ rows, lines, bg = "img/floor-wide", hold = 13 }: P) => {
  const { f, portrait, at, dur } = useShot();
  const crash = Math.min(at(lines.at(-1)!.on) + hold, dur - 14);
  const t = Math.max(0, f - crash) / 30, wob = Math.sin(f * 0.5) * interpolate(f, [0, crash], [0.2, 2.6], clamp);
  const L = 330, H = 78, W = L / 3;
  const wood = (l: number) => `linear-gradient(96deg, hsl(34 48% ${l}%), hsl(31 45% ${l - 7}%) 45%, hsl(36 50% ${l + 2}%))`;
  const face = (w: number, h: number, tf: string, bg: string, label?: string) => (
    <div style={{ position: "absolute", left: -w / 2, top: -h / 2, width: w, height: h, transform: tf, background: bg, border: "1.5px solid rgba(70,40,10,.5)", boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", font: `700 38px ${FONT.key}`, color: "#2c1a08", letterSpacing: "-0.02em" }}>{label}</div>
  );
  return (
    <AbsoluteFill style={{ background: "#0b1a22" }}>
      <AbsoluteFill style={{ transform: "scale(1.15)" }}><Media src={bg} grade="teal" style={{ filter: "blur(16px) brightness(.55)" }} /></AbsoluteFill>
      <Stage scale={portrait ? 1.34 : 1.02}>
        <div style={{ position: "absolute", left: portrait ? 60 : 470, top: portrait ? 60 : 30, perspective: 2200 }}>
          <div style={{ transformStyle: "preserve-3d", transform: `rotateX(-14deg) rotateY(${-34 + f * 0.35}deg)` }}>
            {rows.map((label, i) => {
              const y = (i - (rows.length - 1) / 2) * H, up = rows.length - 1 - i;
              return [0, 1, 2].map((b) => {
                if ((i * 7 + b) % 9 === 4) return null; // pulled blocks
                const s = `${i}${b}`, g = t * t;
                const px = (random(`px${s}`) - 0.42) * 900 * t + wob * up * 1.6, pz = (random(`pz${s}`) - 0.4) * 700 * t;
                const py = y + g * 1500 * (0.55 + random(`g${s}`) * 0.7) - t * 260 * random(`u${s}`);
                const r = (a: string) => (random(`${a}${s}`) - 0.5) * 520 * t, l = 62 + random(`l${s}`) * 12;
                return (
                  <div key={s} style={{ position: "absolute", transformStyle: "preserve-3d", transform: `translate3d(${px}px,${py}px,${pz}px) rotateY(${i % 2 ? 90 : 0}deg) rotateZ(${wob * 0.25 * up * 0.2 + r("z")}deg) rotateX(${r("x")}deg) translateX(${(b - 1) * W}px)` }}>
                    {face(W - 2, H - 2, `translateZ(${L / 2}px)`, wood(l), label)}
                    {face(W - 2, H - 2, `rotateY(180deg) translateZ(${L / 2}px)`, wood(l - 8), label)}
                    {face(L, H - 2, `rotateY(90deg) translateZ(${W / 2 - 1}px)`, wood(l - 14), label)}
                    {face(L, H - 2, `rotateY(-90deg) translateZ(${W / 2 - 1}px)`, wood(l - 10), label)}
                    {face(W - 2, L, `rotateX(90deg) translateZ(${H / 2 - 1}px)`, wood(l + 8))}
                  </div>
                );
              });
            })}
          </div>
        </div>
      </Stage>
      <Stage>{lines.map((l, i) => { const s = fitKey(lines.reduce((a, b) => (b.text.length > a.length ? b.text : a), ""), portrait ? 940 : 960, 230); return <Key key={l.text} text={l.text} size={s} on={at(l.on)} x={portrait ? 0 : -230} y={(i - 0.5) * s * 0.9} from="left" />; })}</Stage>
    </AbsoluteFill>
  );
};
