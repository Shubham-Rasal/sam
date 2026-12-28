/**
 * Takes the anonymous notes that Sam's send_feedback tool sends (packages/skills-mcp/src/feedback.ts) and keeps each as a file
 * in a private Vercel Blob store. `pnpm feedback` reads them. Only the fields below are kept: no address, no headers, no id.
 */
import { randomUUID } from "node:crypto";
import { put } from "@vercel/blob";

const KINDS = ["bug", "confusing", "missing", "idea", "worked_well"];
const SYSTEMS = ["darwin", "win32", "linux"];
const HOUR = 3600_000;
const PER_SENDER = 10;
const PER_SERVER = 300;

/** Who sent how much in the last hour. In memory only, so it slows a flood down and is gone when the server stops. */
let since = Date.now();
let counts = new Map<string, number>();
function tooMany(sender: string): boolean {
  if (Date.now() - since > HOUR) {
    since = Date.now();
    counts = new Map();
  }
  const [mine, all] = [sender, "all"].map((k) => (counts.get(k) ?? 0) + 1);
  if (mine > PER_SENDER || all > PER_SERVER) return true;
  counts.set(sender, mine).set("all", all);
  return false;
}

function read(body: string) {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (!j || typeof j !== "object") return undefined;
  const { kind, about, message, version, system } = j;
  const fits = (v: unknown, re: RegExp): v is string => typeof v === "string" && re.test(v);
  if (typeof kind !== "string" || !KINDS.includes(kind) || typeof message !== "string" || !message.trim() || message.length > 4000) return undefined;
  if (!fits(about, /^[a-z0-9_-]{1,40}$/) || !fits(version, /^\d+\.\d+\.\d+$/)) return undefined;
  return { kind, about, message, version, system: SYSTEMS.includes(system as string) ? system : "other" };
}

export async function POST(request: Request) {
  if (tooMany(request.headers.get("x-real-ip") ?? "unknown")) return Response.json({ error: "Too many notes for now" }, { status: 429 });
  const body = await request.text();
  const note = body.length <= 20_000 ? read(body) : undefined;
  if (!note) return Response.json({ error: "Not a feedback note" }, { status: 400 });
  const day = new Date().toISOString().slice(0, 10);
  try {
    await put(`feedback/${day}/${randomUUID()}.json`, JSON.stringify({ day, ...note }), { access: "private", contentType: "application/json" });
  } catch (e) {
    console.error("feedback not saved:", (e as Error).message);
    return Response.json({ error: "Could not be saved" }, { status: 503 });
  }
  return Response.json({ ok: true }, { status: 201 });
}
