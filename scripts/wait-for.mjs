// Waits until things are ready and returns at once: node scripts/wait-for.mjs [--timeout 120] [--fail <regex>] <thing>...
//   http://localhost:3000      answers with any status below 500
//   out/video.mp4              exists, is not empty and has stopped growing
//   build.log~"done|EXIT 0"    a file, or an address, whose text matches
//   pid:1234                   that process has ended
// --fail gives up as soon as a watched text matches it. Exits 0 when all are ready, 1 if not.
import { readFileSync, statSync } from "node:fs";

const EVERY = 100;
const things = [];
let timeout = 120;
let fail;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--timeout") timeout = Number(args[++i]);
  else if (args[i] === "--fail") fail = new RegExp(args[++i]);
  else things.push(args[i]);
}
if (!things.length || !(timeout > 0)) {
  console.error('Usage: node scripts/wait-for.mjs [--timeout seconds] [--fail regex] <url | file | file~regex | url~regex | pid:n>...');
  process.exit(2);
}

class Failed extends Error {}

function matches(text, pattern) {
  const bad = fail?.exec(text);
  if (bad) throw new Failed(`found "${bad[0]}"`);
  return pattern.test(text);
}

function check(thing) {
  if (thing.startsWith("pid:")) {
    const pid = Number(thing.slice(4));
    if (!Number.isInteger(pid) || pid < 1) throw new Failed("not a process number");
    return () => {
      try {
        process.kill(pid, 0);
        return false;
      } catch (e) {
        return e.code === "ESRCH";
      }
    };
  }
  const cut = thing.indexOf("~", 1);
  const target = cut < 0 ? thing : thing.slice(0, cut);
  const pattern = cut < 0 ? undefined : new RegExp(thing.slice(cut + 1), "m");
  if (/^https?:/.test(target))
    return async () => {
      const r = await fetch(target, { signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
      if (!r) return false;
      if (pattern) return matches(await r.text().catch(() => ""), pattern);
      await r.body?.cancel();
      return r.status < 500;
    };
  if (pattern)
    return () => {
      let text;
      try {
        text = readFileSync(target, "utf8");
      } catch {
        return false;
      }
      return matches(text, pattern);
    };
  let last;
  let since = 0;
  return () => {
    const size = statSync(target, { throwIfNoEntry: false })?.size ?? 0;
    if (size !== last) {
      last = size;
      since = Date.now();
    }
    return size > 0 && Date.now() - since >= 500;
  };
}

const start = Date.now();
const took = () => `${((Date.now() - start) / 1000).toFixed(1)} s`;
const waiting = new Set(things);
const wait = async (thing) => {
  const ready = check(thing);
  while (!(await ready())) await new Promise((r) => setTimeout(r, EVERY));
  waiting.delete(thing);
  console.log(`ready after ${took()}: ${thing}`);
};
setTimeout(() => {
  console.log(`not ready after ${took()}: ${[...waiting].join(", ")}`);
  process.exit(1);
}, timeout * 1000).unref();
try {
  await Promise.all(things.map((t) => wait(t).catch((e) => { throw new Failed(`${t}: ${e.message}`); })));
  process.exit(0);
} catch (e) {
  console.log(`failed after ${took()}: ${e.message}`);
  process.exit(1);
}
