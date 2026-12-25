"use client";

import Image from "next/image";
import { useState } from "react";
import { SAFE_ZONES, type Platform } from "./safe-zones";
import { arrows, Card, clamp, drag, Segmented } from "./ui";

const W = 1080;
const H = 1920;
const SHOTS = {
  barista: { name: "Barista", src: "/blog/tv-pour.webp", alt: "A barista pouring coffee, filmed vertically" },
  coach: { name: "Coach", src: "/samples/clean-coach.webp", alt: "A gym coach with folded arms, filmed vertically" },
  ugc: { name: "UGC", src: "/samples/clean-routine.webp", alt: "A man holding up a bottle in a bathroom, filmed vertically" },
  podcast: { name: "Podcast", src: "/samples/clean-podcast.webp", alt: "A man speaking into a podcast microphone, filmed vertically" },
};
type Shot = keyof typeof SHOTS;
/** Half the caption's size, as a share of the frame. */
const HALF = { x: 0.27, y: 0.035 };
const pc = (n: number) => `${n * 100}%`;

export function SafeZones({ platform = "tiktok", caption = "wait thirty seconds" }: { platform?: Platform; caption?: string }) {
  const [app, setApp] = useState<Platform>(platform);
  const [at, setAt] = useState({ x: 0.45, y: 0.62 });
  const [shot, setShot] = useState<Shot>("barista");
  const zone = SAFE_ZONES[app];
  const move = (x: number, y: number) => setAt({ x: clamp(x, HALF.x, 1 - HALF.x), y: clamp(y, HALF.y, 1 - HALF.y) });
  const covered = [
    at.y - HALF.y < zone.top / H - 0.001 && "the top bar",
    at.y + HALF.y > 1 - zone.bottom / H + 0.001 && "the description",
    at.x + HALF.x > 1 - zone.right / W + 0.001 && (zone.right > 100 ? "the buttons" : "the right edge"),
    at.x - HALF.x < zone.left / W - 0.001 && "the left edge",
  ].filter(Boolean);

  return (
    <Card title="Safe zones" hint="Drag the caption, or focus it and use the arrow keys.">
      <Segmented label="Platform" value={app} onChange={setApp} options={[["tiktok", "TikTok"], ["reels", "Reels"], ["shorts", "Shorts"]]} />
      <Segmented label="Footage" value={shot} onChange={setShot} options={(Object.keys(SHOTS) as Shot[]).map((id) => [id, SHOTS[id].name] as const)} />
      <div className="tv-split">
        <div className="tv-phone">
          <Image className="tv-fill" src={SHOTS[shot].src} alt={SHOTS[shot].alt} width={540} height={960} />
          <div className="tv-zone" style={{ inset: `0 0 ${pc(1 - zone.top / H)} 0` }} />
          <div className="tv-zone" style={{ inset: `${pc(1 - zone.bottom / H)} 0 0 0` }} />
          <div className="tv-zone" style={{ inset: `${pc(zone.top / H)} ${pc(1 - zone.left / W)} ${pc(zone.bottom / H)} 0` }} />
          <div className="tv-zone" style={{ inset: `${pc(zone.top / H)} 0 ${pc(zone.bottom / H)} ${pc(1 - zone.right / W)}` }} />
          <div className="tv-safe" style={{ inset: `${pc(zone.top / H)} ${pc(zone.right / W)} ${pc(zone.bottom / H)} ${pc(zone.left / W)}` }} />
          <div className="tv-ui" aria-hidden>
            <span className="tv-ui-side" style={{ bottom: pc(zone.bottom / H) }}><i /><i /><i /><i /></span>
            <span className="tv-ui-text"><i /><i /><i /></span>
          </div>
          <div className="tv-drag-area" {...drag(move)}>
            <button
              type="button"
              className="tv-caption-handle"
              data-bad={covered.length > 0}
              style={{ left: pc(at.x), top: pc(at.y), width: pc(HALF.x * 2), height: pc(HALF.y * 2) }}
              aria-label={`Caption, ${Math.round(at.x * 100)}% across, ${Math.round(at.y * 100)}% down. Arrow keys move it.`}
              onKeyDown={(e) => {
                const d = arrows(e);
                if (d) move(at.x + d[0] * 0.02, at.y + d[1] * 0.02);
              }}
            >
              {caption}
            </button>
          </div>
        </div>
        <div className="tv-side">
          <p className="tv-status" data-bad={covered.length > 0} role="status">
            {covered.length ? `Covered by ${covered.join(" and ")} on ${zone.name}.` : `Clear on ${zone.name}.`}
          </p>
          <dl className="tv-facts">
            {(["top", "bottom", "left", "right"] as const).map((side) => (
              <div key={side}><dt>{side}</dt><dd>{zone[side]} px</dd></div>
            ))}
          </dl>
          <p className="tv-small">Approximate, on a 1080 × 1920 frame. {zone.basis} Captions, account names and buttons change from post to post, so check in the app before publishing.</p>
          <p className="tv-links">
            {zone.sources.map((s) => <a key={s.url} href={s.url} rel="noreferrer">{s.label}</a>)}
          </p>
        </div>
      </div>
    </Card>
  );
}
