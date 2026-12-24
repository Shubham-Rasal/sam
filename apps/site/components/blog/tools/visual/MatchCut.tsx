"use client";

import { useState } from "react";
import { Card, PlayButton, Range, useClock } from "./ui";

/**
 * Each frame is placed in a square by the carafe's centre (c, in 360 x 640 picture units),
 * where that centre sits in the square (p) and the scale (s).
 */
const FRAMES = [
  { src: "/blog/tv-drip.webp", alt: "A glass carafe under a coffee machine", c: [200, 477], w: 120, free: { p: [200, 200], s: 1 }, matched: { p: [198, 235], s: 1.5 } },
  { src: "/blog/tv-pour.webp", alt: "A glass carafe under a red dripper", c: [248, 543], w: 92, free: { p: [248, 300], s: 1 }, matched: { p: [198, 235], s: 1.96 } },
];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const pc = (v: number) => `${(v / 360) * 100}%`;

export function MatchCut({ aligned = 0 }: { aligned?: number }) {
  const [amount, setAmount] = useState(aligned);
  const { ref, time, wanted, toggle } = useClock(2, { auto: false });
  const t = amount / 100;
  const shown = time < 1 ? 0 : 1;
  const placed = FRAMES.map((f) => {
    const s = mix(f.free.s, f.matched.s, t);
    const p = [mix(f.free.p[0], f.matched.p[0], t), mix(f.free.p[1], f.matched.p[1], t)];
    return { ...f, s, p };
  });
  const gap = Math.round(Math.hypot(placed[0].p[0] - placed[1].p[0], placed[0].p[1] - placed[1].p[1]) / 3.6);
  const sizes = Math.round(Math.abs(1 - (placed[1].w * placed[1].s) / (placed[0].w * placed[0].s)) * 100);

  return (
    <Card ref={ref} title="Why a match cut works" hint="Line up the two glass carafes, then play the cut.">
      <div className="tv-match">
        {placed.map((f, i) => (
          <div key={f.src} className="tv-square" data-on={shown === i}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.src} alt={f.alt} width={540} height={960} loading="lazy" style={{ width: pc(360 * f.s), left: pc(f.p[0] - f.c[0] * f.s), top: pc(f.p[1] - f.c[1] * f.s) }} />
            {placed.map((o, k) => (
              <i key={o.src} data-own={k === i} aria-hidden style={{ left: pc(o.p[0]), top: pc(o.p[1]), width: pc(o.w * o.s), height: pc(o.w * o.s) }} />
            ))}
            <span className="tv-tag">Shot {i + 1}</span>
          </div>
        ))}
      </div>
      <Range label="Line up the shapes" value={amount} min={0} max={100} onChange={setAmount} show={`${amount}%`} />
      <div className="tv-bar">
        <PlayButton playing={wanted} onClick={toggle} what="the cut" />
        <p className="tv-status" role="status" data-bad={gap > 3 || sizes > 8}>
          {gap > 3 || sizes > 8 ? `Centres are ${gap}% of the frame apart, sizes differ by ${sizes}%. The eye has to search.` : "Same place, same size. The eye stays put and the scene changes around it."}
        </p>
      </div>
    </Card>
  );
}
