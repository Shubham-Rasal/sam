import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { COLOR, FONT } from "../lib/fonts.ts";
import { ramp, useShot } from "../lib/shot.tsx";

/** 1080x1080 stage, always centred, so x/y mean the same thing in 9:16 and 16:9. (0,0) = centre of frame. */
export const Stage = ({ children, scale = 1, style }: { children: ReactNode; scale?: number; style?: CSSProperties }) => {
  const { width: w, height: h } = useVideoConfig();
  return <div style={{ position: "absolute", left: w / 2, top: h / 2, width: 0, height: 0, transform: `scale(${(Math.min(w, h) / 1080) * scale})`, ...style }}>{children}</div>;
};
/** Centres its child on a stage point */
export const Pin = ({ x = 0, y = 0, rot = 0, scale = 1, children, style }: { x?: number; y?: number; rot?: number; scale?: number; children: ReactNode; style?: CSSProperties }) => (
  <div style={{ position: "absolute", left: x, top: y, whiteSpace: "nowrap", transform: `translate(-50%,-50%) rotate(${rot}deg) scale(${scale})`, ...style }}>{children}</div>
);

/** Giant condensed keyword. Slams in with 5 frames of blur, then keeps creeping so it is never static. */
export const Key = ({ text, size, on = 0, color = COLOR.white, x = 0, y = 0, from = "scale", tight = -0.035, shadow = true, style }: { text: string; size: number; on?: number; color?: string; x?: number; y?: number; from?: "scale" | "left" | "right" | "up"; tight?: number; shadow?: boolean; style?: CSSProperties }) => {
  const { f } = useShot();
  if (f < on) return null;
  const k = ramp(f, on, 6), r = 1 - k;
  const dx = from === "left" ? -r * 260 : from === "right" ? r * 260 : 0, dy = from === "up" ? r * 200 : 0;
  return (
    <Pin x={x + dx} y={y + dy} scale={(from === "scale" ? 1 + r * 0.55 : 1) + (f - on) * 0.0014}>
      <div style={{ fontFamily: FONT.key, fontWeight: 700, fontSize: size, lineHeight: 0.86, letterSpacing: `${tight}em`, color, filter: r > 0.03 ? `blur(${(r * 12).toFixed(1)}px)` : undefined, textShadow: shadow ? "0 6px 26px rgba(0,0,0,.38)" : undefined, ...style }}>{text}</div>
    </Pin>
  );
};

/** Text typed out character by character between two frames, with a caret. */
export const typedText = (text: string, f: number, from: number, to: number) => text.slice(0, Math.max(0, Math.ceil(((f - from + 1) / Math.max(1, to - from)) * text.length)));
export const Caret = ({ f, ch = "|" }: { f: number; ch?: string }) => <span style={{ opacity: Math.floor(f / 8) % 2 ? 0.15 : 1, fontWeight: 500 }}>{ch}</span>;
export const Fill = AbsoluteFill;
