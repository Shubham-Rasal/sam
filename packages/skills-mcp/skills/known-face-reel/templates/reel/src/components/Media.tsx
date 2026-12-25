import type { CSSProperties } from "react";
import { AbsoluteFill, Img, OffthreadVideo } from "remotion";
import { useShot } from "../lib/shot.tsx";

export type Grade = "none" | "bw" | "red" | "archive" | "teal" | "threshold" | "night";
/** One look per idea: filter on the picture, plus an optional blended wash. */
const GRADES: Record<Grade, { filter: string; wash?: [string, CSSProperties["mixBlendMode"]] }> = {
  none: { filter: "none" },
  bw: { filter: "grayscale(1) contrast(1.32) brightness(.86)" },
  red: { filter: "grayscale(1) contrast(1.5) brightness(1.02)", wash: ["#f0061c", "multiply"] },
  archive: { filter: "sepia(.18) saturate(.82) contrast(1.12) brightness(.9)" },
  teal: { filter: "saturate(1.15) contrast(1.2) brightness(.92)", wash: ["rgba(0,190,210,.42)", "soft-light"] },
  threshold: { filter: "grayscale(1) brightness(1.12) contrast(9)" },
  night: { filter: "saturate(.7) contrast(1.18) brightness(.64)", wash: ["rgba(20,70,80,.55)", "soft-light"] },
};

/** Fills its (positioned) parent with a photo or a clip. `src` is "img/<id>" or "clips/<id>". */
export const Media = ({ src, grade = "none", pos = "50% 50%", tall, style }: { src: string; grade?: Grade; pos?: string; /** portrait-shaped photo: in 16:9 show head and shoulders over a blurred copy instead of cropping to a chin */ tall?: boolean; style?: CSSProperties }) => {
  const { asset, portrait } = useShot();
  const g = GRADES[grade];
  const css: CSSProperties = { width: "100%", height: "100%", objectFit: "cover", objectPosition: pos, filter: g.filter };
  return (
    <AbsoluteFill style={{ overflow: "hidden", isolation: "isolate", ...style }}>
      {tall && !portrait ? (
        <>
          <Img src={asset(src)} style={{ ...css, filter: `${g.filter} blur(38px) brightness(.7)`, transform: "scale(1.15)" }} />
          <Img src={asset(src)} style={{ position: "absolute", left: "20%", width: "60%", height: "142%", top: "-1%", objectFit: "cover", objectPosition: "50% 0%", filter: g.filter, maskImage: "linear-gradient(90deg, transparent, #000 16%, #000 84%, transparent)" }} />
        </>
      ) : src.startsWith("clips/") ? <OffthreadVideo muted src={asset(src)} style={css} /> : <Img src={asset(src)} style={css} />}
      {g.wash ? <AbsoluteFill style={{ background: g.wash[0], mixBlendMode: g.wash[1] }} /> : null}
    </AbsoluteFill>
  );
};
