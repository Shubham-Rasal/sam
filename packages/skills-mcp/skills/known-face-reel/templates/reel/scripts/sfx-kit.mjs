// THE SOUND KIT. Every effect is built from layers, and every effect has several takes so nothing repeats verbatim.
// One palette on purpose: paper, steel, wood, tape and sub. No cartoon sounds, no bright stock whooshes.
//
// L("boom.1", { g, at, hp, lp, rate, trim, fade, on })
//   g dB · at seconds after the anchor · hp/lp filters in Hz · rate <1 = slower and lower · trim seconds kept after the
//   anchor · on: which instant of the source sits on the anchor: "attack" (default), "peak", "start"
// role sets loudness (see LEVEL; `level` overrides it) and how the mixer treats it. align "end" = the sound finishes on the cue (risers).
const L = (src, o = {}) => ({ src, ...o });

/** Loudest 50 ms of each effect, K-weighted dBFS, before the cue's own gain. The voice peaks around -14 on this scale. */
export const LEVEL = { hero: -9.5, hit: -14, soft: -18, move: -18, riser: -20, foley: -19, click: -21, texture: -28 };
/** Send to the one shared room, dB. Everything lives in the same space. */
export const ROOM = { hero: -17, hit: -19, soft: -24, move: -22, riser: -20, foley: -23, click: -25, texture: -30 };

export const KIT = {
  // ---- impacts: sub + body + a mid layer that survives a phone speaker
  "hit-hero": { role: "hero", what: "vault door, concert bass drum, sub", takes: [
    [L("vault.2", { g: -4, lp: 5200 }), L("boom.1"), L("sub808.4", { g: -5, trim: 1.6, fade: 0.6 })],
    [L("vault.4", { g: -4, lp: 5200 }), L("boom.4"), L("sub808.2", { g: -5, trim: 1.6, fade: 0.6 })],
    [L("vault.1", { g: -4, lp: 5000 }), L("boom.2"), L("sub808.4", { g: -5, rate: 0.94, trim: 1.6, fade: 0.6 })]] },
  hit: { role: "hit", what: "felt mallet on a low drum, damped steel, book thud", takes: [
    [L("thump.3"), L("boom.3", { g: -5, trim: 1.3, fade: 0.5 }), L("plate.1", { g: -3, lp: 4000 }), L("book.1", { g: 0 })],
    [L("thump.1"), L("boom.3", { g: -5, rate: 0.95, trim: 1.3, fade: 0.5 }), L("plate.4", { g: -2, lp: 4000 }), L("book.3", { g: 0 })],
    [L("thump.4"), L("boom.1", { g: -6, trim: 1.0, fade: 0.5 }), L("plate.1", { g: -4, rate: 0.9, lp: 4000 }), L("book.2", { g: 0 })]] },
  "hit-soft": { role: "soft", what: "muffled thump with a paper-and-wood edge", takes: [
    [L("thump.3"), L("book.4")], [L("thump.2"), L("book.2")], [L("thump.4"), L("book.1")], [L("thump.1"), L("book.3")]] },
  breaker: { role: "hit", what: "industrial breaker thrown", takes: [
    [L("breaker.1", { lp: 6000 }), L("thump.3", { g: -3 })], [L("breaker.4", { lp: 6000 }), L("thump.1", { g: -3 })]] },

  // ---- camera moves
  whoosh: { role: "move", what: "heavy cloth past the mic", takes: [1, 2, 3, 4].map((n) => [L(`cape.${n}`, { on: "peak" })]) },
  "whoosh-big": { role: "move", level: -15, what: "deep rush of air under heavy cloth", takes: [
    [L("rush.3", { on: "peak", trim: 0.7, fade: 0.5 }), L("cape.2", { on: "peak", g: -3 })],
    [L("rush.2", { on: "peak", trim: 0.7, fade: 0.5 }), L("cape.4", { on: "peak", g: -3 })]] },
  riser: { role: "riser", align: "end", what: "low cellos and bowed cymbal, slowed, cut at their loudest", takes: [
    [L("swell.2", { on: "peak", rate: 0.62, trim: 0.03, fade: 0.03 }), L("rush.3", { on: "peak", g: -6, trim: 0.03, fade: 0.03 })],
    [L("swell.4", { on: "peak", rate: 0.5, trim: 0.03, fade: 0.03 }), L("rush.1", { on: "peak", g: -6, trim: 0.03, fade: 0.03 })]] },

  // ---- the desk: paper, cameras, stamps, books
  shutter: { role: "click", what: "film camera shutter with a little weight", takes: [
    [L("shutter.1", { lp: 7500 }), L("book.2", { g: -12 })], [L("chunk.1", { lp: 7000 }), L("book.1", { g: -12 })],
    [L("shutter.4", { lp: 7500 }), L("book.4", { g: -12 })], [L("chunk.2", { lp: 7000 }), L("book.3", { g: -12 })]] },
  photo: { role: "click", what: "photograph dropped on a desk", takes: [
    [L("photo.3"), L("book.4", { g: -10 })], [L("photo.2"), L("book.1", { g: -10 })], [L("photo.3", { rate: 0.92 }), L("book.2", { g: -10 })]] },
  newspaper: { role: "foley", what: "folded paper slapped on a table", takes: [
    [L("paper.4", { lp: 7000 }), L("thump.3", { g: -5 })], [L("paper.1", { lp: 7000 }), L("thump.2", { g: -5 })]] },
  stamp: { role: "foley", what: "steel office stamp", takes: [[L("stamp.2"), L("thump.3", { g: -5 })], [L("stamp.4"), L("thump.1", { g: -5 })], [L("stamp.3"), L("thump.4", { g: -5 })]] },
  book: { role: "foley", what: "hardcover dropped flat", takes: [[L("book.3"), L("thump.3", { g: -5 }), L("paper.4", { g: -14, lp: 5000 })], [L("book.1"), L("thump.1", { g: -5 }), L("paper.2", { g: -14, lp: 5000 })]] },
  pen: { role: "click", what: "marker across paper", takes: [[L("pen.2", { lp: 6000 })], [L("pen.3", { lp: 6000 })]] },
  typewriter: { role: "click", what: "typewriter run", takes: [1, 3, 2].map((n) => [L(`typewriter.${n}`, { lp: 7000, trim: 1.25, fade: 0.12 })]) },
  flap: { role: "click", what: "split-flap card", takes: [1, 2, 3, 4].map((n) => [L(`flap.${n}`, { lp: 7500 }), L("book.4", { g: -14 })]) },

  // ---- machines and rooms
  phone: { role: "foley", what: "1960s desk phone, one ring", takes: [[L("phone.3", { lp: 6000, trim: 1.5, fade: 0.5 })], [L("phone.4", { lp: 6000, trim: 1.5, fade: 0.5 })]] },
  handset: { role: "foley", what: "bakelite handset off its cradle", takes: [1, 2, 3].map((n) => [L(`handset.${n}`), L("thump.2", { g: -9 })]) },
  tape: { role: "soft", what: "tape dropout with an electrical thump", takes: [2, 4, 1, 3].map((n) => [L(`tape.${n}`), L("crt.3", { g: -8 })]) },
  bills: { role: "click", what: "banknotes riffled", takes: [[L("bills.3", { lp: 6500 })], [L("bills.4", { lp: 6500 })]] },
  register: { role: "foley", what: "brass cash register", takes: [3, 1, 2].map((n) => [L(`register.${n}`, { on: "peak", lp: 6500 }), L("thump.2", { g: -8 })]) },
  blocks: { role: "foley", what: "wooden blocks collapsing", takes: [[L("blocks.4", { lp: 6500 }), L("thump.1", { g: -8, at: 0.18 })], [L("blocks.1", { lp: 6500 })]] },
  cradle: { role: "click", what: "steel balls knocking", takes: [2, 3, 4].map((n) => [L(`cradle.${n}`, { lp: 5500 }), L("plate.1", { g: -14 })]) },
  keys: { role: "click", what: "iron keys on wood", takes: [[L("keys.4", { lp: 6500 }), L("book.2", { g: -8 })], [L("keys.2", { lp: 6500 }), L("book.1", { g: -8 })]] },
  modem: { role: "texture", what: "dial-up handshake through a small speaker", takes: [[L("modem.3", { on: "start", hp: 300, lp: 3200, trim: 2.4, fade: 0.8 })]] },
  laugh: { role: "texture", level: -20, what: "a room of men chuckling behind a wall", takes: [[L("laugh.3", { lp: 2600 })], [L("laugh.1", { lp: 2600 })]] },
  powerdown: { role: "hit", what: "breaker, then a building's hum dying", takes: [[L("breaker.4", { lp: 5000 }), L("powerdown.2", { on: "start", at: 0.02, g: 2 }), L("thump.3", { g: -2 })]] },
  servers: { role: "texture", what: "server-room hum", takes: [[L("servers.3", { on: "start", lp: 1400, trim: 4.6, fade: 1 })]] },
};
