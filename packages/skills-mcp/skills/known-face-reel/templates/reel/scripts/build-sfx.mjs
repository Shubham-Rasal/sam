// node scripts/build-sfx.mjs : renders the kit in sfx-kit.mjs from the raw layers (~/.sam/reel-sfx, or public/sfx/src for this reel only).
// Layers are lined up on their own attack, loudness is set by role instead of by peak, and every effect gets the same room.
// Writes public/sfx/<id>.<take>.wav and public/sfx/sfx.json (what the mixer and the checks read).
import { execFileSync } from "node:child_process";
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { LAYERS, layerFile } from "./lib.mjs";
import { KIT, LEVEL, ROOM } from "./sfx-kit.mjs";
const SR = 48000, db = (x) => 10 ** (x / 20), D = "public/sfx";
const pcm = (args) => { const b = execFileSync("ffmpeg", ["-nostdin", "-v", "error", ...args, "-f", "f32le", "-ac", "2", "-ar", String(SR), "-"], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "inherit"] }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const env = (x, win) => { const n = Math.round(win * SR), out = []; for (let i = 0; i + n <= x.length / 2; i += n >> 1) { let e = 0; for (let k = 2 * i; k < 2 * (i + n); k++) e += x[k] * x[k]; out.push([Math.sqrt(e / (2 * n)), i / SR]); } return out; };
const loudest = (e) => e.reduce((a, b) => (b[0] > a[0] ? b : a), [0, 0]);

// Contacts sit in the centre; only moves, risers and the big hits stay wide. Sources whose two sides cancel in mono use one side.
const WIDE = new Set(["hero", "move", "riser"]);
const centre = (x, wide) => {
  let ll = 1e-12, rr = 1e-12, lr = 0; for (let i = 0; i < x.length; i += 2) { ll += x[i] ** 2; rr += x[i + 1] ** 2; lr += x[i] * x[i + 1]; }
  const corr = lr / Math.sqrt(ll * rr); if (wide && corr > 0.3) return x;
  for (let i = 0; i < x.length; i += 2) { const m = corr > 0.3 ? (x[i] + x[i + 1]) / 2 : ll > rr ? x[i] : x[i + 1], s = corr > 0.3 ? ((x[i] - x[i + 1]) / 2) * 0.25 : 0; x[i] = m + s; x[i + 1] = m - s; } return x;
};
const layer = (l, role) => {
  const af = [l.rate && `asetrate=${Math.round(SR * l.rate)}`, `aresample=${SR}`, l.hp && `highpass=f=${l.hp}`, "highpass=f=28", l.lp && `lowpass=f=${l.lp}:p=2`].filter(Boolean).join(",");
  const x = centre(pcm(["-i", layerFile(l.src), "-af", `aresample=${SR},${af}`]), WIDE.has(role)), e = env(x, 0.004), [mx, pk] = loudest(e);
  const attack = Math.max(0, (e.find(([v]) => v > mx * 0.12)?.[1] ?? 0) - 0.002), t0 = l.on === "peak" ? pk : l.on === "start" ? 0 : attack;
  // on "peak" keeps the approach; otherwise anything before the attack is dropped
  const from = l.on === "peak" || l.on === "start" ? 0 : attack, to = Math.min(x.length / 2 / SR, l.trim ? t0 + l.trim : 99), fade = l.fade ?? 0.06;
  const a = Math.round(from * SR), n = Math.round((to - from) * SR), y = new Float32Array(2 * n), g = db(l.g ?? 0) / mx;
  for (let i = 0; i < n; i++) { const f = Math.min(1, (i + 1) / (from ? 60 : 480), (n - i) / (fade * SR)) * g; y[2 * i] = x[2 * (a + i)] * f; y[2 * i + 1] = x[2 * (a + i) + 1] * f; }
  return { y, pre: t0 - from - (l.at ?? 0) };
};
// One small dark room: four damped combs into two all-passes per side, 0.55 s
const room = (x) => {
  const n = x.length / 2, out = new Float32Array(x.length);
  for (let ch = 0; ch < 2; ch++) {
    const combs = [1423, 1627, 1789, 1973].map((d) => ({ b: new Float32Array(d + ch * 37), i: 0, lp: 0, g: 10 ** ((-3 * (d + ch * 37)) / SR / 0.55) })), aps = [331, 113].map((d) => ({ b: new Float32Array(d + ch * 11), i: 0 }));
    for (let i = 0; i < n; i++) {
      const s = i < 480 ? 0 : (x[2 * (i - 480)] + x[2 * (i - 480) + 1]) / 2; let y = 0; // 10 ms pre-delay
      for (const c of combs) { const v = c.b[c.i]; c.lp += 0.32 * (v - c.lp); c.b[c.i] = s + c.lp * c.g; c.i = (c.i + 1) % c.b.length; y += v / 4; }
      for (const a of aps) { const v = a.b[a.i], w = y + v * 0.5; a.b[a.i] = w; a.i = (a.i + 1) % a.b.length; y = v - w * 0.5; }
      out[2 * i + ch] = y;
    }
  }
  return out;
};
// RBJ biquad over an interleaved stereo buffer
const biquad = (x, [b0, b1, b2, a1, a2]) => { const y = new Float32Array(x.length); for (let c = 0; c < 2; c++) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = c; i < x.length; i += 2) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } } return y; };
// loudest 50 ms after the BS.1770 K-weighting filters (48 kHz coefficients)
const loud = (x) => { const k = biquad(biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]), [1, -2, 1, -1.99004745483398, 0.99007225036621]); return 20 * Math.log10(loudest(env(k, 0.05))[0] + 1e-9); };
const wav = (x) => { const b = Buffer.alloc(44 + x.length * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(x.length * 2, 40); for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2); return b; };

const absent = [...new Set(Object.values(KIT).flatMap((k) => k.takes.flat().map((l) => l.src)))].filter((n) => !layerFile(n));
if (absent.length) { console.log(`! ${absent.length} effect layers are missing from ${LAYERS} (${absent.slice(0, 6).join(", ")}${absent.length > 6 ? ", ..." : ""}).\n  Make them once with: npm run sfx:generate. Until then the mix has no effects.`); process.exit(0); }
await mkdir(D, { recursive: true });
for (const f of await readdir(D)) if (f.endsWith(".wav")) await unlink(`${D}/${f}`);
const manifest = {};
for (const [id, k] of Object.entries(KIT)) {
  manifest[id] = { role: k.role, align: k.align ?? "cue", what: k.what, takes: [] };
  for (const [t, layers] of k.takes.entries()) {
    const ls = layers.map((l) => layer(l, k.role)), pre = Math.max(0, ...ls.map((l) => l.pre)), tail = k.align === "end" ? 0.25 : 0.6;
    const n = Math.round((Math.max(...ls.map((l) => pre - l.pre + l.y.length / 2 / SR)) + tail) * SR), dry = new Float32Array(2 * n);
    for (const l of ls) { const o = Math.round((pre - l.pre) * SR); for (let i = 0; i < l.y.length; i++) dry[2 * o + i] += l.y[i]; }
    const wet = room(dry), send = db(ROOM[k.role] + 9), mix = dry.map((v, i) => v + wet[i] * send), g = db((k.level ?? LEVEL[k.role]) - loud(mix));
    // tanh keeps stacked transients under -1 dBFS without a pumping limiter
    for (let i = 0; i < mix.length; i++) { const v = mix[i] * g, a = Math.abs(v); mix[i] = a < 0.6 ? v : Math.sign(v) * (0.6 + 0.28 * Math.tanh((a - 0.6) / 0.28)); }
    const file = `${id}.${t + 1}.wav`; await writeFile(`${D}/${file}`, wav(mix));
    manifest[id].takes.push({ file, anchor: +pre.toFixed(3) });
  }
}
await writeFile(`${D}/sfx.json`, JSON.stringify(manifest, null, 1).replace(/\{\n\s+"file": ("[^"]+"),\n\s+"anchor": ([\d.]+)\n\s+\}/g, '{ "file": $1, "anchor": $2 }') + "\n");
console.log(`${Object.keys(manifest).length} effects, ${Object.values(manifest).reduce((a, m) => a + m.takes.length, 0)} takes -> ${D}`);
