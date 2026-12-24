"use client";

import Image from "next/image";
import { useState } from "react";
import { Reel } from "./Reel";

const FEATURES = [
  ["captions", "Captions", "18 styles, timed to each word"],
  ["broll", "B-roll", "A clip that matches the line"],
  ["behind", "Words behind you", "Big type, with you in front"],
  ["source", "Sources on screen", "Quote a page and highlight the line"],
  ["sound", "Sound", "Clean voice, music and even levels"],
] as const;

type Key = (typeof FEATURES)[number][0];

const WAVE = Array.from({ length: 40 }, (_, i) => Math.round(28 + 70 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45))));

export function Features() {
  const [on, setOn] = useState<Key>("captions");
  return (
    <div className="features">
      <div className="options" role="group" aria-label="See what Sam adds">
        {FEATURES.map(([key, name, what]) => (
          <button key={key} type="button" className="option" aria-pressed={on === key} onClick={() => setOn(key)}>
            <i aria-hidden />
            <span>
              <b>{name}</b>
              <small>{what}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="preview">
        {on === "captions" && <Reel key="c" clip="cut" captions label="The coffee video with word-by-word captions" />}
        {on === "broll" && <Reel key="b" clip="cut" from={2} to={6} label="The video cutting away to a close-up of coffee dripping" />}
        {on === "sound" && <Reel key="s" clip="cut" label="The coffee video with its sound levels shown" />}
        {(on === "behind" || on === "source") && (
          <div className="reel">
            {on === "source" && <Image src="/media/still.webp" alt="A barista pouring water over coffee" width={720} height={1280} />}
            {on === "behind" && (
              <>
                <Image src="/media/behind.webp" alt="A man filming himself, with the word HELLO behind his head" width={720} height={1280} />
                <strong className="behind" aria-hidden>HELLO</strong>
                <Image src="/media/behind-person.webp" alt="" width={720} height={1280} />
              </>
            )}
            {on === "source" && (
              <p className="source">
                Start with a small pour. <mark>Let the coffee bloom for 30 seconds</mark> before adding the rest.
              </p>
            )}
          </div>
        )}
        {on === "sound" && (
          <div className="wave" aria-hidden>
            <span>{WAVE.map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</span>
            <b>−14 LUFS</b>
          </div>
        )}
      </div>
    </div>
  );
}
