"use client";

import { useState } from "react";
import { Card, clock, Field, fmt, num, Stat } from "./shared";

const TARGETS = [["15 s", 0.25], ["30 s", 0.5], ["60 s", 1], ["5 min", 5], ["10 min", 10]] as const;

export function ScriptTimer({ wpm = 150 }: { wpm?: number }) {
  const [text, setText] = useState("");
  const [count, setCount] = useState("150");
  const [pace, setPace] = useState(String(wpm));
  const words = text.trim() ? text.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : Math.round(num(count));
  const normal = num(pace, 1000) || 150;
  const speeds = [["Slow", Math.round(normal * 0.85)], ["Normal", Math.round(normal)], ["Fast", Math.round(normal * 1.15)]] as const;

  return (
    <Card title="Script timer">
      <label className="tt-field">
        <span>Paste your script</span>
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste text here, or type a word count below" />
      </label>
      <div className="tt-row">
        <Field label={text.trim() ? "Words (from your script)" : "Or a word count"} value={text.trim() ? String(words) : count} onChange={(v) => { setText(""); setCount(v); }} />
        <Field label="Normal words per minute" value={pace} onChange={setPace} />
      </div>
      <div className="tt-result" aria-live="polite">
        <p>{fmt(words)} {words === 1 ? "word" : "words"} takes</p>
        <div className="tt-stats">
          {speeds.map(([name, speed]) => <Stat key={name} label={`${name}, ${fmt(speed)} wpm`} value={clock((words / (speed || 1)) * 60)} />)}
        </div>
      </div>
      <table className="tt-mini">
        <caption>Words you need for a given length</caption>
        <thead>
          <tr><th scope="col">Length</th>{speeds.map(([name]) => <th key={name} scope="col">{name}</th>)}</tr>
        </thead>
        <tbody>
          {TARGETS.map(([label, mins]) => (
            <tr key={label}><th scope="row">{label}</th>{speeds.map(([name, speed]) => <td key={name}>{fmt(Math.round(speed * mins))}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
