/** Guides as plain Markdown for agents. A guide is MDX, so its diagrams and tools have to become text first. */

type Props = Record<string, unknown>;
type Step = { title: string; text?: string };

/** What the page's interactive tools do, for a reader who can't use them. Tools that hold facts are written out in RENDER instead. */
const TOOLS: Record<string, string> = {
  AspectCalculator: "works out sizes for an aspect ratio",
  BrollTimeline: "shows which parts of a sentence b-roll covers",
  CaptionLab: "previews caption styles",
  ClipEarnings: "estimates what clips earn from views and rate",
  CutSilence: "shows how the silence threshold and padding change the cuts",
  EditCost: "estimates the hours and price of an edit",
  FfmpegBuilder: "builds an ffmpeg command from your file names and settings",
  FileSizeCalculator: "works out the bitrate that fits a file size limit",
  FillerWords: "counts filler words in a transcript",
  FrameRates: "compares frame rates side by side",
  HookBuilder: "writes opening lines for a topic",
  JumpCut: "shows a jump cut and ways to hide it",
  KenBurns: "previews a slow zoom on a still picture",
  MatchCut: "shows a match cut",
  Reframe: "previews ways to fit a wide video in a vertical frame",
  ScriptTimer: "turns a script's word count into speaking time",
  SplitEdit: "shows J, L and straight cuts",
  SrtMaker: "turns text into an SRT subtitle file",
  TextBehind: "previews text behind a person",
  TranscriptCut: "cuts a clip by deleting words from its transcript",
};

const cell = (c: unknown) => String(c === true ? "Yes" : c === false ? "No" : c).replaceAll("|", "\\|").replaceAll("\n", " ");
const table = (columns: unknown[], rows: unknown[][]) =>
  [columns, columns.map(() => "---"), ...rows].map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n");
const list = (items: string[], numbered = false) => items.map((s, i) => `${numbered ? `${i + 1}.` : "-"} ${s}`).join("\n");
const step = (s: Step) => `**${s.title}**${s.text ? `: ${s.text}` : ""}`;
const caption = (p: Props) => (p.caption ? `*${p.caption}${p.source ? ` Source: ${p.source}` : ""}*\n\n` : "");
const quote = (s: string) => s.trim().split("\n").map((l) => `> ${l}`.trimEnd()).join("\n");

/* eslint-disable @typescript-eslint/no-explicit-any -- the props are plain data written in the guides */
export type Facts = { safeZones: Record<string, any>; loudness: Record<string, any>; site: string };

function render(name: string, p: any, children: string, facts: Facts): string {
  switch (name) {
    case "Answer":
      return children.trim();
    case "Note":
      return quote(`**${p.title ?? "Good to know"}**\n\n${children}`);
    case "TrySam":
      return quote(`**${p.title ?? "Let your agent do this"}**\n\n${children || `Install Sam: ${facts.site}/llms.txt`}`);
    case "Flow":
    case "Layers":
      return caption(p) + list((p.steps ?? p.items).map(step), true);
    case "Bars":
      return caption(p) + table(["", "Value"], p.rows.map((r: any) => [r.label, `${p.prefix ?? ""}${r.value.toLocaleString("en-US")}${p.unit ?? ""}`]));
    case "Sides":
      return caption(p) + p.items.map((s: any) => `**${s.title}**\n\n${list(s.points)}`).join("\n\n");
    case "Frames":
      return caption(p) + list(p.items.map((i: any) => `**${i.label}**: ${i.w} x ${i.h}${i.note ? `, ${i.note}` : ""}`));
    case "Timeline":
      return caption(p) + list(p.tracks.map((t: any) => `**${t.name}**: ${t.clips.map((c: any) => `${c.from} to ${c.to}${p.unit ?? " s"}${c.label ? ` ${c.label}` : ""}${c.tone === "cut" ? " (cut)" : ""}`).join(", ")}`));
    case "DataTable":
      return table(p.columns, p.rows) + (p.note ? `\n\n${p.note}` : "");
    case "Checklist":
      return `**${p.title}**\n\n${list(p.items.map((i: string) => `[ ] ${i}`))}`;
    case "Picker": {
      // The page adds up points; here each answer names what it points to most.
      const fits = (points: Record<string, number>) => {
        const most = Math.max(...Object.values(points));
        return Object.keys(points).filter((k) => points[k] === most && p.results[k]).map((k) => p.results[k].title).join(" or ");
      };
      const questions = p.questions.map((q: any) => `${q.q}\n\n${list(q.options.map((o: any) => `${o.label}: ${fits(o.points) || "no preference"}`))}`);
      return `**Which one fits**\n\n${questions.join("\n\n")}\n\n${list(Object.values<any>(p.results).map((r) => `**${r.title}**: ${r.body}`))}`;
    }
    case "McpConfig": {
      const env = Object.entries(p.env ?? {}).map(([k, v]) => `-e ${k}=${v} `).join("");
      const server = { command: p.command, args: p.args, ...(p.env ? { env: p.env } : {}) };
      return `Claude Code:\n\n\`\`\`bash\nclaude mcp add ${p.name} -s user ${env}-- ${[p.command, ...p.args].join(" ")}\n\`\`\`\n\nAgents that use a JSON file:\n\n\`\`\`json\n${JSON.stringify({ mcpServers: { [p.name]: server } }, null, 2)}\n\`\`\``;
    }
    case "Clip":
      return `[Video: ${p.caption}](${facts.site}/media/${p.name}.mp4)`;
    case "SafeZones": {
      const z = facts.safeZones[p.platform ?? "tiktok"];
      return `**${z.name} safe zone, 1080 x 1920 frame (approximate).** Keep clear: top ${z.top} px, bottom ${z.bottom} px, left ${z.left} px, right ${z.right} px. ${z.basis}`;
    }
    case "Loudness": {
      const l = facts.loudness[p.target ?? "youtube"];
      return `**${l.name} loudness target: ${l.lufs} LUFS.** ${l.basis} [${l.source.label}](${l.source.url})`;
    }
  }
  if (!TOOLS[name]) throw new Error(`<${name}> has no Markdown version. Add it to lib/mdx-to-md.ts.`);
  return `*Interactive tool on the web page: ${TOOLS[name]}.*`;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Just past the first `stop` that is outside quotes and, counting from `from`, outside braces. */
function scan(src: string, from: number, stop: ">" | "}") {
  let depth = 0;
  let quoted = "";
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === "\\" && depth) i++;
      else if (c === quoted) quoted = "";
    } else if (c === '"' || (depth && (c === "'" || c === "`"))) quoted = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    if (!quoted && c === stop && !depth) return i + 1;
  }
  throw new Error(`Unclosed: ${src.slice(from, from + 60)}`);
}

/** `a="x" b={[1]} c` as an object. The guides are our own files, the same ones the site build runs. */
function readProps(src: string): Props {
  const props: Props = {};
  let i = 0;
  while (i < src.length) {
    const name = /^\s*([A-Za-z]\w*)/.exec(src.slice(i));
    if (!name) break;
    i += name[0].length;
    if (src[i] !== "=") { props[name[1]] = true; continue; }
    i++;
    const start = i;
    if (src[i] === '"') {
      i = src.indexOf('"', i + 1) + 1;
      props[name[1]] = src.slice(start + 1, i - 1);
    } else {
      i = scan(src, start, "}");
      props[name[1]] = new Function(`return (${src.slice(start + 1, i - 1)})`)();
    }
  }
  return props;
}

export function mdxToMarkdown(mdx: string, facts: Facts): string {
  const src = mdx.replace(/^export const meta = \{[\s\S]*?\n\};?\n/, "");
  let out = "";
  let i = 0;
  let fence = "";
  while (i < src.length) {
    const eol = src.indexOf("\n", i) < 0 ? src.length : src.indexOf("\n", i) + 1;
    const line = src.slice(i, eol);
    const mark = /^\s*(```+|~~~+)/.exec(line)?.[1] ?? "";
    if (mark && (!fence || mark.startsWith(fence))) fence = fence ? "" : mark;
    const tag = fence || mark ? null : /^<([A-Z][A-Za-z]*)/.exec(line);
    if (!tag) {
      out += line;
      i = eol;
      continue;
    }
    const end = scan(src, i, ">");
    const closed = src[end - 2] === "/";
    const props = readProps(src.slice(i + tag[0].length, end - (closed ? 2 : 1)));
    let children = "";
    i = end;
    if (!closed) {
      const close = src.indexOf(`</${tag[1]}>`, end);
      if (close < 0) throw new Error(`<${tag[1]}> is never closed`);
      children = src.slice(end, close);
      i = close + tag[1].length + 3;
    }
    out += render(tag[1], props, children, facts);
  }
  // Links work from anywhere once they are absolute.
  return out.replace(/\]\(\/(?!\/)/g, `](${facts.site}/`).replace(/\n{3,}/g, "\n\n").trim();
}
