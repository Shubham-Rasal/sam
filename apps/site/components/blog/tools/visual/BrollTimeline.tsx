"use client";

import Image from "next/image";
import { useState } from "react";
import { Card } from "./ui";

/** A cutaway held longer than this is flagged. A rule of thumb, not a platform limit. */
const LONG = 5;

const LINES = [
  { say: "Here is how I make a pour over at home.", seconds: 3, shot: "the coffee setup" },
  { say: "Start by wetting the grounds.", seconds: 2.5, shot: "water hitting the grounds" },
  { say: "Then wait thirty seconds and let it bloom.", seconds: 3.5, shot: "the bloom, close up" },
  { say: "Pour slowly, in small circles.", seconds: 2.5, shot: "the pour from above" },
  { say: "Watch it drip through into the glass.", seconds: 3, shot: "coffee dripping into glass" },
  { say: "That is it. Tell me how yours turns out.", seconds: 3, shot: "a finished cup" },
];
const TOTAL = LINES.reduce((sum, l) => sum + l.seconds, 0);

export function BrollTimeline({ covered = [2, 4] }: { covered?: number[] }) {
  const [on, setOn] = useState<number[]>(covered);
  const [last, setLast] = useState(covered[0] ?? 0);
  // Neighbouring covered sentences play as one unbroken cutaway.
  const runs: { from: number; length: number; lines: number[] }[] = [];
  let clock = 0;
  LINES.forEach((line, i) => {
    if (on.includes(i)) {
      const run = runs.at(-1);
      if (run && run.lines.at(-1) === i - 1) {
        run.length += line.seconds;
        run.lines.push(i);
      } else runs.push({ from: clock, length: line.seconds, lines: [i] });
    }
    clock += line.seconds;
  });
  const share = Math.round((runs.reduce((s, r) => s + r.length, 0) / TOTAL) * 100);
  const long = runs.filter((r) => r.length > LONG);
  const shown = on.includes(last);
  const pc = (s: number) => `${(s / TOTAL) * 100}%`;

  return (
    <Card title="Where the b-roll goes" hint="Choose a sentence to cover it with a cutaway. The voice keeps playing.">
      <div className="tv-split tv-split-list">
        <ol className="tv-lines">
          {LINES.map((l, i) => (
            <li key={l.say}>
              <button type="button" aria-pressed={on.includes(i)} onClick={() => { setLast(i); setOn(on.includes(i) ? on.filter((k) => k !== i) : [...on, i]); }}>
                <span>{l.say}</span>
                <small>{on.includes(i) ? `Cutaway: ${l.shot}` : "On camera"} · {l.seconds} s</small>
              </button>
            </li>
          ))}
        </ol>
        <div className="tv-phone tv-phone-small">
          <Image className="tv-fill" src={shown ? "/blog/tv-drip.webp" : "/blog/tv-stand.webp"} alt={shown ? "Cutaway of coffee brewing" : "The speaker on camera"} width={540} height={960} />
          <span className="tv-tag">{shown ? "Cutaway" : "On camera"}</span>
        </div>
      </div>
      <div className="tv-cover" role="img" aria-label={`Timeline: ${runs.length} cutaways covering ${share}%`}>
        {LINES.map((l, i) => <i key={i} style={{ flex: l.seconds }} />)}
        <div>{runs.map((r) => <b key={r.from} data-long={r.length > LONG} style={{ left: pc(r.from), width: pc(r.length) }}>{r.length} s</b>)}</div>
      </div>
      <dl className="tv-stats" aria-live="polite">
        <div><dt>Covered</dt><dd className="tv-ember">{share}%</dd></div>
        <div><dt>Cutaways</dt><dd>{runs.length}</dd></div>
        <div><dt>Longest</dt><dd>{Math.max(0, ...runs.map((r) => r.length))} s</dd></div>
      </dl>
      <p className="tv-status" data-bad={long.length > 0} role="status">
        {long.length ? `A ${long[0].length} s cutaway is long. Viewers lose the speaker after about ${LONG} s, so break it up.` : share === 0 ? "No cutaways yet: the speaker carries it all." : `Every cutaway is ${LONG} s or shorter.`}
      </p>
    </Card>
  );
}
