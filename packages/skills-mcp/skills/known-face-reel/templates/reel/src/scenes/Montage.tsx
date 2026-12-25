import { AbsoluteFill } from "remotion";
import { Media } from "../components/Media.tsx";
import { ramp, useShot } from "../lib/shot.tsx";

export const Montage = ({ tiles }: { tiles: string[] }) => {
  const { f, w, h, portrait } = useShot();
  const cols = portrait ? 2 : 3, rows = Math.ceil(tiles.length / cols);
  return (
    <AbsoluteFill style={{ background: "#000", transform: `scale(${1.03 + f * 0.002})` }}>
      {tiles.map((t, i) => { const c = i % cols, r = Math.floor(i / cols), k = ramp(f, i * 1.6, 6); return <div key={t} style={{ position: "absolute", left: (c * w) / cols + 3, top: (r * h) / rows + 3, width: w / cols - 6, height: h / rows - 6, overflow: "hidden", transform: `translateY(${(1 - k) * (c % 2 ? 1 : -1) * h * 0.5}px)`, opacity: f < i * 1.6 ? 0 : 1 }}><AbsoluteFill style={{ transform: `scale(${1.25 - f * 0.003})` }}><Media src={t} grade={i % 3 === 1 ? "night" : "archive"} /></AbsoluteFill></div>; })}
    </AbsoluteFill>
  );
};
