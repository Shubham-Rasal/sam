"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

/** Loop the lightweight preview. Load the full walkthrough only on request. */
export function Demo() {
  const video = useRef<HTMLVideoElement>(null);
  const [sound, setSound] = useState(false);
  // Once someone has the controls, scrolling must not restart a film they paused.
  const theirs = useRef(false);

  useEffect(() => {
    const v = video.current;
    if (!v || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) v.pause();
        else if (!theirs.current) v.play().catch(() => {});
      },
      { threshold: 0.25 },
    );
    seen.observe(v);
    return () => seen.disconnect();
  }, []);

  return (
    <div className="demo" id="demo">
      <video
        ref={video}
        src={sound ? "/media/demo.mp4" : "/media/alpine.mp4"}
        poster={sound ? "/media/demo.webp" : "/media/alpine.webp"}
        aria-label={sound
          ? "Full demo of Sam editing video and creating graphics"
          : "Animated Sam preview showing three mountain photos edited into a film with titles"}
        muted={!sound}
        controls={sound}
        loop
        playsInline
        preload="none"
      />
      {!sound && (
        <button
          type="button"
          onClick={() => {
            const v = video.current;
            if (!v) return;
            theirs.current = true;
            flushSync(() => setSound(true));
            v.muted = false;
            v.currentTime = 0;
            v.play().catch(() => {});
          }}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden><path d="M3 1l10 6-10 6z" /></svg>
          Watch the full demo with sound
        </button>
      )}
    </div>
  );
}
