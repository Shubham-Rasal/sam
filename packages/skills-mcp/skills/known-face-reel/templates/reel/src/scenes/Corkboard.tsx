import { AbsoluteFill, Img, staticFile } from "remotion";
import { Pin, Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { ramp, useShot } from "../lib/shot.tsx";

type P = { photos: { img: string; on: string }[]; notes: string[] };
export const Corkboard = ({ photos, notes }: P) => {
  const { f, w, h, portrait, at, asset } = useShot();
  const spots = portrait ? [[-350, -700], [330, -730], [380, -470], [-370, 640], [300, 700]] : [[-740, -340], [-120, -420], [700, -260], [-720, 330], [640, 350]];
  const pins = portrait ? [[60, 300], [w * 0.5, 150], [w - 70, 420], [w - 90, 1290], [w * 0.52, h - 180], [80, 1360], [60, 300]] : [[110, 130], [w * 0.42, 60], [w - 120, 160], [w - 90, 700], [w * 0.5, h - 60], [130, 760], [110, 130]];
  const colors = ["#f3e27a", "#efece3", "#f2a3b8", "#efece3", "#f3e27a"];
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 45% 40%, #2f7a4d, #0f3a22 80%)", overflow: "hidden" }}>
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile("fx/grain.png")})`, opacity: 0.3, mixBlendMode: "soft-light" }} />
      <AbsoluteFill style={{ transform: `scale(${1.02 + f * 0.0016})` }}>
        <Stage>
          {notes.map((n, i) => (
            <Pin key={n} x={spots[i][0]} y={spots[i][1]} rot={[-7, 3, 8, -4, 6][i]}>
              <div style={{ background: colors[i], width: 300, minHeight: i % 2 ? 190 : 260, padding: "34px 24px", boxShadow: "0 14px 22px rgba(0,0,0,.45)", whiteSpace: "normal", fontFamily: i % 2 ? FONT.news : FONT.sans, fontWeight: i % 2 ? 900 : 600, fontSize: 48, lineHeight: 1.02, letterSpacing: "-0.03em", color: "#1b1a18" }}>
                {n}{[0, 1, 2].map((l) => <div key={l} style={{ height: 5, width: `${88 - l * 17}%`, background: "rgba(0,0,0,.2)", marginTop: l ? 11 : 20 }} />)}
              </div>
            </Pin>
          ))}
        </Stage>
        <svg width={w} height={h} style={{ position: "absolute", filter: "drop-shadow(0 5px 4px rgba(0,0,0,.5))" }}>
          <polyline points={pins.map((p) => p.join(",")).join(" ")} fill="none" stroke="#c3122b" strokeWidth={5} />
          {pins.map((p, i) => <g key={i}><circle cx={p[0]} cy={p[1]} r={15} fill="#e01a35" /><circle cx={p[0] - 4} cy={p[1] - 5} r={5} fill="#ff9aa8" /></g>)}
        </svg>
        <Stage>
          {photos.map((p, i) => {
            const on = at(p.on, i * 7), k = ramp(f, on, 6);
            if (f < on && i) return null;
            return <Pin key={p.img} rot={[-7, 4, -2][i % 3] + (1 - k) * 11} x={[-26, 24, 0][i % 3]} y={(1 - k) * -120 + [-24, 12, 0][i % 3]} scale={1.22 - 0.22 * k}><Img src={asset(`img/${p.img}`)} style={{ width: portrait ? 720 : 760, height: portrait ? 820 : 620, objectFit: "cover", objectPosition: "60% 22%", border: "16px solid #f5f2ea", boxShadow: "0 22px 44px rgba(0,0,0,.6)", filter: "contrast(1.08) saturate(.85)" }} /></Pin>;
          })}
        </Stage>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
