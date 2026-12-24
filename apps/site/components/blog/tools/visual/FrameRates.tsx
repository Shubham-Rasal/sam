"use client";

import { Card, PlayButton, useClock } from "./ui";

const RATES = [24, 30, 60] as const;
/** Seconds for one pass across. */
const PASS = 1.2;
const LOOP = PASS + 0.3;

export function FrameRates() {
  const { ref, time, playing, wanted, toggle } = useClock(LOOP, { start: 0.5 });
  return (
    <Card ref={ref} title="24, 30 and 60 frames per second" hint="The same move, the same speed. Only the number of steps changes.">
      <div className="tv-rates">
        {RATES.map((fps) => {
          const at = Math.min(1, Math.floor(time * fps + 1e-6) / fps / PASS);
          return (
            <div key={fps} className="tv-rate">
              <p><b>{fps} fps</b><span>{Math.round(PASS * fps)} steps across</span></p>
              <div className="tv-track">
                <div className="tv-rail">
                  {Array.from({ length: Math.round(PASS * fps) + 1 }, (_, i) => <i key={i} style={{ left: `${(i / (PASS * fps)) * 100}%` }} />)}
                  <span className="tv-puck" style={{ left: `${at * 100}%` }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="tv-bar">
        <PlayButton playing={wanted} onClick={toggle} />
        <p className="tv-small">You need a screen refreshing at 60 Hz or faster to see all of 60 fps. On a 60 Hz screen, 24 fps also steps a little unevenly. {playing ? "" : "Paused."}</p>
      </div>
    </Card>
  );
}
