import { AbsoluteFill, Img, staticFile } from "remotion";
import { COLOR, FONT } from "../lib/fonts.ts";
import { inOut, ramp, useShot } from "../lib/shot.tsx";

type P = { ribbon: string; name: string[]; nameOn: string; img: string };

/** The reveal: red ribbons scrolling the setup line, cutout, poster-type name. */
export const NameBanner = ({ ribbon, name, nameOn, img }: P) => {
  const { f, w, h, portrait, at, asset } = useShot();
  const k = ramp(f, at(nameOn), 7), push = 1 + ramp(f, 26, 26, inOut) * 0.1;
  const amp = h * 0.05, band = portrait ? 216 : 250;
  const wave = (y: number, d: number) => `M${-w * 0.3} ${y + d * amp}C${w * 0.2} ${y - d * amp * 1.6} ${w * 0.45} ${y + d * amp * 1.8} ${w * 0.75} ${y - d * amp * 0.4}S${w * 1.2} ${y - d * amp} ${w * 1.4} ${y + d * amp}`;
  const rows = [{ y: portrait ? h * 0.11 : h * 0.1, d: 1, dir: -1 }, { y: portrait ? h * 0.915 : h * 0.93, d: -1, dir: 1 }];
  const text = Array(8).fill(ribbon).join("   ");
  const Ribbon = ({ i }: { i: number }) => (
    <svg width={w} height={h} style={{ position: "absolute", filter: "drop-shadow(0 16px 26px rgba(0,0,0,.7))" }}>
      <path id={`rb${i}`} d={wave(rows[i].y, rows[i].d)} fill="none" stroke={COLOR.red} strokeWidth={band} />
      <text fontFamily={FONT.key} fontWeight={700} fontSize={band * 0.98} fill="#fff" letterSpacing="-0.03em" dominantBaseline="central"><textPath href={`#rb${i}`} startOffset={-300 + rows[i].dir * f * 9 - (i ? 700 : 0)}>{text}</textPath></text>
    </svg>
  );
  return (
    <AbsoluteFill style={{ background: "#111", transform: `scale(${push}) rotate(${(push - 1) * -26}deg)` }}>
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile("fx/grain.png")})`, opacity: 0.16, mixBlendMode: "screen" }} />
      <Ribbon i={0} />
      <Img src={asset(`img/${img}`)} style={{ position: "absolute", height: portrait ? h * 0.76 : h * 1.0, bottom: 0, left: portrait ? w * 0.02 : w * 0.42, filter: "contrast(1.12) saturate(1.08) drop-shadow(0 0 40px rgba(0,0,0,.8))", transform: `translateY(${(1 - ramp(f, 0, 12)) * 90}px) scale(${1 + f * 0.0012})`, transformOrigin: "50% 100%" }} />
      <Ribbon i={1} />
      <div style={{ position: "absolute", left: portrait ? 56 : w * 0.1, top: portrait ? h * 0.6 : h * 0.34, opacity: k, transform: `translateX(${(1 - k) * -240}px) rotate(-4deg)`, filter: k < 0.96 ? `blur(${(1 - k) * 18}px)` : undefined, fontFamily: FONT.poster, fontSize: portrait ? 214 : 200, lineHeight: 1.04, color: "#fff", letterSpacing: "-0.01em", textShadow: "0 10px 34px rgba(0,0,0,.75)" }}>
        {name.map((n) => <div key={n}>{n}</div>)}
      </div>
    </AbsoluteFill>
  );
};
