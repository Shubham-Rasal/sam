"use client";

import { useState } from "react";
import { Card, Choice, Field, fmt, num, Stat } from "./shared";

/** Rules of thumb for H.264 at 30 frames a second, in video kbps. */
const VERDICTS: [number, string][] = [
  [35000, "Enough for 4K."],
  [16000, "Enough for 1440p."],
  [8000, "Good for 1080p, even with a lot of movement."],
  [4000, "Fine for 1080p talking video. Fast motion may look soft."],
  [2000, "Export at 720p."],
  [1000, "Export at 480p."],
  [400, "Only good for 360p or lower."],
  [1, "Too low to look good. Shorten the video or raise the limit."],
];
const verdict = (kbps: number) => VERDICTS.find(([min]) => kbps >= min)?.[1] ?? "It does not fit. The audio alone fills the limit.";
/** 1 MB = 8,000 kilobits. 3% is held back for the file container. */
const SHARE = 0.97;

export function FileSizeCalculator({ limitMb = 25, minutes = 3, presets }: {
  limitMb?: number;
  minutes?: number;
  presets?: { label: string; mb: number }[];
}) {
  const [mode, setMode] = useState<"bitrate" | "size">("bitrate");
  const [length, setLength] = useState(String(minutes));
  const [limit, setLimit] = useState(String(limitMb));
  const [rate, setRate] = useState("5000");
  const [audio, setAudio] = useState("128");
  const seconds = num(length, 1e6) * 60;
  const video = seconds ? Math.floor((num(limit) * 8000 * SHARE) / seconds - Number(audio)) : 0;
  const size = ((num(rate) + Number(audio)) * seconds) / 8000 / SHARE;
  const ready = seconds > 0 && num(mode === "bitrate" ? limit : rate) > 0;

  return (
    <Card title="Video file size calculator">
      <Choice label="What to work out" value={mode} onChange={setMode} options={[["bitrate", "Size to bitrate"], ["size", "Bitrate to size"]]} />
      {mode === "bitrate" && presets?.length ? (
        <Choice label="Upload limit" value={limit} onChange={setLimit} options={presets.map((p) => [String(p.mb), `${p.label}, ${fmt(p.mb)} MB`] as const)} />
      ) : null}
      <div className="tt-row">
        <Field label="Length in minutes" value={length} onChange={setLength} />
        {mode === "bitrate" ? (
          <Field label="Target size in MB" value={limit} onChange={setLimit} />
        ) : (
          <Field label="Video bitrate in kbps" value={rate} onChange={setRate} />
        )}
        <label className="tt-field">
          <span>Audio</span>
          <select value={audio} onChange={(e) => setAudio(e.target.value)}>
            <option value="0">No audio</option>
            <option value="64">64 kbps</option>
            <option value="128">128 kbps</option>
            <option value="192">192 kbps</option>
            <option value="320">320 kbps</option>
          </select>
        </label>
      </div>
      <div className="tt-result tt-tall" aria-live="polite">
        {mode === "bitrate" ? (
          <>
            <Stat big label="Video bitrate to set" value={ready ? (video > 0 ? `${fmt(video)} kbps` : "Does not fit") : "Enter length and size"} />
            <p>{ready ? verdict(video) : "Both values need to be above zero."}</p>
          </>
        ) : (
          <>
            <Stat big label="Estimated file size" value={ready ? `${fmt(size, size < 10 ? 2 : 0)} MB` : "Enter length and bitrate"} />
            <p>{ready ? verdict(num(rate)) : "Both values need to be above zero."}</p>
          </>
        )}
        <p>Estimate for H.264 at 30 fps. 1 MB is 1,000,000 bytes, with 3% held back for the file container.</p>
      </div>
    </Card>
  );
}
