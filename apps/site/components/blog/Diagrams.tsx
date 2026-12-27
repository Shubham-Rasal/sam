import type { ReactNode } from "react";

/** The direct answer, first thing in every post. */
export function Answer({ children }: { children: ReactNode }) {
  return <aside className="b-answer" aria-label="Short answer">{children}</aside>;
}

export function Note({ title = "Good to know", children }: { title?: string; children: ReactNode }) {
  return <aside className="b-note"><b>{title}</b><div>{children}</div></aside>;
}

function Figure({ caption, children, className }: { caption?: string; children: ReactNode; className: string }) {
  return (
    <figure className={`b-fig ${className}`}>
      {children}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** Steps joined by arrows: how something gets from A to B. */
export function Flow({ steps, caption }: { steps: { title: string; text?: string }[]; caption?: string }) {
  return (
    <Figure className="b-flow" caption={caption}>
      <ol>
        {steps.map((s) => (
          <li key={s.title}><b>{s.title}</b>{s.text && <span>{s.text}</span>}</li>
        ))}
      </ol>
    </Figure>
  );
}

/** An editing timeline. Each clip starts and ends in seconds. */
export function Timeline({ tracks, length, caption, unit = " s" }: {
  tracks: { name: string; clips: { from: number; to: number; label?: string; tone?: "main" | "soft" | "dark" | "cut" }[] }[];
  length: number;
  caption?: string;
  /** What the ruler counts, " s" by default. */
  unit?: string;
}) {
  // A label that can't fit its clip becomes a number, explained under the timeline.
  const key: string[] = [];
  const text = (c: { from: number; to: number; label?: string }) => {
    if (!c.label || ((c.to - c.from) / length) * 520 >= c.label.length * 7 + 14) return c.label;
    if (!key.includes(c.label)) key.push(c.label);
    return key.indexOf(c.label) + 1;
  };
  const rows = tracks.map((t) => (
    <div className="b-track" key={t.name}>
      <span>{t.name}</span>
      <ul>
        {t.clips.map((c, i) => (
          <li key={i} data-tone={c.tone ?? "main"} title={c.label} style={{ left: `${(c.from / length) * 100}%`, width: `${((c.to - c.from) / length) * 100}%` }}>
            {text(c)}
          </li>
        ))}
      </ul>
    </div>
  ));
  return (
    <Figure className="b-timeline" caption={caption}>
      <div tabIndex={0} role="region" aria-label="Timeline">
        <div>
          {rows}
          <div className="b-ruler" aria-hidden><span>0{unit}</span><span>{length / 2}{unit}</span><span>{length}{unit}</span></div>
        </div>
      </div>
      {key.length > 0 && <ol className="b-key">{key.map((k) => <li key={k}>{k}</li>)}</ol>}
    </Figure>
  );
}

/** A bar chart. Say where the numbers come from in `source`. */
export function Bars({ rows, prefix = "", unit = "", caption, source }: { rows: { label: string; value: number; strong?: boolean }[]; prefix?: string; unit?: string; caption: string; source?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return (
    <Figure className="b-bars" caption={source ? `${caption} Source: ${source}` : caption}>
      <dl>
        {rows.map((r) => (
          <div key={r.label} data-strong={r.strong}>
            <dt>{r.label}</dt>
            <dd><i style={{ width: `${(r.value / max) * 100}%` }} /><span>{prefix}{r.value.toLocaleString("en-US")}{unit}</span></dd>
          </div>
        ))}
      </dl>
    </Figure>
  );
}

/** Two or three options next to each other. */
export function Sides({ items, caption }: { items: { title: string; points: string[]; pick?: boolean }[]; caption?: string }) {
  return (
    <Figure className="b-sides" caption={caption}>
      <div>
        {items.map((s) => (
          <section key={s.title} data-pick={s.pick}>
            <b>{s.title}</b>
            <ul>{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
          </section>
        ))}
      </div>
    </Figure>
  );
}

/** Boxes inside boxes or on top of each other: what sits on what. */
export function Layers({ items, caption }: { items: { title: string; text?: string }[]; caption?: string }) {
  return (
    <Figure className="b-layers" caption={caption}>
      <ol>{items.map((s) => <li key={s.title}><b>{s.title}</b>{s.text && <span>{s.text}</span>}</li>)}</ol>
    </Figure>
  );
}

/** Frame shapes drawn to scale. */
export function Frames({ items, caption }: { items: { label: string; w: number; h: number; note?: string }[]; caption?: string }) {
  const max = Math.max(...items.flatMap((i) => [i.w, i.h]));
  return (
    <Figure className="b-frames" caption={caption}>
      <ul>
        {items.map((i) => (
          <li key={i.label}>
            <i style={{ width: `${(i.w / max) * 100}%`, aspectRatio: `${i.w} / ${i.h}` }} />
            <b>{i.label}</b>
            <span>{i.w} × {i.h}{i.note ? `, ${i.note}` : ""}</span>
          </li>
        ))}
      </ul>
    </Figure>
  );
}

/** Real footage: the raw take, Sam's cut, or the coffee close-up. */
export function Clip({ name, caption }: { name: "take" | "cut" | "trim" | "drip" | "demo"; caption: string }) {
  return (
    <Figure className={name === "demo" ? "b-clip b-clip-wide" : "b-clip"} caption={caption}>
      <video src={`/media/${name}.mp4`} poster={name === "take" || name === "cut" || name === "demo" ? `/media/${name}.webp` : undefined} controls muted playsInline preload="metadata" />
    </Figure>
  );
}
