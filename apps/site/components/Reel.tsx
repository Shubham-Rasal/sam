"use client";

import { useEffect, useRef, useState } from "react";
import { CAPTIONS } from "@/lib/captions";

type Props = {
  clip: "take" | "cut";
  label: string;
  captions?: boolean;
};

/** A muted looping clip that plays while it is on screen, with a pause button. */
export function Reel({ clip, label, captions = false }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const stopped = useRef(false);
  const [time, setTime] = useState(0.4);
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
      if (!v.paused) setTime(v.currentTime);
    }, 80);
    return () => {
      seen.disconnect();
      clearInterval(id);
    };
  }, []);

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
        preload="none"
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
    </div>
  );
}
