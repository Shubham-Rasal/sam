"use client";

import { useSyncExternalStore } from "react";
import { Card, Copy } from "./shared";

// localStorage can be blocked or full, so ticks are also kept in memory.
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

function read(key: string) {
  const held = memory.get(key);
  if (held !== undefined) return held;
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

function write(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {}
  listeners.forEach((change) => change());
}

function subscribe(change: () => void) {
  listeners.add(change);
  return () => { listeners.delete(change); };
}

function parse(saved: string): string[] {
  try {
    const value: unknown = JSON.parse(saved);
    return Array.isArray(value) ? value.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function Checklist({ title, items }: { title: string; items: string[] }) {
  const key = `tt-checklist:${title}`;
  const done = parse(useSyncExternalStore(subscribe, () => read(key), () => "[]"));
  const count = items.filter((item) => done.includes(item)).length;

  return (
    <Card title={title}>
      <p className="tt-hint" aria-live="polite">{count} of {items.length} done</p>
      <div className="tt-progress" aria-hidden><i style={{ width: `${items.length ? (count / items.length) * 100 : 0}%` }} /></div>
      <ul className="tt-checks">
        {items.map((item, i) => (
          <li key={i}>
            <label>
              <input type="checkbox" checked={done.includes(item)} onChange={(e) => write(key, JSON.stringify(e.target.checked ? [...done, item] : done.filter((x) => x !== item)))} />
              <span>{item}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="tt-actions">
        <Copy text={[title, ...items.map((item) => `[${done.includes(item) ? "x" : " "}] ${item}`)].join("\n")} label="Copy as text" />
        <button type="button" className="tt-btn" onClick={() => write(key, "[]")}>Clear ticks</button>
      </div>
    </Card>
  );
}
