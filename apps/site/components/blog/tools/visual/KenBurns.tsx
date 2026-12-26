"use client";

import { useEffect, useState } from "react";
import { arrows, Card, clamp, drag, PlayButton, Range, Segmented, useClock } from "./ui";

type Spot = { zoom: number; x: number; y: number };

/** The centre can only go where the frame stays inside the picture. */
const fit = (s: Spot): Spot => ({ zoom: s.zoom, x: clamp(s.x, 0.5 / s.zoom, 1 - 0.5 / s.zoom), y: clamp(s.y, 0.5 / s.zoom, 1 - 0.5 / s.zoom) });
const n = (v: number) => +v.toFixed(3);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const place = (s: Spot) => `translate(${n((0.5 - s.x * s.zoom) * 100)}%, ${n((0.5 - s.y * s.zoom) * 100)}%) scale(${n(s.zoom)})`;

export function KenBurns({ image = "/blog/tv-wide.webp", alt = "A man talking at a table, with a chandelier across the room", seconds = 5 }: { image?: string; alt?: string; seconds?: number }) {
  const [start, setStart] = useState<Spot>({ zoom: 1, x: 0.5, y: 0.5 });
  const [end, setEnd] = useState<Spot>({ zoom: 1.7, x: 0.7, y: 0.32 });
  const [edit, setEdit] = useState<"start" | "end">("end");
  const [show, setShow] = useState<"ffmpeg" | "css">("ffmpeg");
  const [copied, setCopied] = useState({ code: "", label: "" });
  useEffect(() => {
    if (!copied.label) return;
    const id = setTimeout(() => setCopied({ code: "", label: "" }), 2500);
    return () => clearTimeout(id);
  }, [copied]);
  const { ref, time, wanted, toggle } = useClock(seconds + 1, { auto: false, start: seconds });
  const t = clamp(time / seconds);
  const now: Spot = { zoom: mix(start.zoom, end.zoom, t), x: mix(start.x, end.x, t), y: mix(start.y, end.y, t) };
  const spot = edit === "start" ? start : end;
  const change = (part: Partial<Spot>) => (edit === "start" ? setStart : setEnd)(fit({ ...spot, ...part }));

  const frames = Math.round(seconds * 30);
  const p = `on/${frames - 1}`;
  const span = (a: number, b: number) => (n(b - a) === 0 ? `${n(a)}` : `${n(a)}${b > a ? "+" : "-"}${n(Math.abs(b - a))}*${p}`);
  const code = show === "ffmpeg"
    ? `ffmpeg -loop 1 -framerate 30 -i photo.jpg -vf "scale=7680:-2,zoompan=z='${span(start.zoom, end.zoom)}':x='(${span(start.x, end.x)})*iw-iw/zoom/2':y='(${span(start.y, end.y)})*ih-ih/zoom/2':d=1:s=1920x1080:fps=30" -frames:v ${frames} -pix_fmt yuv420p kenburns.mp4`
    : `.frame { overflow: hidden; }
.frame img {
  width: 100%;
  transform-origin: 0 0;
  animation: kenburns ${seconds}s linear forwards;
}
@keyframes kenburns {
  from { transform: ${place(start)}; }
  to { transform: ${place(end)}; }
}`;

  return (
    <Card ref={ref} title="Ken Burns move" hint="Set where the camera starts and ends, then play it.">
      <div className="tv-wideframe">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="tv-fill tv-origin" src={image} alt={alt} width={1600} height={900} loading="lazy" style={{ transform: place(now) }} />
        <span className="tv-tag">{n(now.zoom).toFixed(2)}×</span>
      </div>
      <div className="tv-bar"><PlayButton playing={wanted} onClick={toggle} what="the move" /><span className="tv-progress"><i style={{ width: `${t * 100}%` }} /></span></div>
      <div className="tv-split tv-split-even">
        <div
          className="tv-map"
          {...drag((x, y) => change({ x, y }))}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="tv-fill" src={image} alt="" width={1600} height={900} loading="lazy" />
          {([["start", start], ["end", end]] as const).map(([id, s]) => (
            <button
              key={id}
              type="button"
              className="tv-rect"
              data-active={edit === id}
              data-end={id}
              style={{ left: `${(s.x - 0.5 / s.zoom) * 100}%`, top: `${(s.y - 0.5 / s.zoom) * 100}%`, width: `${100 / s.zoom}%`, height: `${100 / s.zoom}%` }}
              aria-label={`${id} frame. Arrow keys move it.`}
              aria-pressed={edit === id}
              onFocus={() => setEdit(id)}
              onKeyDown={(e) => {
                const d = arrows(e);
                if (d) change({ x: spot.x + d[0] * 0.02, y: spot.y + d[1] * 0.02 });
              }}
            >
              <span>{id === "start" ? "Start" : "End"}</span>
            </button>
          ))}
        </div>
        <div className="tv-side">
          <Segmented label="Frame to adjust" value={edit} onChange={setEdit} options={[["start", "Start"], ["end", "End"]]} />
          <Range label="Zoom" value={spot.zoom} min={1} max={3} step={0.05} onChange={(zoom) => change({ zoom })} show={`${spot.zoom.toFixed(2)}×`} />
          <p className="tv-small">Drag on the small picture to aim the {edit} frame.</p>
        </div>
      </div>
      <div className="tv-codehead">
        <Segmented label="Command format" value={show} onChange={setShow} options={[["ffmpeg", "ffmpeg"], ["css", "CSS"]]} />
        <button type="button" className="tv-btn" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied({ code, label: "Copied" }), () => setCopied({ code, label: "Select it to copy" }))}>{copied.code === code && copied.label ? copied.label : "Copy"}</button>
      </div>
      <pre className="tv-code" tabIndex={0} aria-label={`${show} code`}>{code}</pre>
    </Card>
  );
}
