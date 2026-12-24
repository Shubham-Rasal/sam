"use client";

import { useState } from "react";
import { Card, Choice, clock, Copy, Field, fmt, num } from "./shared";

const SAMPLE = "Start with a small pour. Let the coffee bloom for thirty seconds, then pour the rest slowly in circles. That is the whole trick.";

/** One cue per line. A sentence end always closes a cue; time is shared by length. */
function cues(text: string, seconds: number, perLine: number) {
  const lines: string[] = [];
  let line: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    line.push(word);
    if (line.length >= perLine || /[.!?]["')\]]?$/.test(word)) {
      lines.push(line.join(" "));
      line = [];
    }
  }
  if (line.length) lines.push(line.join(" "));
  const total = lines.reduce((sum, l) => sum + l.length, 0);
  let used = 0;
  return lines.map((l) => {
    const start = Math.round((used / total) * seconds * 1000);
    used += l.length;
    return { start, end: Math.round((used / total) * seconds * 1000), text: l };
  });
}

function stamp(ms: number, mark: "," | ".") {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}${mark}${String(ms % 1000).padStart(3, "0")}`;
}

function save(name: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SrtMaker() {
  const [text, setText] = useState(SAMPLE);
  const [duration, setDuration] = useState("10");
  const [perLine, setPerLine] = useState("6");
  const [format, setFormat] = useState<"srt" | "vtt">("srt");
  const words = text.split(/\s+/).filter(Boolean).length;
  const guessed = !num(duration);
  const seconds = num(duration, 359999) || (words / 150) * 60;
  const list = words ? cues(text, seconds, Math.max(1, Math.round(num(perLine, 50)) || 6)) : [];
  const mark = format === "srt" ? "," : ".";
  // "-->" inside a cue would be read as a timing line.
  const body = list.map((c, i) => `${format === "srt" ? `${i + 1}\n` : ""}${stamp(c.start, mark)} --> ${stamp(c.end, mark)}\n${c.text.replaceAll("-->", "->")}\n`).join("\n");
  const file = body && (format === "vtt" ? `WEBVTT\n\n${body}` : body);
  const tooFast = list.length > 0 && words / seconds > 4;

  return (
    <Card title="SRT and VTT subtitle maker">
      <label className="tt-field">
        <span>Your text</span>
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="tt-row">
        <Field label="Video length, seconds" value={duration} onChange={setDuration} placeholder="Guess from text" />
        <Field label="Most words per line" value={perLine} onChange={setPerLine} />
      </div>
      <p className="tt-hint" aria-live="polite">
        {!words
          ? "Paste some text to make subtitles."
          : `${fmt(list.length)} cues over ${clock(seconds)}${guessed ? ", guessed at 150 words a minute" : ""}.${tooFast ? " That is too fast to read, so check the length." : ""}`}
      </p>
      <Choice label="Format" value={format} onChange={setFormat} options={[["srt", "SRT"], ["vtt", "VTT"]]} />
      <pre className="tt-code tt-scroll" tabIndex={0} aria-label="Subtitle file preview"><code>{file.slice(0, 6000)}{file.length > 6000 ? "\n…copy or download for the rest" : ""}</code></pre>
      <div className="tt-actions">
        <Copy text={file} label={`Copy ${format.toUpperCase()}`} />
        <button type="button" className="tt-btn tt-primary" disabled={!file} onClick={() => save(`subtitles.${format}`, file)}>Download .{format}</button>
      </div>
      <p className="tt-hint">Timing is shared out by line length. Play it against your video and nudge any line that drifts.</p>
    </Card>
  );
}
