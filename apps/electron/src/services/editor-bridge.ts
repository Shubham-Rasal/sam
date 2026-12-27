/**
 * HTTP bridge for the agents' tools. Runs in Electron main process.
 * The tools call http://localhost:7824/api/* to access timeline state and execute edits.
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { hybridSearch, getAssetByPath, getTranscriptsForAsset } from '../database';
import { cachedMediaResult } from './media-result-cache';
import { detectSilenceRegions, measureSilenceLevel, type SilenceRegion } from './silence-detection';
import { transcribeMediaFileRange } from './transcribe-media-range';
import { getMediaDurationSec } from './video-understanding-service';
import { generateEmbedding } from './embedding-service';
import { parse } from 'node-html-parser';
import type { Clip, EditSpec } from '../editor/types';
import { createDefaultTracks } from '../editor/spec-utils';
import { getClipTimelineEndSec } from '../editor/media-utils';
import { getBridgeEditType, validateBridgeEditBody } from '../shared/edit-commands';
import { computeSpecMetrics } from '../shared/spec-metrics';
import { handleMcpRequest } from '../mcp/bridge-mcp';
import { BRIDGE_PORT } from './bridge-port';
import { isLocalRequest } from './local-request';
import { listInstalledFonts } from './installed-fonts';
import { addProjectFont } from './project-font-files';
import { MAX_PREVIEW_FRAMES, type FrameRequest, type PreviewPicture } from './frame-preview';
import { BUILTIN_FONT_IDS, BUILTIN_FONT_LABELS, FONT_NOTES, findFontId } from '../editor/project-fonts';
import { ASPECT_RATIO_PRESETS, type AspectRatioId } from '../editor/types';

const PORT = BRIDGE_PORT;

let server: http.Server | null = null;
let mainWindow: BrowserWindow | null = null;

export type BridgeState = {
  spec: EditSpec;
  currentTime: number;
  workspaceFolder: string | null;
  selectedClipId: string | null;
  selectedTrackId: string | null;
  selectedClipIds: string[];
  aspectRatio: string;
  /** Everything in the media library, whether or not it is on the timeline. */
  mediaPaths: string[];
};

let state: BridgeState = {
  spec: { tracks: createDefaultTracks(), clips: [], captions: [], overlays: [], textClips: [] },
  currentTime: 0,
  workspaceFolder: null,
  selectedClipId: null,
  selectedTrackId: null,
  selectedClipIds: [],
  aspectRatio: '16:9',
  mediaPaths: [],
};

export const getBridgeState = (): Readonly<BridgeState> => state;

export function updateBridgeState(partial: Partial<BridgeState>): void {
  state = { ...state, ...partial };
}

function getDestFolder(): string {
  const base = state.workspaceFolder ?? process.cwd();
  return `${base}/downloads`;
}

export type AgentEditResultMetrics = {
  clipCount: number;
  approxDurationSec: number;
  specHash: string;
  /** Present when the edit created a track (e.g. add_track). */
  trackId?: string;
};

const pendingAgentEdits = new Map<
  string,
  { resolve: (v: AgentEditResultMetrics) => void; reject: (e: Error) => void }
>();

let agentEditResultHandlerRegistered = false;

/** Call once from main process so renderer can ack agent edits with metrics. */
export function registerAgentEditResultHandler(): void {
  if (agentEditResultHandlerRegistered) return;
  agentEditResultHandlerRegistered = true;
  ipcMain.handle(
    'agent:apply_edit_result',
    (
      _e,
      payload: { requestId: string; ok: boolean; error?: string } & Partial<AgentEditResultMetrics>
    ) => {
      const p = pendingAgentEdits.get(payload.requestId);
      if (!p) return;
      pendingAgentEdits.delete(payload.requestId);
      if (payload.ok && payload.specHash != null && payload.clipCount != null && payload.approxDurationSec != null) {
        p.resolve({
          clipCount: payload.clipCount,
          approxDurationSec: payload.approxDurationSec,
          specHash: payload.specHash,
          ...(payload.trackId != null ? { trackId: payload.trackId } : {}),
        });
      } else {
        p.reject(new Error(payload.error ?? 'Edit failed'));
      }
    }
  );
}

function sendEditToRenderer(type: string, params: unknown): Promise<AgentEditResultMetrics> {
  return new Promise((resolve, reject) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      reject(new Error('No browser window for agent edit'));
      return;
    }
    const requestId = randomUUID();
    const t = setTimeout(() => {
      if (pendingAgentEdits.has(requestId)) {
        pendingAgentEdits.delete(requestId);
        reject(new Error('Agent edit timed out (no renderer ack)'));
      }
    }, 120_000);
    pendingAgentEdits.set(requestId, {
      resolve: (v) => {
        clearTimeout(t);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(t);
        reject(e);
      },
    });
    mainWindow.webContents.send('agent:apply_edit', { requestId, type, params });
  });
}

async function readBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  // Joined before decoding, so a letter split across two chunks survives.
  return Buffer.concat(chunks).toString('utf8');
}

/** Fonts that text in this project can use, by the name an agent gives as `fontFamilyId`. */
async function handleListFonts(): Promise<string> {
  const installed = await listInstalledFonts();
  return JSON.stringify({
    recommended: Object.fromEntries(installed.filter((f) => FONT_NOTES[f]).map((f) => [f, FONT_NOTES[f]!.note])),
    addedToProject: (state.spec.projectFonts ?? []).map((f) => f.label),
    generic: Object.fromEntries(Object.values(BUILTIN_FONT_IDS).map((id) => [id, BUILTIN_FONT_LABELS[id]])),
    installed: installed.filter((f) => !FONT_NOTES[f]),
  });
}

/** Swaps the font name an agent gave for the id SAM stores. A font that is not there is an error, not a silent stand-in. */
async function withKnownFont(type: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
  const inUpdates = type === 'update_text_clip';
  if (!inUpdates && !['add_text_clip', 'add_caption', 'add_overlay'].includes(type)) return params;
  const fields = (inUpdates ? params.updates : params) as Record<string, unknown>;
  const name = fields.fontFamilyId;
  if (typeof name !== 'string' || !name.trim()) return params;
  const installed = await listInstalledFonts();
  const id = findFontId(name, state.spec.projectFonts, installed);
  if (!id) {
    const first = name.replace(/^system:/i, '').trim().split(/\s+/)[0]!.toLowerCase();
    const near = installed.filter((f) => f.toLowerCase().includes(first)).slice(0, 6);
    throw new Error(
      `There is no font called "${name}" on this computer or in the project.${near.length ? ` Similar: ${near.join(', ')}.` : ''} list_fonts shows what there is, and add_font adds a font file.`
    );
  }
  const known = { ...fields, fontFamilyId: id };
  return inUpdates ? { ...params, updates: known } : known;
}

const applyEdit = async (type: string, params: Record<string, unknown>) =>
  sendEditToRenderer(type, await withKnownFont(type, params));

async function handleAddFont(fontPath: unknown): Promise<string> {
  if (typeof fontPath !== 'string' || !path.isAbsolute(fontPath)) throw new Error('add_font requires path: the full path of a font file');
  if (!state.workspaceFolder) throw new Error('Open a project first');
  const entry = await addProjectFont(state.workspaceFolder, fontPath);
  await sendEditToRenderer('add_font', { entry });
  return JSON.stringify({ ok: true, fontFamilyId: entry.id, label: entry.label, ...(entry.weights ? { weights: entry.weights } : {}) });
}

let renderFrames: ((request: FrameRequest) => Promise<PreviewPicture[]>) | null = null;

/** The export code in main.ts has what is needed to draw a frame. */
export function setFrameRenderer(render: typeof renderFrames): void {
  renderFrames = render;
}

export async function handlePreviewFrame(times: unknown): Promise<string> {
  const list = Array.isArray(times) ? times : [];
  if (!list.length || !list.every((t) => typeof t === 'number' && Number.isFinite(t) && t >= 0)) {
    throw new Error('preview_frame requires times: a list of seconds on the timeline');
  }
  if (list.length > MAX_PREVIEW_FRAMES) throw new Error(`preview_frame shows up to ${MAX_PREVIEW_FRAMES} moments at once`);
  if (!renderFrames) throw new Error('SAM is still starting');
  const end = summarizeTimeline(state.spec).approxDurationSec;
  if (end <= 0) throw new Error('The timeline is empty');
  const late = list.find((t) => t >= end);
  if (late !== undefined) throw new Error(`The video is ${Math.round(end * 100) / 100}s long, so there is nothing at ${late}s`);
  const { width, height } = ASPECT_RATIO_PRESETS[state.aspectRatio as AspectRatioId] ?? ASPECT_RATIO_PRESETS['16:9'];
  const frames = await renderFrames({
    spec: state.spec,
    times: list as number[],
    width,
    height,
    workspaceFolder: state.workspaceFolder ?? undefined,
  });
  return JSON.stringify({ frames });
}

async function handleSearchAssets(query: string): Promise<string> {
  let embedding: Float32Array | undefined;
  try {
    embedding = await generateEmbedding(query);
  } catch {
    // FTS only
  }
  const results = hybridSearch(query, embedding, 50);
  const videoResults = results
    .filter((r) => /\.(mp4|webm|mov|avi|mkv)$/i.test(r.asset.path))
    .map((r) => ({
      path: r.asset.path,
      tags: r.tags.map((t) => t.tag),
      caption: r.captions[0]?.caption ?? null,
      score: r.score,
    }));
  const topResults = videoResults.slice(0, 10);
  return JSON.stringify({ count: videoResults.length, results: topResults });
}

async function handleFetchUrl(url: string): Promise<string> {
  const res = await fetch(url);
  const html = await res.text();
  const root = parse(html);
  const text = root.querySelector('body')?.text?.trim() ?? root.text?.trim() ?? '';
  return text.replace(/\s+/g, ' ').slice(0, 15000);
}

async function handleSearchWeb(query: string): Promise<string> {
  try {
    const { tavily } = await import('@tavily/core');
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) throw new Error('TAVILY_API_KEY not set');
    const client = tavily({ apiKey });
    const result = await client.search(query, { maxResults: 5 });
    const results = result.results ?? [];
    return JSON.stringify(
      results.map((r: { title?: string; content?: string; url?: string }) => ({
        title: r.title,
        content: r.content?.slice(0, 500),
        url: r.url,
      }))
    );
  } catch (err) {
    return JSON.stringify({ error: err instanceof Error ? err.message : String(err) });
  }
}

function summarizeTimeline(spec: EditSpec): {
  clipCount: number;
  captionCount: number;
  overlayCount: number;
  textClipCount: number;
  audioClipCount: number;
  trackCount: number;
  approxDurationSec: number;
} {
  return {
    clipCount: spec.clips.length,
    captionCount: spec.captions.length,
    overlayCount: spec.overlays.length,
    textClipCount: spec.textClips?.length ?? 0,
    audioClipCount: spec.audioClips?.length ?? 0,
    trackCount: spec.tracks.length,
    approxDurationSec: computeSpecMetrics(spec).approxDurationSec,
  };
}

function validateTimelineSpec(spec: EditSpec): string[] {
  const issues: string[] = [];
  for (const c of spec.clips) {
    if (c.end < c.start) issues.push(`Clip ${c.id}: trim end < trim start`);
    if (c.timelineStart < 0) issues.push(`Clip ${c.id}: negative timelineStart`);
    if (!c.videoPath) issues.push(`Clip ${c.id}: missing videoPath`);
  }
  for (const c of spec.clips) {
    if (!fs.existsSync(c.videoPath)) issues.push(`Clip ${c.id}: file not found ${c.videoPath}`);
  }
  return issues;
}

function runFfprobeJson(videoPath: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      videoPath,
    ]);
    let out = '';
    let err = '';
    proc.stdout?.on('data', (d) => {
      out += d.toString();
    });
    proc.stderr?.on('data', (d) => {
      err += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(err || `ffprobe exited ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(out) as Record<string, unknown>);
      } catch (e) {
        reject(e);
      }
    });
  });
}

async function handleExtractFrame(videoPath: string, timeSeconds: number): Promise<string> {
  if (!fs.existsSync(videoPath)) throw new Error(`File not found: ${videoPath}`);
  const destRoot = path.join(getDestFolder(), 'frames');
  await fsp.mkdir(destRoot, { recursive: true });
  const base = path.basename(videoPath, path.extname(videoPath));
  const safeT = String(timeSeconds).replace(/[^\d.]/g, '_');
  const outFile = path.join(destRoot, `${base}-${safeT}-${Date.now()}.jpg`);
  await new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-y',
      '-ss',
      String(Math.max(0, timeSeconds)),
      '-i',
      videoPath,
      '-vframes',
      '1',
      '-q:v',
      '2',
      outFile,
    ]);
    let err = '';
    proc.stderr?.on('data', (d) => {
      err += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) reject(new Error(err || `ffmpeg exited ${code}`));
      else resolve();
    });
  });
  const result = JSON.stringify({ path: outFile, timeSeconds, success: true });
  mainWindow?.webContents.send('agent:asset-produced', { path: outFile, kind: 'frame' });
  return result;
}

async function handleExtractVideoClip(
  videoPath: string,
  startSeconds: number,
  endSeconds: number,
  outputBasename?: string
): Promise<string> {
  if (!fs.existsSync(videoPath)) throw new Error(`File not found: ${videoPath}`);
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds)) {
    throw new Error('startSeconds and endSeconds must be finite numbers');
  }
  if (startSeconds < 0) throw new Error('startSeconds must be >= 0');
  const duration = endSeconds - startSeconds;
  if (duration <= 0) {
    throw new Error('endSeconds must be greater than startSeconds');
  }
  const maxSec = 4 * 3600;
  if (duration > maxSec) {
    throw new Error(`Clip duration must be at most ${maxSec} seconds`);
  }

  const destRoot = path.join(getDestFolder(), 'clips');
  await fsp.mkdir(destRoot, { recursive: true });
  const base = path.basename(videoPath, path.extname(videoPath));
  const ext = path.extname(videoPath) || '.mp4';
  let stem: string;
  if (outputBasename?.trim()) {
    stem = path
      .basename(outputBasename.trim(), path.extname(outputBasename.trim()))
      .replace(/[^-\w.]/g, '_')
      .slice(0, 200);
  } else {
    const safeStart = String(startSeconds).replace(/[^\d.]/g, '_');
    const safeEnd = String(endSeconds).replace(/[^\d.]/g, '_');
    stem = `${base}-${safeStart}-${safeEnd}-${Date.now()}`;
  }
  const outFile = path.join(destRoot, `${stem}${ext}`);

  await new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-y',
      '-ss',
      String(Math.max(0, startSeconds)),
      '-i',
      videoPath,
      '-t',
      String(duration),
      '-c',
      'copy',
      '-avoid_negative_ts',
      'make_zero',
      outFile,
    ]);
    let err = '';
    proc.stderr?.on('data', (d) => {
      err += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) reject(new Error(err || `ffmpeg exited ${code}`));
      else resolve();
    });
  });

  const result = JSON.stringify({
    path: outFile,
    startSeconds,
    endSeconds,
    durationSeconds: duration,
    success: true,
  });
  mainWindow?.webContents.send('agent:asset-produced', { path: outFile, kind: 'clip' });
  return result;
}

/** Resolve a video or audio clip id to an absolute file path (for analysis / ffmpeg). */
function resolveMediaPathByClipId(spec: EditSpec, clipId: string): { path: string; kind: 'video' | 'audio' } | null {
  const vc = spec.clips.find((c) => c.id === clipId);
  if (vc) return { path: vc.videoPath, kind: 'video' };
  const ac = spec.audioClips?.find((a) => a.id === clipId);
  if (ac) return { path: ac.audioPath, kind: 'audio' };
  return null;
}

async function handleFindSilentSections(
  mediaPath: string,
  opts?: { minSilenceDurationSec?: number; noiseDb?: number }
): Promise<{ path: string; minSilenceDurationSec: number; noiseDb: number; sections: SilenceRegion[] }> {
  if (!mediaPath) throw new Error('path required');
  if (!fs.existsSync(mediaPath)) throw new Error(`File not found: ${mediaPath}`);
  const d = opts?.minSilenceDurationSec ?? 0.5;
  return cachedMediaResult('silence', mediaPath, [d, opts?.noiseDb ?? 'measured'], async () => {
    const noise = opts?.noiseDb ?? (await measureSilenceLevel('ffmpeg', mediaPath));
    const sections = await detectSilenceRegions('ffmpeg', {
      filePath: mediaPath,
      minSilenceDuration: d,
      noiseThresholdDb: noise,
    });
    return { path: mediaPath, minSilenceDurationSec: d, noiseDb: noise, sections };
  });
}

async function handleTranscribe(
  filePath: string,
  opts?: { clipStart?: number; clipEnd?: number; modelName?: string }
): Promise<string> {
  if (!filePath) throw new Error('path required');
  if (!fs.existsSync(filePath)) throw new Error(`File not found: ${filePath}`);

  const clipStart = Number.isFinite(opts?.clipStart) ? Math.max(0, opts!.clipStart!) : 0;
  let clipEnd = opts?.clipEnd;
  if (clipEnd === undefined) {
    const dur = await getMediaDurationSec(filePath);
    if (dur != null && dur > 0) clipEnd = dur;
  }

  const segments = await transcribeMediaFileRange(
    filePath,
    clipStart,
    clipEnd,
    opts?.modelName,
    undefined
  );
  const fullText = segments.map((s) => s.text).join(' ').trim();
  return JSON.stringify({
    path: filePath,
    engine: 'local_whisper',
    clipStart,
    clipEnd: clipEnd ?? null,
    segmentCount: segments.length,
    segments,
    fullText,
  });
}

async function handleGetTranscript(videoPath: string): Promise<string> {
  const asset = getAssetByPath(videoPath);
  if (!asset) {
    return JSON.stringify({
      path: videoPath,
      segments: [],
      note: 'Asset not in library index — run ingest or video understanding for this file',
    });
  }
  const segments = getTranscriptsForAsset(asset.id);
  return JSON.stringify({ path: videoPath, segments });
}

async function handleSearchTranscript(query: string): Promise<string> {
  const q = query.trim();
  if (!q) return JSON.stringify({ results: [] });
  let embedding: Float32Array | undefined;
  try {
    embedding = await generateEmbedding(q);
  } catch {
    /* FTS only */
  }
  const rows = hybridSearch(q, embedding, 15);
  const qLower = q.toLowerCase();
  const results = rows.map((r) => {
    const segs = getTranscriptsForAsset(r.asset.id);
    const matching = segs.filter((s) => s.text.toLowerCase().includes(qLower));
    const transcriptSegments = matching.length > 0 ? matching.slice(0, 25) : segs.slice(0, 8);
    return {
      path: r.asset.path,
      score: r.score,
      transcriptSegments,
    };
  });
  return JSON.stringify({ query: q, results });
}


export function startBridge(win: BrowserWindow): void {
  if (server) {
    console.log('[SAM Bridge] Already running');
    return;
  }
  mainWindow = win;

  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
    const pathname = url.pathname;

    const setJson = (body: string, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(body);
    };

    if (!isLocalRequest(req.headers)) {
      setJson(JSON.stringify({ error: 'Only programs on this computer can use this' }), 403);
      return;
    }

    try {
      // /mcp — MCP Streamable HTTP transport (any method: POST, GET, DELETE)
      if (pathname === '/mcp' || pathname.startsWith('/mcp/')) {
        let parsedBody: unknown;
        if (req.method === 'POST') {
          const raw = await readBody(req);
          try { parsedBody = raw ? JSON.parse(raw) : undefined; } catch { parsedBody = undefined; }
        }
        await handleMcpRequest(req, res, parsedBody);
        return;
      }

      // GET /api/health — liveness check for MCP server and other clients
      if (pathname === '/api/health' && req.method === 'GET') {
        setJson(JSON.stringify({ ok: true, version: '1.0', bridge: 'sam-editor' }));
        return;
      }

      // GET /api/timeline
      if (pathname === '/api/timeline' && req.method === 'GET') {
        setJson(JSON.stringify({ spec: state.spec, currentTime: state.currentTime }));
        return;
      }

      // GET /api/clip-details?clipId=
      if (pathname === '/api/clip-details' && req.method === 'GET') {
        const clipId = url.searchParams.get('clipId') ?? '';
        if (!clipId) {
          setJson(JSON.stringify({ error: 'clipId required' }), 400);
          return;
        }
        const vc = state.spec.clips.find((c) => c.id === clipId);
        if (vc) {
          setJson(JSON.stringify({ kind: 'video', clip: vc }));
          return;
        }
        const ac = state.spec.audioClips?.find((a) => a.id === clipId);
        if (ac) {
          setJson(JSON.stringify({ kind: 'audio', clip: ac }));
          return;
        }
        setJson(JSON.stringify({ error: 'Clip not found' }), 404);
        return;
      }

      // GET /api/clips-in-range?start=&end=
      if (pathname === '/api/clips-in-range' && req.method === 'GET') {
        const start = parseFloat(url.searchParams.get('start') ?? '');
        const end = parseFloat(url.searchParams.get('end') ?? '');
        if (!Number.isFinite(start) || !Number.isFinite(end)) {
          setJson(JSON.stringify({ error: 'start and end must be finite numbers' }), 400);
          return;
        }
        if (end <= start) {
          setJson(JSON.stringify({ error: 'end must be greater than start' }), 400);
          return;
        }
        const clips = state.spec.clips.filter((c) => {
          const clipEnd = getClipTimelineEndSec(c);
          return c.timelineStart < end && clipEnd > start;
        });
        setJson(JSON.stringify(clips));
        return;
      }

      // GET /api/audio-clips
      if (pathname === '/api/audio-clips' && req.method === 'GET') {
        setJson(JSON.stringify(state.spec.audioClips ?? []));
        return;
      }

      // GET /api/clip-analysis?clipId=
      if (pathname === '/api/clip-analysis' && req.method === 'GET') {
        const clipId = url.searchParams.get('clipId') ?? '';
        if (!clipId) {
          setJson(JSON.stringify({ error: 'clipId required' }), 400);
          return;
        }
        const resolved = resolveMediaPathByClipId(state.spec, clipId);
        if (!resolved) {
          setJson(JSON.stringify({ error: 'Clip not found' }), 404);
          return;
        }
        try {
          const body = await handleTranscribe(resolved.path);
          const parsed = JSON.parse(body) as Record<string, unknown>;
          setJson(JSON.stringify({ ...parsed, clipKind: resolved.kind }));
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // GET /api/clip-transcript?clipId=
      if (pathname === '/api/clip-transcript' && req.method === 'GET') {
        const clipId = url.searchParams.get('clipId') ?? '';
        if (!clipId) {
          setJson(JSON.stringify({ error: 'clipId required' }), 400);
          return;
        }
        const resolved = resolveMediaPathByClipId(state.spec, clipId);
        if (!resolved) {
          setJson(JSON.stringify({ error: 'Clip not found' }), 404);
          return;
        }
        const body = await handleGetTranscript(resolved.path);
        setJson(body);
        return;
      }

      // GET /api/search-assets?query=...
      if (pathname === '/api/search-assets' && req.method === 'GET') {
        const query = url.searchParams.get('query') ?? '';
        const body = await handleSearchAssets(query);
        setJson(body);
        return;
      }

      // POST /api/fetch-url
      if (pathname === '/api/fetch-url' && req.method === 'POST') {
        const body = await readBody(req);
        const { url: fetchUrl } = JSON.parse(body) as { url: string };
        const text = await handleFetchUrl(fetchUrl);
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(text);
        return;
      }

      // POST /api/search-web
      if (pathname === '/api/search-web' && req.method === 'POST') {
        const body = await readBody(req);
        const { query } = JSON.parse(body) as { query: string };
        const result = await handleSearchWeb(query);
        setJson(result);
        return;
      }

      // GET /api/transcript?path=
      if (pathname === '/api/transcript' && req.method === 'GET') {
        const videoPath = url.searchParams.get('path') ?? '';
        const body = await handleGetTranscript(videoPath);
        setJson(body);
        return;
      }

      // GET /api/search-transcript?query=
      if (pathname === '/api/search-transcript' && req.method === 'GET') {
        const query = url.searchParams.get('query') ?? '';
        const body = await handleSearchTranscript(query);
        setJson(body);
        return;
      }

      // GET /api/media-info?path=
      if (pathname === '/api/media-info' && req.method === 'GET') {
        const videoPath = url.searchParams.get('path') ?? '';
        if (!videoPath) {
          setJson(JSON.stringify({ error: 'path required' }), 400);
          return;
        }
        try {
          const probe = await runFfprobeJson(videoPath);
          setJson(JSON.stringify({ path: videoPath, probe }));
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // GET /api/editor-context
      if (pathname === '/api/editor-context' && req.method === 'GET') {
        const spec = state.spec;
        const summary = summarizeTimeline(spec);
        const validationIssues = validateTimelineSpec(spec);
        const primaryId = state.selectedClipId;
        let selectedClip: Clip | null = null;
        if (primaryId) {
          selectedClip = spec.clips.find((c) => c.id === primaryId) ?? null;
        }
        setJson(
          JSON.stringify({
            currentTime: state.currentTime,
            selection: {
              selectedClipId: state.selectedClipId,
              selectedTrackId: state.selectedTrackId,
              selectedClipIds: state.selectedClipIds,
            },
            timelineSummary: summary,
            validationIssues,
            selectedClip,
          })
        );
        return;
      }

      // GET /api/fonts — fonts that text can use
      if (pathname === '/api/fonts' && req.method === 'GET') {
        setJson(await handleListFonts());
        return;
      }

      // POST /api/add-font  { path }  and  /api/preview-frame  { times }
      if ((pathname === '/api/add-font' || pathname === '/api/preview-frame') && req.method === 'POST') {
        const given = JSON.parse((await readBody(req)) || '{}') as { path?: unknown; times?: unknown };
        setJson(pathname === '/api/add-font' ? await handleAddFont(given.path) : await handlePreviewFrame(given.times));
        return;
      }

      // POST /api/extract-frame  { path, timeSeconds }
      if (pathname === '/api/extract-frame' && req.method === 'POST') {
        const body = await readBody(req);
        const { path: videoPath, timeSeconds } = JSON.parse(body) as {
          path: string;
          timeSeconds: number;
        };
        const result = await handleExtractFrame(videoPath, timeSeconds);
        setJson(result);
        return;
      }

      // POST /api/extract-video-clip  { path, startSeconds, endSeconds, outputBasename? }
      if (pathname === '/api/extract-video-clip' && req.method === 'POST') {
        const body = await readBody(req);
        const parsed = JSON.parse(body) as {
          path: string;
          startSeconds: number;
          endSeconds: number;
          outputBasename?: string;
        };
        const result = await handleExtractVideoClip(
          parsed.path,
          parsed.startSeconds,
          parsed.endSeconds,
          parsed.outputBasename
        );
        setJson(result);
        return;
      }

      // POST /api/find-silent-sections  { path?, clipId?, minSilenceDuration?, noiseThresholdDb? }
      if (pathname === '/api/find-silent-sections' && req.method === 'POST') {
        const body = await readBody(req);
        let parsed: {
          path?: string;
          clipId?: string;
          minSilenceDuration?: number;
          noiseThresholdDb?: number;
        };
        try {
          parsed = JSON.parse(body || '{}') as typeof parsed;
        } catch {
          setJson(JSON.stringify({ error: 'Invalid JSON' }), 400);
          return;
        }
        let mediaPath = parsed.path?.trim() ?? '';
        if (!mediaPath && parsed.clipId) {
          const r = resolveMediaPathByClipId(state.spec, parsed.clipId);
          if (!r) {
            setJson(JSON.stringify({ error: 'clipId not found on timeline' }), 404);
            return;
          }
          mediaPath = r.path;
        }
        if (!mediaPath) {
          setJson(JSON.stringify({ error: 'path or clipId required' }), 400);
          return;
        }
        try {
          const result = await handleFindSilentSections(mediaPath, {
            minSilenceDurationSec: parsed.minSilenceDuration,
            noiseDb: parsed.noiseThresholdDb,
          });
          setJson(JSON.stringify(result));
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // POST /api/remove-silence  { clipId, noiseThresholdDb?, minSilenceDuration?, padding? }
      // Detects silence with ffmpeg then applies cuts via the renderer edit system.
      if (pathname === '/api/remove-silence' && req.method === 'POST') {
        const body = await readBody(req);
        let parsed: {
          clipId?: string;
          noiseThresholdDb?: number;
          minSilenceDuration?: number;
          padding?: number;
        };
        try {
          parsed = JSON.parse(body || '{}') as typeof parsed;
        } catch {
          setJson(JSON.stringify({ error: 'Invalid JSON' }), 400);
          return;
        }
        if (!parsed.clipId) {
          setJson(JSON.stringify({ error: 'clipId required' }), 400);
          return;
        }
        const clip = state.spec.clips.find((c) => c.id === parsed.clipId);
        if (!clip) {
          setJson(JSON.stringify({ error: 'clipId is not a video clip on the timeline' }), 404);
          return;
        }
        try {
          const { sections, noiseDb } = await handleFindSilentSections(clip.videoPath, {
            minSilenceDurationSec: parsed.minSilenceDuration,
            noiseDb: parsed.noiseThresholdDb,
          });
          const padding = parsed.padding ?? 0.1;
          // The whole file was checked; only what the clip shows, minus the padding, gets cut.
          const silentSections = sections.filter(
            (s) => Math.min(clip.end, s.end - padding) - Math.max(clip.start, s.start + padding) >= 0.01
          );
          if (silentSections.length === 0) {
            setJson(JSON.stringify({ ok: true, message: `No pause below ${noiseDb} dB in this clip. If you can hear pauses, try again with a higher noiseThresholdDb.`, regionsFound: 0 }));
            return;
          }
          const metrics = await sendEditToRenderer('remove_silence', {
            clipId: parsed.clipId,
            regions: silentSections,
            padding,
          });
          const removedFromSource = silentSections.reduce(
            (sum, s) => sum + Math.min(clip.end, s.end - padding) - Math.max(clip.start, s.start + padding),
            0
          );
          const totalRemoved = removedFromSource / (clip.speed && clip.speed > 0 ? clip.speed : 1);
          setJson(JSON.stringify({
            ok: true,
            regionsFound: silentSections.length,
            totalRemovedSeconds: Math.round(totalRemoved * 100) / 100,
            message: `Removed ${silentSections.length} pause(s), ${totalRemoved.toFixed(2)} s in all, everything below ${noiseDb} dB, and closed the gaps.`,
            ...metrics,
          }));
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // POST /api/transcribe  { path, clipStart?, clipEnd?, modelName? }
      if (pathname === '/api/transcribe' && req.method === 'POST') {
        const body = await readBody(req);
        try {
          const parsed = JSON.parse(body) as {
            path?: string;
            clipStart?: number;
            clipEnd?: number;
            modelName?: string;
          };
          const result = await handleTranscribe(parsed.path ?? '', {
            clipStart: parsed.clipStart,
            clipEnd: parsed.clipEnd,
            modelName: parsed.modelName,
          });
          setJson(result);
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // POST /api/batch-edit — multiple validated edits, sequential ack with final metrics
      if (pathname === '/api/batch-edit' && req.method === 'POST') {
        const body = await readBody(req);
        let parsed: { operations?: Array<{ path: string; body?: string }> };
        try {
          parsed = JSON.parse(body || '{}') as { operations?: Array<{ path: string; body?: string }> };
        } catch {
          setJson(JSON.stringify({ error: 'Invalid JSON' }), 400);
          return;
        }
        const operations = parsed.operations ?? [];
        if (!Array.isArray(operations) || operations.length === 0) {
          setJson(JSON.stringify({ error: 'operations: non-empty array required' }), 400);
          return;
        }
        let last: AgentEditResultMetrics | undefined;
        for (const op of operations) {
          const validated = validateBridgeEditBody(op.path, op.body ?? '');
          if (validated.ok === false) {
            setJson(JSON.stringify({ error: validated.error, atPath: op.path }), 400);
            return;
          }
          last = await applyEdit(validated.type, validated.params);
        }
        setJson(JSON.stringify({ ok: true, ...last }));
        return;
      }

      // GET /api/verify-timeline — full spec + validation for agent self-audit
      if (pathname === '/api/verify-timeline' && req.method === 'GET') {
        const spec = state.spec;
        const summary = summarizeTimeline(spec);
        const validationIssues = validateTimelineSpec(spec);
        setJson(
          JSON.stringify({
            ok: true,
            spec,
            timelineSummary: summary,
            validationIssues,
            currentTime: state.currentTime,
          })
        );
        return;
      }

      // Editor mutations - forward to renderer (validated via shared edit-commands)
      if (req.method === 'POST' && getBridgeEditType(pathname)) {
        const body = await readBody(req);
        const validated = validateBridgeEditBody(pathname, body);
        if (validated.ok === false) {
          setJson(JSON.stringify({ error: validated.error }), 400);
          return;
        }
        try {
          const metrics = await applyEdit(validated.type, validated.params);
          setJson(JSON.stringify({ ok: true, ...metrics }));
        } catch (err) {
          setJson(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            }),
            500
          );
        }
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    } catch (err) {
      console.error('[SAM Bridge] Error:', err);
      setJson(
        JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
        500
      );
    }
  });

  server.on('error', (err) => {
    // Most often another SAM window holds the port. Forget the server so a later start can try again.
    console.error('[SAM Bridge] Could not start:', err);
    server = null;
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[SAM Bridge] Listening on http://127.0.0.1:${PORT}`);
    console.log(`[SAM Bridge] MCP endpoint: http://127.0.0.1:${PORT}/mcp`);
  });
}

export function stopBridge(): void {
  if (server) {
    server.close();
    server = null;
    mainWindow = null;
    console.log('[SAM Bridge] Stopped');
  }
}
