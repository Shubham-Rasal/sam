"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AGENTS } from "@/lib/agents";
import { AgentLogo } from "./AgentLogos";

const VIDEOS = [
  { name: "podcasts", shots: ["podcast", "duo"] },
  { name: "UGC ads", shots: ["routine", "product"] },
  { name: "interviews", shots: ["press", "street"] },
  { name: "vlogs", shots: ["story", "vlog"] },
];
const PLACES = AGENTS.slice(0, 5);

/** One pill in the headline. Click for the next word; its width follows the word. */
function Switch({ kind, label, next, children }: { kind: string; label: string; next: () => void; children: ReactNode }) {
  const pill = useRef<HTMLButtonElement>(null);
  const width = useRef(0);
  useLayoutEffect(() => {
    const el = pill.current;
    if (!el) return;
    const now = el.offsetWidth;
    if (width.current && width.current !== now && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.animate([{ width: `${width.current}px` }, { width: `${now}px` }], { duration: 420, easing: "cubic-bezier(.2,.74,.26,1)" });
    }
    width.current = now;
  }, [label]);
  return (
    <button ref={pill} type="button" className={`pill ${kind}`} aria-label={`${label}. Show another`} onClick={next}>
      <span key={label} className="pill-word">{children}</span>
    </button>
  );
}

/** “Edit podcasts in Claude Code”, with both words changing until someone picks one. */
export function Headline() {
  const [video, setVideo] = useState(0);
  const [place, setPlace] = useState(0);
  const [theirs, setTheirs] = useState(false);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (theirs || held || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let turn = 0;
    const id = setInterval(() => {
      if (turn++ % 2) setPlace((n) => (n + 1) % PLACES.length);
      else setVideo((n) => (n + 1) % VIDEOS.length);
    }, 2400);
    return () => clearInterval(id);
  }, [theirs, held]);

  const v = VIDEOS[video];
  const p = PLACES[place];
  return (
    <h1 onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <span className="line">
        <span>Edit</span>
        <Switch kind="videos" label={v.name} next={() => { setTheirs(true); setVideo((video + 1) % VIDEOS.length); }}>
          <span className="shots">
            {v.shots.map((s) => <Image key={s} src={`/thumbs/${s}.webp`} alt="" width={90} height={160} loading="eager" unoptimized />)}
          </span>
          {v.name}
        </Switch>
      </span>{" "}
      <span className="line">
        <span>in</span>
        <Switch kind="places" label={p.name} next={() => { setTheirs(true); setPlace((place + 1) % PLACES.length); }}>
          <AgentLogo id={p.id} size={64} />
          {p.name}
        </Switch>
      </span>
    </h1>
  );
}
