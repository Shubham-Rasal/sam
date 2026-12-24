"use client";

import { useState } from "react";
import { LOUDNESS, type LoudnessTarget } from "./loudness-data";
import { Card, Segmented } from "./ui";

const MIXES = [
  { name: "Quiet mix", lufs: -24, peak: -8 },
  { name: "Good mix", lufs: -14.5, peak: -1.5 },
  { name: "Too loud", lufs: -8, peak: -0.1 },
];
const FLOOR = -40;
const at = (db: number) => `${(((db - FLOOR) / -FLOOR) * 100).toFixed(1)}%`;
/** How loudness moves from moment to moment around its average. */
const SHAPE = Array.from({ length: 40 }, (_, i) => Math.sin(i * 0.9) * 3 + Math.sin(i * 0.37 + 2) * 3 + (i % 11 < 2 ? -7 : 0.8));
const MEAN = SHAPE.reduce((a, b) => a + b, 0) / SHAPE.length;

export function Loudness({ target = "youtube" }: { target?: LoudnessTarget }) {
  const [where, setWhere] = useState<LoudnessTarget>(target);
  const [after, setAfter] = useState<"file" | "played">("file");
  const goal = LOUDNESS[where];

  return (
    <Card title="Loudness in LUFS" hint="LUFS is the average loudness over the whole file, weighted like hearing. Closer to 0 is louder.">
      <Segmented label="Platform" value={where} onChange={setWhere} options={[["youtube", "YouTube"], ["spotify", "Spotify"], ["apple", "Apple"], ["ebu", "Broadcast"]]} />
      <Segmented label="What you see" value={after} onChange={setAfter} options={[["file", "Your file"], ["played", "After matching"]]} />
      <div className="tv-mixes">
        {MIXES.map((m) => {
          const wanted = goal.lufs - m.lufs;
          // Turning up stops 1 dB below full scale, so peaks do not clip.
          const gain = wanted < 0 ? wanted : goal.raises ? Math.max(0, Math.min(wanted, -1 - m.peak)) : 0;
          const shift = after === "played" ? gain : 0;
          const level = m.lufs + shift;
          return (
            <div key={m.name} className="tv-mix">
              <p><b>{m.name}</b><span>{level.toFixed(1)} LUFS</span></p>
              <div className="tv-meter" role="img" aria-label={`${m.name}: ${level.toFixed(1)} LUFS, target ${goal.lufs}`}>
                {SHAPE.map((s, i) => <i key={i} style={{ height: at(Math.min(m.peak + shift, level + s - MEAN)) }} />)}
                <span className="tv-average" style={{ bottom: at(level) }} />
                <span className="tv-goal" style={{ bottom: at(goal.lufs) }} />
              </div>
              <p className="tv-small">
                {gain === 0 ? "Left as it is." : Math.abs(gain) < 0.75 ? "Barely changed." : `${goal.name === "EU broadcast" ? "Adjust by" : "Turned"} ${gain > 0 ? "up" : "down"} ${Math.abs(gain).toFixed(1)} dB.`}
                {wanted - gain > 0.75 && (goal.raises ? " Peaks stop it going further, so it stays quieter." : " Stays quieter than the rest.")}
              </p>
            </div>
          );
        })}
      </div>
      <p className="tv-key"><span className="tv-key-goal">Target {goal.lufs} LUFS</span><span className="tv-key-avg">Average of the file</span></p>
      <p className="tv-small">{goal.basis} Example mixes, not measurements.</p>
      <p className="tv-links"><a href={goal.source.url} rel="noreferrer">{goal.source.label}</a></p>
    </Card>
  );
}
