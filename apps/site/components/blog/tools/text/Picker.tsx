"use client";

import { useId, useState } from "react";
import { Card } from "./shared";

export function Picker({ questions, results }: {
  questions: { q: string; options: { label: string; points: Record<string, number> }[] }[];
  results: Record<string, { title: string; body: string; href?: string }>;
}) {
  const name = useId();
  const [picked, setPicked] = useState<number[]>(() => questions.map(() => 0));
  const score = (key: string) => questions.reduce((sum, q, i) => sum + (q.options[picked[i] ?? 0]?.points[key] ?? 0), 0);
  // Ties keep the order the results were written in.
  const [best, second] = Object.keys(results).sort((a, b) => score(b) - score(a));

  return (
    <Card title="Help me choose">
      {questions.map((question, i) => (
        <fieldset key={i} className="tt-question">
          <legend>{question.q}</legend>
          {question.options.map((option, j) => (
            <label key={j}>
              <input type="radio" name={`${name}-${i}`} checked={picked[i] === j} onChange={() => setPicked(picked.map((p, k) => (k === i ? j : p)))} />
              {option.label}
            </label>
          ))}
        </fieldset>
      ))}
      <div className="tt-result tt-tall" aria-live="polite">
        {[["Best match", best], ["Runner-up", second]].map(([rank, key]) => key && (
          <div key={rank} className="tt-match">
            <p className="tt-label">{rank}</p>
            <p><b>{results[key].title}</b></p>
            <p>{results[key].body}</p>
            {results[key].href && <a href={results[key].href}>Read about {results[key].title}</a>}
          </div>
        ))}
      </div>
    </Card>
  );
}
