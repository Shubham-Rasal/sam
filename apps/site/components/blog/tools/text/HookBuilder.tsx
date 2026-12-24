"use client";

import { useState } from "react";
import { Card, Copy, Field } from "./shared";

function hooks(t: string, a: string): [string, string[]][] {
  const T = t.charAt(0).toUpperCase() + t.slice(1);
  return [
    ["Question", [`What do most ${a} get wrong about ${t}?`, `Stuck on ${t}? Which step is slowing you down?`]],
    ["Mistake", [`The ${t} mistake to check for first.`, `Before you spend another hour on ${t}, check this one thing.`]],
    ["Number", [`3 things about ${t} that ${a} can use today.`, `${T} for ${a}, in 3 steps.`]],
    ["Result first", [`Here is the finished result. Now here is the ${t} behind it.`, `Watch the end first, then see the ${t} steps that got there.`]],
    ["Contrast", [`${T}: what ${a} expect, and what happens.`, `Two ways to approach ${t}. Watch both, then pick.`]],
    ["How to", [`How to start with ${t}, explained for ${a}.`, `New to ${t}? Start here.`]],
  ];
}

export function HookBuilder({ topic = "video editing" }: { topic?: string }) {
  const [subject, setSubject] = useState(topic);
  const [audience, setAudience] = useState("beginners");

  return (
    <Card title="Hook line builder">
      <div className="tt-row">
        <Field type="text" label="Your topic" value={subject} onChange={setSubject} />
        <Field type="text" label="Your audience" value={audience} onChange={setAudience} />
      </div>
      <div className="tt-hooks">
        {hooks(subject.trim() || "your topic", audience.trim() || "beginners").map(([kind, lines]) => (
          <div key={kind}>
            <p className="tt-label">{kind}</p>
            <ul>
              {lines.map((line, i) => (
                <li key={i}>
                  <span>{line}</span>
                  <Copy text={line} name={`Copy: ${line}`} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="tt-hint">Only use a hook your video delivers on. If you name a number or a result, show it.</p>
    </Card>
  );
}
