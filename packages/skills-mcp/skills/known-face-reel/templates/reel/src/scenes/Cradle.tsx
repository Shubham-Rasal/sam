import { AbsoluteFill } from "remotion";
import { Stage } from "../components/Type.tsx";
import { useShot } from "../lib/shot.tsx";

/** Newton's cradle, fully procedural: same call, same man, same motion, forever. */
export const Cradle = ({ tint = "#1f3b82" }: { tint?: string }) => {
  const { f, portrait, fps } = useShot();
  const n = 5, R = 76, L = 560, top = -430, a = Math.cos(((f + 2) / fps) * 2 * Math.PI) * 0.62; // 1 s period
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, #0a1022 0%, ${tint} 42%, #b8894f 66%, #1a1009 82%)` }}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 55%, rgba(255,220,160,.28), transparent 55%)" }} />
      <Stage scale={(portrait ? 1.12 : 1.05) + f * 0.002}>
        <svg width={1400} height={1300} viewBox="-700 -650 1400 1300" style={{ position: "absolute", left: -700, top: -590, overflow: "visible" }}>
          <defs>
            <radialGradient id="steel" cx="36%" cy="28%"><stop offset="0" stopColor="#fff" /><stop offset=".18" stopColor="#cfd8ea" /><stop offset=".5" stopColor="#5e6f96" /><stop offset=".78" stopColor="#1a2036" /><stop offset=".93" stopColor="#8a6a42" /><stop offset="1" stopColor="#22150a" /></radialGradient>
            <linearGradient id="rod" x1="0" x2="1"><stop offset="0" stopColor="#0c0f18" /><stop offset=".4" stopColor="#d9dfec" /><stop offset="1" stopColor="#20242f" /></linearGradient>
          </defs>
          <rect x={-500} y={top - 34} width={1000} height={26} rx={13} fill="#c8cfde" /><rect x={-506} y={top - 34} width={30} height={870} rx={14} fill="url(#rod)" /><rect x={476} y={top - 34} width={30} height={870} rx={14} fill="url(#rod)" />
          <rect x={-600} y={top + 830} width={1200} height={64} rx={14} fill="#0d0a08" /><rect x={-600} y={top + 830} width={1200} height={5} fill="#e9c58d" opacity={0.7} />
          {Array.from({ length: n }, (_, i) => {
            const th = i === 0 ? Math.max(0, a) : i === n - 1 ? Math.min(0, a) : 0, x0 = (i - (n - 1) / 2) * R * 2;
            const x = x0 - Math.sin(th) * L, y = top + Math.cos(th) * L, blur = (i === 0 || i === n - 1) && th !== 0;
            return <g key={i}><path d={`M${x0 - 60} ${top - 10}L${x} ${y - R}L${x0 + 60} ${top - 10}`} fill="none" stroke="#dfe5f2" strokeWidth={2.6} opacity={0.75} /><ellipse cx={x} cy={top + 818} rx={R * 0.9} ry={10} fill="#000" opacity={0.4} />{blur ? <circle cx={x + Math.cos(th) * 16} cy={y} r={R} fill="url(#steel)" opacity={0.35} /> : null}<circle cx={x} cy={y} r={R} fill="url(#steel)" /></g>;
          })}
        </svg>
      </Stage>
    </AbsoluteFill>
  );
};
