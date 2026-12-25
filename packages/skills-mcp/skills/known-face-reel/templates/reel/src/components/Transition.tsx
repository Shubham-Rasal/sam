import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, random } from "remotion";
import { clamp, outExpo, useShot } from "../lib/shot.tsx";

/**
 * Entry transition of a shot (4-8 frames). Everything is a pure function of the frame.
 * whip = directional motion blur, rgb = channel split + smear, flash = overexposed cut, punch = zoom settle, spin = rotate-in.
 */
export const Transition = ({ children }: { children: ReactNode }) => {
  const { f, shot, w, h } = useShot();
  const kind = shot.in ?? "cut";
  const n = kind === "rgb" ? 7 : kind === "spin" ? 9 : 6;
  if (kind === "cut" || f > n) return <AbsoluteFill>{children}</AbsoluteFill>;
  const k = 1 - interpolate(f, [0, n], [0, 1], { ...clamp, easing: outExpo }); // 1 -> 0
  const id = `fx${shot.index}`;
  let tx = 0, ty = 0, scale = 1, rot = 0, bx = 0, by = 0, split = 0, light = 1;
  if (kind === "whipL") { tx = k * w * 0.35; bx = k * 90; scale = 1 + k * 0.12; }
  if (kind === "whipR") { tx = -k * w * 0.35; bx = k * 90; scale = 1 + k * 0.12; }
  if (kind === "whipU") { ty = k * h * 0.3; by = k * 90; scale = 1 + k * 0.12; }
  if (kind === "punch") { scale = 1 + k * 0.28; bx = by = k * 9; }
  if (kind === "flash") { light = 1 + k * 1.6; scale = 1 + k * 0.06; }
  if (kind === "spin") { rot = k * -38; scale = 1 + k * 0.7; bx = by = k * 16; split = k * 14; }
  if (kind === "rgb") { const j = random(`j${shot.index}${f}`) - 0.5; by = k * 46; bx = k * 5; split = k * 54; tx = j * k * 90; light = 1 + k * 0.5; scale = 1 + k * 0.08; }
  const blurs = bx + by > 0.6, splits = split > 0.6;
  return (
    <AbsoluteFill style={{ backgroundColor: "#000", overflow: "hidden" }}>
      {blurs || splits ? (
        <svg width={0} height={0} style={{ position: "absolute" }}>
          <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation={`${bx.toFixed(2)} ${by.toFixed(2)}`} edgeMode="duplicate" result="b" />
            {splits ? (
              <>
                <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
                <feColorMatrix in="b" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
                <feColorMatrix in="b" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="u" />
                <feOffset in="r" dx={-split} result="r2" /><feOffset in="u" dx={split} result="u2" />
                <feBlend in="r2" in2="g" mode="screen" result="rg" /><feBlend in="rg" in2="u2" mode="screen" />
              </>
            ) : null}
          </filter>
        </svg>
      ) : null}
      <AbsoluteFill style={{ filter: `${blurs || splits ? `url(#${id}) ` : ""}brightness(${light})` }}>
        <AbsoluteFill style={{ transform: `translate(${tx}px,${ty}px) rotate(${rot}deg) scale(${scale})` }}>{children}</AbsoluteFill>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
