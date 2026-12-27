/** The films every tool has to make. Plain data: scene.js draws it, the adapters only place the media. */
import { execFileSync } from 'node:child_process';
import { copyFileSync, constants, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

export const HERE = import.meta.dirname;
export const WORK = process.env.BENCH_WORK ?? join(HERE, '.work');
export const FPS = 30;
export const W = 1920;
export const H = 1080;
export const ASSETS = join(WORK, 'assets');

const f = (s) => Math.round(s * FPS) / FPS;
const expand = (p) => p.replace(/^~/, homedir());
const media = () => JSON.parse(readFileSync(process.env.BENCH_MEDIA ?? join(HERE, 'media.json'), 'utf8'));

/** Clone (no extra disk on APFS) a source into the assets folder and return its name. */
function asset(path) {
  const from = expand(path);
  const name = basename(from).replace(/\s+/g, '_');
  mkdirSync(ASSETS, { recursive: true });
  if (!existsSync(join(ASSETS, name))) copyFileSync(from, join(ASSETS, name), constants.COPYFILE_FICLONE);
  return name;
}

/** Two music beds, so "change the music" has something to change to. */
function music(n) {
  const name = `music${n}.wav`;
  mkdirSync(ASSETS, { recursive: true });
  if (!existsSync(join(ASSETS, name))) {
    const [a, b, c] = n === 1 ? [110, 165, 220] : [98, 147, 247];
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc='0.08*sin(2*PI*${a}*t)+0.05*sin(2*PI*${b}*t)*(0.5+0.5*sin(2*PI*2*t))+0.04*sin(2*PI*${c}*t)*exp(-4*mod(t\\,0.5))':s=48000:d=60`, '-ac', '2', join(ASSETS, name)]);
  }
  return name;
}

/** Cuts, punch-ins and word captions from a real talking clip. */
function talk({ captions, bed }) {
  const m = media().talk;
  const edit = JSON.parse(readFileSync(expand(m.edit), 'utf8'));
  const src = asset(m.source);
  let t = 0;
  const cuts = edit.segments.map((s, i) => {
    const dur = f(s.to - s.from);
    const cut = { src, from: s.from, start: f(t), dur, zoom: i % 2 ? 1.15 : 1 };
    t += dur;
    return cut;
  });
  const groups = [];
  if (captions) {
    for (const w of edit.words) {
      const g = groups.at(-1);
      if (g && g.words.length < 4 && w.s - g.words.at(-1).e < 0.35) g.words.push(w);
      else groups.push({ words: [w] });
    }
    groups.forEach((g, i) => Object.assign(g, { start: g.words[0].s, end: Math.min(groups[i + 1]?.words[0].s ?? t, g.words.at(-1).e + 0.4) }));
  }
  return { cuts, dur: f(t), groups, music: bed };
}

export function film(id) {
  const base = { id, fps: FPS, width: W, height: H, videos: [], audios: [] };
  if (id === 'launch') return { ...base, scene: 'launch', dur: 20, audios: [{ src: music(1), from: 0, start: 0, dur: 20, gain: 1 }] };
  if (id === 'roughcut' || id === 'talk' || id === 'music') {
    const k = talk({ captions: id !== 'roughcut', bed: id === 'roughcut' ? undefined : music(id === 'music' ? 2 : 1) });
    return {
      ...base, scene: id === 'roughcut' ? 'plain' : 'talk', dur: k.dur, groups: k.groups, cuts: k.cuts,
      videos: k.cuts.map(({ zoom, ...c }) => ({ ...c, zoom })),
      audios: [...k.cuts.map((c) => ({ src: c.src, from: c.from, start: c.start, dur: c.dur, gain: 1 })), ...(k.music ? [{ src: k.music, from: 0, start: 0, dur: k.dur, gain: 0.5 }] : [])],
    };
  }
  if (id === 'grade4k') {
    const c = media().four_k.map(asset);
    const shots = c.map((src, i) => ({ src, from: 1, start: i * 4.5, dur: 5, role: 'shot' }));
    const pips = c.map((_, i) => ({ src: c[(i + 2) % 4], from: 4, start: i * 4.5 + 0.5, dur: 4, role: 'pip' }));
    return { ...base, scene: 'grade4k', dur: 18.5, videos: [...shots, ...pips], audios: [{ src: music(1), from: 0, start: 0, dur: 18.5, gain: 1 }] };
  }
  if (id === 'wall') return { ...base, scene: 'wall', dur: 12, videos: media().wall.map((p) => ({ src: asset(p), from: 1, start: 0, dur: 12 })), audios: [{ src: music(2), from: 0, start: 0, dur: 12, gain: 1 }] };
  throw new Error(`No film ${id}`);
}

export const FILMS = {
  launch: 'Motion graphics: 260 particles, blur, 3D cards, kinetic type',
  talk: 'Talking head: 11 cuts, punch-ins, word-timed captions, music',
  music: 'Edit: swap the music on the finished talk',
  grade4k: '4K camera footage: grade, crossfades, 3D picture-in-picture, grain',
  wall: '16 videos on screen at once under a 3D camera move',
  roughcut: 'Edit: cut the talk down, no graphics',
};
