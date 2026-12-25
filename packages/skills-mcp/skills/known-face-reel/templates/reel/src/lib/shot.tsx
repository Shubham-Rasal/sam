import { createContext, useContext } from "react";
import { Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { assetFile, phraseTime, type ResolvedShot, type Subject, type Word } from "./timeline.ts";

export type ShotCtx = { subject: Subject; words: Word[]; shot: ResolvedShot };
export const ShotContext = createContext<ShotCtx | null>(null);

/** Everything a scene needs. `f` is the frame inside the shot, `at("phrase")` the frame a phrase is spoken on. */
export const useShot = () => {
  const ctx = useContext(ShotContext);
  if (!ctx) throw new Error("useShot outside a shot");
  const f = useCurrentFrame();
  const { fps, width: w, height: h } = useVideoConfig();
  const { shot, words, subject } = ctx;
  /** Phrase -> frame, two frames early so type lands with the consonant, not after it. Unspoken phrase = fallback. */
  const at = (phrase?: string, fallback = 0) => {
    if (!phrase) return fallback;
    if (phrase === "end") return shot.dur;
    const t = phraseTime(words, phrase, shot.start, shot.end);
    return t === null ? fallback : Math.max(0, Math.round(t * fps) - shot.from - 2);
  };
  return { f, fps, w, h, portrait: h > w, dur: shot.dur, at, shot, words, subject, asset: (p: string) => assetPath(subject.id, p) };
};

export const assetPath = (subject: string, p: string) => staticFile(`subjects/${subject}/${assetFile(p)}`);

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const outExpo = Easing.bezier(0.16, 1, 0.3, 1);
export const inOut = Easing.bezier(0.65, 0, 0.35, 1);
/** 0 -> 1 starting at frame `from`, over `d` frames */
export const ramp = (f: number, from: number, d: number, easing = outExpo) => interpolate(f, [from, from + Math.max(1, d)], [0, 1], { ...clamp, easing });
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Largest size (px) at which one line of the condensed keyword face fits `max` px */
const EM: Record<string, number> = { M: 0.79, W: 0.82, I: 0.27, " ": 0.24, J: 0.5, L: 0.5, E: 0.54, F: 0.5, T: 0.51 };
export const fitKey = (text: string, max: number, cap = 400) => Math.min(cap, max / Math.max(0.5, [...text.toUpperCase()].reduce((n, c) => n + (EM[c] ?? 0.59) - 0.03, 0)));
