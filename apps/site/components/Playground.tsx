"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CAPTIONS } from "@/lib/captions";
import { AgentLogo } from "./AgentLogos";
import { SamLogo } from "./SamLogo";

/** Tool names are the real ones: Sam's MCP for agents, the editor's own tools for the Mac app. */
const ASKS = [
  { id: "cut", say: "Cut the dead air", done: "16 seconds is now 8.", agent: ["probe_media", "cut_video"], mac: ["find_silent_sections", "remove_silence"] },
  { id: "captions", say: "Caption every word", done: "Captions added, timed to each word.", macDone: "Captions added, timed to the speech.", agent: ["transcribe", "render_composition"], mac: ["transcribe_clip", "add_caption"] },
  { id: "broll", say: "Show the coffee dripping", done: "Found a close-up and cut to it.", macDone: "Added a matching clip from your files.", agent: ["list_footage", "render_composition"], mac: ["search_local_assets", "add_clip"] },
  { id: "source", say: "Quote the brewing guide", done: "The page is on screen, with the line marked.", agent: ["capture_page", "render_composition"], mac: null },
  { id: "sound", say: "Even out the sound", done: "Levels are even from start to end.", macDone: "Volume adjusted on each clip.", agent: ["measure_loudness", "cut_video"], mac: ["get_audio_clips", "set_volume"] },
] as const;

type Id = (typeof ASKS)[number]["id"];
type Place = "agent" | "mac";

const WAVE = Array.from({ length: 48 }, (_, i) => Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45)));
const BROLL: [number, number] = [3, 5.15];
const LENGTH = { raw: 15.7, cut: 8.4 };
const REDUCED = "(prefers-reduced-motion: reduce)";
/** A moment where each change can be seen, for when the clip is paused. */
const SHOWS: Partial<Record<Id, number>> = { captions: 0.8, broll: 3.6, source: 6 };

export function Playground() {
  const [place, setPlace] = useState<Place>("agent");
  const [asked, setAsked] = useState<Id[]>([]);
  const [finished, setFinished] = useState<Id[]>([]);
  const [time, setTime] = useState(0);
  const [choice, setPaused] = useState<boolean | null>(null);
  // Starts paused for people who ask for less motion, until they press play.
  const paused = useSyncExternalStore(
    (change) => {
      const query = matchMedia(REDUCED);
      query.addEventListener("change", change);
      return () => query.removeEventListener("change", change);
    },
    () => choice ?? matchMedia(REDUCED).matches,
    () => false,
  );
  const chips = useRef<HTMLDivElement>(null);
  const byKeyboard = useRef(false);
  const base = useRef<HTMLVideoElement>(null);
  const drip = useRef<HTMLVideoElement>(null);
  const log = useRef<HTMLOListElement>(null);

  const working = asked.length > finished.length;
  const here = (id: Id) => place === "agent" || ASKS.find((a) => a.id === id)!.mac !== null;
  const has = (id: Id) => finished.includes(id) && here(id);
  const length = has("cut") ? LENGTH.cut : LENGTH.raw;
  const onDrip = has("broll") && time >= BROLL[0] && time < BROLL[1];
  const line = has("captions") ? CAPTIONS.find(([a, b]) => time >= a && time < b) : undefined;
  const word = line ? Math.floor(((time - line[0]) / (line[1] - line[0])) * line[2].length) : -1;

  useEffect(() => {
    if (!working) return;
    const id = setTimeout(() => setFinished(asked), 1500);
    return () => clearTimeout(id);
  }, [asked, working]);

  // A used chip leaves the list, so hand keyboard focus on to the next one.
  useEffect(() => {
    if (!byKeyboard.current) return;
    if (working) chips.current?.focus();
    else {
      chips.current?.querySelector("button")?.focus();
      byKeyboard.current = false;
    }
  }, [asked, working]);

  useEffect(() => {
    const behavior = matchMedia(REDUCED).matches ? "auto" : "smooth";
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior });
  }, [asked, finished]);

  useEffect(() => {
    const v = base.current;
    if (!v) return;
    const seen = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !paused) v.play().catch(() => {});
      else v.pause();
    });
    seen.observe(v);
    const id = setInterval(() => setTime(v.currentTime), 80);
    return () => {
      seen.disconnect();
      clearInterval(id);
    };
  }, [finished, paused]);

  useEffect(() => {
    const v = base.current;
    const last = finished.at(-1);
    const at = last ? SHOWS[last] : undefined;
    if (paused && v && at !== undefined) v.currentTime = at;
  }, [finished, paused]);

  useEffect(() => {
    const v = drip.current;
    if (!v) return;
    if (!onDrip) return v.pause();
    v.currentTime = 0.4;
    if (paused) v.pause();
    else v.play().catch(() => {});
  }, [onDrip, paused]);

  return (
    <div className="play">
      <div className="switch" role="group" aria-label="Where you use Sam">
        <button type="button" aria-pressed={place === "agent"} onClick={() => setPlace("agent")}>In your agent</button>
        <button type="button" aria-pressed={place === "mac"} onClick={() => setPlace("mac")}>In the Mac app</button>
      </div>

      <div className="stage" data-place={place}>
        <div className="talk">
          <p className="talk-top">
            {place === "agent" ? (
              <>
                <AgentLogo id="claude-code" size={20} /> Claude Code, with Sam
              </>
            ) : (
              <>
                <SamLogo className="chat-mark" /> Sam for Mac
              </>
            )}
          </p>
          <ol ref={log} className="log" aria-live="polite">
            <li className="sam">Here’s your clip. What should I change?</li>
            {asked.filter(here).map((id) => {
              const ask = ASKS.find((a) => a.id === id)!;
              return (
                <li key={id} className="turn">
                  <p className="me">{ask.say}</p>
                  <p className="tools">
                    {ask[place]?.map((t) => <code key={t} data-done={has(id)}>{t}</code>)}
                  </p>
                  {has(id) && <p className="sam">{place === "mac" && "macDone" in ask ? ask.macDone : ask.done}</p>}
                </li>
              );
            })}
          </ol>
          <div ref={chips} className="chips" tabIndex={-1} aria-label="Requests" role="group">
            {ASKS.filter((a) => !asked.includes(a.id) && here(a.id)).map((a) => (
              <button key={a.id} type="button" disabled={working} onClick={(e) => { byKeyboard.current = e.detail === 0; setAsked([...asked, a.id]); }}>{a.say}</button>
            ))}
            {asked.length > 0 && !working && (
              <button type="button" className="again" onClick={(e) => { byKeyboard.current = e.detail === 0; setAsked([]); setFinished([]); }}>Start over</button>
            )}
          </div>
        </div>

        <div className="screen-side">
          <div className="reel" data-working={working}>
            <video
              key={has("cut") ? "trim" : "take"}
              ref={base}
              src={has("cut") ? "/media/trim.mp4" : "/media/take.mp4"}
              poster="/media/take.webp"
              aria-label="Example clip of a barista making coffee"
              muted
              loop
              playsInline
              preload="metadata"
            />
            <video ref={drip} className="drip" data-on={onDrip} src="/media/drip.mp4" muted loop playsInline preload="metadata" aria-hidden />
            {has("source") && time > 5.2 && (
              <p className="source">Start with a small pour. <mark>Let the coffee bloom for 30 seconds.</mark></p>
            )}
            {line && !(has("source") && time > 5.2) && (
              <p className="caption" aria-hidden>
                {line[2].map((w, i) => <span key={w} data-now={i === word}>{w}</span>)}
              </p>
            )}
            <span className="clock">0:{String(Math.round(length)).padStart(2, "0")}</span>
            <button type="button" className="reel-toggle" aria-label={paused ? "Play video" : "Pause video"} onClick={() => setPaused(!paused)}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
                <path d={paused ? "M3 1l10 6-10 6z" : "M2 1h3.5v12H2zM8.500 1H12v12H8.500z"} />
              </svg>
            </button>
          </div>
        </div>

        {place === "mac" && (
          <div className="timeline" aria-hidden>
            <div className="lane" data-cut={has("cut")}>
              <i style={{ flex: 3 }} /><i style={{ flex: 2.4 }} /><i style={{ flex: 3 }} />
              {!has("cut") && <i className="dead" style={{ flex: 7.3 }} />}
            </div>
            <div className="lane over">
              {has("broll") && <i className="b" style={{ left: `${(BROLL[0] / length) * 100}%`, width: `${((BROLL[1] - BROLL[0]) / length) * 100}%` }} />}
              {has("source") && <i className="s" style={{ left: `${(5.2 / length) * 100}%`, width: `${(3.2 / length) * 100}%` }} />}
            </div>
            <div className="lane over">
              {has("captions") && CAPTIONS.map(([a, b, w]) => (
                <i key={a} className="c" style={{ left: `${(a / length) * 100}%`, width: `calc(${((b - a) / length) * 100}% - 3px)` }}>{w.join(" ")}</i>
              ))}
            </div>
            <div className="lane wavelane">
              {WAVE.map((h, i) => <i key={i} style={{ height: `${has("sound") ? 45 + h * 30 : 12 + h * 88}%` }} />)}
            </div>
            <b style={{ left: `${Math.min(1, time / length) * 100}%` }} />
          </div>
        )}
        {place === "agent" && (
          <p className="file">
            <span>{finished.length ? "exports/coffee-v" + finished.length + ".mp4" : "coffee.mov"}</span>
            {finished.length ? "Saved on your computer" : "Your clip"}
          </p>
        )}
      </div>
    </div>
  );
}
