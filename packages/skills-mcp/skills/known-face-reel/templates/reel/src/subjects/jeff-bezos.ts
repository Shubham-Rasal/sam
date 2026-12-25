import type { Subject } from "../lib/timeline.ts";

// The worked example. `npm run new -- <id> "<Name>"` clones this file.
// Shots start on a phrase of the script, never on a frame number: change the words or the voice, re-run
// `npm run build -- <id>` and every cut, caption and sound effect moves with them.
const subject: Subject = {
  id: "jeff-bezos",
  name: "Jeff Bezos",
  duration: 73,

  // 1. EDITORIAL GATE: `npm run check` fails if a test is empty or the hook hits fewer than 2 of 3.
  preflight: {
    knownFace: "Everyone knows the face. Almost nobody knows this is the business that made the power.",
    stakes: "1999 to 2001: the dot-com crash took 94% off Amazon's stock. 2013: the CIA's secrets. 2025: half the apps on your phone.",
    tension: "Wall Street wanted a store. The subject bet on renting out computers, and got a magazine cover calling it risky.",
    hook: {
      line: "This is the man the CIA pays to keep its secrets safe.",
      paradox: "A spy agency pays an online bookstore to guard its secrets.",
      curiosityGap: "The name is withheld for 9.5 seconds. The dossier reads NAME: ?????",
    },
    slipperySlide: "The bet that made him the most powerful man on the internet is the same bet Wall Street wanted him to drop.",
    what: "Built the computers the internet runs on, and won the CIA's cloud contract.",
    how: "Amazon's own computers, rented out by the hour. One line, no lecture.",
    openLoop: "that's basically just how the internet works.",
  },

  // 2. VOICES (ElevenLabs). Used by scripts/generate-audio.mjs.
  voices: {
    main: { voiceId: "s3TPKV1kjDlVtZbl4Ksh", model: "eleven_v4", direction: "[confident, fast-paced documentary narration, gripping]" },
    quote: { voiceId: "wcATjh8zBDfepqUbl99V", model: "eleven_v4", direction: "[quiet, low, unhurried menace]" },
    signoff: { voiceId: "yl2ZDV1MzN4HbQJbMihG", model: "eleven_v4", direction: "[shouting, hyped]" },
  },

  // 3. SCRIPT. `at` = target second. Lines without `at` flow back to back.
  segments: [
    { id: "hook", at: 0.05, text: "This is the man the CIA pays to keep its secrets safe." },
    { id: "landlord", at: 3.45, text: "And he's basically the landlord of the internet." },
    { id: "quote", at: 6.0, voice: "quote", text: "Nice website you got there... Rent's due." },
    { id: "name", at: 9.5, text: "His name's Jeff Bezos. And the bet that made him the most powerful man on the internet, is the same bet Wall Street wanted him to drop." },
    { id: "y1999", at: 16.55, text: "Back in 1999," },
    { id: "dotcom", at: 18.0, text: "every company with a dot-com in its name was getting rich." },
    { id: "puppet", at: 21.15, text: "A sock puppet got a Super Bowl ad," },
    { id: "losing", at: 23.25, text: "companies losing millions were worth billions," },
    { id: "party", at: 25.7, text: "and the whole party was basically running on the assumption that the music would never stop." },
    { id: "stopped", at: 30.35, text: "Then it stopped." },
    { id: "stock", at: 31.95, text: "Amazon's stock fell ninety-four percent." },
    { id: "wreckage", at: 34.6, text: "And Bezos looked at the wreckage, went the other way, and built something nobody asked for: Amazon's own computers, rented out by the hour." },
    { id: "boring", at: 42.25, text: "Boring... invisible... the kind of thing that got him a magazine cover calling it a risky bet, while Wall Street just wanted him to mind the store." },
    { id: "y2013", at: 49.9, text: "Then 2013 hit." },
    { id: "cia", at: 51.4, text: "And the CIA, an agency that literally keeps secrets for a living, handed a six-hundred-million-dollar contract... to a bookstore, to keep them." },
    { id: "later", at: 59.95, text: "Twelve years later..." },
    { id: "outage", at: 61.0, text: "one glitch in Virginia, and Snapchat, Venmo, even Alexa went dark." },
    { id: "same", at: 65.5, text: "One landlord. Lights out." },
    { id: "loop", at: 67.8, text: "And at this point, that's basically just how the internet works." },
    { id: "signoff", at: 71.7, voice: "signoff", text: "Let's go!" },
  ],

  // 4. MUSIC. One generated track, re-cut on its beat grid so the energy follows the story.
  music: {
    prompt: "Dark cinematic thriller synth-bass instrumental, steady 120 BPM, A minor: sparse analog pulse, beat enters at 8 seconds, lighter groove at 16, hard drive at 24, full stop then slam at 32, quiet pulse at 44, rebuild at 52, eerie drone at 62, push at 68, final hit at 76. No vocals, no lead melody that fights a narrator.",
    bpm: 120,
    edit: [
      { src: 16, at: 0, dur: 6.0 },                                              // hook: groove
      { src: 22, at: 5.98, dur: 3.5, lowpass: 320, gain: -11, ride: -2 },         // quote: ducked under water
      { src: 32, at: 9.46, dur: 7.0, ride: 1 },                                   // DROP on the name
      { src: 24, at: 16.44, dur: 8.0, gain: 1 },                                  // 1999: the party
      { src: 40, at: 24.42, dur: 5.9, fadeOut: 0.06 },                            // the party gets louder, then nothing
      { src: 32, at: 30.92, dur: 3.6, gain: 1, ride: 1.5 },                       // "stopped": slam
      { src: 36, at: 34.5, dur: 7.6 },                                            // went the other way
      { src: 56, at: 42.1, dur: 7.4, lowpass: 900, gain: -2, fadeOut: 0.25, ride: -3 }, // boring
      { src: 32, at: 50.0, dur: 9.7, gain: 1, ride: 1.5 },                        // 2013: silence, then slam
      { src: 60, at: 59.68, dur: 4.0, gain: -2, ride: -2.5 },                     // 12 years later
      { src: 24, at: 63.66, dur: 1.2, gain: -3, fadeOut: 0.05 },
      { src: 52, at: 64.9, dur: 2.9, gain: 2, ride: -1.5 },                       // lights out: almost nothing
      { src: 40, at: 67.72, dur: 3.9, fadeOut: 0.08 },                            // how the internet works
      { src: 72, at: 71.62, dur: 1.38, fadeOut: 0.3 },                            // logo stinger
    ],
  },

  // 5. CAPTION KEYWORDS
  highlights: {
    cia: "red", secrets: "yellow", landlord: "yellow", internet: "cyan", rents: "red", due: "red", bet: "yellow", wall: "cyan", street: "cyan", drop: "red",
    rich: "yellow", puppet: "yellow", millions: "red", billions: "yellow", party: "yellow", assumption: "yellow", music: "cyan", never: "yellow",
    wreckage: "red", other: "yellow", nobody: "yellow", computers: "cyan", boring: "red", invisible: "cyan", risky: "red", store: "yellow", mind: "yellow",
    keeps: "yellow", handed: "cyan", bookstore: "yellow", glitch: "red", virginia: "cyan", dark: "red", point: "cyan", works: "yellow",
  },
  brand: { name: "", showName: false },

  // 6. SHOT LIST. `scene` = a component in src/scenes, everything swappable is in props.
  shots: [
    // ---- HOOK
    { cue: "This is the man", scene: "Dossier", caption: false, in: "cut",
      props: { portraits: [{ img: "portrait-main.cut", on: "this" }, { img: "portrait-warm.cut", on: "the man", s: 1.09 }], type: "THIS IS THE MAN",
        tags: [{ label: "CLIENT?", img: "cia" }, { label: "1999?", img: "nasdaq" }, { label: "PLACE?", img: "racks" }],
        readout: ["NAME: ?????", "ROLE: ?????", "CLIENT: C.I.A."], code: ["//SUBJECT_LOCATED(TRUE)", "//CONTRACT_600M(VALID)", "//IDENTITY(WITHHELD)"] }, sfx: [{ id: "tape", gain: -6 }] },
    { cue: "the CIA", scene: "Clip", in: "rgb", caption: false, props: { src: "img/cia", grade: "bw", pos: "66% 72%", zoom: 1.5, keyword: "THE CIA", on: "cia" }, sfx: [{ id: "hit" }] },
    { cue: "pays to", scene: "Clip", in: "whipL", props: { src: "clips/bill-details", grade: "archive", zoom: 1.15 }, sfx: [{ id: "whoosh" }] },
    { cue: "keep its", scene: "Clip", in: "cut", props: { src: "img/rack-close", grade: "teal", zoom: 1.1, pos: "50% 45%" } },
    { cue: "secrets", scene: "Clip", in: "punch", caption: false, props: { src: "img/vault.png", tall: true, grade: "archive", pos: "100% 70%", zoom: 1.55, keyword: "SECRETS SAFE", on: "secrets" }, sfx: [{ id: "breaker" }] },
    { cue: "And hes basically", scene: "PaperWords", in: "flash", caption: false,
      props: { items: [{ text: "AND", on: "and", size: 250, x: 0, y: -40, color: "red", black: true }, { text: "he's", on: "hes", size: 74, x: -300, y: 150 }, { text: "basically", on: "basically", size: 74, x: 250, y: 150 }], slit: { clip: "smoke-man", on: "basically" } } },
    { cue: "the landlord", scene: "Noir", in: "rgb", caption: false, props: { clip: "smoke-man", title: ["The", "Landlord"], sub: "of the internet", subOn: "internet" }, sfx: [{ id: "keys", off: 0.05 }] },

    // ---- NAME + SLIPPERY SLIDE
    { cue: "His names", scene: "NameBanner", in: "rgb", caption: false, props: { ribbon: "HIS NAME'S", name: ["Jeff", "Bezos"], nameOn: "jeff", img: "portrait-warm.cut" }, sfx: [{ id: "riser", off: -0.06, gain: -6 }, { id: "hit-hero" }] },
    { cue: "And the bet that made", scene: "Warp", in: "spin", caption: false,
      props: { img: "portrait-2005.cut", bg: "img/rack-tech", tiles: ["nasdaq", "rack-close", "cia-wide", "bookstore"], cardOn: "made him", lines: [{ text: "MOST", on: "most" }, { text: "POWERFUL", on: "powerful" }, { text: "MAN", on: "man" }] }, sfx: [{ id: "whoosh-big", on: "made him" }] },
    { cue: "on the internet", scene: "HalftoneEarth", in: "punch", caption: false, props: { img: "earth.png", small: "on the", word: "INTERNET" }, sfx: [{ id: "modem", on: "internet", gain: 5 }] },
    { cue: "is the same bet", scene: "Corkboard", in: "whipU",
      props: { photos: [{ img: "handshake", on: "is" }, { img: "portrait-wide", on: "same" }], notes: ["who pays him?", "$600 million", "WHY HIM?", "1999", "follow the $"] }, sfx: [{ id: "photo", on: "is" }, { id: "photo", on: "same" }] },
    { cue: "Wall Street", scene: "Clip", in: "cut", props: { src: "img/wall-st-sign", grade: "bw", zoom: 1.1 }, sfx: [{ id: "shutter" }] },
    { cue: "wanted him to", scene: "Clip", in: "cut", props: { src: "img/floor-bw", grade: "bw", zoom: 1.5, shake: 1.2, pos: "56% 40%" } },
    { cue: "drop", scene: "Clip", in: "punch", caption: false, props: { src: "img/portrait-2005", grade: "threshold", pos: "50% 25%", keyword: "DROP", keywordColor: "red", fall: true, zoom: 1.12 }, sfx: [{ id: "hit" }] },

    // ---- THE PARTY
    { cue: "Back in 1999", scene: "Rolodex", in: "flash", caption: false, props: { from: 1994, to: 1999, startOn: "back", endOn: "1999" }, sfx: [{ id: "flap", on: "back" }, { id: "flap", on: "in", gain: -1 }, { id: "flap", on: "1999" }] },
    { cue: "every company with", scene: "DotComs", in: "flash", caption: "low", props: { every: 8, sites: [{ name: "etoys.com", note: "IPO May 1999" }, { name: "webvan.com", note: "IPO November 1999" }, { name: "theglobe.com", note: "IPO November 1998" }, { name: "garden.com", note: "IPO September 1999" }, { name: "drkoop.com", note: "IPO June 1999" }] }, sfx: [{ id: "shutter" }, { id: "shutter", off: 0.53, gain: -2 }, { id: "shutter", off: 1.07, gain: -2 }] },
    { cue: "was getting rich", scene: "Clip", in: "rgb", caption: false, props: { src: "clips/bills-fall", grade: "archive", keyword: "GETTING RICH", serif: true, zoom: 1.1 }, sfx: [{ id: "bills" }] },
    { cue: "A sock puppet", scene: "SockTv", in: "whipR", caption: false, props: { words: [{ text: "SOCK PUPPET", on: "sock" }, { text: "SUPER BOWL AD", on: "super" }], note: "JANUARY 2000 / $1.2 MILLION", noteOn: "ad" }, sfx: [{ id: "whoosh" }, { id: "laugh", on: "super" }] },
    { cue: "companies losing", scene: "Clip", in: "whipL", caption: false, props: { src: "clips/bills-burn", grade: "archive", keyword: "LOSING MILLIONS", serif: true, zoom: 1.1 } },
    { cue: "were worth", scene: "SlotMoney", in: "punch", caption: false, props: { clip: "bill-counter", amount: "$1,000,000,000", small: "billions", smallOn: "billions" }, sfx: [{ id: "register" }] },
    { cue: "and the whole party", scene: "ScreenWall", in: "rgb", caption: false, props: { screens: ["clips/party", "img/nasdaq", "clips/ticker", "clips/bills-fall", "img/floor-tall", "clips/dj", "clips/office-party", "img/webvan"], words: [{ text: "WHOLE", on: "whole", y: -250, x: -120 }, { text: "PARTY", on: "party", y: 250, x: 60 }] }, sfx: [{ id: "tape", gain: -4 }] },
    { cue: "was basically running", scene: "Clip", in: "cut", props: { src: "clips/party", grade: "archive", zoom: 1.1 } },
    { cue: "on the assumption", scene: "Clip", in: "cut", props: { src: "clips/crossing", grade: "archive", zoom: 1.2 } },
    { cue: "that the music", scene: "Clip", in: "whipU", props: { src: "clips/dj", grade: "archive", zoom: 1.15, pos: "18% 60%" }, sfx: [{ id: "whoosh" }] },
    { cue: "would never", scene: "Clip", in: "punch", caption: false, props: { src: "clips/office-party", grade: "red", zoom: 1.12, keyword: "NEVER STOP", on: "never" }, sfx: [{ id: "riser", on: "end", off: -0.04, gain: -3 }] },

    // ---- THE CRASH, AND THE OTHER WAY
    { cue: "Then it", scene: "Jenga", in: "cut", caption: false, props: { bg: "img/nasdaq", rows: [".COM", ".COM", ".COM", ".COM", ".COM", ".COM", ".COM", ".COM", ".COM", ".COM"], hold: 0, lines: [{ text: "THEN IT", on: "then" }, { text: "STOPPED", on: "stopped" }] }, sfx: [{ id: "hit-hero", on: "stopped" }, { id: "blocks", on: "stopped", off: 0.12 }] },
    { cue: "Amazons stock", scene: "HousingGraph", in: "flash", caption: false, props: { top: "AMAZON'S", bottom: "STOCK", clip: "ticker", topOn: "amazons", bottomOn: "stock", panOn: "fell", words: [{ text: "fell", on: "fell" }, { text: "94", on: "ninety-four" }, { text: "percent", on: "percent" }] }, sfx: [{ id: "hit-soft", on: "amazons", gain: 2 }, { id: "whoosh", on: "fell", gain: 3 }] },
    { cue: "And Bezos looked", scene: "ScreenWall", in: "rgb", caption: false, props: { screens: ["img/nasdaq", "clips/dominoes", "clips/bills-burn", "clips/ticker", "img/webvan", "img/floor-wide", "clips/code", "img/floor-bw"], portrait: "portrait-main.cut", label: "JEFF BEZOS", labelOn: "bezos" }, sfx: [{ id: "hit", on: "looked" }] },
    { cue: "at the wreckage", scene: "Clip", in: "cut", props: { src: "clips/dominoes", grade: "bw", zoom: 1.1 } },
    { cue: "went the other way", scene: "Strips", in: "whipR", props: { img: "portrait-2005.cut", crowd: "station" }, sfx: [{ id: "whoosh-big" }] },
    { cue: "and built something", scene: "Clip", in: "cut", props: { seq: [{ src: "img/racks", on: "and", pos: "40% 50%" }, { src: "img/rack-tech", on: "something", pos: "50% 50%" }], grade: "teal", zoom: 1.08 }, sfx: [{ id: "shutter", on: "something" }] },
    { cue: "nobody asked for", scene: "PaperWords", in: "flash", caption: false, props: { items: [{ text: "NOBODY", on: "nobody", size: 240, x: 0, y: -50, black: true, color: "red" }, { text: "asked for", on: "asked", size: 110, x: 0, y: 120 }] }, sfx: [{ id: "hit-soft", gain: 3 }] },
    { cue: "Amazons own computers", scene: "Clip", in: "whipL", props: { seq: [{ src: "img/rack-close", on: "amazons", pos: "50% 60%" }, { src: "img/racks", on: "computers", pos: "20% 50%" }], grade: "archive", zoom: 1.12 }, sfx: [{ id: "servers", gain: 6 }] },
    { cue: "rented out by", scene: "Highlight", in: "whipL", caption: false, props: { phrase: "rented out by the hour", on: "rented", pages: [["The idea was simple. Spare computers,", ".", "Pay for what you use. Switch it off when you are done."], ["No servers to buy. No building to run. Just someone else's machines,", ",", "and one company holding the keys."]] }, sfx: [{ id: "pen", on: "rented", gain: -3 }] },

    // ---- BORING
    { cue: "Boring", scene: "RedBook", in: "rgb", caption: false, props: { icon: "rack", title: ["SERVERS", "FOR RENT"], labels: [{ text: "Boring", on: "boring" }, { text: "Invisible", on: "invisible" }] }, sfx: [{ id: "book", gain: -4 }] },
    { cue: "the kind of thing", scene: "Clip", in: "cut", props: { src: "img/portrait-2005", grade: "threshold", pos: "50% 25%", zoom: 1.2 } },
    { cue: "that got him", scene: "Magazine", in: "whipU", caption: false, props: { img: "portrait-2005.cut", masthead: "THE WEEKLY", date: "NOVEMBER 2006", lines: ["Amazon's", "Risky Bet"], on: "risky", source: "Cover line: BusinessWeek, 13 November 2006" }, sfx: [{ id: "newspaper", on: "magazine" }, { id: "pen", on: "risky" }] },
    { cue: "while Wall Street", scene: "Clip", in: "cut", props: { src: { portrait: "img/floor-tall", landscape: "img/floor-wide" }, grade: "bw", zoom: 1.15 } },
    { cue: "just wanted him", scene: "Clip", in: "cut", props: { src: "clips/inventory", grade: "archive", zoom: 1.1 } },
    { cue: "to mind the store", scene: "Clip", in: "whipL", props: { src: "img/bookstore", grade: "archive", zoom: 1.12, pos: "40% 50%" }, sfx: [{ id: "riser", on: "end", off: 0.35 }] },

    // ---- 2013
    { cue: "Then 2013", scene: "Year", in: "cut", caption: false, props: { year: "2013", on: "2013", clip: "code" }, sfx: [{ id: "hit-hero", on: "2013" }] },
    { cue: "And the CIA", scene: "Clip", in: "flash", caption: false, props: { src: "img/cia", grade: "archive", pos: "66% 72%", zoom: 1.7, keyword: "THE CIA", keywordColor: "red", on: "cia" }, sfx: [{ id: "hit", on: "cia" }] },
    { cue: "an agency that", scene: "Clip", in: "whipU", props: { src: "clips/screens4", grade: "night", zoom: 1.1 } },
    { cue: "literally keeps", scene: "Clip", in: "cut", props: { src: "img/vault.png", tall: true, grade: "bw", zoom: 1.12, pos: "50% 62%" }, sfx: [{ id: "typewriter", gain: -2 }] },
    { cue: "for a living", scene: "Clip", in: "cut", props: { src: "clips/monitors", grade: "teal", zoom: 1.02, pos: "50% 18%" } },
    { cue: "handed a", scene: "SlotMoney", in: "punch", caption: false, props: { clip: "bill-counter", amount: "$600,000,000", small: "contract", smallOn: "contract" }, sfx: [{ id: "register" }] },
    { cue: "to a bookstore", scene: "Newspaper", in: "punch", caption: false, props: { headline: ["The CIA Hired", "a Bookstore."], on: "bookstore", kicker: "UP TO $600 MILLION.", clips: [{ img: "cia", title: "CIA Picks Amazon to Build Its Cloud", date: "2013" }, { img: "bookstore", title: "Judge Backs Amazon After IBM Protest", date: "OCTOBER 2013" }], stamp: "HIRED" }, sfx: [{ id: "newspaper" }, { id: "stamp", on: "bookstore" }] },
    { cue: "to keep them", scene: "Clip", in: "rgb", props: { src: "img/rack-close", grade: "night", zoom: 1.3, pos: "50% 55%" }, sfx: [{ id: "keys" }] },

    // ---- LIGHTS OUT
    { cue: "Twelve years later", scene: "Typed", in: "flash", caption: false, props: { text: "12 years later...", bg: "paper", endOn: "later" }, sfx: [{ id: "typewriter", gain: 3 }] },
    { cue: "one glitch in", scene: "Clip", in: "rgb", caption: false, props: { src: "img/ashburn", grade: "night", zoom: 1.3, pos: "40% 65%", shake: 0.5, headline: { date: "OCTOBER 20, 2025", mark: "Amazon's Cloud", rest: "Goes Down in Virginia" } }, sfx: [{ id: "hit", gain: -3 }, { id: "pen", off: 0.15, gain: -3 }] },
    { cue: "and Snapchat", scene: "Blackout", in: "cut", caption: false, props: { tenants: [{ name: "SNAPCHAT", on: "snapchat" }, { name: "VENMO", on: "venmo" }, { name: "ALEXA", on: "alexa" }], allOn: "dark" }, sfx: [{ id: "breaker", on: "snapchat", off: 0.2, gain: -4 }, { id: "breaker", on: "venmo", off: 0.2, gain: -4 }, { id: "breaker", on: "alexa", off: 0.2, gain: -4 }, { id: "powerdown", on: "dark" }] },
    { cue: "One landlord", scene: "Clip", in: "cut", caption: false, props: { src: "img/portrait-main", tall: true, grade: "archive", pos: "50% 20%", zoom: 1.08, typed: "one landlord", typedOn: "one" }, sfx: [{ id: "hit-soft" }] },
    { cue: "Lights out", scene: "Clip", in: "rgb", caption: false, props: { src: "clips/night-city", grade: "night", zoom: 1.1, typed: "lights out", typedOn: "lights", fadeOut: 0.5 }, sfx: [{ id: "hit" }] },
    { cue: "And at this point", scene: "Cradle", in: "flash", props: { tint: "#1f3b82" }, sfx: [{ id: "cradle" }] },
    { cue: "thats basically", scene: "Clip", in: "cut", props: { src: "img/phone-night", grade: "archive", zoom: 1.1 } },
    { cue: "how the", scene: "Clip", in: "cut", props: { src: "img/ashburn", grade: "archive", zoom: 1.2, pos: "40% 65%" } },
    { cue: "internet works", scene: "Clip", in: "cut", props: { src: "img/racks", grade: "archive", zoom: 1.15, pos: "40% 50%", fadeOut: 0.55 } },
    { cue: "@71.62", scene: "Logo", in: "cut", caption: false, props: {}, sfx: [{ id: "hit-hero", gain: -3 }] },
  ],
};
export default subject;
