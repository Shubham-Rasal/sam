"use client";

import { type CSSProperties, useState } from "react";
import { CAPTIONS } from "@/lib/captions";
import { SAFE_ZONES } from "./safe-zones";
import { Card, Clip, PlayButton, Range, Segmented, useClock } from "./ui";

export type CaptionPreset = "bold" | "karaoke" | "boxed" | "minimal";

const timed = (lines: [number, number, string[]][]) =>
  lines.flatMap(([a, b, words]) => words.map((text, i) => ({ text, from: a + ((b - a) / words.length) * i, to: a + ((b - a) / words.length) * (i + 1) })));
const SHOTS = {
  barista: { name: "Barista", src: "/media/cut.mp4", poster: "/blog/tv-stand.webp", alt: "A barista making coffee", words: timed(CAPTIONS) },
  business: { name: "Business", src: "/samples/clean-business.mp4", poster: "/samples/clean-business.webp", alt: "A man in a beige jacket talking to the camera", words: timed([[0, 1.8, ["pick", "one", "offer"]], [1.8, 3.8, ["sell", "it", "for", "a", "year"]], [3.8, 6, ["then", "add", "another"]]]) },
  vlog: { name: "Vlog", src: "/samples/clean-vlog.mp4", poster: "/samples/clean-vlog.webp", alt: "A woman talking to the camera by a brick wall", words: timed([[0, 2, ["okay", "so", "this", "is", "the", "trick"]], [2, 4, ["film", "it", "all", "in", "one", "go"]], [4, 6, ["and", "cut", "it", "down", "later"]]]) },
  podcast: { name: "Podcast", src: "/samples/clean-podcast.mp4", poster: "/samples/clean-podcast.webp", alt: "A bearded man speaking into a podcast microphone", words: timed([[0, 2.8, ["what", "would", "you", "tell"]], [2.8, 6, ["your", "younger", "self"]]]) },
};
type Shot = keyof typeof SHOTS;
const COLOURS = [["#ffd27a", "Gold"], ["#ff7a3d", "Ember"], ["#8ff0b0", "Mint"], ["#ffffff", "White"]] as const;
const SIZES: Record<CaptionPreset, number> = { bold: 9, karaoke: 8, boxed: 7, minimal: 5.5 };

export function CaptionLab({ preset = "bold" }: { preset?: CaptionPreset }) {
  const [style, setStyle] = useState<CaptionPreset>(preset);
  const [size, setSize] = useState(SIZES[preset]);
  const [y, setY] = useState(62);
  const [per, setPer] = useState(3);
  const [colour, setColour] = useState<string>(COLOURS[0][0]);
  const [shot, setShot] = useState<Shot>("barista");
  const { src, poster, alt, words } = SHOTS[shot];
  const { ref, time, playing, wanted, toggle } = useClock(words[words.length - 1].to, { start: 2.2 });
  const now = Math.max(0, words.findIndex((w) => time >= w.from && time < w.to));
  const first = now - (now % per);
  const line = words.slice(first, first + per);
  const bottomEdge = 1 - SAFE_ZONES.tiktok.bottom / 1920;
  const warnings = [
    size < 6 && `Small: letters are about ${Math.round(size * 10.8)} px on a 1080 px wide video. Try 6% or more for phones.`,
    (y + size * 0.4) / 100 > bottomEdge && "Low: the app's description and controls will probably cover it.",
    y < 12 && "High: the app's top bar will probably cover it.",
    per > 4 && size > 8 && "Long lines at this size will wrap onto two rows.",
  ].filter(Boolean) as string[];

  return (
    <Card ref={ref} title="Caption styles" hint="Pick a style, then tune it.">
      <Segmented label="Style" value={style} onChange={(s) => { setStyle(s); setSize(SIZES[s]); }} options={[["bold", "Bold"], ["karaoke", "Karaoke"], ["boxed", "Boxed"], ["minimal", "Minimal"]]} />
      <Segmented label="Footage" value={shot} onChange={setShot} options={(Object.keys(SHOTS) as Shot[]).map((id) => [id, SHOTS[id].name] as const)} />
      <div className="tv-split">
        <div className="tv-phone">
          <Clip key={shot} src={src} poster={poster} playing={playing} label={alt} />
          <p className="tv-cap" data-style={style} style={{ top: `${y}%`, fontSize: `${size}cqw`, "--hi": colour } as CSSProperties}>
            {line.map((w, i) => {
              const index = first + i;
              const done = Math.min(1, Math.max(0, (time - w.from) / (w.to - w.from)));
              return (
                <span key={index} data-now={index === now} data-later={index > now} style={style === "karaoke" ? ({ "--done": `${done * 100}%` } as CSSProperties) : undefined}>
                  {w.text}
                </span>
              );
            })}
          </p>
        </div>
        <div className="tv-side">
          <Range label="Size" value={size} min={3.5} max={13} step={0.5} onChange={setSize} show={`${size}% of width`} />
          <Range label="Position from top" value={y} min={5} max={88} onChange={setY} show={`${y}%`} />
          <Range label="Words per line" value={per} min={1} max={6} onChange={setPer} show={`${per}`} />
          <div className="tv-swatches" role="group" aria-label="Highlight colour">
            {COLOURS.map(([value, name]) => (
              <button key={value} type="button" aria-label={name} aria-pressed={colour === value} onClick={() => setColour(value)}><i style={{ background: value }} /></button>
            ))}
          </div>
          <div className="tv-bar"><PlayButton playing={wanted} onClick={toggle} what="captions" /></div>
          <p className="tv-status tv-fixed" data-bad={warnings.length > 0} role="status">{warnings[0] ?? "Readable: big enough and clear of the app's controls."}</p>
        </div>
      </div>
    </Card>
  );
}
