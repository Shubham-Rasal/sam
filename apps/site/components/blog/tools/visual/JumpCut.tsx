"use client";

import { useEffect, useRef, useState } from "react";
import { Card, Clip, PlayButton, Segmented, useClock } from "./ui";

type Fix = "jump" | "punch" | "broll";

const LOOP = 3.2;
const CUT = 1.6;
/** Where each half comes from in cut.mp4: two takes of the same person, a few seconds apart. */
const FROM = [0.2, 6.6];

export function JumpCut({ mode = "jump" }: { mode?: Fix }) {
  const [fix, setFix] = useState<Fix>(mode);
  const { ref, time, setTime, playing, wanted, seen, toggle } = useClock(LOOP);
  const second = time >= CUT;
  const covered = fix === "broll" && time > CUT - 0.7 && time < CUT + 0.7;
  const video = useRef<HTMLVideoElement>(null);
  const inB = useRef(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (!playing) {
      v.pause();
      return;
    }
    inB.current = second;
    v.currentTime = FROM[second ? 1 : 0] + (second ? time - CUT : time);
    v.play().catch(() => {});
    // Seeks once per cut and once per play, not every frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, second]);

  const note = {
    jump: "Same framing on both sides, so the head jumps.",
    punch: "The second take is 25% closer. The change of size reads as a choice.",
    broll: "A cutaway covers the join, and the voice carries on underneath.",
  }[fix];

  return (
    <Card ref={ref} title="Hiding a jump cut" hint="Three ways to join the same two takes.">
      <Segmented label="How the join is handled" value={fix} onChange={(f) => { setFix(f); setTime(CUT - 0.9); }} options={[["jump", "Jump cut"], ["punch", "Punch in"], ["broll", "B-roll"]]} />
      <div className="tv-split">
        <div className="tv-phone">
          <div className="tv-fill tv-punch" style={{ transform: fix === "punch" && second ? "scale(1.25)" : undefined }}>
            {/* Stills carry the server render and the paused state. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="tv-fill" src={second ? "/blog/tv-pour.webp" : "/blog/tv-stand.webp"} alt={second ? "Second take, leaning in to pour" : "First take, standing upright"} width={540} height={960} loading="lazy" />
            <video ref={video} className="tv-fill" src={seen && wanted ? "/media/cut.mp4" : undefined} data-hide={!playing} muted playsInline preload="none" aria-hidden />
          </div>
          <div className="tv-layer" data-on={covered}><Clip src="/media/drip.mp4" poster="/blog/tv-drip.webp" playing={playing && covered} /></div>
          <span className="tv-tag">{covered ? "Cutaway" : second ? "Take 2" : "Take 1"}</span>
        </div>
        <div className="tv-side">
          <p className="tv-status" role="status">{note}</p>
          <div className="tv-takes">
            <i style={{ flex: CUT }}>Take 1</i>
            <i style={{ flex: LOOP - CUT }}>Take 2</i>
            {fix === "broll" && <em style={{ left: `${((CUT - 0.7) / LOOP) * 100}%`, width: `${(1.4 / LOOP) * 100}%` }}>B-roll</em>}
            <b style={{ left: `${(time / LOOP) * 100}%` }} aria-hidden />
          </div>
          <div className="tv-bar"><PlayButton playing={wanted} onClick={toggle} what="the cut" /></div>
        </div>
      </div>
    </Card>
  );
}
