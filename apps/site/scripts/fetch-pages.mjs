// Fetches many pages at once: node scripts/fetch-pages.mjs <url>... [--posts <slug>...] [--save <folder>]
// --posts adds every link in those posts. --save keeps each page as .html and as plain .txt to search in.
// Prints one line per page that did not answer 200, or one per page when saving. Exits 1 if any failed.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const AT_ONCE = 24;
const PER_SITE = 4; // More than this from one address and some sites start refusing.
const AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const BLOG = join(import.meta.dirname, "../content/blog");

const urls = new Set();
let save;
let mode = "url";
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--posts") mode = "post";
  else if (args[i] === "--save") {
    save = args[++i];
    mode = "url";
  } else if (mode === "url") urls.add(args[i]);
  else for (const m of readFileSync(join(BLOG, `${args[i]}.mdx`), "utf8").matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) urls.add(m[1]);
}
if (!urls.size) {
  console.error("Usage: node scripts/fetch-pages.mjs <url>... [--posts <slug>...] [--save <folder>]");
  process.exit(2);
}
if (save) mkdirSync(save, { recursive: true });

const text = (html) =>
  html
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(p|div|li|tr|h\d|br|section|article|table)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/gi, "'").replace(/&amp;/g, "&")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();

async function get(url, name) {
  try {
    const r = await fetch(url, { headers: { "user-agent": AGENT, accept: "text/html,*/*" }, signal: AbortSignal.timeout(15_000) });
    if (!save) {
      await r.body?.cancel();
      return { status: r.status };
    }
    const html = await r.text();
    const plain = text(html);
    writeFileSync(join(save, `${name}.html`), html);
    writeFileSync(join(save, `${name}.txt`), `${url}\n\n${plain}\n`);
    return { status: r.status, size: plain.length };
  } catch (e) {
    return { status: e.name === "TimeoutError" ? "timeout" : (e.cause?.code ?? e.message) };
  }
}

const list = [...urls].map((url, i) => ({
  url,
  host: URL.canParse(url) ? new URL(url).host : "",
  name: `${String(i + 1).padStart(2, "0")}-${url.replace(/^https?:\/\/(www\.)?/, "").replace(/[^\w.-]+/g, "-").slice(0, 60)}`,
}));
const waiting = [...list];
const busy = new Map();
async function worker() {
  while (waiting.length) {
    const i = waiting.findIndex((p) => (busy.get(p.host) ?? 0) < PER_SITE);
    if (i < 0) {
      await new Promise((r) => setTimeout(r, 25));
      continue;
    }
    const [page] = waiting.splice(i, 1);
    busy.set(page.host, (busy.get(page.host) ?? 0) + 1);
    page.result = await get(page.url, page.name);
    busy.set(page.host, busy.get(page.host) - 1);
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, worker));

for (const { url, name, result } of list) {
  if (save) console.log(`${result.status}\t${result.size ?? 0}\t${name}.txt\t${url}`);
  else if (result.status !== 200) console.log(`${result.status}\t${url}`);
}
const failed = list.filter((p) => p.result.status !== 200).length;
console.log(`${list.length} pages, ${failed} did not answer 200`);
process.exitCode = failed ? 1 : 0;
