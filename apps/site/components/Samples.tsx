"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SAMPLES, type SampleId } from "@/lib/samples";

const REDUCED = "(prefers-reduced-motion: reduce)";

/** A row of short edits. Each plays while it is on screen; one button stops them all. */
export function Samples({ ids }: { ids: readonly SampleId[] }) {
  const row = useRef<HTMLUListElement>(null);
  const [choice, setPlaying] = useState<boolean | null>(null);
  // Starts paused for people who ask for less motion, until they press play.
  const playing = useSyncExternalStore(
    (change) => {
      const query = matchMedia(REDUCED);
      query.addEventListener("change", change);
      return () => query.removeEventListener("change", change);
    },
    () => choice ?? !matchMedia(REDUCED).matches,
    () => true,
  );
  const [ends, setEnds] = useState({ start: true, end: false });

  // Video preload does not defer posters. Fetch only those near the viewport.
  useEffect(() => {
    const nearby = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        const video = target as HTMLVideoElement;
        if (video.dataset.poster) video.poster = video.dataset.poster;
        nearby.unobserve(video);
      }
    }, { rootMargin: "400px" });
    row.current?.querySelectorAll("video").forEach((video) => nearby.observe(video));
    return () => nearby.disconnect();
  }, []);

  useEffect(() => {
    const videos = [...(row.current?.querySelectorAll("video") ?? [])];
    if (!playing) return videos.forEach((v) => v.pause());
    const seen = new IntersectionObserver(
      (entries) => entries.forEach(({ target, isIntersecting }) => {
        const v = target as HTMLVideoElement;
        if (isIntersecting) v.play().catch(() => {});
        else v.pause();
      }),
      { threshold: 0.35 },
    );
    videos.forEach((v) => seen.observe(v));
    return () => seen.disconnect();
  }, [playing]);

  const look = () => {
    const el = row.current;
    if (el) setEnds({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  const slide = (way: number) => {
    const el = row.current;
    el?.scrollBy({ left: way * el.clientWidth * 0.8, behavior: matchMedia(REDUCED).matches ? "auto" : "smooth" });
  };

  return (
    <div className="samples">
      <ul ref={row} onScroll={look} tabIndex={0} aria-label="Sample edits">
        {ids.map((id) => (
          <li key={id}>
            <div className="reel">
              <video src={`/samples/${id}.mp4`} data-poster={`/samples/${id}.webp`} aria-label={`${SAMPLES[id].kind}: ${SAMPLES[id].ask}`} muted loop playsInline preload="none" />
            </div>
            <b>{SAMPLES[id].kind}</b>
            <span>“{SAMPLES[id].ask}”</span>
          </li>
        ))}
      </ul>
      <div className="samples-bar">
        <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>
        <button type="button" aria-label="Earlier samples" disabled={ends.start} onClick={() => slide(-1)}>←</button>
        <button type="button" aria-label="More samples" disabled={ends.end} onClick={() => slide(1)}>→</button>
      </div>
    </div>
  );
}
