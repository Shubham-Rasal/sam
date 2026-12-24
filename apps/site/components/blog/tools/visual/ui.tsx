"use client";

import "./visual.css";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type PointerEvent, type Ref } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * A looping clock in seconds for one demo. It runs only while the demo is on screen,
 * and starts paused for people who ask for less motion, until they press play.
 */
export function useClock(length: number, { start = 0, auto = true } = {}) {
  const ref = useRef<HTMLElement>(null);
  const [time, setTime] = useState(start);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [seen, setSeen] = useState(false);
  const wanted = useSyncExternalStore(
    (change) => {
      const query = matchMedia(REDUCED);
      query.addEventListener("change", change);
      return () => query.removeEventListener("change", change);
    },
    () => choice ?? (auto && !matchMedia(REDUCED).matches),
    () => false,
  );
  const playing = wanted && seen;

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.2 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      const passed = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      setTime((t) => (t + passed) % length);
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [playing, length]);

  return { ref, time: time % length, setTime, playing, wanted, seen, toggle: () => setChoice(!wanted), stop: () => setChoice(false) };
}

export function Card({ title, hint, children, ref }: { title: string; hint?: string; children: ReactNode; ref?: Ref<HTMLElement> }) {
  return (
    <figure ref={ref} className="tv-card" aria-label={title}>
      <figcaption className="tv-head">
        <b>{title}</b>
        {hint && <span>{hint}</span>}
      </figcaption>
      {children}
    </figure>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="tv-seg" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  );
}

export function Range({ label, value, min, max, step = 1, onChange, show }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  show?: string;
}) {
  return (
    <label className="tv-range">
      <span>{label}<output>{show ?? value}</output></span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={show} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function PlayButton({ playing, onClick, what = "animation" }: { playing: boolean; onClick: () => void; what?: string }) {
  return (
    <button type="button" className="tv-play" onClick={onClick} aria-label={`${playing ? "Pause" : "Play"} ${what}`}>
      <svg width="12" height="12" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
        <path d={playing ? "M2 1h3.5v12H2zM8.5 1H12v12H8.5z" : "M3 1l10 6-10 6z"} />
      </svg>
      {playing ? "Pause" : "Play"}
    </button>
  );
}

/** A muted clip over its poster. Nothing downloads until it is first played. */
export function Clip({ src, poster, playing, from = 0, label }: { src: string; poster: string; playing: boolean; from?: number; label?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (!playing) return v.pause();
    if (v.currentTime < from) v.currentTime = from;
    v.play().catch(() => {});
  }, [playing, from]);
  return <video ref={video} className="tv-fill" src={src} poster={poster} muted loop playsInline preload="none" aria-label={label} aria-hidden={label ? undefined : true} />;
}

/** Pointer position inside an element, each axis from 0 to 1, while the button or finger is down. */
export function drag(onMove: (x: number, y: number) => void, box?: (el: Element) => Element | null) {
  const move = (e: PointerEvent<HTMLElement>) => {
    const r = (box?.(e.currentTarget) ?? e.currentTarget).getBoundingClientRect();
    onMove(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
  };
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      move(e);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e);
    },
  };
}

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));

/** Arrow key direction, or null for other keys. Shift moves further. */
export function arrows(e: KeyboardEvent): [number, number] | null {
  const n = e.shiftKey ? 5 : 1;
  const dir: Record<string, [number, number]> = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] };
  const d = dir[e.key];
  if (d) e.preventDefault();
  return d ?? null;
}
