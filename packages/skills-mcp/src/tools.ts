/** Sam's tools. Everything runs on this computer; long work answers with an MCP task. */
import { existsSync, linkSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync, mkdtempSync, rmSync, copyFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { capturePage, renderStill } from './browser.js';
import { cut } from './cut.js';
import { SLOTS } from './heavy.js';
import { findPicture, pictureKey, rememberPicture, renderSoundOnly } from './picture.js';
import { makeSfx } from './sfx.js';
import { EFFECTS, makeScore } from './score.js';
import { analyze, stillsSheet } from './analyze.js';
import { updateStatus } from './update.js';
import { AUDIO_EXT, bins, expand, keyframeGap, lastFrame, loudness, need, pool, probe, python, run, SAM_HOME, SKILLS_DIR, still, TO_JPEG, VIDEO_EXT, whisperModel, type Probe } from './media.js';
import { installCommands, videosDir } from './platform.js';
import { findPhrase, pauses, timedText, transcribe, type Word } from './transcript.js';
import { loudestStretch } from './sync.js';
import { errorResult, runJob, type CallToolResult } from './tasks.js';

const KITS = [
  join(SKILLS_DIR, 'explainer-graphics', 'templates', 'overlay_kit.py'),
  join(SKILLS_DIR, 'short-form', 'templates', 'short_kit.py'),
];
/** Whole starter projects that new_project can put in work/: template name -> folder it becomes. */
const TEMPLATES = { 'known-face-reel': 'reel', cinetic: 'cinetic', 'manim-film': 'manim', 'sketch-slides': 'sketch', 'comic-ink': 'comic-ink', 'miniature-film': 'miniature' } as const;
const TEMPLATE_START = {
  'known-face-reel': 'Read its README.md, then npm install there.',
  cinetic: 'Set up its Python environment as the cinetic skill says.',
  'manim-film': 'Set up its Python environment as the manim-film skill says.',
  'sketch-slides': 'Write your pages in slides.js as the sketch-slides skill says; there is nothing to install.',
  'comic-ink': 'Edit film.py, then run it with Python to write hf/. There is nothing to install.',
  'miniature-film': 'It needs Blender. Edit film.py, then draw stills with render.py as the miniature-film skill says.',
} as const;

/** Frames taken at the same time, one ffmpeg each. */
const STILLS_AT_ONCE = 4;

/** How far a music bed sits under a voice unless asked otherwise, dB. */
const BED_DB = 28;

/** A tool's answer. Claude Code shows the model only structuredContent when there is any, so the words go in there too:
 *  without them a check that found 50 overlaps reads as {"exitCode": 1}. */
const text = (t: string, structured?: Record<string, unknown>): CallToolResult => ({
  content: [{ type: 'text', text: t }],
  ...(structured ? { structuredContent: t.startsWith('{') ? structured : { message: t, ...structured } } : {}),
});

const exists = (p: string) => {
  const f = expand(p);
  if (!existsSync(f)) throw new Error(`Not found: ${f}`);
  return f;
};

/** Put a clip in the project without copying it. Windows allows symlinks only in Developer Mode, and hard links only on one drive. */
function linkClip(clip: string, link: string): string {
  if (existsSync(link)) return link;
  for (const make of [symlinkSync, linkSync]) {
    try {
      make(clip, link);
      return link;
    } catch (e) {
      if (process.platform !== 'win32') throw e;
    }
  }
  return clip;
}

function readWords(p: string): Word[] {
  const j = JSON.parse(readFileSync(exists(p), 'utf8'));
  const words = Array.isArray(j) ? j : j.words;
  if (!Array.isArray(words)) throw new Error(`${p} has no words array`);
  return words;
}

const fmtBytes = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`);
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function clipsFolder(): string | undefined {
  if (process.env.SAM_CLIPS) return expand(process.env.SAM_CLIPS);
  const f = join(SAM_HOME, 'clips');
  return existsSync(f) ? expand(readFileSync(f, 'utf8').trim()) : undefined;
}

/**
 * What each tool may do to the person's files, for apps that ask before a risky call. Without these MCP assumes the worst.
 * WRITES can replace a file: the agent picks the path and ffmpeg overwrites what is there. Only use ADDS for a tool that
 * cannot replace something a person made. openWorldHint is for tools that load web pages, fonts or models.
 */
const LOOKS = { readOnlyHint: true, openWorldHint: false };
const ADDS = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITES = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

export function registerTools(mcp: McpServer) {
  /** Register a tool with typed arguments; an exception becomes a tool error Claude can read. */
  function tool<S extends z.ZodObject<any>>(
    name: string,
    cfg: { title: string; description: string; inputSchema: S; annotations?: Record<string, unknown> },
    fn: (a: z.infer<S>, ctx: unknown) => Promise<any>,
  ) {
    mcp.registerTool(name, cfg as any, (async (a: any, ctx: any) => {
      try {
        return await fn(a, ctx);
      } catch (e) {
        return errorResult(e);
      }
    }) as any);
  }

  // ---------------------------------------------------------------- status
  tool(
    'sam_status',
    {
      title: 'Sam: what is installed',
      description:
        'Which editing tools are installed on this computer (ffmpeg, whisper-cli and its model, hyperframes, Python and the command that runs it), where clips live, and the command to install anything missing. Call it first in a session, or when a tool says something is missing.',
      inputSchema: z.object({}),
      annotations: LOOKS,
    },
    async () => {
      const ver = async (b: string | undefined, args: string[], re: RegExp) => {
        if (!b) return undefined;
        const r = await run(b, args, { allowFail: true });
        return (r.stdout + r.stderr).match(re)?.[1] ?? 'installed';
      };
      const ff = bins.ffmpeg();
      const filters = ff ? (await run(ff, ['-hide_banner', '-filters'], { allowFail: true })).stdout : '';
      const encoders = ff ? (await run(ff, ['-hide_banner', '-encoders'], { allowFail: true })).stdout : '';
      const s = {
        sam: updateStatus(),
        platform: process.platform,
        ffmpeg: { path: ff, version: await ver(ff, ['-version'], /ffmpeg version (\S+)/), libass: / ass /.test(filters), drawtext: / drawtext /.test(filters), x264: / libx264 /.test(encoders) },
        ffprobe: { path: bins.ffprobe() },
        whisper: { path: bins.whisper(), model: whisperModel() },
        python: await python(),
        hyperframes: { path: bins.hyperframes(), version: await ver(bins.hyperframes(), ['--version'], /(\d+\.\d+\.\d+)/) },
        clips: clipsFolder(),
        samHome: SAM_HOME,
        heavy: { command: `node "${join(import.meta.dirname, 'heavy.js')}"`, use: 'put before a long ffmpeg, whisper-cli, hyperframes or remotion command', atOnce: SLOTS },
      };
      const fixes: string[] = [];
      const install = installCommands();
      if (!s.ffmpeg.path || !s.ffprobe.path) fixes.push(install.ffmpeg);
      else if (!s.ffmpeg.x264) fixes.push(`${install.ffmpeg}   (the ffmpeg here cannot write H.264, which every cut and export needs)`);
      if (!s.whisper.path) fixes.push(install.whisper);
      if (!s.whisper.model) fixes.push(`${install.model}   (574 MB; or set SAM_WHISPER_MODEL)`);
      if (!s.python) fixes.push(`${install.python}   (the graphics and captions scripts)`);
      if (!s.hyperframes.path) fixes.push(`${install.hyperframes}   (motion graphics, captions and overlays)`);
      if (!s.clips) fixes.push(`Ask where their clips are and pass it to set_clips_folder.`);
      return text(
        JSON.stringify(s, null, 1) + (fixes.length ? `\n\nTo fix${process.platform === 'win32' ? ' (PowerShell commands)' : ''} (show these to the person; do not run downloads without asking):\n- ${fixes.join('\n- ')}` : '\n\nEverything is installed.'),
        { ...s, fixes },
      );
    },
  );

  tool(
    'set_clips_folder',
    {
      title: 'Remember where clips are kept',
      annotations: ADDS,
      description: 'Save the folder the person keeps their clips in, so list_footage looks there by default.',
      inputSchema: z.object({ folder: z.string().describe('Absolute path or ~/path of the clips folder') }),
    },
    async ({ folder }) => {
      const f = exists(folder);
      if (!statSync(f).isDirectory()) throw new Error(`${f} is not a folder`);
      mkdirSync(SAM_HOME, { recursive: true });
      writeFileSync(join(SAM_HOME, 'clips'), f + '\n');
      return text(`Clips folder set to ${f}`);
    },
  );

  // ---------------------------------------------------------------- footage
  tool(
    'list_footage',
    {
      title: 'List footage',
      description:
        'Video and audio files in the clips folder (or a folder you pass), newest first, with length, size and resolution. `query` filters by file name. Searches subfolders.',
      inputSchema: z.object({
        folder: z.string().optional().describe('Folder to scan. Default: the saved clips folder.'),
        query: z.string().optional(),
        limit: z.number().int().min(1).max(200).default(40),
      }),
      annotations: LOOKS,
    },
    async ({ folder, query, limit }) => {
      const root = folder ? exists(folder) : clipsFolder();
      if (!root) throw new Error('No clips folder saved. Ask the person where their clips are, then call set_clips_folder.');
      const found: Array<{ path: string; mtime: number; size: number }> = [];
      const walk = (d: string, depth: number) => {
        for (const n of readdirSync(d)) {
          if (n.startsWith('.') || n === 'node_modules') continue;
          const f = join(d, n);
          let st;
          try { st = statSync(f); } catch { continue; }
          if (st.isDirectory() && depth < 4) walk(f, depth + 1);
          else if (st.isFile() && (VIDEO_EXT.test(n) || AUDIO_EXT.test(n)) && (!query || n.toLowerCase().includes(query.toLowerCase())))
            found.push({ path: f, mtime: st.mtimeMs, size: st.size });
        }
      };
      walk(root, 0);
      found.sort((a, b) => b.mtime - a.mtime);
      const rows = [];
      for (const f of found.slice(0, limit)) {
        try {
          const p = await probe(f.path);
          rows.push({ path: f.path, duration: Math.round(p.duration * 10) / 10, size: f.size, resolution: p.width ? `${p.width}x${p.height}` : 'audio', fps: p.fps, modified: new Date(f.mtime).toISOString().slice(0, 16) });
        } catch {
          rows.push({ path: f.path, size: f.size, unreadable: true });
        }
      }
      const lines = rows.map((r: any) => `${r.path}  ${r.duration !== undefined ? fmtTime(r.duration) : '?'}  ${r.resolution ?? ''}  ${fmtBytes(r.size)}  ${r.modified ?? ''}`);
      return text(`${found.length} file(s) in ${root}${found.length > limit ? `, showing ${limit}` : ''}\n${lines.join('\n')}`, { root, files: rows });
    },
  );

  tool(
    'probe_media',
    {
      title: 'Inspect a media file',
      description: 'Duration, resolution, frame rate, codecs and (optionally) loudness of a video or audio file.',
      inputSchema: z.object({ path: z.string(), loudness: z.boolean().default(false).describe('Also measure integrated loudness (slower)') }),
      annotations: LOOKS,
    },
    async ({ path, loudness: wantLoud }) => {
      const f = exists(path);
      const p = await probe(f);
      const out: Record<string, unknown> = { ...p };
      if (wantLoud && p.acodec) out.loudness = await loudness(f);
      return text(JSON.stringify(out, null, 1), out);
    },
  );

  // ---------------------------------------------------------------- projects
  tool(
    'new_project',
    {
      title: 'Start a project folder',
      annotations: ADDS,
      description:
        'Create a project folder that keeps everything for one video together: source/ (links to the original clips, never copies; on Windows a clip on another drive stays where it is), work/ (transcripts, cuts, composition), exports/ (finished renders). Keep this folder and the sources with every finished render.',
      inputSchema: z.object({
        name: z.string().regex(/^[\w .-]+$/).describe('Short folder name, e.g. "rsa-explainer"'),
        sources: z.array(z.string()).default([]).describe('The clips this video is made from. Leave out for a film made from scratch (motion-film).'),
        root: z.string().optional().describe('Where to create it. Default: a sam/ folder next to the first source, or a sam/ folder in their Movies folder (Videos on Windows and Linux) when there is no source.'),
        template: z.enum(Object.keys(TEMPLATES) as [keyof typeof TEMPLATES]).optional().describe('Start from a ready-made project: "known-face-reel" puts the Remotion reel in work/reel, "cinetic" puts the Cinetic film kit in work/cinetic, "manim-film" puts the Manim kit in work/manim, "sketch-slides" puts the hand-drawn slide kit in work/sketch, "comic-ink" puts the inked comic kit in work/comic-ink, "miniature-film" puts the Blender miniature kit in work/miniature (read that skill first). An existing copy is left alone.'),
      }),
    },
    async ({ name, sources, root, template }) => {
      const srcs = sources.map(exists);
      const base = root ? expand(root) : srcs.length ? join(dirname(srcs[0]), 'sam') : join(videosDir(), 'sam');
      const dir = join(base, name);
      for (const d of ['source', 'work', 'exports']) mkdirSync(join(dir, d), { recursive: true });
      const linked = srcs.map((s) => linkClip(s, join(dir, 'source', basename(s))));
      const pj = join(dir, 'project.json');
      const prev = existsSync(pj) ? JSON.parse(readFileSync(pj, 'utf8')) : {};
      writeFileSync(pj, JSON.stringify({ name, created: prev.created ?? new Date().toISOString(), sources: srcs, versions: prev.versions ?? [] }, null, 1));
      // The graphics kits go in with the project, so a build script can import them without anyone retyping them.
      const kits = KITS.map((k) => join(dir, 'work', basename(k)));
      kits.forEach((kit, i) => existsSync(kit) || copyFileSync(KITS[i], kit));
      let started = '';
      if (template) {
        const to = join(dir, 'work', TEMPLATES[template as keyof typeof TEMPLATES]);
        const fresh = !existsSync(to);
        if (fresh) {
          cpSync(join(SKILLS_DIR, template, 'templates', basename(to)), to, { recursive: true });
          writeFileSync(join(to, '.gitignore'), 'node_modules\nout\nmodels\n.venv\n__pycache__\n.DS_Store\n');
        }
        started = `\n${template}: ${to}${fresh ? '' : ' (already there, not changed)'}. ${TEMPLATE_START[template as keyof typeof TEMPLATES]}`;
      }
      return text(`Project at ${dir}\nsources: ${linked.join(', ') || 'none (made from scratch)'}\ngraphics kits: ${kits.join(', ')}${started}\nPut transcripts and cuts in work/, finished videos in exports/ (v1.mp4, v2.mp4, ...).`, { dir, sources: linked });
    },
  );

  // ---------------------------------------------------------------- transcripts
  tool(
    'transcribe',
    {
      title: 'Transcribe with word times',
      annotations: WRITES,
      description:
        'Word-timed transcript of a clip with whisper.cpp, on this computer. Writes a words JSON ([{w, s, e}] in seconds on the source clock) and returns the text with a timestamp every few seconds plus the longer pauses (good cut points). Pass from/to to re-listen to a short stretch when a word looks wrong. Runs as a task for long clips.',
      inputSchema: z.object({
        path: z.string(),
        out: z.string().optional().describe('Where to write the words JSON. Default: <clip>.words.json beside the clip, or work/ if the clip is in a project source/ folder.'),
        from: z.number().min(0).optional(),
        to: z.number().positive().optional(),
        language: z.string().optional().describe('ISO code like "en". Default: detect.'),
      }),
    },
    async ({ path, out, from, to, language }, ctx) => {
      return runJob(ctx, 'transcribe', async (job) => {
        const f = exists(path);
        const tx = await transcribe(f, { from, to, language, signal: job.signal, progress: job.progress });
        let dest = out ? expand(out) : undefined;
        if (!dest) {
          const inProject = basename(dirname(path)) === 'source' ? join(dirname(dirname(path)), 'work') : dirname(f);
          const tag = from !== undefined || to !== undefined ? `.${from ?? 0}-${to ?? 'end'}` : '';
          dest = join(inProject, `${basename(f, extname(f))}${tag}.words.json`);
        }
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, JSON.stringify(tx, null, 1));
        const ps = pauses(tx.words, 0.5);
        return text(
          `${tx.words.length} words (${tx.language}) -> ${dest}\n\n${timedText(tx.words)}\n\nPauses over 0.5 s (cut points): ${ps.map((p) => `${p.at}s`).join(', ')}` +
            (tx.unheard.length ? `\n\nSpeech with no words written (a repeat or restart the transcriber dropped; re-listen with from/to before keeping): ${tx.unheard.map(([a, b]) => `${a}-${b}`).join(', ')}` : ''),
          { wordsJson: dest, words: tx.words.length, language: tx.language, unheard: tx.unheard },
        );
      });
    },
  );

  tool(
    'find_phrase',
    {
      title: 'Find when something is said',
      description: 'Start and end time of a phrase in a words JSON (from transcribe or cut_video). Use it to place cuts, captions and graphics on spoken words.',
      inputSchema: z.object({
        words_json: z.string(),
        phrases: z.array(z.string()).min(1),
        after: z.number().default(0).describe('Only look at or after this many seconds'),
      }),
      annotations: LOOKS,
    },
    async ({ words_json, phrases, after }) => {
      const words = readWords(words_json);
      const hits = phrases.map((p) => ({ phrase: p, ...(findPhrase(words, p, after) ?? { missing: true }) }));
      return text(hits.map((h: any) => (h.missing ? `"${h.phrase}": not found` : `"${h.phrase}": ${h.start}-${h.end}`)).join('\n'), { hits });
    },
  );

  // ---------------------------------------------------------------- cutting
  tool(
    'cut_video',
    {
      title: 'Cut a talking clip',
      annotations: WRITES,
      description:
        'Render the kept ranges of a clip into one video in a single ffmpeg pass: alternate cuts punch in (zoom) so jump cuts read as edits, optional colour grade, a separate audio track if there is a better one (camera plus phone or lav: it finds the sync by itself), a steady brightness when the camera exposure pumps, loudness evened to -14 LUFS. Also writes <out>.edit.json: every kept word and caption line on the export clock, for captions and graphics. Runs as a task.',
      inputSchema: z.object({
        source: z.string(),
        out: z.string().describe('Output .mp4, e.g. <project>/work/base.mp4'),
        ranges: z.array(z.object({ from: z.number().min(0), to: z.number().positive(), zoom: z.number().min(1).max(3).optional() })).min(1).describe('Source-clock ranges to keep, in the order they should play (a hook can come first)'),
        words_json: z.string().optional().describe('Words JSON from transcribe, carried onto the export clock'),
        aspect: z.enum(['16:9', '9:16', '1:1', '4:5', 'source']).default('16:9'),
        size: z.number().int().min(360).max(4096).default(1920).describe('Long side of the output in px'),
        punch_in: z.number().min(0).max(2).default(1.15).describe('Zoom on every other cut; 1 or 0 turns it off'),
        focus_x: z.number().min(0).max(1).optional().describe('Where crops and zooms aim across the frame, 0-1. Leave out: the face is found and centred'),
        focus_y: z.number().min(0).max(1).optional().describe('Same, down the frame. Leave out to follow the face'),
        grade: z.string().optional().describe('ffmpeg filter chain, e.g. "eq=gamma=1.2:contrast=1.05:saturation=1.08"'),
        audio: z.object({ path: z.string(), offset: z.number().optional().describe('Its time minus the source time, seconds. Leave out: the two recordings are lined up from the speech in both') }).optional().describe('A better recording of the same take, used instead of the camera sound. words_json and ranges stay on the source clock'),
        steady_exposure: z.boolean().default(false).describe('Hold the picture at one brightness when it keeps getting lighter and darker (auto exposure pumping, flicker). For one take from a fixed camera; not a grade'),
        lufs: z.number().min(-30).max(-8).nullable().default(-14),
        max_pause: z.number().min(0).max(3).nullable().default(0.5).describe('Pauses inside a range longer than this are cut down to it (jump cuts). 0.3 is snappy, 0.5 natural; 0 or null keeps all pauses'),
        max_shot: z.number().min(0).default(8).describe('Longest stretch on one framing (s); longer shots get an extra punch-in change at a word gap, nothing removed. 0 off'),
        fps: z.number().int().min(12).max(120).optional().describe('Output frame rate (default: the source)'),
        snap_to_words: z.boolean().default(true).describe('Expand ranges to whole words (needs words_json): give the start of the first and last word you keep'),
        compress: z.boolean().default(true).describe('Even out the voice to one steady level (broadcast style). Turn off for music or dramatic delivery'),
        denoise: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(1).describe('Background noise reduction: 0 off, 1 light, 2 strong'),
      }),
    },
    async (a, ctx) =>
      runJob(ctx, 'cut', async (job) => {
        const r = await cut({
          source: exists(a.source),
          out: expand(a.out),
          ranges: a.ranges,
          words: a.words_json ? readWords(a.words_json) : undefined,
          aspect: a.aspect,
          size: a.size,
          punchIn: a.punch_in,
          focusX: a.focus_x,
          focusY: a.focus_y,
          grade: a.grade,
          audio: a.audio ? { path: exists(a.audio.path), offset: a.audio.offset } : undefined,
          steadyExposure: a.steady_exposure,
          lufs: a.lufs,
          snapToWords: a.snap_to_words,
          maxPause: a.max_pause,
          maxShot: a.max_shot,
          fps: a.fps,
          denoise: a.denoise as 0 | 1 | 2,
          compress: a.compress,
          signal: job.signal,
          progress: job.progress,
        });
        return text(
          `Cut ${r.segments.length} ranges -> ${r.out} (${fmtTime(r.total)}, ${r.width}x${r.height} @ ${r.fps})\nEdit map with ${r.words.length} words and ${r.captions.length} caption lines: ${r.editJson}` +
            (r.sync ? `\nAudio lined up from the speech: offset ${r.sync.offset} s (match ${r.sync.match} of 1).${Math.abs(r.sync.drift) > 0.06 ? ` The two clocks run ${r.sync.drift} s apart by the end: cut the later part in its own call, or give its offset.` : ''}` : '') +
            (r.exposure ? `\nExposure held at ${r.exposure.level} (it was swinging by ${r.exposure.before} of 255).` : ''),
          { out: r.out, editJson: r.editJson, total: r.total, width: r.width, height: r.height, fps: r.fps },
        );
      }),
  );

  // ---------------------------------------------------------------- looking
  tool(
    'view_frames',
    {
      title: 'Look at frames',
      description:
        'Pull frames from a video and return them as images, to check framing, a punch-in, a graphic or a caption with your own eyes. Give exact times, or a count spread evenly across the video. At most 12 frames. Pass `every` instead for contact sheets of the whole video (one frame every N seconds): the way to look for overlaps, clipped text, empty frames and dead holds in a motion-graphics film.',
      inputSchema: z.object({
        path: z.string(),
        times: z.array(z.number().min(0)).max(12).optional(),
        count: z.number().int().min(1).max(12).default(6),
        width: z.number().int().min(160).max(1280).default(640),
        every: z.number().min(0.02).optional().describe('Contact sheets instead: one frame every this many seconds, tiled left to right. At most 96 frames (192 for vertical video) a call.'),
        from: z.number().min(0).optional().describe('With every: start here (s). Use from/to with a small every to step through a transition frame by frame.'),
        to: z.number().positive().optional().describe('With every: stop here (s)'),
      }),
      annotations: LOOKS,
    },
    async ({ path, times, count, width, every, from, to }) => {
      const f = exists(path);
      const p = await probe(f);
      if (every) return { content: await contactSheets(p, every, from, to) };
      const ts = times?.length ? times : Array.from({ length: count }, (_, i) => ((i + 0.5) * p.pictureEnd) / count);
      const tmp = mkdtempSync(join(tmpdir(), 'sam-frames-'));
      try {
        const images = await pool(ts, STILLS_AT_ONCE, async (t, i) => {
          const img = join(tmp, `${i}.jpg`);
          await still(p, t, width, img);
          return readFileSync(img).toString('base64');
        });
        return { content: ts.flatMap((t, i) => [{ type: 'text', text: `${t.toFixed(2)} s` }, { type: 'image', data: images[i], mimeType: 'image/jpeg' }]) };
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },
  );

  tool(
    'make_sfx',
    {
      title: 'Make sound effects',
      annotations: WRITES,
      description:
        'Synthesize a small sound-effect kit on this computer (whoosh, pop, click, impact, riser WAVs). Free to publish: nothing is downloaded or licensed. Pass the paths as the overlay kit\'s sfx_kit, or place them as <audio> in a composition. Use it when the person has no effects of their own.',
      inputSchema: z.object({ out_dir: z.string().describe('e.g. <project>/work/sfx') }),
    },
    async ({ out_dir }) => {
      const files = await makeSfx(expand(out_dir));
      return text(Object.entries(files).map(([k, v]) => `${k}: ${v}`).join('\n'), { sfx_kit: files });
    },
  );

  tool(
    'make_score',
    {
      title: 'Compose a soundtrack locked to the film',
      annotations: WRITES,
      description: `Compose an original instrumental bed on a beat grid and place sound effects on the film's cues, on this computer: nothing is downloaded or licensed, and the same input gives the same file. Sections set the energy in beats (0 silence, 1 plucks, 2 + drums and bass, 3 + chords, 4 + lead tune), so the music builds, stops dead on a hard cut and resolves on the last line. Writes music.wav, sfx.wav and score.wav (mastered to -14 LUFS); place score.wav as the film's one <audio>. For films with no voice. Effects: ${Object.keys(EFFECTS).join(', ')}. Runs as a task.`,
      inputSchema: z.object({
        out_dir: z.string().describe('e.g. <project>/work/score'),
        bpm: z.number().min(60).max(200).describe('Pick one whose beat is a whole number of frames: 125 at 25 fps, 120 at 30 fps, 125 at 50 fps'),
        duration: z.number().positive().max(600).describe('Film length, seconds'),
        sections: z.array(z.object({ from: z.number(), to: z.number(), level: z.number().int().min(0).max(4) })).min(1).describe('Energy per stretch, in beats. Change level on a multiple of 4.'),
        end: z.number().optional().describe('Beat of the final chord (the last line or the logo). The music rings out from there.'),
        cues: z.array(z.object({ t: z.number().min(0), name: z.string(), gain: z.number().min(0).max(1.5).optional(), step: z.number().optional() })).optional().describe('Effects: t in seconds, name, gain 0-1, step (climb a scale)'),
        cues_json: z.string().optional().describe('Or a JSON file with that array (or {"cues": [...]}), written by the build script'),
        key: z.number().int().default(60).describe('Home key as a MIDI note (60 = C)'),
        sfx_db: z.number().default(0).describe('Effects level against the music, dB'),
        lufs: z.number().default(-14),
      }),
    },
    async (a, ctx) =>
      runJob(ctx, 'score', async (job) => {
        let cues = a.cues ?? [];
        if (a.cues_json) {
          const j = JSON.parse(readFileSync(exists(a.cues_json), 'utf8'));
          cues = [...cues, ...(Array.isArray(j) ? j : (j.cues ?? []))];
        }
        const r = await makeScore(expand(a.out_dir), { bpm: a.bpm, duration: a.duration, sections: a.sections, cues, end: a.end, key: a.key, sfxDb: a.sfx_db, lufs: a.lufs }, job.signal);
        return text(`score: ${r.files.score} (${r.loudness.lufs} LUFS, true peak ${r.loudness.truePeak} dBFS, ${r.effects} effects)\nmusic only: ${r.files.music}\neffects only: ${r.files.sfx}`, r as any);
      }),
  );

  tool(
    'measure_loudness',
    {
      title: 'Measure loudness',
      description: 'Integrated loudness (LUFS), loudness range and true peak of a file. Social platforms play at about -14 LUFS; keep true peak under -1 dBFS.',
      inputSchema: z.object({ path: z.string(), voice: z.string().optional().describe('When path is a music track: the voice, or the video before the music. Returns how far under it the music sits and the data-volume for a quiet bed') }),
      annotations: LOOKS,
    },
    async ({ path, voice }) => {
      const f = exists(path);
      const l = await loudness(f);
      const line = `${l.lufs} LUFS, LRA ${l.lra} LU, true peak ${l.truePeak} dBFS`;
      if (!voice) return text(line, l);
      const v = await loudness(exists(voice));
      const loudest = await loudestStretch(f);
      const under = Math.round((v.lufs! - loudest) * 10) / 10;
      const volume = Math.round(10 ** ((v.lufs! - BED_DB - loudest) / 20) * 1000) / 1000;
      return text(`${line}\nIts loudest 3 s is ${loudest} LUFS, ${under} dB under the voice (${v.lufs} LUFS). For a bed ${BED_DB} dB under the voice use data-volume="${volume}".`, { ...l, loudest, under, volume });
    },
  );

  tool(
    'add_music',
    {
      title: 'Put music under a voice',
      annotations: WRITES,
      description: `Lay a music bed under a finished video that has someone talking, at a measured level: the loudest part of the music sits \`under_db\` below the voice, so it never competes in the pauses either. The picture is copied untouched and the voice keeps its level. The music is looped or trimmed to the video and faded in and out. Use this instead of mixing with ffmpeg. No music of their own? make_score writes some (its music.wav).`,
      inputSchema: z.object({
        video: z.string().describe('The finished video, voice only'),
        music: z.string().describe('Instrumental track (wav, mp3, m4a)'),
        out: z.string().describe('Output .mp4, e.g. <project>/exports/v2.mp4'),
        under_db: z.number().min(10).max(50).default(BED_DB).describe('How far under the voice. 28 is a quiet bed, 34 barely there. At 18-24 people ask for it lower'),
        fade_in: z.number().min(0).max(20).default(1),
        fade_out: z.number().min(0).max(20).default(2.5),
        music_from: z.number().min(0).default(0).describe('Start the track here, seconds (skip a slow intro)'),
      }),
    },
    async ({ video, music, out, under_db, fade_in, fade_out, music_from }, ctx) =>
      runJob(ctx, 'music', async (job) => {
        const v = exists(video), m = exists(music), o = expand(out);
        if (o === v) throw new Error('Write to a new file: the version without music is needed to change the level later.');
        const p = await probe(v);
        const voice = await loudness(v, job.signal);
        const loudest = await loudestStretch(m, job.signal);
        const gain = voice.lufs! - under_db - loudest;
        mkdirSync(dirname(o), { recursive: true });
        const d = p.duration;
        // ffmpeg turns mono into stereo 3 dB quieter; the voice has to keep its level.
        const stereo = (channels?: number) => (channels === 1 ? 'aresample=48000,pan=stereo|c0=c0|c1=c0' : 'aresample=48000,aformat=channel_layouts=stereo');
        const bed = `[1:a]${stereo((await probe(m)).audioChannels)},atrim=end=${d},volume=${gain.toFixed(2)}dB,afade=t=in:d=${Math.min(fade_in, d / 3)},afade=t=out:st=${Math.max(0, d - fade_out).toFixed(3)}:d=${fade_out}[m]`;
        await run(need('ffmpeg'), ['-hide_banner', '-y', '-i', v, '-stream_loop', '-1', '-ss', String(music_from), '-i', m,
          '-filter_complex', `${bed};[0:a]${stereo(p.audioChannels)}[v];[v][m]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.89:level=false[a]`,
          '-map', '0:v:0?', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', o], { signal: job.signal });
        const l = await loudness(o, job.signal);
        return text(`${o}: ${fmtTime(d)}, picture unchanged, ${l.lufs} LUFS, true peak ${l.truePeak} dBFS.\nVoice ${voice.lufs} LUFS; the loudest 3 s of the music is ${under_db} dB under it. Tell the person that number. "Lower" means under_db + 6; make each version from ${v}, not from a mix.`, { out: o, under_db, voice: voice.lufs, loudness: l });
      }),
  );

  // ---------------------------------------------------------------- compositions (HyperFrames)
  tool(
    'analyze_clip',
    {
      title: 'Analyze a clip for effects',
      annotations: ADDS,
      description:
        "Read a cut (usually work/base.mp4) before planning graphics on it: where the speaker's head is each second and which side has room, where shots change, which numbers are said, how fast the speech is and about how many effects it wants. Writes <video>.analysis.json for the overlay kit (Film(..., analysis=...)) and returns one picture of the whole clip. Runs as a task.",
      inputSchema: z.object({
        path: z.string().describe('The video, normally the cut from cut_video'),
        edit_json: z.string().optional().describe('The cut\'s edit map (default: next to the video, .edit.json), for words and shot changes'),
        words_json: z.string().optional().describe('Words on this video\'s clock, when there is no edit map'),
      }),
    },
    async ({ path, edit_json, words_json }, ctx) =>
      runJob(ctx, 'analyze', async (job) => {
        const f = exists(path);
        const ej = edit_json ? exists(edit_json) : f.replace(/\.[^.]+$/, '.edit.json');
        let words: Word[] | undefined, shots: number[] | undefined;
        if (existsSync(ej)) {
          const e = JSON.parse(readFileSync(ej, 'utf8'));
          words = e.words;
          shots = (e.segments ?? []).slice(1).map((s: any) => s.start);
        } else if (words_json) words = readWords(words_json);
        const a = await analyze(f, { words, shots, signal: job.signal, progress: job.progress });
        const h = a.head;
        const lines = [
          `${fmtTime(a.duration)}, ${a.width}x${a.height}, ${a.shots.length} shot changes${a.wordsPerSecond ? `, ${a.wordsPerSecond} words a second` : ''}.`,
          h
            ? `Head found in ${a.heads.length} samples. Typical box: left ${(h.box[0] * 100).toFixed(0)}%, top ${(h.box[1] * 100).toFixed(0)}%, ${(h.box[2] * 100).toFixed(0)}% wide, ${(h.box[3] * 100).toFixed(0)}% tall. Free: ${(h.free.left * 100).toFixed(0)}% left, ${(h.free.right * 100).toFixed(0)}% right, ${(h.free.above * 100).toFixed(0)}% above, ${(h.free.below * 100).toFixed(0)}% below.`
            : 'No head found: panels and captions use their default places.',
          a.numbers.length ? `Numbers said: ${a.numbers.map((n) => `${n.text} (${n.t.toFixed(1)} s)`).join(', ')}.` : 'No numbers are said.',
          `Aim for about ${a.target_effects} effects (one every 4 s or so), the first inside 1.5 s, never more than 5 s without one.`,
          `Analysis: ${a.out}`,
        ];
        const sheet = await stillsSheet(f, a.duration, job.signal);
        return { content: [{ type: 'text', text: lines.join('\n') }, { type: 'image', data: sheet.toString('base64'), mimeType: 'image/jpeg' }], structuredContent: { message: lines.join('\n'), analysis: a.out, target_effects: a.target_effects } };
      }),
  );

  tool(
    'review_effects',
    {
      title: 'Review every effect in a render',
      description:
        'Look at each effect of a rendered video: three frames per effect (just in, middle, just before it leaves), one row per effect, from the timing.json the overlay kit wrote. Use after every render to catch text off the frame, words over the face, empty cards, or an effect that is not there. Fix or swap what is wrong, render, and review again (at most four rounds).',
      inputSchema: z.object({
        video: z.string().describe('The rendered video'),
        timing_json: z.string().describe('<hf dir>/timing.json'),
        ids: z.array(z.string()).optional().describe('Only these effects'),
        from: z.number().optional(),
        to: z.number().optional(),
      }),
      annotations: LOOKS,
    },
    async ({ video, timing_json, ids, from, to }) => {
      const f = exists(video);
      const p = await probe(f);
      let fx: Array<{ id: string; s: number; e: number; kind: string }> = JSON.parse(readFileSync(exists(timing_json), 'utf8'));
      fx = fx.filter((x) => (!ids?.length || ids.includes(x.id)) && (from === undefined || x.e >= from) && (to === undefined || x.s <= to));
      if (!fx.length) throw new Error('No effects match.');
      const portrait = (p.height ?? 0) > (p.width ?? 0);
      const cellW = portrait ? 216 : 426, perSheet = portrait ? 4 : 6;
      const tmp = mkdtempSync(join(tmpdir(), 'sam-review-'));
      try {
        const content: Array<Record<string, unknown>> = [];
        for (let i = 0; i < fx.length && i < perSheet * 8; i += perSheet) {
          const rows = fx.slice(i, i + perSheet);
          let n = 0;
          for (const x of rows) {
            const d = x.e - x.s;
            for (const t of [x.s + Math.min(0.7, d * 0.3), x.s + d / 2, x.e - Math.min(0.45, d * 0.2)]) {
              await run(need('ffmpeg'), ['-hide_banner', '-y', '-ss', Math.max(0, Math.min(t, p.duration - 0.05)).toFixed(3), '-i', f, '-frames:v', '1', '-vf', `scale=${cellW}:-2${TO_JPEG}`, '-q:v', '4', join(tmp, `s${i}_${String(n++).padStart(3, '0')}.jpg`)]);
            }
          }
          const sheet = join(tmp, `sheet${i}.jpg`);
          await run(need('ffmpeg'), ['-hide_banner', '-y', '-framerate', '1', '-i', join(tmp, `s${i}_%03d.jpg`), '-vf', portrait ? `tile=${rows.length * 3}x1` : `tile=3x${rows.length}`, '-frames:v', '1', '-q:v', '4', sheet]);
          content.push({ type: 'text', text: `${portrait ? 'Left to right, three frames each' : 'Rows, top to bottom'}: ${rows.map((x) => `${x.id} (${x.kind}, ${x.s.toFixed(1)}-${x.e.toFixed(1)} s)`).join('; ')}` });
          content.push({ type: 'image', data: readFileSync(sheet).toString('base64'), mimeType: 'image/jpeg' });
        }
        return { content };
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },
  );

  tool(
    'check_composition',
    {
      title: 'Check a HyperFrames composition',
      annotations: { ...ADDS, openWorldHint: true },
      description:
        'Run hyperframes check on a composition folder: lint, runtime errors, missing assets, text that overflows or is too small, contrast. Fix what it reports before rendering. It looks at the start and end of every movement, which takes minutes on a busy film: while fixing, pass quick with the reported times, then run it once in full before rendering. Runs as a task.',
      inputSchema: z.object({
        dir: z.string(),
        at: z.array(z.number()).optional().describe('Also sample these times (s)'),
        quick: z.boolean().default(false).describe('Look only around the times in `at` (or at nine spread over the film without it). For re-checking a fix, not for passing a film'),
      }),
    },
    async ({ dir, at, quick }, ctx) =>
      runJob(ctx, 'check', async (job) => {
        const d = exists(dir);
        const args = ['check', d, '--json'];
        if (!quick) args.push('--at-transitions');
        // A problem seen in a single sample is reported as a passing one, so look at the moment just after each time too.
        const times = quick ? at?.flatMap((t) => [t, t + 0.05, t + 0.1]) : at;
        if (times?.length) args.push('--at', times.map((t) => Number(t.toFixed(3))).join(','));
        const r = await run(need('hyperframes'), args, { signal: job.signal, allowFail: true });
        const body = (r.stdout || r.stderr).trim();
        let found: string;
        try {
          found = summarizeCheck(JSON.parse(body));
        } catch {
          found = body.length > 20_000 ? body.slice(0, 20_000) + '\n...(cut)' : body;
        }
        if (quick) found += '\n\nQuick check: most movements were not looked at. Run it without quick before rendering.';
        return text(found, { exitCode: r.code });
      }),
  );

  tool(
    'render_composition',
    {
      title: 'Render a HyperFrames composition',
      annotations: { ...WRITES, openWorldHint: true },
      description:
        'Render a HyperFrames project (index.html with the cut, graphics, captions and sound placed on it) to an MP4. Use quality "draft" for a quick look and "looks" for the version you show. Runs as a task; a 3-minute video takes a few minutes. When only <audio> tags or their files changed since an earlier render with the same settings, the picture is reused and only the sound is mixed again, which is much faster.',
      inputSchema: z.object({
        dir: z.string(),
        out: z.string().describe('Output .mp4, e.g. <project>/exports/v1.mp4'),
        quality: z.enum(['draft', 'looks', 'delivery']).default('looks'),
        fps: z.number().int().optional(),
        start: z.number().optional(),
        end: z.number().optional(),
        fresh: z.boolean().default(false).describe('Draw every frame again even if only the sound changed'),
      }),
    },
    async ({ dir, out, quality, fps, start, end, fresh }, ctx) =>
      runJob(ctx, 'render', async (job) => {
        const d = exists(dir);
        const o = expand(out);
        mkdirSync(dirname(o), { recursive: true });
        const done = async (note = '') => {
          const p = await probe(o);
          const l = p.acodec ? await loudness(o) : undefined;
          return text(`Rendered ${o}: ${fmtTime(p.duration)}, ${p.width}x${p.height}, ${fmtBytes(p.sizeBytes)}${l ? `, ${l.lufs} LUFS` : ''}${note}`, { out: o, duration: p.duration, loudness: l });
        };
        const version = (await run(need('hyperframes'), ['--version'], { signal: job.signal, allowFail: true })).stdout.trim();
        const key = start === undefined && end === undefined && /\.mp4$/i.test(o) ? await pictureKey(d, o, { version, quality, fps }).catch(() => undefined) : undefined;
        const picture = key && !fresh ? findPicture(key) : undefined;
        if (key && picture) {
          job.progress('only the sound changed, mixing it');
          if (await renderSoundOnly(d, picture, o, job.signal)) {
            rememberPicture(key, o);
            return done(`\nOnly the sound changed: kept the picture of ${picture}. Pass fresh: true to draw it again.`);
          }
        }
        const args = ['render', d, '-o', o, '-q', quality, '--quiet'];
        if (fps) args.push('-f', String(fps));
        if (start !== undefined) args.push('--start', String(start));
        if (end !== undefined) args.push('--end', String(end));
        await run(need('hyperframes'), args, {
          signal: job.signal,
          onStderr: (s) => {
            const m = s.match(/(\d{1,3})%/);
            if (m) job.progress(`${m[1]}%`);
          },
        });
        // Edits made while it rendered are not in this video.
        if (key && key === (await pictureKey(d, o, { version, quality, fps }).catch(() => undefined))) rememberPicture(key, o);
        return done();
      }),
  );

  // ---------------------------------------------------------------- web references, stills, cutouts
  tool(
    'capture_page',
    {
      title: 'Screenshot parts of a web page',
      annotations: { ...WRITES, openWorldHint: true },
      description:
        'Screenshot sections of a web page (a blog post, docs, a paper, a news story) at 2x with sticky headers and cookie banners hidden, and measure the line boxes of phrases to highlight inside each crop. Writes <out_dir>/<id>.png and manifest.json. A section runs from the block containing `from` to the block containing `to`. Runs as a task.',
      inputSchema: z.object({
        url: z.string().url(),
        out_dir: z.string(),
        sections: z.array(z.object({ id: z.string().regex(/^[\w-]+$/), from: z.string(), to: z.string().optional(), marks: z.array(z.string()).optional() })).min(1),
        width: z.number().int().min(600).max(1600).default(1100).describe('Page width in CSS px'),
        full: z.boolean().default(false).describe('Also save the whole page as page.png'),
      }),
    },
    async (a, ctx) =>
      runJob(ctx, 'capture', async (job) => {
        const r = await capturePage(a.url, expand(a.out_dir), a.sections, { width: a.width, full: a.full, signal: job.signal });
        const lines = Object.entries(r.sections).map(([id, s]) =>
          'error' in s ? `${id}: ${s.error}` : `${id}: ${s.file} (${s.w}x${s.h} CSS px at ${s.scale}x) marks: ${s.marks.map((m) => (m.missing ? `MISSING "${m.text.slice(0, 40)}"` : `${m.lines.length} line(s)`)).join(', ') || 'none'}`,
        );
        return text(`${lines.join('\n')}\nmanifest: ${join(expand(a.out_dir), 'manifest.json')}`, r as any);
      }),
  );

  tool(
    'render_still',
    {
      title: 'Render an HTML still to PNG',
      annotations: { ...WRITES, openWorldHint: true },
      description: 'Render one local HTML file to a PNG at an exact size: thumbnails (1280x720), title cards, posters. Fonts and images load before the shot.',
      inputSchema: z.object({ html: z.string(), out: z.string(), width: z.number().int().default(1280), height: z.number().int().default(720) }),
    },
    async ({ html, out, width, height }) => {
      const o = expand(out);
      mkdirSync(dirname(o), { recursive: true });
      await renderStill(exists(html), o, width, height);
      return {
        content: [
          { type: 'text', text: `Rendered ${o}` },
          { type: 'image', data: readFileSync(o).toString('base64'), mimeType: 'image/png' },
        ],
      };
    },
  );

  tool(
    'remove_background',
    {
      title: 'Cut a person out of a frame or clip',
      annotations: { ...WRITES, openWorldHint: true },
      description:
        'Remove the background from an image (PNG out) or a video (transparent WebM or ProRes 4444 MOV) with a local model, via hyperframes. For thumbnails, cut-outs over graphics, and putting text behind a presenter. Runs as a task.',
      inputSchema: z.object({ input: z.string(), out: z.string().describe('.png for images; .webm or .mov for video') }),
    },
    async ({ input, out }, ctx) =>
      runJob(ctx, 'cutout', async (job) => {
        const o = expand(out);
        mkdirSync(dirname(o), { recursive: true });
        await run(need('hyperframes'), ['remove-background', exists(input), '-o', o], { signal: job.signal });
        return text(`Cut-out written to ${o}`, { out: o });
      }),
  );

  // ---------------------------------------------------------------- delivery
  const PLATFORMS = {
    youtube: { maxShort: 2160, crf: 18, maxrate: '40M', fps: 60 },
    instagram: { maxShort: 1080, crf: 20, maxrate: '8M', fps: 30 },
    tiktok: { maxShort: 1080, crf: 20, maxrate: '10M', fps: 60 },
    x: { maxShort: 1080, crf: 21, maxrate: '12M', fps: 60 },
    linkedin: { maxShort: 1080, crf: 21, maxrate: '10M', fps: 30 },
    chat: { maxShort: 1080, crf: 23, maxrate: '6M', fps: 30 },
  } as const;
  tool(
    'export_for',
    {
      title: 'Export for a platform, or a small copy',
      annotations: WRITES,
      description:
        'Re-encode a finished video for one platform (youtube, instagram, tiktok, x, linkedin, or chat for WhatsApp, Slack and email): right size, frame rate cap, bitrate and -14 LUFS audio. The shape never changes. Pass max_mb for a small copy or a size limit: it hits the size in one call, with a two-pass encode and a picture size that suits the bitrate. Use this instead of ffmpeg. Runs as a task.',
      inputSchema: z.object({ path: z.string(), platform: z.enum(['youtube', 'instagram', 'tiktok', 'x', 'linkedin', 'chat']), out: z.string().optional(), max_mb: z.number().positive().optional().describe('Largest file size to produce, MB (two-pass encode)') }),
    },
    async ({ path, platform, out, max_mb }, ctx) =>
      runJob(ctx, 'export', async (job) => {
        const f = exists(path);
        const p = await probe(f);
        if (!p.width || !p.height) throw new Error(`${basename(f)} has no picture. export_for makes videos.`);
        const spec = PLATFORMS[platform];
        const o = out ? expand(out) : f.replace(/\.[^.]+$/, `.${platform}.mp4`);
        const short = Math.min(p.width, p.height);
        // Spend the size budget on the picture, less the audio and 5 % for the container and overshoot.
        const kbps = max_mb ? Math.floor((max_mb * 8000 * 0.95) / p.duration - (p.acodec ? 128 : 0)) : Infinity;
        if (kbps < 100) throw new Error(`${max_mb} MB is too small for ${fmtTime(p.duration)} of video.`);
        // Few bits look better spread over fewer pixels.
        const most = Math.min(spec.maxShort, kbps < 400 ? 480 : kbps < 900 ? 720 : Infinity);
        const scale = short > most ? (p.width <= p.height ? `scale=${most}:-2` : `scale=-2:${most}`) : 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
        const fps = Math.min(p.fps ?? 30, spec.fps);
        const video = ['-hide_banner', '-y', '-i', f, '-vf', `${scale},fps=${fps}`, '-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p'];
        const audio = ['-af', 'aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', max_mb ? '128k' : '192k', '-ar', '48000', '-movflags', '+faststart', o];
        if (!max_mb) {
          await run(need('ffmpeg'), [...video, '-crf', String(spec.crf), '-maxrate', spec.maxrate, '-bufsize', spec.maxrate.replace('M', '') + '0M', ...audio], { signal: job.signal });
        } else {
          const tmp = mkdtempSync(join(tmpdir(), 'sam-export-'));
          try {
            const rate = ['-b:v', `${kbps}k`, '-passlogfile', join(tmp, 'x264'), '-pass'];
            await run(need('ffmpeg'), [...video, ...rate, '1', '-an', '-f', 'null', '-'], { signal: job.signal });
            await run(need('ffmpeg'), [...video, ...rate, '2', ...audio], { signal: job.signal });
          } finally {
            rmSync(tmp, { recursive: true, force: true });
          }
        }
        const q = await probe(o);
        return text(`${platform}: ${o} (${q.width}x${q.height} @ ${q.fps}, ${fmtBytes(q.sizeBytes)})`, { out: o });
      }),
  );
}

/** The whole video as tiled frames, 16 to a sheet (32 for vertical), at most 6 sheets; times are listed, not burned in. */
async function contactSheets(p: Probe, every: number, from = 0, to = p.duration) {
  const f = p.path;
  const end = Math.min(to, p.pictureEnd);
  if (from >= end) throw new Error(`from (${from}) must be before to (${end})`);
  const [cols, rows, cell] = (p.width ?? 0) < (p.height ?? 0) ? [8, 4, 216] : [4, 4, 480];
  const step = Math.max(every, (end - from) / (cols * rows * 6));
  const times = Array.from({ length: Math.max(1, Math.ceil((end - from) / step - 1e-6)) }, (_, i) => from + i * step);
  const pages = Array.from({ length: Math.ceil(times.length / (cols * rows)) }, (_, s) => times.slice(s * cols * rows, (s + 1) * cols * rows));
  const tile = `tile=${cols}x${rows}:padding=6:color=black`;
  const tmp = mkdtempSync(join(tmpdir(), 'sam-sheet-'));
  try {
    const sheets = pages.map((_, s) => join(tmp, `sheet${s}.jpg`));
    // A still decodes from the keyframe before it (half a gap on average) and starts an ffmpeg, which costs about as much
    // as decoding another 0.5 s. When the frames are closer together than that, decode the stretch once instead.
    if (step <= 0.5 || (step <= 3 && step <= 0.5 + (await keyframeGap(f, from)) / 2)) {
      await pool(pages, 3, (page, s) =>
        // fps: at each step, the frame on screen then. The 1 ms keeps a frame that starts exactly on a step from rounding into the next one.
        run(need('ffmpeg'), ['-hide_banner', '-y', '-threads', '2', '-ss', Math.min(page[0], lastFrame(p)).toFixed(3), '-t', (page.length * step).toFixed(3), '-i', f, '-an', '-vf',
          `settb=1/90000,setpts=PTS-90,fps=${(1 / step).toFixed(6)}:start_time=0:round=up,trim=end_frame=${page.length},scale=${cell}:-2${TO_JPEG},${tile}`, '-frames:v', '1', '-q:v', '4', sheets[s]]));
    } else {
      await pool(times, STILLS_AT_ONCE, (t, i) => still(p, t, cell, join(tmp, `s${Math.floor(i / (cols * rows))}_${String(i % (cols * rows)).padStart(3, '0')}.jpg`)));
      await pool(sheets, 3, (sheet, s) => run(need('ffmpeg'), ['-hide_banner', '-y', '-framerate', '1', '-i', join(tmp, `s${s}_%03d.jpg`), '-vf', tile, '-frames:v', '1', '-q:v', '4', sheet]));
    }
    const content: Array<Record<string, unknown>> = [];
    if (step > every + 1e-6) content.push({ type: 'text', text: `Showing one frame every ${step.toFixed(2)} s, not ${every}: six sheets is the most one call returns. Pass from/to for a closer look.` });
    for (const [s, page] of pages.entries()) {
      content.push({ type: 'text', text: `${cols} across, left to right then down: ${page.map((t) => t.toFixed(2)).join(', ')} s` });
      content.push({ type: 'image', data: readFileSync(sheets[s]).toString('base64'), mimeType: 'image/jpeg' });
    }
    return content;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** hyperframes check --json is long (every frame, every element). Group findings so an agent can act on them. */
function summarizeCheck(j: unknown): string {
  type F = { severity?: string; code?: string; rule?: string; message: string; selector?: string; time?: number; fixHint?: string };
  const found: F[] = [];
  const walk = (o: unknown) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (o && typeof o === 'object') {
      const r = o as Record<string, unknown>;
      if (typeof r.message === 'string') found.push(r as unknown as F);
      for (const v of Object.values(r)) if (v && typeof v === 'object') walk(v);
    }
  };
  walk(j);
  const groups = new Map<string, { f: F; n: number; times: number[]; sel: Set<string> }>();
  for (const f of found) {
    const key = `${f.severity ?? ''}|${f.code ?? f.rule ?? ''}|${f.message}`;
    const g = groups.get(key) ?? { f, n: 0, times: [], sel: new Set<string>() };
    g.n++;
    if (typeof f.time === 'number') g.times.push(f.time);
    if (f.selector) g.sel.add(f.selector);
    groups.set(key, g);
  }
  const rank = (s?: string) => (s === 'error' ? 0 : s === 'warning' ? 1 : 2);
  const top = j && typeof j === 'object' && !Array.isArray(j) ? Object.entries(j as Record<string, unknown>).filter(([, v]) => v === null || typeof v !== 'object') : [];
  const lines = [top.map(([k, v]) => `${k}: ${v}`).join(', ') || 'check finished', `${found.length} findings in ${groups.size} kinds:`];
  for (const g of [...groups.values()].sort((a, b) => rank(a.f.severity) - rank(b.f.severity) || b.n - a.n)) {
    const t = g.times.sort((a, b) => a - b);
    const times = t.length ? ` at ${t.slice(0, 8).map((x) => x.toFixed(2)).join(', ')}${t.length > 8 ? ` (+${t.length - 8})` : ''}` : '';
    const sel = g.sel.size ? ` on ${[...g.sel].slice(0, 6).join(', ')}${g.sel.size > 6 ? ' ...' : ''}` : '';
    lines.push(`- [${g.f.severity ?? 'info'}${g.f.code ?? g.f.rule ? ' ' + (g.f.code ?? g.f.rule) : ''}] x${g.n} ${g.f.message}${sel}${times}${g.f.fixHint ? `\n  fix: ${g.f.fixHint}` : ''}`);
  }
  return lines.join('\n');
}
