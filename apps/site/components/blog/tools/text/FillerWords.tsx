"use client";

import { useState } from "react";
import { Card, Copy, fmt, Stat } from "./shared";

const CLASSES = [
  ["um", "um, uh, er", /\b(?:u+m+|u+h+|e+r+m*|a+h+|h+m+)\b/],
  ["know", "you know", /(?<!\b(?:do|did|if|as|don't) )\byou know\b(?! (?:what|how|that|the)\b)/],
  ["mean", "I mean", /\bI mean\b/],
  ["like", "like", /(?<!\b(?:I|you|we|they|would|I'd|look|looks|feel|feels|something) )\blike\b/],
  ["sort", "sort of, kind of", /(?<!\b(?:a|the|this|that|what|any) )\b(?:sort|kind) of\b/],
  ["basically", "basically, literally, actually", /\b(?:basically|literally|actually)\b/],
] as const;

const SAMPLE = "So, um, today I want to show you how I edit a short video. You know, the first pass is basically just cutting. I mean, you like, watch it once and, uh, remove anything that sort of drags. Then, um, you add captions. That is literally it.";

const countWords = (s: string) => s.match(/[\p{L}\p{N}'’]+/gu)?.length ?? 0;

export function FillerWords() {
  const [text, setText] = useState(SAMPLE);
  const [on, setOn] = useState<string[]>(CLASSES.map(([id]) => id));
  const active = CLASSES.filter(([id]) => on.includes(id));
  // Splitting on one capture group puts the fillers at the odd positions.
  const parts = active.length ? text.split(new RegExp(`(${active.map(([, , r]) => r.source).join("|")})`, "gi")) : [text];
  const hits = parts.filter((_, i) => i % 2);
  const total = countWords(text);
  const cut = countWords(hits.join(" "));
  const clean = parts
    .filter((_, i) => !(i % 2))
    .join("\u0000")
    .replace(/, \u0000,/g, "")
    .replace(/\u0000,/g, "\u0000")
    .replace(/\u0000/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ ([,.!?])/g, "$1")
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase())
    .trim();

  return (
    <Card title="Filler word finder">
      <label className="tt-field">
        <span>Transcript</span>
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="tt-choice" role="group" aria-label="Words to remove">
        {CLASSES.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={on.includes(id)} onClick={() => setOn(on.includes(id) ? on.filter((x) => x !== id) : [...on, id])}>{label}</button>
        ))}
      </div>
      <div className="tt-result" aria-live="polite">
        <div className="tt-stats">
          <Stat big label="Fillers found" value={fmt(hits.length)} />
          <Stat big label="Words saved" value={`${fmt(total ? (cut / total) * 100 : 0, 1)}%`} />
        </div>
      </div>
      <p className="tt-marked tt-scroll" tabIndex={0} aria-label="Transcript with fillers struck out">
        {parts.map((part, i) => (i % 2 ? <del key={i}>{part}</del> : part))}
      </p>
      <div className="tt-actions">
        <Copy text={clean} label="Copy clean text" />
      </div>
      <p className="tt-hint">Words such as like or actually are sometimes needed. Read the result before you cut.</p>
    </Card>
  );
}
