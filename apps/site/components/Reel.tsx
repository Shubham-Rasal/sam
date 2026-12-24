"use client";

import { useEffect, useRef, useState } from "react";

/** Caption lines for public/media/cut.mp4: [start, end, words]. */
const CAPTIONS: [number, number, string[]][] = [
  [0, 1.5, ["wet", "the", "grounds"]],
  [1.5, 3, ["wait", "thirty", "seconds"]],
  [3, 5.15, ["let", "it", "bloom"]],
  [5.15, 6.8, ["then", "pour", "slowly"]],
  [6.8, 8.5, ["in", "small", "circles"]],
];

type Props = {
  clip: "take" | "film" | "cut";
  label: string;
  captions?: boolean;
  /** Loop only this part of the clip, in seconds. */
  from?: number;
  to?: number;
  progress?: boolean;
};

/** A muted looping clip that plays while it is on screen, with a pause button. */
export function Reel({ clip, label, captions = false, from = 0, to, progress = false }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const stopped = useRef(false);
  const [time, setTime] = useState(from + 0.4);
  const [length, setLength] = useState(1);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    stopped.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !stopped.current) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.2 },
    );
    seen.observe(v);
    const id = setInterval(() => {
      if (v.paused) return;
      if (v.currentTime < from || (to && v.currentTime >= to)) v.currentTime = from;
      setTime(v.currentTime);
      if (v.duration) setLength(v.duration);
    }, 80);
    return () => {
      seen.disconnect();
      clearInterval(id);
    };
  }, [from, to]);

  const line = captions ? CAPTIONS.find(([a, b]) => time >= a && time < b) : undefined;
  const now = line ? Math.floor(((time - line[0]) / (line[1] - line[0])) * line[2].length) : -1;

  return (
    <div className="reel">
      <video
        ref={video}
        src={`/media/${clip}.mp4`}
        poster={`/media/${clip}.webp`}
        aria-label={label}
        muted
        loop
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      {line && (
        <p className="caption" aria-hidden>
          {line[2].map((w, i) => (
            <span key={w} data-now={i === now}>{w}</span>
          ))}
        </p>
      )}
      <button
        type="button"
        className="reel-toggle"
        aria-label={playing ? "Pause video" : "Play video"}
        onClick={() => {
          const v = video.current;
          if (!v) return;
          stopped.current = !v.paused;
          if (v.paused) v.play().catch(() => {});
          else v.pause();
        }}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
          <path d={playing ? "M2 1h3.5v12H2zM8.500 1H12v12H8.500z" : "M3 1l10 6-10 6z"} />
        </svg>
      </button>
      {progress && <span className="reel-bar" aria-hidden><i style={{ width: `${Math.min(1, time / length) * 100}%` }} /></span>}
    </div>
  );
}
