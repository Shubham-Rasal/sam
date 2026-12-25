"use client";

import { useState } from "react";
import { arrows, Card, clamp, drag, Segmented } from "./ui";

export type ReframeMode = "crop" | "blur" | "split";

/** `people`: where each speaker's face sits across the wide frame, 0 to 1. `aim`: where the windows start. */
const SHOTS = {
  talk: { name: "Talk", src: "/blog/tv-wide.webp", alt: "Wide shot: a man talking on the right, a chandelier on the left", people: [0.8], aim: 0.64, halves: [0.6, 0] },
  podcast: { name: "Podcast", src: "/samples/wide-podcast.webp", alt: "Wide shot: two women at a table with podcast microphones", people: [0.2, 0.73], aim: 0.57, halves: [0, 0.53] },
  kitchen: { name: "Kitchen", src: "/samples/wide-cooking.webp", alt: "Wide shot: a man cooking behind a table of vegetables, a camera on the left", people: [0.68], aim: 0.52, halves: [0.48, 0.45] },
};
type Shot = keyof typeof SHOTS;
const ASPECT = 16 / 9;
/** Window sizes as shares of the wide frame. */
const TALL = { w: 9 / 16 / ASPECT, h: 1, y: 0 };
const HALVES = [
  { w: (0.62 * (9 / 8)) / ASPECT, h: 0.62, y: 0.06, name: "Top window" },
  { w: (0.62 * (9 / 8)) / ASPECT, h: 0.62, y: 0.02, name: "Bottom window" },
];

/** Shows one window of the wide picture, filling its box. */
function Window({ src, x, y, w, h }: { src: string; x: number; y: number; w: number; h: number }) {
  return (
    <span className="tv-window">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" width={1600} height={900} loading="lazy" style={{ width: `${100 / w}%`, height: `${100 / h}%`, left: `${(-x / w) * 100}%`, top: `${(-y / h) * 100}%` }} />
    </span>
  );
}

/** Split opens on the two-person shot, because that is what a split is for. */
export function Reframe({ mode = "crop", footage = mode === "split" ? "podcast" : "talk" }: { mode?: ReframeMode; footage?: Shot }) {
  const [view, setView] = useState<ReframeMode>(mode);
  const [shot, setShot] = useState<Shot>(footage);
  const { src, alt, people, aim } = SHOTS[shot];
  const [x, setX] = useState(SHOTS[footage].aim);
  const [halves, setHalves] = useState(SHOTS[footage].halves);
  const pick = (id: Shot) => {
    setShot(id);
    setX(SHOTS[id].aim);
    setHalves(SHOTS[id].halves);
  };
  const boxes = view === "split"
    ? HALVES.map((h, i) => ({ ...h, x: halves[i], set: (v: number) => setHalves((old) => old.map((o, k) => (k === i ? clamp(v, 0, 1 - h.w) : o))) }))
    : view === "crop"
      ? [{ ...TALL, name: "Crop window", x, set: (v: number) => setX(clamp(v, 0, 1 - TALL.w)) }]
      : [];
  const note = {
    crop: people.some((p) => Math.abs(x + TALL.w / 2 - p) < 0.1) ? "The person is in the frame. You keep about a third of the width." : "The person is cut off. Move the window onto them.",
    blur: "The whole frame stays, small, over a blurred copy of itself.",
    split: people.length > 1 ? "Two windows stacked: one speaker in each." : "Two windows stacked. Aim each one at something worth seeing.",
  }[view];

  return (
    <Card title="Reframe 16:9 to 9:16" hint={view === "blur" ? "Nothing to aim: the full frame is kept." : "Drag a window, or focus it and use the arrow keys."}>
      <Segmented label="Method" value={view} onChange={setView} options={[["crop", "Crop"], ["blur", "Blurred fill"], ["split", "Split"]]} />
      <Segmented label="Footage" value={shot} onChange={pick} options={(Object.keys(SHOTS) as Shot[]).map((id) => [id, SHOTS[id].name] as const)} />
      <div className="tv-wideframe tv-source">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="tv-fill" src={src} alt={alt} width={1600} height={900} loading="lazy" />
        {boxes.map((b, i) => (
          <button
            key={`${view}-${i}`}
            type="button"
            role="slider"
            className="tv-rect"
            data-end={i ? "start" : "end"}
            data-active
            data-shade={view === "crop"}
            style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, zIndex: i + 1 }}
            aria-label={b.name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((b.x / (1 - b.w)) * 100)}
            {...drag((px) => b.set(px - b.w / 2), (el) => el.parentElement)}
            onClick={(e) => e.currentTarget.focus()}
            onKeyDown={(e) => {
              const d = arrows(e);
              if (d) b.set(b.x + d[0] * 0.02);
            }}
          >
            {view === "split" && <span>{i ? "Bottom" : "Top"}</span>}
          </button>
        ))}
      </div>
      <div className="tv-split">
        <div className="tv-phone" role="img" aria-label={`Vertical result. ${note}`}>
          {view === "crop" && <Window src={src} x={x} y={0} w={TALL.w} h={1} />}
          {view === "split" && boxes.map((b, i) => <div key={i} className="tv-half" style={{ top: `${i * 50}%` }}><Window src={src} x={b.x} y={b.y} w={b.w} h={b.h} /></div>)}
          {view === "blur" && (
            <>
              <div className="tv-blurred"><Window src={src} x={x} y={0} w={TALL.w} h={1} /></div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="tv-fit" src={src} alt="" width={1600} height={900} loading="lazy" />
            </>
          )}
        </div>
        <div className="tv-side">
          <p className="tv-status" role="status">{note}</p>
          {view === "crop" && (
            <div className="tv-row">
              <button type="button" className="tv-btn" onClick={() => setX(aim)}>On the person</button>
              <button type="button" className="tv-btn" onClick={() => setX((1 - TALL.w) / 2)}>Centre crop</button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
