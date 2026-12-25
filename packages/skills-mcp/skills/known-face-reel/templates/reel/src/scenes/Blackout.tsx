import { AbsoluteFill, random } from "remotion";
import { Stage } from "../components/Type.tsx";
import { FONT } from "../lib/fonts.ts";
import { fitKey, ramp, useShot } from "../lib/shot.tsx";

type P = { tenants: { name: string; on: string }[]; /** every other window goes out here */ allOn: string };
/** One building at night, a tenant in each lit unit. Each goes dark as it is named, then the whole block. */
export const Blackout = ({ tenants, allOn }: P) => {
  const { f, portrait, at } = useShot();
  const end = at(allOn), cols = portrait ? 6 : 10, rows = portrait ? 11 : 7, cw = 168, ch = 168;
  const uw = portrait ? 4 : 3;
  const slot = (i: number) => (portrait ? { c: 1, r: 1 + i * 3 } : { c: 0, r: 2 }), uh = portrait ? 2 : 3;
  const taken = (c: number, r: number) => tenants.some((_, i) => { const s = slot(i), l = portrait ? s.c : [0, 3.5, 7][i % 3]; return c + 1 > l && c < l + uw && r >= s.r && r < s.r + uh; });
  // a failing tube: full, three stutters, gone
  const life = (from: number, seed: string) => { const t = f - from; return t < 0 ? 1 : t < 9 ? (random(`${seed}${f}`) > 0.5 ? 0.9 : 0.12) : 0; };
  return (
    <AbsoluteFill style={{ background: "linear-gradient(#0a1020, #05070d)" }}>
      <Stage scale={(portrait ? 1.06 : 1.08) + 0.1 * (1 - ramp(f, 0, 22)) + f * 0.0008}>
        <div style={{ position: "absolute", left: (-cols * cw) / 2, top: (-rows * ch) / 2, width: cols * cw, height: rows * ch, background: "#12141a", boxShadow: "0 0 160px #000" }}>
          {Array.from({ length: cols * rows }, (_, i) => {
            const c = i % cols, r = Math.floor(i / cols); if (taken(c, r)) return null;
            const lit = random(`w${i}`) > 0.28, k = lit ? life(end + Math.floor(random(`d${i}`) * 5), `w${i}`) : 0;
            return <div key={i} style={{ position: "absolute", left: c * cw + 16, top: r * ch + 16, width: cw - 32, height: ch - 32, background: `linear-gradient(#ffdf9a, #e79a3c)`, opacity: 0.07 + k * (0.45 + random(`b${i}`) * 0.4), boxShadow: k > 0.5 ? "0 0 30px rgba(255,190,90,.45)" : undefined }} />;
          })}
          {tenants.map((t, i) => {
            const s = slot(i), k = life(at(t.on) + 6, t.name), left = (portrait ? s.c : [0.05, 3.5, 6.95][i % 3]) * cw + 12, W = uw * cw - 24, H = uh * ch - 24;
            const named = f >= at(t.on);
            return (
              <div key={t.name} style={{ position: "absolute", left, top: s.r * ch + 12, width: W, height: H, background: "#0b0c10", border: "8px solid #23262e", boxSizing: "border-box", boxShadow: k > 0.5 ? "0 0 90px rgba(255,205,120,.55)" : undefined, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(#fff3cf, #ffc460)", opacity: k }} />
                <div style={{ position: "relative", fontFamily: FONT.key, fontWeight: 700, fontSize: fitKey(t.name, W * 0.84, 200), letterSpacing: "-0.04em", lineHeight: 1, color: k > 0.5 ? "#15130f" : named ? "#59606d" : "#15130f" }}>{t.name}</div>
              </div>
            );
          })}
        </div>
      </Stage>
      <AbsoluteFill style={{ background: "#000", opacity: 0.4 * ramp(f, end, 10) }} />
    </AbsoluteFill>
  );
};
