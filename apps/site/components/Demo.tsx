"use client";

import { useEffect, useRef, useState } from "react";
import { Duck } from "./SamLogo";

/** The demo film: loops muted while on screen, or plays from the start with sound on request. */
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
      <Duck className="demo-duck" />
      <video
        ref={video}
        src="/media/work.mp4"
        poster="/media/work.webp"
        aria-label="Demo: one request at a time, a talking clip gets captions, a wall of words behind the speaker, a day counter, title hits and a color grade, then plays next to the original"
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
            setSound(true);
            v.muted = false;
            v.currentTime = 0;
            v.play().catch(() => {});
          }}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden><path d="M3 1l10 6-10 6z" /></svg>
          Watch with sound
        </button>
      )}
    </div>
  );
}
