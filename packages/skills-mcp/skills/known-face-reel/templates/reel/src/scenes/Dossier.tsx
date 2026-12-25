import { AbsoluteFill, Img, random } from "remotion";
import { Pin, Stage, typedText } from "../components/Type.tsx";
import { COLOR, FONT } from "../lib/fonts.ts";
import { ramp, useShot } from "../lib/shot.tsx";

type P = { portraits: { img: string; on: string; /** 1.2 = closer, head higher */ s?: number }[]; type: string; tags: { label: string; img: string }[]; readout: string[]; code: string[] };
const GLYPHS = "01アイウカキ$¥€%#ﾊﾋﾎｲｸ7392";

/** Matrix rain. Also used behind the strips scene. */
export const Rain = ({ tint = "#1fd65f", opacity = 0.42, cell = 30 }: { tint?: string; opacity?: number; cell?: number }) => {
  const { f, w, h, shot } = useShot();
  const rows = Math.ceil(h / cell) + 1;
  return (
    <AbsoluteFill style={{ opacity, fontFamily: FONT.mono, fontSize: cell * 0.74, lineHeight: `${cell}px`, color: tint }}>
      {Array.from({ length: Math.ceil(w / cell) }, (_, c) => {
        const head = Math.floor((random(`h${c}`) * 2 + (f + shot.from) * (0.012 + random(`v${c}`) * 0.02)) * rows) % (rows + 16);
        return Array.from({ length: 14 }, (_, k) => {
          const r = head - k;
          return r < 0 || r >= rows ? null : <span key={`${c}-${k}`} style={{ position: "absolute", left: c * cell, top: r * cell, opacity: k === 0 ? 1 : 0.75 - k * 0.05, color: k === 0 ? "#d9ffe4" : undefined }}>{GLYPHS[Math.floor(random(`${c}${r}${Math.floor((f + k) / 6)}`) * GLYPHS.length)]}</span>;
        });
      })}
    </AbsoluteFill>
  );
};

export const Dossier = ({ portraits, type, tags, readout, code }: P) => {
  const { f, w, h, portrait, at, asset } = useShot();
  const starts = portraits.map((p) => at(p.on));
  const cur = Math.max(0, starts.findLastIndex((s) => f >= s));
  const since = f - starts[cur], glitch = since < 4 ? 1 - since / 4 : 0;
  const words = type.split(" "), shown = words.filter((_, i) => f >= Math.round((i * 15) / words.length)).join(" ");
  const slots = portrait ? [[-345, -640], [350, -390], [-370, 610]] : [[-690, -260], [650, -300], [-640, 250]];
  const boxX = Math.sin(f * 0.22) * 9, boxY = Math.cos(f * 0.17) * 8;
  const boxW = portrait ? 760 : 600, boxMid = portrait ? -110 : -150;
  const ph = portrait ? 1480 : 1060;
  return (
    <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, #17241c 0%, #080d0a 70%)" }}>
      <Rain />
      <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center" }}>
        <div style={{ position: "relative", height: ph, transform: `translateX(${glitch * (cur ? 46 : -46)}px) scale(${(1.03 + f * 0.002) * (portrait ? portraits[cur].s ?? 1 : 1)})`, transformOrigin: portrait && portraits[cur].s ? "50% 100%" : "50% 60%" }}>
          {glitch ? <Img src={asset(`img/${portraits[cur].img}`)} style={{ position: "absolute", height: ph, left: -34 * glitch, filter: "brightness(1.6) saturate(3) hue-rotate(150deg)", opacity: 0.7, mixBlendMode: "screen" }} /> : null}
          <Img src={asset(`img/${portraits[cur].img}`)} style={{ height: ph, filter: "contrast(1.22) saturate(1.18) drop-shadow(0 0 34px rgba(0,0,0,.85))" }} />
        </div>
      </AbsoluteFill>
      <svg width={w} height={h} style={{ position: "absolute" }}>
        {tags.map((_, i) => <line key={i} x1={w / 2 + slots[i][0]} y1={h / 2 + slots[i][1]} x2={w / 2 + Math.sign(slots[i][0]) * boxW * 0.5} y2={h / 2 + boxMid + (slots[i][1] < 0 ? -0.5 : 0.5) * boxW} stroke={COLOR.red} strokeWidth={3} strokeDasharray={1400} strokeDashoffset={1400 * (1 - ramp(f, 2 + i * 3, 9))} />)}
      </svg>
      <Stage>
        {tags.map((t, i) => {
          const k = ramp(f, 1 + i * 3, 6);
          return (
            <Pin key={t.label} x={slots[i][0]} y={slots[i][1]} scale={k}>
              <div style={{ border: `4px solid ${COLOR.red}`, width: 250, height: 210, position: "relative", boxShadow: "0 12px 40px #000" }}>
                <Img src={asset(`img/${t.img}`)} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "contrast(1.2) saturate(.7)" }} />
                <div style={{ position: "absolute", left: -4, top: -36, background: COLOR.red, color: "#fff", font: `700 24px ${FONT.mono}`, padding: "2px 10px" }}>{t.label}</div>
              </div>
            </Pin>
          );
        })}
        <Pin x={boxX} y={boxMid + boxY} scale={1.18 - 0.18 * ramp(f, 0, 10)}>
          <svg width={boxW} height={boxW} viewBox="0 0 620 640" preserveAspectRatio="none" fill="none" stroke="#fff" strokeWidth={5} opacity={0.9}><path d="M0 90V3H90M530 3H617V90M617 550V637H530M90 637H3V550" /></svg>
        </Pin>
        <Pin x={0} y={portrait ? 300 : 250}><div style={{ background: "#000", color: "#fff", font: `700 ${portrait ? 78 : 64}px ${FONT.mono}`, letterSpacing: "-0.04em", padding: "4px 22px 8px" }}>{shown}</div></Pin>
        <div style={{ position: "absolute", left: portrait ? 70 : 520, top: portrait ? -720 : -90, font: `500 ${portrait ? 27 : 24}px/1.5 ${FONT.mono}`, color: "#eafff0", textShadow: "0 0 8px #000, 0 0 8px #000", whiteSpace: "nowrap" }}>{readout.map((r, i) => <div key={r}>{typedText(r, f, 3 + i * 3, 11 + i * 3)}</div>)}</div>
        <div style={{ position: "absolute", left: portrait ? -500 : -900, top: portrait ? -480 : 420, font: `500 24px/1.5 ${FONT.mono}`, color: "#37f071", textShadow: "0 0 10px rgba(30,240,100,.6)", whiteSpace: "nowrap" }}>{code.map((r, i) => <div key={r} style={{ color: i === 2 ? "#ff3b45" : undefined }}>{typedText(r, f, 2 + i * 3, 12 + i * 3)}</div>)}</div>
      </Stage>
      <div style={{ position: "absolute", left: 60, top: portrait ? 110 : 44, font: `700 38px ${FONT.mono}`, color: "#fff", opacity: 0.85 }}><span style={{ color: COLOR.red, opacity: f % 16 < 10 ? 1 : 0 }}>●</span> REC</div>
      <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,.26) 0 2px, transparent 2px 5px)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, height: 180, top: ((f * 61) % (h + 360)) - 180, background: "linear-gradient(transparent, rgba(190,255,210,.12), transparent)" }} />
    </AbsoluteFill>
  );
};
