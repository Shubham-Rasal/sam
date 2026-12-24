"use client";

import { useState } from "react";
import { arrows, Card, clamp, Clip, drag, PlayButton, Segmented, useClock } from "./ui";

export type SplitMode = "j" | "l" | "straight";

const LENGTH = 8;
const CUT = 4;
const START: Record<SplitMode, number> = { j: -1.2, l: 1.2, straight: 0 };
const pc = (t: number) => `${(t / LENGTH) * 100}%`;

export function SplitEdit({ mode = "j" }: { mode?: SplitMode }) {
  const [offset, setOffset] = useState(START[mode]);
  const { ref, time, setTime, playing, wanted, toggle } = useClock(LENGTH, { start: CUT + START[mode] / 2 });
  const audioCut = CUT + offset;
  const picture = time < CUT ? "A" : "B";
  const voice = time < audioCut ? "A" : "B";
  const kind: SplitMode = offset < -0.05 ? "j" : offset > 0.05 ? "l" : "straight";
  const set = (v: number) => setOffset(Math.round(clamp(v, -2, 2) * 10) / 10);
  const explain = {
    j: `J-cut: you hear B ${Math.abs(offset).toFixed(1)} s before you see it.`,
    l: `L-cut: A keeps talking ${offset.toFixed(1)} s after the picture changes.`,
    straight: "Straight cut: picture and sound change on the same frame.",
  }[kind];

  return (
    <Card ref={ref} title="J-cut, L-cut, straight cut" hint="Drag the sound edit, or focus it and use the arrow keys.">
      <Segmented label="Type of cut" value={kind} onChange={(k) => { setOffset(START[k]); setTime(CUT + START[k] - 0.8); }} options={[["j", "J-cut"], ["l", "L-cut"], ["straight", "Straight"]]} />
      <div className="tv-split">
        <div className="tv-phone tv-phone-small">
          <div className="tv-layer" data-on={picture === "A"}><Clip src="/media/cut.mp4" poster="/blog/tv-pour.webp" playing={playing && picture === "A"} /></div>
          <div className="tv-layer" data-on={picture === "B"}><Clip src="/media/drip.mp4" poster="/blog/tv-drip.webp" playing={playing && picture === "B"} /></div>
          <span className="tv-tag">Picture {picture}</span>
          <span className="tv-tag tv-tag-voice" data-voice={voice}>Voice {voice}</span>
        </div>
        <div className="tv-side">
          <p className="tv-status" role="status">{explain}</p>
          <p className="tv-line">
            {voice === "A" ? "Voice A: “Wet the grounds and wait thirty seconds.”" : "Voice B: “Now watch how slowly it comes through.”"}
          </p>
        </div>
      </div>
      <div className="tv-timeline">
        <span className="tv-lane-name">Picture</span>
        <div className="tv-lane">
          <i className="tv-a" style={{ width: pc(CUT) }}>A</i>
          <i className="tv-b" style={{ width: pc(LENGTH - CUT) }}>B</i>
        </div>
        <span className="tv-lane-name">Sound</span>
        <div className="tv-lane tv-lane-audio" {...drag((x) => set(x * LENGTH - CUT))}>
          <i className="tv-a" style={{ width: pc(audioCut) }}>A</i>
          <i className="tv-b" style={{ width: pc(LENGTH - audioCut) }}>B</i>
          <button
            type="button"
            role="slider"
            className="tv-handle"
            style={{ left: pc(audioCut) }}
            aria-label="Sound edit point, compared with the picture cut"
            aria-valuemin={-2}
            aria-valuemax={2}
            aria-valuenow={offset}
            aria-valuetext={explain}
            onKeyDown={(e) => {
              const d = arrows(e);
              if (d) set(offset + (d[0] || -d[1]) * 0.1);
            }}
          />
        </div>
        <span className="tv-overlay" aria-hidden>
          <b className="tv-cutline" style={{ left: pc(CUT) }} />
          <b className="tv-headline" style={{ left: pc(time) }} />
        </span>
      </div>
      <div className="tv-bar">
        <PlayButton playing={wanted} onClick={toggle} what="the edit" />
        <p className="tv-small">The demo is silent. The labels tell you whose voice would be on.</p>
      </div>
    </Card>
  );
}
