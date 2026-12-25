import { AbsoluteFill, interpolate } from "remotion";
import { COLOR, color, FONT } from "../lib/fonts.ts";
import { clamp, outExpo, useShot } from "../lib/shot.tsx";
import { norm, type Word } from "../lib/timeline.ts";

/** One or two words at a time: a word only gets a partner when the pair stays short. */
export const groupWords = (words: Word[], maxChars = 11): Word[][] => {
  const out: Word[][] = [];
  for (const w of words) {
    const last = out.at(-1);
    const fits = last && last.length < 2 && last[0].seg === w.seg && !/[.,!?]$/.test(last[last.length - 1].w) && `${last[0].w} ${w.w}`.length <= maxChars;
    if (fits) last.push(w); else out.push([w]);
  }
  return out;
};

/** Auto captions for any shot that does not draw its own type. Keyword colours come from subject.highlights. */
export const Captions = () => {
  const { f, fps, shot, words, subject, portrait, dur } = useShot();
  if (shot.caption === false) return null;
  const mine = words.filter((w) => w.s >= shot.start - 0.02 && w.s < shot.end - 0.05);
  const groups = groupWords(mine);
  const starts = groups.map((g) => Math.max(0, Math.round(g[0].s * fps) - shot.from - 1));
  const i = starts.findLastIndex((s) => f >= s);
  if (i < 0) return null;
  const end = starts[i + 1] ?? dur, last = groups[i].at(-1)!;
  if (f >= Math.max(starts[i] + 5, Math.min(end, Math.round(last.e * fps) - shot.from + 14))) return null;
  const k = interpolate(f, [starts[i], starts[i] + 4], [0, 1], { ...clamp, easing: outExpo });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", paddingTop: shot.caption === "low" ? (portrait ? 900 : 520) : portrait ? 110 : 40 }}>
      <div style={{ fontFamily: FONT.sans, fontWeight: 800, fontSize: portrait ? 104 : 84, letterSpacing: "-0.055em", lineHeight: 1, whiteSpace: "nowrap", transform: `scale(${1.28 - 0.28 * k})`, opacity: 0.75 + 0.25 * k, textShadow: "0 2px 3px rgba(0,0,0,.85), 0 4px 14px rgba(0,0,0,.55), 0 0 44px rgba(0,0,0,.6)" }}>
        {groups[i].map((w, n) => {
          const on = n === 0 || f >= Math.round(w.s * fps) - shot.from - 1;
          return <span key={n} style={{ color: color(subject.highlights[norm(w.w)], COLOR.white), opacity: on ? 1 : 0, marginLeft: n ? "0.22em" : 0 }}>{w.w.replace(/[.,!?…]+$/, "")}</span>;
        })}
      </div>
    </AbsoluteFill>
  );
};
