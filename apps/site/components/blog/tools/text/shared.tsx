"use client";

import { useEffect, useState, type ReactNode } from "react";
import "./text.css";

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="tt" role="group" aria-label={title}>
      <p className="tt-title">{title}</p>
      {children}
    </div>
  );
}

export function Field({ label, value, onChange, type = "number", placeholder }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "number" | "text";
  placeholder?: string;
}) {
  return (
    <label className="tt-field">
      <span>{label}</span>
      <input
        type={type === "number" ? "text" : type}
        inputMode={type === "number" ? "decimal" : undefined}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="tt-choice" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{name}</button>
      ))}
    </div>
  );
}

export function Copy({ text, label = "Copy", name }: { text: string; label?: string; name?: string }) {
  const [state, setState] = useState<"idle" | "Copied" | "Select to copy">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const id = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(id);
  }, [state]);
  return (
    <button
      type="button"
      className="tt-btn tt-copy"
      aria-label={name && state === "idle" ? name : undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("Copied");
        } catch {
          setState("Select to copy");
        }
      }}
    >
      <span aria-live="polite">{state === "idle" ? label : state}</span>
    </button>
  );
}

export function Stat({ label, value, big }: { label: string; value: string; big?: boolean }) {
  return (
    <div className={big ? "tt-stat tt-big" : "tt-stat"}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

/** A typed number: empty, negative and nonsense count as zero; huge values are capped. */
export function num(value: string, max = 1e9): number {
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
}

/** Fixed locale, so the server and the browser print the same text. */
export const fmt = (n: number, digits = 0) => n.toLocaleString("en-US", { maximumFractionDigits: digits });
export const money = (n: number) => (n < 0 ? "-$" : "$") + fmt(Math.abs(n), Math.abs(n) < 100 ? 2 : 0);

export function clock(seconds: number) {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${fmt(h)}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
