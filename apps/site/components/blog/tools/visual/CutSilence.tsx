"use client";

import { useMemo, useState } from "react";
import { Card, PlayButton, Range, useClock } from "./ui";

/** Each bar is 0.1 s. [bars, speaking] */
const PARTS: [number, boolean][] = [
  [8, false], [26, true], [13, false], [18, true], [4, false], [22, true], [19, false], [15, true],
  [2, false], [12, true], [9, false], [30, true], [16, false], [17, true], [11, false],
];

/** Levels in dB, made from a fixed seed so every render draws the same recording. */
const LEVELS: number[] = (() => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const raw = PARTS.flatMap(([n, speaking]) =>
    Array.from({ length: n }, (_, i) => {
      if (!speaking) return -52 + random() * 9 + (random() > 0.93 ? 8 : 0);
      const edge = Math.min(1, (i + 1) / 3, (n - i) / 3);
      const syllable = Math.abs(Math.sin(i * 1.15));
      return -31 + edge * (9 + syllable * 9 + random() * 7);
    }),
  );
  // Rounded so the server and every browser agree to the last digit.
  return raw.map((db) => Math.round(db * 10) / 10);
})();
const BAR = 0.1;
const TOTAL = LEVELS.length * BAR;

/** Ranges of bars to remove: quiet for long enough, keeping some air on each side. */
function findCuts(threshold: number, pause: number, padding: number) {
  const cuts: [number, number][] = [];
  const pad = Math.round(padding / BAR);
  let from = -1;
  for (let i = 0; i <= LEVELS.length; i++) {
    if (i < LEVELS.length && LEVELS[i] < threshold) {
      if (from < 0) from = i;
      continue;
    }
    if (from >= 0 && (i - from) * BAR >= pause - 1e-6) {
      const a = from === 0 ? 0 : from + pad;
      const b = i === LEVELS.length ? i : i - pad;
      if (b > a) cuts.push([a, b]);
    }
    from = -1;
  }
  return cuts;
}

export function CutSilence({ threshold = -38, minPause = 0.5, padding = 0.1 }: { threshold?: number; minPause?: number; padding?: number }) {
  const [level, setLevel] = useState(threshold);
  const [pause, setPause] = useState(minPause);
  const [air, setAir] = useState(padding);
  const cuts = useMemo(() => findCuts(level, pause, air), [level, pause, air]);
  const removed = cuts.reduce((sum, [a, b]) => sum + (b - a) * BAR, 0);
  const after = TOTAL - removed;
  // The clock counts kept time, so the playhead jumps over the cuts by construction.
  const { ref, time, wanted, toggle } = useClock(Math.max(BAR, after), { auto: false });
  let head = time;
  for (const [a, b] of cuts) if (head >= a * BAR) head += (b - a) * BAR;
  const height = (db: number) => Math.round(Math.max(4, Math.min(100, ((db + 56) / 50) * 100)));

  return (
    <Card ref={ref} title="Cut the silences" hint="Quiet parts that last long enough are removed. Speech stays.">
      <div className="tv-wave" role="img" aria-label={`Waveform, ${cuts.length} cuts, ${removed.toFixed(1)} seconds removed`}>
        {LEVELS.map((db, i) => (
          <i key={i} data-cut={cuts.some(([a, b]) => i >= a && i < b)} style={{ height: `${height(db)}%` }} />
        ))}
        <span className="tv-thresh" style={{ bottom: `${50 + height(level) / 2}%` }} aria-hidden />
        <span className="tv-thresh" style={{ bottom: `${50 - height(level) / 2}%` }} aria-hidden />
        <b className="tv-headline" style={{ left: `${(head / TOTAL) * 100}%` }} aria-hidden />
      </div>
      <dl className="tv-stats" aria-live="polite">
        <div><dt>Before</dt><dd>{TOTAL.toFixed(1)} s</dd></div>
        <div><dt>After</dt><dd className="tv-ember">{after.toFixed(1)} s</dd></div>
        <div><dt>Cuts</dt><dd>{cuts.length}</dd></div>
      </dl>
      <div className="tv-controls">
        <Range label="Silence threshold" value={level} min={-50} max={-20} onChange={setLevel} show={`${level} dB`} />
        <Range label="Minimum pause" value={pause} min={0.2} max={2} step={0.1} onChange={setPause} show={`${pause.toFixed(1)} s`} />
        <Range label="Padding" value={air} min={0} max={0.4} step={0.1} onChange={setAir} show={`${air.toFixed(1)} s`} />
      </div>
      <div className="tv-bar">
        <PlayButton playing={wanted} onClick={toggle} what="the cut version" />
        <p className="tv-small">An example recording, drawn without sound. Striped bars are cut, and the playhead skips them.</p>
      </div>
    </Card>
  );
}
