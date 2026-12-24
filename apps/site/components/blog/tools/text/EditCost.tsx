"use client";

import { useState } from "react";
import { Card, Choice, Field, fmt, money, num, Stat } from "./shared";

type Level = "simple" | "standard" | "heavy";
/** Assumed editing hours for each finished minute. */
const PER_MINUTE: Record<Level, string> = { simple: "0.5", standard: "1", heavy: "2.5" };
const WHAT: Record<Level, string> = {
  simple: "Simple: cuts, captions and a level check.",
  standard: "Standard: cuts, captions, b-roll, music and sound.",
  heavy: "Heavy: motion graphics, custom animation, colour and sound design.",
};

export function EditCost() {
  const [raw, setRaw] = useState("60");
  const [done, setDone] = useState("8");
  const [rate, setRate] = useState("40");
  const [level, setLevel] = useState<Level>("standard");
  const [perMinute, setPerMinute] = useState(PER_MINUTE);
  const [watch, setWatch] = useState("1.5");
  const [spread, setSpread] = useState("25");
  const hours = (num(raw, 1e6) * num(watch, 100)) / 60 + num(done, 1e6) * num(perMinute[level], 1000);
  const swing = num(spread, 90) / 100;
  const low = hours * (1 - swing);
  const high = hours * (1 + swing);

  return (
    <Card title="Video editing cost">
      <Choice label="Complexity" value={level} onChange={setLevel} options={[["simple", "Simple"], ["standard", "Standard"], ["heavy", "Heavy"]]} />
      <p className="tt-hint">{WHAT[level]}</p>
      <div className="tt-row">
        <Field label="Raw footage, minutes" value={raw} onChange={setRaw} />
        <Field label="Finished video, minutes" value={done} onChange={setDone} />
        <Field label="Editor rate per hour, $" value={rate} onChange={setRate} />
      </div>
      <div className="tt-result" aria-live="polite">
        <div className="tt-stats">
          <Stat big label="Cost" value={`${money(low * num(rate, 1e6))} to ${money(high * num(rate, 1e6))}`} />
          <Stat big label="Editing time" value={`${fmt(low, 1)} to ${fmt(high, 1)} h`} />
        </div>
      </div>
      <p className="tt-hint">Assumptions. These are starting guesses, so change them to match your editor.</p>
      <div className="tt-row">
        <Field label="Edit hours per finished minute" value={perMinute[level]} onChange={(v) => setPerMinute({ ...perMinute, [level]: v })} />
        <Field label="Minutes to review 1 raw minute" value={watch} onChange={setWatch} />
        <Field label="Range, plus or minus %" value={spread} onChange={setSpread} />
      </div>
    </Card>
  );
}
