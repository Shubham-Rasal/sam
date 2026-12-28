/**
 * A storyboard the person can edit in the chat (MCP Apps, extension io.modelcontextprotocol/ui).
 *
 * - `show_storyboard` writes the plan to a JSON file and points at an HTML view. Apps that draw MCP Apps show it
 *   inline: frames, order, in and out points, notes. Other clients get the same plan as text.
 * - The view edits that file through tools only it calls, so the file is always what the person last saw.
 * - `read_storyboard` gives Claude the result: what is kept, in which order, and what the person changed.
 *
 * The person can pin comments to a spot in the picture, a moment, or some of the words. read_storyboard hands them to
 * Claude with the frame they point at, the spot drawn on it.
 *
 * Frames and previews travel as base64 through the view's own calls: they never enter the conversation, and the
 * view needs no network access.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { wordsIn } from './cut.js';
import { expand, need, probe, run, TO_JPEG } from './media.js';
import { errorResult, type CallToolResult } from './tasks.js';
import { round, type Word } from './transcript.js';

export const UI_EXTENSION = 'io.modelcontextprotocol/ui';
export const VIEW_URI = 'ui://sam/storyboard.html';
const VIEW_MIME = 'text/html;profile=mcp-app';
const VIEW_FILE = join(import.meta.dirname, '..', 'views', 'storyboard.html');
const KIND = 'sam-storyboard';
/** Longest preview the view can play, s. */
const PREVIEW_MAX = 20;
const MIN_SHOT = 0.2;

export interface Comment {
  id: string;
  text: string;
  /** The moment it is about, on the clip's clock, so trimming the shot does not move it. */
  at?: number;
  /** The spot, as fractions of the picture: x, y, width, height. Width and height 0 is a point. */
  box?: [number, number, number, number];
  /** Words it is about: their times on the clip's clock, and where they are in the shot's text (not set once trimmed out). */
  words?: { text: string; from?: number; to?: number; index?: number };
}

export interface Shot {
  id: string;
  label?: string;
  /** Footage: a clip and the stretch of it to keep, on the source clock. */
  source?: string;
  from?: number;
  to?: number;
  /** A shot with no footage yet (a drawn scene, a title card): how long it lasts, and a still if there is one. */
  duration?: number;
  image?: string;
  /** What is said or shown. */
  text?: string;
  /** What will be done to it: effect, graphic, caption, b-roll. */
  note?: string;
  comments?: Comment[];
  dropped?: boolean;
}

export interface Board {
  kind: typeof KIND;
  /** Goes up on every write, so a view that is behind cannot overwrite a newer plan. */
  rev: number;
  status: 'draft' | 'approved';
  title: string;
  aspect?: string;
  /** Shape of the footage, width / height. */
  ratio: number;
  wordsJson?: string;
  /** The clip those words belong to. */
  wordsSource?: string;
  /** Length of each clip, s. */
  lengths: Record<string, number>;
  shots: Shot[];
  /** The plan as Claude made it, to say what the person changed and to go back to. */
  proposed: Shot[];
}

export const shotLength = (s: Shot) => (s.from !== undefined && s.to !== undefined ? s.to - s.from : s.duration ?? 0);
const kept = (b: Board) => b.shots.filter((s) => !s.dropped);
const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

export function readBoard(path: string): Board {
  const f = expand(path);
  if (!existsSync(f)) throw new Error(`Not found: ${f}`);
  let b: any;
  try { b = JSON.parse(readFileSync(f, 'utf8')); } catch { /* said below */ }
  if (b?.kind !== KIND) throw new Error(`${f} is not a storyboard`);
  return b;
}

function writeBoard(path: string, b: Board) {
  mkdirSync(dirname(path), { recursive: true });
  const part = `${path}.${process.pid}.part`;
  writeFileSync(part, JSON.stringify(b, null, 1));
  renameSync(part, path);
}

function wordsOf(path: string | undefined): Word[] {
  if (!path || !existsSync(path)) return [];
  const j = JSON.parse(readFileSync(path, 'utf8'));
  return Array.isArray(j) ? j : j.words ?? [];
}

const said = (words: Word[], from: number, to: number) => wordsIn(words, from, to).map((w) => w.w).join(' ');

/** Tie comments on words to the clip's clock, and find those words again in the shot as it is now. */
function placeComments(now: Shot, before: Shot, words: Word[]): Comment[] | undefined {
  // The transcript's words of a shot, unless its text was written by hand and does not follow them.
  const spoken = (s: Shot) => {
    const w = s.from !== undefined ? wordsIn(words, s.from, s.to!) : [];
    return w.length && w.map((x) => x.w).join(' ') === s.text ? w : undefined;
  };
  const shown = spoken(before), mine = spoken(now);
  const out = (now.comments ?? []).map((c) => {
    if (!c.words) return c;
    const q = { ...(before.comments?.find((x) => x.id === c.id)?.words ?? c.words) };
    const n = q.text.split(' ').length;
    // A new comment counts words in the text the person was looking at.
    const picked = q.from === undefined && q.index !== undefined ? shown?.slice(q.index, q.index + n) : undefined;
    if (picked?.length && picked.map((w) => w.w).join(' ') === q.text) {
      q.from = picked[0].s;
      q.to = picked[picked.length - 1].e;
    }
    if (q.from !== undefined) {
      const i = mine?.findIndex((w) => w.s === q.from) ?? -1;
      q.index = i >= 0 && i + n <= mine!.length ? i : undefined;
    }
    return { ...c, words: q };
  });
  return out.length ? out : undefined;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** What a comment points at, for Claude. */
function target(c: Comment, s: Shot): string {
  const out: string[] = [];
  if (c.words) out.push(`on the words "${c.words.text}"${c.words.from !== undefined ? ` (${c.words.from}-${c.words.to} in the clip)` : ''}`);
  if (c.box) {
    const [x, y, w, h] = c.box;
    out.push(w || h ? `on the area ${pct(x)}-${pct(x + w)} across, ${pct(y)}-${pct(y + h)} down the picture` : `on the spot ${pct(x)} across, ${pct(y)} down the picture`);
  }
  if (c.at !== undefined && s.from !== undefined) out.push(`at ${round(c.at, 2)} s in the clip, ${round(c.at - s.from, 2)} s into the shot`);
  const t = c.at ?? c.words?.from;
  if (t !== undefined && s.from !== undefined && (t < s.from - 0.05 || t > s.to! + 0.05)) out.push('which is now trimmed out');
  return out.join(', ');
}

const shotName = (b: Board, s: Shot) => `shot ${b.proposed.findIndex((p) => p.id === s.id) + 1}${s.label ? ` (${s.label})` : ''}`;

/** Every comment on a shot that is still in, numbered through the storyboard. */
const comments = (b: Board) => kept(b).flatMap((s) => (s.comments ?? []).map((c) => ({ s, c, line: `${shotName(b, s)}, ${target(c, s)}: ${c.text}` })));

/** What the person did to the plan, in words. Shots are numbered as Claude proposed them. */
export function edits(b: Board): string[] {
  const out: string[] = [];
  const number = new Map(b.proposed.map((s, i) => [s.id, i + 1]));
  const was = new Map(b.proposed.map((s) => [s.id, s]));
  const name = (s: Shot) => shotName(b, s);
  const order = kept(b).map((s) => number.get(s.id)!);
  if (order.some((n, i) => i > 0 && n < order[i - 1])) out.push(`new order: ${order.join(', ')}`);
  for (const s of b.shots) {
    const p = was.get(s.id)!;
    if (s.dropped && !p.dropped) out.push(`dropped ${name(s)}`);
    if (!s.dropped && p.dropped) out.push(`brought back ${name(s)}`);
    if (s.from !== p.from || s.to !== p.to) out.push(`trimmed ${name(s)} from ${p.from}-${p.to} to ${s.from}-${s.to}`);
    if ((s.note ?? '') !== (p.note ?? '')) out.push(s.note ? `note on ${name(s)}: ${s.note}` : `removed the note on ${name(s)}`);
  }
  return out;
}

const changes = (b: Board) => [...edits(b), ...comments(b).map((x) => `comment on ${x.line}`)];

function describe(b: Board): string {
  const shots = kept(b);
  return shots.map((s, i) => {
    const where = s.from !== undefined ? `${s.from}-${s.to}` : `${s.duration} s`;
    return `${i + 1}. ${s.label ? `${s.label}, ` : ''}${where}${s.text ? `: "${s.text}"` : ''}${s.note ? `\n   ${s.note}` : ''}`;
  }).join('\n');
}

const summary = (b: Board) => {
  const n = kept(b).length;
  return `${n} shot${n === 1 ? '' : 's'}, ${clock(kept(b).reduce((t, s) => t + shotLength(s), 0))}`;
};

function boardResult(path: string, b: Board, head: string, extra: Record<string, unknown> = {}): CallToolResult {
  const { proposed: _, ...board } = b; // Claude wrote it: no need to send it back twice
  return { content: [{ type: 'text', text: head }], structuredContent: { path, board, changes: changes(b), ...extra } };
}

// ---------------------------------------------------------------- pictures
const pictures = new Map<string, string>();

/** A small JPEG of a shot as a data URI: 40 % of the way in, past any blink or blur on the cut. */
const stillAt = (s: Shot) => round(s.from! + shotLength(s) * 0.4);
async function picture(s: Shot): Promise<string | undefined> {
  const file = s.image ?? s.source;
  if (!file || !existsSync(file)) return undefined;
  const at = s.image ? 0 : stillAt(s);
  const key = `${file}|${statSync(file).mtimeMs}|${at.toFixed(2)}`;
  const had = pictures.get(key);
  if (had) return had;
  const tmp = mkdtempSync(join(tmpdir(), 'sam-board-'));
  try {
    const img = join(tmp, 'f.jpg');
    await run(need('ffmpeg'), ['-hide_banner', '-y', ...(s.image ? [] : ['-ss', at.toFixed(3)]), '-i', file, '-frames:v', '1', '-vf', `scale=480:-2${TO_JPEG}`, '-q:v', '5', img]);
    const uri = `data:image/jpeg;base64,${readFileSync(img).toString('base64')}`;
    if (pictures.size >= 300) pictures.delete(pictures.keys().next().value!);
    pictures.set(key, uri);
    return uri;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The frame a comment points at, with the spot drawn on it: a box, or a small square round a point. */
async function marked(s: Shot, c: Comment): Promise<Record<string, unknown> | undefined> {
  const file = s.image ?? s.source;
  if (!file || !existsSync(file) || (!c.box && c.at === undefined)) return undefined;
  const still = Boolean(s.image);
  let [x, y, w, h] = c.box ?? [0, 0, 0, 0];
  let size = `${w}*iw:h=${h}*ih`;
  let corner = `x=${x}*iw:y=${y}*ih`;
  if (c.box && !w && !h) {
    corner = `x=${x}*iw-0.035*iw:y=${y}*ih-0.035*iw`;
    size = '0.07*iw:h=0.07*iw';
  }
  const draw = c.box ? `,drawbox=${corner}:w=${size}:color=white:t=8,drawbox=${corner}:w=${size}:color=red:t=4` : '';
  const last = Math.max(0, (await probe(file)).duration - 0.05);
  const tmp = mkdtempSync(join(tmpdir(), 'sam-board-'));
  try {
    const img = join(tmp, 'f.jpg');
    await run(need('ffmpeg'), ['-hide_banner', '-y', ...(still ? [] : ['-ss', Math.min(c.at ?? stillAt(s), last).toFixed(3)]), '-i', file, '-frames:v', '1', '-vf', `scale=960:-2${draw},scale=iw:ih${TO_JPEG}`, '-q:v', '4', img]);
    return { type: 'image', data: readFileSync(img).toString('base64'), mimeType: 'image/jpeg' };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** A light copy of one shot with sound, base64 MP4. */
async function preview(s: Shot): Promise<{ data: string; seconds: number }> {
  if (!s.source || s.from === undefined) throw new Error('This shot has no footage to play.');
  const seconds = Math.min(PREVIEW_MAX, shotLength(s));
  const tmp = mkdtempSync(join(tmpdir(), 'sam-board-'));
  try {
    const out = join(tmp, 'p.mp4');
    await run(need('ffmpeg'), ['-hide_banner', '-y', '-ss', s.from.toFixed(3), '-i', s.source, '-t', seconds.toFixed(3), '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', "scale='if(gt(iw,ih),-2,360)':'if(gt(iw,ih),360,-2)',fps=30,format=yuv420p", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30',
      '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-movflags', '+faststart', out]);
    return { data: readFileSync(out).toString('base64'), seconds: round(seconds, 2) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- tools
const shotInput = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/).optional().describe('Default: s1, s2, ...'),
  label: z.string().max(80).optional().describe('What the shot is for, in a few words: "Hook", "The number"'),
  source: z.string().optional().describe('Clip, when it is not the storyboard\'s source'),
  from: z.number().min(0).optional().describe('Start in the clip, s'),
  to: z.number().positive().optional().describe('End in the clip, s'),
  duration: z.number().positive().optional().describe('Length of a shot with no footage, s'),
  image: z.string().optional().describe('A still that stands for a shot with no footage'),
  text: z.string().max(2000).optional().describe('What is said or shown. Leave out for footage with words_json: it is filled in from the words'),
  note: z.string().max(600).optional().describe('What you will do to it: punch-in, graphic, b-roll, sound. The person can edit this'),
});

const editInput = z.object({
  id: z.string(),
  from: z.number().min(0).optional(),
  to: z.number().positive().optional(),
  note: z.string().max(600).optional(),
  dropped: z.boolean().optional(),
  comments: z.array(z.object({
    id: z.string().regex(/^[\w-]{1,40}$/),
    text: z.string().trim().min(1).max(600),
    at: z.number().min(0).optional(),
    box: z.tuple([z.number(), z.number(), z.number(), z.number()]).refine((b) => b.every((v) => v >= 0) && b[0] + b[2] <= 1.001 && b[1] + b[3] <= 1.001, 'outside the picture').optional(),
    words: z.object({ text: z.string().min(1).max(2000), index: z.number().int().min(0).optional() }).optional(),
  })).max(30).optional().describe('Every comment on the shot. Leave out to keep them as they are'),
});

export function registerStoryboard(mcp: McpServer) {
  mcp.registerResource('storyboard', VIEW_URI, { title: 'Sam storyboard', mimeType: VIEW_MIME }, async () => ({
    contents: [{ uri: VIEW_URI, mimeType: VIEW_MIME, text: readFileSync(VIEW_FILE, 'utf8'), _meta: { ui: { prefersBorder: true } } }],
  }));

  function tool<S extends z.ZodObject<any>>(
    name: string,
    cfg: { title: string; description: string; inputSchema: S; annotations?: Record<string, unknown>; _meta?: Record<string, unknown> },
    fn: (a: z.infer<S>, ctx: unknown) => Promise<CallToolResult>,
  ) {
    mcp.registerTool(name, cfg as any, (async (a: any, ctx: any) => {
      try { return await fn(a, ctx); } catch (e) { return errorResult(e); }
    }) as any);
  }
  /** Tools for the view alone: hosts keep them away from the model. */
  const forView = { ui: { visibility: ['app'] } };

  const drawsViews = (ctx: any) => {
    const caps = ctx?.mcpReq?.envelope?.['io.modelcontextprotocol/clientCapabilities'] ?? mcp.server.getClientCapabilities();
    return Boolean(caps?.extensions && UI_EXTENSION in caps.extensions);
  };

  tool(
    'show_storyboard',
    {
      title: 'Show a storyboard',
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }, // replaces the saved storyboard
      description:
        'Show the person the planned shots before cutting or rendering. In apps that draw it they see a frame of each shot and can play, reorder, trim, drop and annotate shots, pin comments to a spot, a moment or some words, then approve; elsewhere you get the plan as text to show them. Saves the plan as JSON. For footage give from/to (whole words, on the source clock); for scenes still to be made give duration and text. Pass path alone to show a saved storyboard again; new shots replace the plan and clear its comments, so act on those first. Then stop and wait for the person, and call read_storyboard before you cut.',
      inputSchema: z.object({
        title: z.string().max(120).optional(),
        source: z.string().optional().describe('The clip most shots come from'),
        words_json: z.string().optional().describe('Words JSON of that clip from transcribe: fills in what each shot says and keeps it right when the person trims'),
        aspect: z.enum(['16:9', '9:16', '1:1', '4:5']).optional().describe('Shape of the finished video'),
        shots: z.array(shotInput).min(1).max(80).optional().describe('In the order they should play'),
        path: z.string().optional().describe('Storyboard JSON. Default: work/storyboard.json when the clip is in a project source/ folder, else beside the clip'),
      }),
      _meta: { ui: { resourceUri: VIEW_URI }, 'ui/resourceUri': VIEW_URI },
    },
    async (a, ctx) => {
      let path = a.path ? expand(a.path) : undefined;
      let b: Board;
      let cleared: string[] = [];
      if (a.shots) {
        const file = (p: string) => {
          const f = expand(p);
          if (!existsSync(f)) throw new Error(`Not found: ${f}`);
          return f;
        };
        const main = a.source ? file(a.source) : undefined;
        if (!path) {
          if (!main) throw new Error('Pass path (for example <project>/work/storyboard.json): there is no source clip to save the storyboard beside.');
          path = basename(dirname(expand(a.source!))) === 'source'
            ? join(dirname(dirname(main)), 'work', 'storyboard.json')
            : join(dirname(main), `${basename(main, extname(main))}.storyboard.json`);
        }
        const before = existsSync(path) ? readBoard(path) : undefined; // never write over a file that is something else
        const wordsJson = a.words_json ? file(a.words_json) : undefined;
        const words = wordsOf(wordsJson);
        const lengths: Record<string, number> = {};
        let ratio = a.aspect ? a.aspect.split(':').map(Number).reduce((w: number, h: number) => w / h) : 16 / 9;
        let measured = false;
        const shots: Shot[] = [];
        for (const [i, s] of (a.shots as Array<z.infer<typeof shotInput>>).entries()) {
          const n = `Shot ${i + 1}`;
          const id = s.id ?? `s${i + 1}`;
          if (shots.some((x) => x.id === id)) throw new Error(`${n}: the id "${id}" is used twice`);
          const base = { id, label: s.label, text: s.text, note: s.note };
          if (s.from === undefined && s.to === undefined) {
            if (!s.duration) throw new Error(`${n}: give from and to for footage, or duration for a scene with none`);
            shots.push({ ...base, duration: s.duration, image: s.image ? file(s.image) : undefined });
            continue;
          }
          const source = s.source ? file(s.source) : main;
          if (!source) throw new Error(`${n}: no clip. Pass source`);
          if (s.from === undefined || s.to === undefined || s.to - s.from < MIN_SHOT) throw new Error(`${n}: needs from and to, at least ${MIN_SHOT} s apart`);
          if (lengths[source] === undefined) {
            const p = await probe(source);
            if (!p.width || !p.height) throw new Error(`${n}: ${source} has no picture`);
            lengths[source] = round(p.duration, 2);
            if (!measured) ratio = Math.abs(p.rotation ?? 0) % 180 === 90 ? p.height / p.width : p.width / p.height;
            measured = true;
          }
          if (s.from > lengths[source] - MIN_SHOT) throw new Error(`${n} starts at ${s.from} s, but the clip is ${lengths[source]} s long`);
          const to = Math.min(s.to, lengths[source]);
          shots.push({ ...base, source, from: s.from, to, text: s.text ?? ((source === main && said(words, s.from, to)) || undefined) });
        }
        b = {
          kind: KIND, rev: (before?.rev ?? 0) + 1, status: 'draft', title: a.title ?? before?.title ?? 'Storyboard', aspect: a.aspect,
          ratio: round(ratio, 4), wordsJson, wordsSource: wordsJson && main, lengths, shots, proposed: structuredClone(shots),
        };
        writeBoard(path, b);
        if (before) cleared = comments(before).map((x) => x.line);
      } else {
        if (!path) throw new Error('Pass shots for a new storyboard, or path to show a saved one.');
        b = readBoard(path);
      }
      const next = drawsViews(ctx)
        ? 'The person sees this as an interactive storyboard, so do not repeat the list. Wait for their answer, then call read_storyboard before cutting: they may have changed it.'
        : 'This app shows no interactive storyboard: show the person this list, wait for their answer, and call show_storyboard again with what they change.';
      return boardResult(path, b, `Storyboard "${b.title}" (${summary(b)}) -> ${path}\n\n${describe(b)}\n\n` +
        (cleared.length ? `This new plan cleared the person's comments on the last one. Tell them what you did about each:\n- ${cleared.join('\n- ')}\n\n` : '') + next);
    },
  );

  tool(
    'read_storyboard',
    {
      title: 'Read the storyboard back',
      description:
        'The storyboard as the person left it: the shots to use in order, what they changed, their comments (with the frame each points at, marked), whether they approved it, and the ranges for cut_video. Call it before cutting, and when the person says they edited the storyboard.',
      inputSchema: z.object({ path: z.string(), pictures: z.boolean().default(true).describe('Send the marked frames of up to 8 comments') }),
      annotations: { readOnlyHint: true },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
    async (a) => {
      const path = expand(a.path);
      const b = readBoard(path);
      const shots = kept(b);
      const footage = shots.filter((s) => s.source);
      const clips = [...new Set(footage.map((s) => s.source))];
      const ranges = clips.length === 1 && footage.length === shots.length ? shots.map((s) => ({ from: s.from!, to: s.to! })) : undefined;
      const did = edits(b);
      const notes = comments(b);
      const answer = boardResult(
        path, b,
        `"${b.title}": ${b.status === 'approved' ? 'approved by the person' : 'not approved yet'}. ${summary(b)}.\n` +
          `${did.length ? `They changed:\n- ${did.join('\n- ')}` : 'They changed no shot.'}` +
          (notes.length ? `\n\nTheir comments, each to act on:\n${notes.map((x, i) => `${i + 1}. ${x.line}`).join('\n')}` : '') + `\n\n${describe(b)}` +
          (ranges ? `\n\nFor cut_video, source ${clips[0]}\nranges ${JSON.stringify(ranges)}` : clips.length > 1 ? '\n\nThe shots come from more than one clip: cut each clip on its own, then join.' : ''),
        ranges ? { source: clips[0], ranges } : {},
      );
      if (a.pictures) {
        const seen = notes.map((x, i) => ({ ...x, n: i + 1 })).filter((x) => x.c.box || x.c.at !== undefined).slice(0, 8);
        const images = await Promise.all(seen.map((x) => marked(x.s, x.c).catch(() => undefined)));
        images.forEach((img, i) => img && answer.content.push({ type: 'text', text: `Comment ${seen[i].n}: ${seen[i].c.text}` }, img));
      }
      return answer;
    },
  );

  tool(
    'storyboard_save',
    {
      title: 'Save storyboard edits',
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }, // replaces the saved storyboard
      description: 'Used by the storyboard view to save what the person changed. Not for you: call show_storyboard to change the plan.',
      inputSchema: z.object({
        path: z.string(),
        rev: z.number().int().describe('The revision the edits were made on'),
        shots: z.array(editInput).max(80).default([]).describe('Every shot, in order'),
        reset: z.boolean().default(false).describe('Go back to the plan as proposed instead'),
        approved: z.boolean().default(false),
      }),
      _meta: forView,
    },
    async (a) => {
      const path = expand(a.path);
      const b = readBoard(path);
      if (a.rev !== b.rev) return boardResult(path, b, 'The storyboard changed since this view loaded it. Nothing was saved.', { conflict: true });
      if (a.reset) {
        const back: Board = { ...b, rev: b.rev + 1, status: 'draft', shots: structuredClone(b.proposed) };
        writeBoard(path, back);
        return boardResult(path, back, 'Back to the plan as proposed.');
      }
      const byId = new Map(b.shots.map((s) => [s.id, s]));
      const ids = new Set(a.shots.map((s: any) => s.id));
      if (ids.size !== b.shots.length || a.shots.length !== b.shots.length || !b.shots.every((s) => ids.has(s.id))) throw new Error('The edits do not match the shots of this storyboard.');
      const words = wordsOf(b.wordsJson);
      const shots = (a.shots as Array<z.infer<typeof editInput>>).map((e) => {
        const before = byId.get(e.id)!;
        const s: Shot = { ...before, note: e.note?.trim() || undefined, dropped: e.dropped || undefined, comments: e.comments ?? before.comments };
        if (s.source && e.from !== undefined && e.to !== undefined && (e.from !== s.from || e.to !== s.to)) {
          const end = b.lengths[s.source] ?? Infinity;
          s.from = round(Math.max(0, Math.min(e.from, end - MIN_SHOT)));
          s.to = round(Math.min(end, Math.max(e.to, s.from + MIN_SHOT)));
          // Text written by hand stays: only what the transcript filled in follows the trim.
          const filled = words.length && s.source === b.wordsSource && (before.text ?? '') === said(words, before.from!, before.to!);
          if (filled) s.text = said(words, s.from, s.to) || undefined;
        }
        s.comments = placeComments(s, before, s.source && s.source === b.wordsSource ? words : []);
        return s;
      });
      if (a.approved && shots.every((s) => s.dropped)) throw new Error('Every shot is dropped.');
      const next: Board = { ...b, rev: b.rev + 1, status: a.approved ? 'approved' : 'draft', shots };
      writeBoard(path, next);
      return boardResult(path, next, `Saved (${summary(next)}).`);
    },
  );

  tool(
    'storyboard_frames',
    {
      title: 'Storyboard pictures',
      description: 'Used by the storyboard view to load a small picture of each shot. Not for you: use view_frames to look at footage.',
      inputSchema: z.object({ path: z.string(), ids: z.array(z.string()).min(1).max(8) }),
      annotations: { readOnlyHint: true },
      _meta: forView,
    },
    async (a) => {
      const b = readBoard(a.path);
      const shots = b.shots.filter((s) => a.ids.includes(s.id));
      const frames: Record<string, string> = {};
      const times: Record<string, number> = {};
      const queue = [...shots];
      await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
        for (let s; (s = queue.shift()); ) {
          const uri = await picture(s).catch(() => undefined); // one unreadable shot must not blank the others
          if (uri) frames[s.id] = uri;
          if (uri && !s.image) times[s.id] = stillAt(s);
        }
      }));
      return { content: [{ type: 'text', text: `${Object.keys(frames).length} of ${shots.length} pictures` }], structuredContent: { frames, times } };
    },
  );

  tool(
    'storyboard_clip',
    {
      title: 'Play a storyboard shot',
      description: 'Used by the storyboard view to play one shot. Not for you.',
      inputSchema: z.object({ path: z.string(), id: z.string() }),
      annotations: { readOnlyHint: true },
      _meta: forView,
    },
    async (a) => {
      const s = readBoard(a.path).shots.find((x) => x.id === a.id);
      if (!s) throw new Error(`No shot ${a.id}`);
      const p = await preview(s);
      return { content: [{ type: 'text', text: `${p.seconds} s preview` }], structuredContent: { mimeType: 'video/mp4', from: s.from, ...p, whole: p.seconds >= shotLength(s) - 0.05 } };
    },
  );
}
