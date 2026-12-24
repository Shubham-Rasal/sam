"use client";

import { useState } from "react";
import { Card, Choice, Field, num, Stat } from "./shared";

const PRESETS = ["9:16", "16:9", "1:1", "4:5", "4:3", "21:9"];
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export function AspectCalculator({ ratio = "9:16" }: { ratio?: string }) {
  const [a = "9", b = "16"] = ratio.split(":");
  const [preset, setPreset] = useState(PRESETS.includes(ratio) ? ratio : "custom");
  const [custom, setCustom] = useState([a, b]);
  const [side, setSide] = useState<"width" | "height">("width");
  const [size, setSize] = useState(num(a) > num(b) ? "1920" : "1080");
  const [w, h] = (preset === "custom" ? custom : preset.split(":")).map((v) => num(v, 10000));
  const typed = num(size, 100000);
  const ok = w > 0 && h > 0 && typed > 0;
  const width = !ok ? 0 : side === "width" ? even(typed) : even((typed * w) / h);
  const height = !ok ? 0 : side === "height" ? even(typed) : even((typed * h) / w);
  const shape = w && h ? w / h : 1;

  return (
    <Card title="Aspect ratio calculator">
      <Choice label="Ratio" value={preset} onChange={setPreset} options={[...PRESETS, "custom"].map((p) => [p, p === "custom" ? "Custom" : p] as const)} />
      {preset === "custom" && (
        <div className="tt-row">
          <Field label="Ratio width" value={custom[0]} onChange={(v) => setCustom([v, custom[1]])} />
          <Field label="Ratio height" value={custom[1]} onChange={(v) => setCustom([custom[0], v])} />
        </div>
      )}
      <Choice label="The side you know" value={side} onChange={setSide} options={[["width", "I know the width"], ["height", "I know the height"]]} />
      <div className="tt-aspect">
        <div>
          <Field label={side === "width" ? "Width in pixels" : "Height in pixels"} value={size} onChange={setSize} />
          <div className="tt-result" aria-live="polite">
            <Stat big label="Export size" value={ok ? `${width} × ${height}` : "Enter a size"} />
            <p>Both sides are rounded to even numbers, which most video encoders need.</p>
          </div>
        </div>
        <div className="tt-frame" aria-hidden>
          <i style={{ aspectRatio: String(shape), ...(shape >= 1 ? { width: "100%" } : { height: "100%" }) }} />
        </div>
      </div>
    </Card>
  );
}
