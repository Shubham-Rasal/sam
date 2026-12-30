"use client";

import { useEffect, useRef, useState } from "react";
import type { Film } from "@/components/Versus";

/** Films side by side, each on its own loop: vertical, or 16:9 when `wide`. All start muted; you pick one to hear. */
export function Films({ films, wide = false }: { films: readonly Film[]; wide?: boolean }) {
  const every = films.length > 1 ? " all" : "";
  const row = useRef<HTMLUListElement>(null);
  // Set once someone presses Pause, so scrolling does not start the films again.
  const stopped = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);

  const all = () => [...(row.current?.querySelectorAll("video") ?? [])];
  const play = () => all().forEach((v) => v.play().catch(() => {}));

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    stopped.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const seen = new IntersectionObserver(
      (entries) => entries.forEach(({ target, isIntersecting }) => {
        const v = target as HTMLVideoElement;
        if (!isIntersecting) v.pause();
        else if (!stopped.current) v.play().catch(() => {});
      }),
      { threshold: 0.25 },
    );
    el.querySelectorAll("video").forEach((v) => seen.observe(v));
    return () => seen.disconnect();
  }, []);

  return (
    <div className={wide ? "films wide" : "films"}>
      <ul ref={row} tabIndex={0} aria-label="Films">
        {films.map(({ id, name, label }, i) => (
          <li key={id} data-heard={heard === id}>
            <video
              src={`/media/${id}.mp4`}
              poster={`/media/${id}.webp`}
              aria-label={label}
              muted={heard !== id}
              loop
              playsInline
              preload="none"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(all().some((v) => !v.paused))}
            />
            <b>{name}</b>
            <button
              type="button"
              aria-pressed={heard === id}
              onClick={() => {
                if (heard === id) return setHeard(null);
                // Sound needs a click, so unmute here and not after the next render.
                all().forEach((v, n) => { v.muted = n !== i; });
                setHeard(id);
                stopped.current = false;
                all()[i].currentTime = 0;
                play();
              }}
            >
              {heard === id ? "Mute" : "Play with sound"}
              <span className="sr-only">: {name}</span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          stopped.current = playing;
          if (playing) all().forEach((v) => v.pause());
          else play();
        }}
      >
        {(playing ? "Pause" : "Play") + every}
      </button>
    </div>
  );
}
