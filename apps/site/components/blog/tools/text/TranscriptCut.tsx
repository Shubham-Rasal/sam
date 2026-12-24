"use client";

import { useState } from "react";
import { Card, fmt, Stat } from "./shared";

/** [word, seconds]. An empty word is a pause. */
const WORDS: [string, number][] = [
  ["So,", 0.4], ["um,", 0.7], ["today", 0.4], ["we", 0.2], ["are", 0.2], ["making", 0.4], ["coffee.", 0.6], ["", 1.4],
  ["Uh,", 0.6], ["first", 0.4], ["you", 0.2], ["know,", 0.3], ["grind", 0.5], ["the", 0.2], ["beans.", 0.5], ["", 1.1],
  ["Then", 0.3], ["pour", 0.4], ["a", 0.1], ["little", 0.3], ["water", 0.4], ["and", 0.3], ["wait.", 0.6],
];
const TOTAL = WORDS.reduce((sum, [, s]) => sum + s, 0);
const FILLER = [1, 7, 8, 10, 11, 15];

export function TranscriptCut() {
  const [cut, setCut] = useState<number[]>([]);
  const kept = WORDS.reduce((sum, [, s], i) => (cut.includes(i) ? sum : sum + s), 0);

  return (
    <Card title="Edit video by editing text">
      <div className="tt-track" aria-hidden>
        {WORDS.map(([word, s], i) => (
          <i key={i} data-cut={cut.includes(i)} data-pause={!word} style={{ width: cut.includes(i) ? 0 : `${(s / TOTAL) * 100}%` }} />
        ))}
      </div>
      <div className="tt-result" aria-live="polite">
        <div className="tt-stats">
          <Stat big label="Clip length" value={`${fmt(kept, 1)} s`} />
          <Stat big label="Removed" value={`${fmt(Math.max(0, TOTAL - kept), 1)} s`} />
        </div>
      </div>
      <p className="tt-hint">Select a word or pause to cut it from the video. Select it again to bring it back.</p>
      <div className="tt-words" role="group" aria-label="Transcript. Pressed items are cut.">
        {WORDS.map(([word, s], i) => (
          <button key={i} type="button" aria-pressed={cut.includes(i)} data-pause={!word} onClick={() => setCut(cut.includes(i) ? cut.filter((x) => x !== i) : [...cut, i])}>
            {word || `pause ${s} s`}
          </button>
        ))}
      </div>
      <div className="tt-actions">
        <button type="button" className="tt-btn tt-primary" onClick={() => setCut([...new Set([...cut, ...FILLER])])}>Cut ums and pauses</button>
        <button type="button" className="tt-btn" onClick={() => setCut([])}>Reset</button>
      </div>
    </Card>
  );
}
