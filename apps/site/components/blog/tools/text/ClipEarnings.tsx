"use client";

import { useState } from "react";
import { Card, Field, fmt, money, num, Stat } from "./shared";

export function ClipEarnings({ rate = 1, views = 10000, clips = 60 }: { rate?: number; views?: number; clips?: number }) {
  const [v, setV] = useState({ rate: String(rate), views: String(views), clips: String(clips), approved: "70", costs: "20", minutes: "20" });
  const set = (key: keyof typeof v) => (value: string) => setV({ ...v, [key]: value });
  const approved = num(v.approved, 100) / 100;
  const count = num(v.clips, 1e6);
  const gross = (count * num(v.views) * approved * num(v.rate, 1e6)) / 1000;
  const net = gross - num(v.costs);
  const hours = (count * num(v.minutes, 1e5)) / 60;

  return (
    <Card title="Clip earnings estimate">
      <div className="tt-row">
        <Field label="Pay per 1,000 views, $" value={v.rate} onChange={set("rate")} />
        <Field label="Average views per clip" value={v.views} onChange={set("views")} />
        <Field label="Clips per month" value={v.clips} onChange={set("clips")} />
        <Field label="Share approved, %" value={v.approved} onChange={set("approved")} />
        <Field label="Costs per month, $" value={v.costs} onChange={set("costs")} />
        <Field label="Minutes of work per clip" value={v.minutes} onChange={set("minutes")} />
      </div>
      <div className="tt-result" aria-live="polite">
        <div className="tt-stats">
          <Stat big label="Estimated per month" value={money(net)} />
          <Stat big label="Estimated per hour" value={hours ? money(net / hours) : "Add clips"} />
        </div>
        <p>Before costs: {money(gross)} from {fmt(count * approved)} approved clips. Work: {fmt(hours, 1)} hours.</p>
        <p>This is an estimate, not a promise. Views vary a lot between clips, and campaigns can cap, reject or end payouts. Taxes are not included.</p>
      </div>
    </Card>
  );
}
