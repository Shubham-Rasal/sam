"use client";

import { useState } from "react";
import { Card, Choice, Copy, Field, num } from "./shared";

export const OPS = [
  ["trim", "Trim"], ["vertical", "Crop to vertical"], ["compress", "Compress"], ["subtitles", "Burn subtitles"], ["extract", "Extract audio"],
  ["mute", "Remove audio"], ["join", "Join"], ["speed", "Speed up"], ["gif", "GIF"], ["loudness", "Normalize loudness"],
] as const;
export type Op = (typeof OPS)[number][0];

export const DEFAULTS = {
  input: "input.mp4", second: "second.mp4", output: "", start: "0:02", end: "0:08", exact: "exact", position: "0.5", crf: "23", height: "keep",
  subs: "subtitles.srt", font: "14", audio: "mp3", join: "same", factor: "1.5", sound: "yes", fps: "12", width: "480", lufs: "-14",
};
export type Values = typeof DEFAULTS;

/** POSIX shell quoting. A leading dash would be read as an option. */
function file(name: string) {
  const path = name.startsWith("-") ? `./${name}` : name;
  return /^[\w./-]+$/.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`;
}

/** Seconds from "8", "0:08" or "1:02:03". Anything else is null. */
function seconds(time: string) {
  if (!/^(\d+:){0,2}\d+(\.\d+)?$/.test(time.trim())) return null;
  return time.trim().split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
}

const outputFor = (op: Op, v: Values) => v.output.trim() || (op === "gif" ? "output.gif" : op === "extract" ? `audio.${v.audio}` : "output.mp4");
const H264 = "-c:v libx264 -crf 18 -pix_fmt yuv420p";

/** The exact command, or the reason there is none yet. */
export function buildCommand(op: Op, v: Values): { command: string; error?: string } {
  const fail = (error: string) => ({ command: "", error });
  const input = v.input.trim();
  const output = outputFor(op, v);
  if (!input) return fail("Type the name of your input file.");
  if (input === output || (op === "join" && v.second.trim() === output)) return fail("Give the output a different name from the input.");
  const i = `-i ${file(input)}`;
  const o = file(output);
  const run = (middle: string) => ({ command: `ffmpeg ${middle} ${o}` });
  const from = seconds(v.start);
  const to = seconds(v.end);

  switch (op) {
    case "trim": {
      if (from === null || to === null || to <= from) return fail("Use times such as 8, 0:08 or 1:02:03, with the end after the start.");
      return run(`-ss ${from} -to ${to} ${i} ${v.exact === "exact" ? `${H264} -c:a aac` : "-c copy"}`);
    }
    case "vertical":
      return run(`${i} -vf "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)':(iw-ow)*${v.position}:(ih-oh)/2,scale=1080:1920,setsar=1" ${H264} -c:a aac`);
    case "compress": {
      const crf = Math.min(51, Math.round(num(v.crf, 51)));
      if (!crf) return fail("CRF runs from 1 to 51. Try 23.");
      const scale = v.height === "keep" ? "scale=trunc(iw/2)*2:trunc(ih/2)*2" : `scale=-2:'min(${v.height},trunc(ih/2)*2)'`;
      return run(`${i} -vf "${scale}" -c:v libx264 -crf ${crf} -preset slow -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart`);
    }
    case "subtitles": {
      const subs = v.subs.trim();
      // Filter arguments are parsed twice, so only plain names are safe here.
      if (!/^[\w ./-]+\.(srt|vtt|ass)$/i.test(subs)) return fail("Use a plain subtitle file name such as captions.srt: letters, numbers, spaces, dots and dashes.");
      const size = Math.round(num(v.font, 200));
      return run(`${i} -vf "subtitles=filename='${subs}'${size ? `:force_style='FontSize=${size}'` : ""}" ${H264} -c:a copy`);
    }
    case "extract": {
      const codec = v.audio === "mp3" ? "-c:a libmp3lame -q:a 2" : v.audio === "wav" ? "-c:a pcm_s16le" : "-c:a aac -b:a 192k";
      return run(`${i} -vn ${codec}`);
    }
    case "mute":
      return run(`${i} -c:v copy -an`);
    case "join": {
      const second = v.second.trim();
      if (!second) return fail("Type the name of the second file.");
      if (v.join === "same") {
        if (/['\\]/.test(input + second)) return fail("Rename files that have a quote or backslash in the name.");
        return { command: `printf "file '%s'\\n" ${file(input)} ${file(second)} > list.txt && ffmpeg -f concat -safe 0 -i list.txt -c copy ${o}` };
      }
      const fit = "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30";
      const sound = v.sound === "yes";
      const pads = `[v0]${sound ? "[0:a:0]" : ""}[v1]${sound ? "[1:a:0]" : ""}`;
      return run(`${i} -i ${file(second)} -filter_complex "[0:v:0]${fit}[v0];[1:v:0]${fit}[v1];${pads}concat=n=2:v=1:a=${sound ? 1 : 0}[v]${sound ? "[a]" : ""}" -map "[v]"${sound ? ' -map "[a]"' : ""} ${H264}${sound ? " -c:a aac" : ""}`);
    }
    case "speed": {
      const factor = num(v.factor, 1000);
      if (factor < 0.25 || factor > 4) return fail("Pick a speed from 0.25 to 4.");
      // One atempo step goes no lower than 0.5.
      const tempo = factor < 0.5 ? `atempo=0.5,atempo=${+(factor * 2).toFixed(4)}` : `atempo=${factor}`;
      if (v.sound !== "yes") return run(`${i} -vf "setpts=PTS/${factor}" -an ${H264}`);
      return run(`${i} -filter_complex "[0:v]setpts=PTS/${factor}[v];[0:a]${tempo}[a]" -map "[v]" -map "[a]" ${H264} -c:a aac`);
    }
    case "gif": {
      if (from === null || to === null || to <= from) return fail("Use times such as 8 or 0:08, with the end after the start.");
      const fps = Math.round(num(v.fps, 50));
      const width = Math.round(num(v.width, 4000));
      if (!fps || width < 16) return fail("Frames per second must be 1 or more, and width 16 or more.");
      return run(`-ss ${from} -to ${to} ${i} -vf "fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" -loop 0`);
    }
    case "loudness": {
      const lufs = Number(v.lufs);
      if (!(lufs >= -70 && lufs <= -5)) return fail("Loudness runs from -70 to -5 LUFS. Try -14.");
      return run(`${i} -af loudnorm=I=${lufs}:TP=-1.5:LRA=11 -ar 48000 -c:v copy -c:a aac -b:a 192k`);
    }
  }
}

const NOTES: Record<Op, string> = {
  trim: "Exact cuts re-encode the video. The fast option copies it, so cuts snap to the nearest keyframe.",
  vertical: "Crops to 9:16 and exports at 1080 by 1920.",
  compress: "A higher CRF gives a smaller file and lower quality. 18 to 28 is the usual range.",
  subtitles: "Needs an ffmpeg built with libass. If you see No such filter: subtitles, yours lacks it. With Homebrew, install ffmpeg-full and run it from $(brew --prefix ffmpeg-full)/bin/ffmpeg.",
  extract: "Saves only the sound. FFmpeg stops with an error if the file has none.",
  mute: "Copies the picture as it is, with no quality loss.",
  join: "Copying works only when both files share codec, size and frame rate. Re-encoding fits both into 1920 by 1080. If the files have no sound, choose No when re-encoding.",
  speed: "Speeds the picture and sound together. A number below 1 slows them down. If your file has no sound, choose No.",
  gif: "Keep GIFs short and narrow, or the file gets large.",
  loudness: "One pass toward the target. -14 LUFS is a common level for online video.",
};

export function FfmpegBuilder({ op = "trim" }: { op?: Op }) {
  const [tab, setTab] = useState<Op>(op);
  const [v, setV] = useState<Values>(DEFAULTS);
  const set = (key: keyof Values) => (value: string) => setV({ ...v, [key]: value });
  const { command, error } = buildCommand(tab, v);
  const text = (key: keyof Values, label: string) => <Field type="text" label={label} value={v[key]} onChange={set(key)} />;
  const select = (key: keyof Values, label: string, options: [string, string][]) => (
    <label className="tt-field">
      <span>{label}</span>
      <select value={v[key]} onChange={(e) => set(key)(e.target.value)}>
        {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
    </label>
  );
  const sound = select("sound", "Do the files have sound?", [["yes", "Yes"], ["no", "No"]]);

  return (
    <Card title="FFmpeg command builder">
      <Choice label="Task" value={tab} onChange={(next) => { setTab(next); setV({ ...v, output: "" }); }} options={OPS} />
      <div className="tt-row tt-fields">
        {text("input", "Input file")}
        {tab === "join" && text("second", "Second file")}
        {(tab === "trim" || tab === "gif") && (
          <>
            {text("start", "Start time")}
            {text("end", "End time")}
          </>
        )}
        {tab === "trim" && select("exact", "Cut type", [["exact", "Exact"], ["fast", "Fast copy"]])}
        {tab === "vertical" && select("position", "Keep which part", [["0", "Left"], ["0.5", "Centre"], ["1", "Right"]])}
        {tab === "compress" && (
          <>
            <Field label="Quality (CRF)" value={v.crf} onChange={set("crf")} />
            {select("height", "Largest height", [["keep", "Keep size"], ["1080", "1080"], ["720", "720"], ["480", "480"]])}
          </>
        )}
        {tab === "subtitles" && (
          <>
            {text("subs", "Subtitle file")}
            <Field label="Font size" value={v.font} onChange={set("font")} />
          </>
        )}
        {tab === "extract" && select("audio", "Audio format", [["mp3", "MP3"], ["m4a", "M4A"], ["wav", "WAV"]])}
        {tab === "join" && select("join", "Method", [["same", "Copy, matching files"], ["encode", "Re-encode, any files"]])}
        {tab === "join" && v.join === "encode" && sound}
        {tab === "speed" && (
          <>
            <Field label="Speed" value={v.factor} onChange={set("factor")} />
            {sound}
          </>
        )}
        {tab === "gif" && (
          <>
            <Field label="Frames per second" value={v.fps} onChange={set("fps")} />
            <Field label="Width in pixels" value={v.width} onChange={set("width")} />
          </>
        )}
        {tab === "loudness" && text("lufs", "Target LUFS")}
        <Field type="text" label="Output file" value={v.output} placeholder={outputFor(tab, v)} onChange={set("output")} />
      </div>
      <div className="tt-command" aria-live="polite">
        <pre className="tt-code" tabIndex={0}><code>{command || error}</code></pre>
      </div>
      <div className="tt-actions">
        {command && <Copy text={command} label="Copy command" />}
      </div>
      <p className="tt-hint">{NOTES[tab]}</p>
    </Card>
  );
}
