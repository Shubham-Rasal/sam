// Checks guides against content/WRITING.md. Usage: node scripts/check-posts.mjs [slug…]
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "content/blog");
const topics = new Map(
  fs.readFileSync(path.join(root, "content/topics.txt"), "utf-8").trim().split("\n").map((l) => {
    const [topic, slug, keyword] = l.split("|");
    return [slug, { topic, keyword }];
  }),
);
const all = fs.readdirSync(dir).filter((f) => f.endsWith(".mdx")).map((f) => f.slice(0, -4));
const asked = process.argv.slice(2);
const DIAGRAMS = /<(Flow|Timeline|Bars|Sides|Layers|Frames)\b/;
const TOOLS = new RegExp(`<(${["text", "visual"].flatMap((d) => {
  const f = path.join(root, `components/blog/tools/${d}/index.ts`);
  return fs.existsSync(f) ? fs.readFileSync(f, "utf-8").match(/\b[A-Z][A-Za-z]+\b/g) ?? [] : [];
}).join("|") || "NONE"})\\b`);
const BANNED = /game[- ]changer|\bunlock|seamless|effortless|revolutioni[sz]e|dive in|deep dive|in today's|look no further|whether you're a|ultimate guide|\bdelve\b|elevate your|not just .{3,40}, it's|in conclusion|\bleverage\b|supercharge/i;

const posts = new Map(all.map((slug) => {
  const src = fs.readFileSync(path.join(dir, `${slug}.mdx`), "utf-8");
  const metaSrc = src.match(/export const meta = (\{[\s\S]*?\n\});?/)?.[1];
  let meta = {};
  try { meta = new Function(`return ${metaSrc}`)(); } catch { /* reported below */ }
  const body = src.replace(/export const meta = \{[\s\S]*?\n\};?/, "");
  const prose = body.replace(/```[\s\S]*?```/g, " ").replace(/<[A-Z][A-Za-z]*\b[^>]*?\/>/g, " ").replace(/<\/?[A-Za-z][^>]*>/g, " ").replace(/\]\([^)]*\)/g, "]");
  return [slug, { meta, body, prose, words: prose.split(/\s+/).filter((w) => /\w/.test(w)).length }];
}));

const shingles = (t) => {
  const w = t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  return new Set(w.map((_, i) => w.slice(i, i + 6).join(" ")).slice(0, -5));
};
const sh = new Map([...posts].map(([s, p]) => [s, shingles(p.prose)]));

let bad = 0;
for (const slug of asked.length ? asked : all) {
  const p = posts.get(slug), errs = [];
  if (!p) { console.log(`FAIL ${slug}: no such file`); bad++; continue; }
  const { meta: m, body, prose, words } = p, t = topics.get(slug);
  if (!t) errs.push("slug is not in topics.txt");
  else {
    if (m.topic !== t.topic) errs.push(`topic should be ${t.topic}`);
    if (m.keyword !== t.keyword) errs.push(`keyword should be "${t.keyword}"`);
    const kw = t.keyword.split(" ").filter((w) => w.length > 2), start = `${m.title} ${prose.slice(0, 900)}`.toLowerCase();
    const miss = kw.filter((w) => !start.includes(w.replace(/s$/, "")));
    if (miss.length) errs.push(`main search words missing from the title and opening: ${miss.join(", ")}`);
  }
  if (!m.title || m.title.length > 60) errs.push(`title is ${m.title?.length ?? 0} characters (1-60)`);
  if (!m.description || m.description.length > 155 || m.description.length < 70) errs.push(`description is ${m.description?.length ?? 0} characters (70-155)`);
  if (!/^\d{4}-\d\d-\d\d$/.test(m.date ?? "")) errs.push("date missing");
  for (const [s, o] of posts) if (s !== slug && o.meta.title === m.title) errs.push(`same title as ${s}`);
  if (words < 850) errs.push(`only ${words} words`);
  if (/^# /m.test(body.replace(/```[\s\S]*?```/g, ""))) errs.push("uses a # heading");
  if (!body.includes("<Answer>")) errs.push("no <Answer>");
  if (!DIAGRAMS.test(body)) errs.push("no diagram");
  if (!TOOLS.test(body)) errs.push("no interactive tool");
  if (/[—–]\s|\s[—–]/.test(body) || body.includes("—")) errs.push("has an em or spaced en dash");
  const banned = prose.match(BANNED); if (banned) errs.push(`phrase to avoid: "${banned[0]}"`);
  const inner = [...body.matchAll(/(?:\]\(|href[=:]\s*")\/blog\/([a-z0-9-]+)/g)].map((x) => x[1]);
  for (const l of new Set(inner)) if (!topics.has(l)) errs.push(`links to unknown guide ${l}`); else if (l === slug) errs.push("links to itself");
  if (new Set(inner).size < 3) errs.push(`only ${new Set(inner).size} links to other guides (3+)`);
  const outer = new Set([...body.replace(/```[\s\S]*?```/g, "").matchAll(/https?:\/\/[^\s)"'<>]+/g)].map((x) => x[0]).filter((u) => !u.includes("sam.shubhamrasal.com")));
  if (outer.size < 2) errs.push(`only ${outer.size} outside sources (2+)`);
  for (const [s, o] of sh) {
    if (s === slug) continue;
    let n = 0; const mine = sh.get(slug); for (const x of mine) if (o.has(x)) n++;
    if (n / mine.size > 0.08) errs.push(`${Math.round((n / mine.size) * 100)}% of its wording is also in ${s}`);
  }
  if (errs.length) { bad++; console.log(`FAIL ${slug} (${words} words)\n  - ${errs.join("\n  - ")}`); } else console.log(`ok   ${slug} (${words} words)`);
}
if (!asked.length) {
  const missing = [...topics.keys()].filter((s) => !posts.has(s));
  console.log(`\n${all.length} of ${topics.size} guides written${missing.length ? `, missing: ${missing.join(", ")}` : ""}`);
}
process.exit(bad ? 1 : 0);
