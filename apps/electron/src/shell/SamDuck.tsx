import React, { useEffect, useRef } from 'react';

/** `sleepy` is Sam without an agent to think with; `hungry` opens wide for files held over the window. */
export type DuckMood = 'awake' | 'sleepy' | 'happy' | 'hungry';

/** Sam. The eyes follow the pointer, and the beak moves while `talking`. The drawing is the app icon's. */
export function SamDuck({ mood = 'awake', talking = false, className = '' }: { mood?: DuckMood; talking?: boolean; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    const look = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = root.current;
        if (!el) return;
        const box = el.getBoundingClientRect();
        const x = e.clientX - (box.x + box.width / 2);
        const y = e.clientY - (box.y + box.height * 0.44);
        // Looks all the way over once the pointer is a face away.
        const reach = Math.max(Math.hypot(x, y), box.width);
        el.style.setProperty('--look-x', String(x / reach));
        el.style.setProperty('--look-y', String(y / reach));
      });
    };
    window.addEventListener('pointermove', look);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', look);
    };
  }, []);

  return (
    <span ref={root} className={`sam-duck ${className}`} data-mood={mood} data-talking={talking || undefined} aria-hidden="true">
      <svg viewBox="0 0 128 128" strokeLinejoin="round">
        <g transform="rotate(-7 64 64)">
          <path className="sam-duck-edge" d={SHELL} fill="#fff" stroke="#fff" strokeWidth="12" />
          <path d={SHELL} fill="#fff" stroke="#000" strokeWidth="6" />
          <rect x="25" y="36" width="78" height="41" rx="20" />
          <g className="sam-duck-look">
            {mood === 'happy' ? (
              <path d="M38 59Q46 46 54 59M74 59Q82 46 90 59" fill="none" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" />
            ) : (
              <g className="sam-duck-eyes" fill="#fff">
                <circle cx="46" cy="56" r="8" />
                <circle cx="82" cy="56" r="8" />
              </g>
            )}
          </g>
          <path className="sam-duck-jaw" d="M34 80Q64 63 94 80Q91 104 64 104Q37 104 34 80Z" stroke="#000" strokeWidth="5" />
          <path className="sam-duck-bill" d="M33 81Q64 60 95 81Q91 89 64 89Q37 89 33 81Z" fill="#fff" stroke="#000" strokeWidth="5" />
        </g>
      </svg>
    </span>
  );
}

const SHELL = 'M14 68Q14 25 48 25H80Q114 25 114 68V73Q114 88 97 88H93Q88 106 64 106Q40 106 35 88H31Q14 88 14 73Z';
