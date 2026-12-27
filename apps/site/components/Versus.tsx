"use client";

import { useEffect, useRef, useState } from "react";

export type Film = { id: string; name: string; label: string };

/** Films of the same length, played in step. All start muted; you pick the one to hear. */
export function Versus({ films }: { films: readonly Film[] }) {
  const box = useRef<HTMLDivElement>(null);
  // Set once someone presses Pause, so scrolling does not start the films again.
  const stopped = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);

  const all = () => [...(box.current?.querySelectorAll("video") ?? [])];
  const play = () => all().forEach((v) => v.play().catch(() => {}));
  const restart = () => {
    all().forEach((v) => { v.currentTime = 0; });
    play();
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    stopped.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const videos = [...el.querySelectorAll("video")];
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) videos.forEach((v) => v.pause());
        else if (!stopped.current) videos.forEach((v) => v.play().catch(() => {}));
      },
      { threshold: 0.25 },
    );
    seen.observe(el);
    // One film can stall while it loads. Bring the others back to it.
    const step = setInterval(() => {
      if (videos.some((v) => v.paused || v.seeking || v.readyState < 3)) return;
      const slowest = Math.min(...videos.map((v) => v.currentTime));
      videos.forEach((v) => { if (v.currentTime - slowest > 0.15) v.currentTime = slowest; });
    }, 1000);
    return () => {
      seen.disconnect();
      clearInterval(step);
    };
  }, []);

  return (
    <div className="versus" ref={box}>
      {films.map(({ id, name, label }, i) => (
        <figure key={id} data-heard={heard === id}>
          <figcaption>{name}</figcaption>
          <video
            src={`/media/${id}.mp4`}
            poster={`/media/${id}.webp`}
            aria-label={label}
            muted={heard !== id}
            playsInline
            preload="none"
            onPlay={i ? undefined : () => setPlaying(true)}
            onPause={i ? undefined : () => setPlaying(false)}
            onEnded={i ? undefined : restart}
          />
          <button
            type="button"
            aria-pressed={heard === id}
            onClick={() => {
              if (heard === id) return setHeard(null);
              // Sound needs a click, so unmute here and not after the next render.
              all().forEach((v, n) => { v.muted = n !== i; });
              setHeard(id);
              stopped.current = false;
              restart();
            }}
          >
            {heard === id ? "Mute" : "Play with sound"}
            <span className="sr-only">: {name}</span>
          </button>
        </figure>
      ))}
      <button
        type="button"
        className="versus-toggle"
        onClick={() => {
          stopped.current = playing;
          if (playing) all().forEach((v) => v.pause());
          else play();
        }}
      >
        {playing ? "Pause both" : "Play both"}
      </button>
    </div>
  );
}
