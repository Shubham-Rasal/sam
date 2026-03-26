/**
 * HTTP bridge for OpenCode tools. Runs in Electron main process.
 * OpenCode tools call http://localhost:7824/api/* to access timeline state and execute edits.
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { hybridSearch, getAssetByPath, getSegmentsForAsset, getTranscriptsForAsset } from '../database';
import { analyseAssetDirect, type AssetAnalysis } from './gemini-service';
import { generateEmbedding } from './embedding-service';
import {
  downloadFromPexels,
  searchPexels,
  downloadPexelsById,
} from './download-service';
import {
  searchYouTube,
  searchYouTubeTranscript,
  downloadYouTubeClip,
} from './youtube-service';
import { generateTts, type TimedWord } from './tts-service';
import { parse } from 'node-html-parser';
import type { Clip, EditSpec, StoryPlan } from '../editor/types';
import { createDefaultTracks, CAPTIONS_TRACK_ID } from '../editor/spec-utils';
import { getClipTimelineEndSec } from '../editor/media-utils';
import { getBridgeEditType, validateBridgeEditBody } from '../shared/edit-commands';

const PORT = 7824;

let server: http.Server | null = null;
let mainWindow: BrowserWindow | null = null;

function createEmptyStoryPlan(): StoryPlan {
  return {
    title: '',
    description: '',
    segments: [],
    sourcingSummary: null,
    updatedAt: Date.now(),
  };
}

export type BridgeState = {
  spec: EditSpec;
  currentTime: number;
  workspaceFolder: string | null;
  selectedClipId: string | null;
  selectedTrackId: string | null;
  selectedClipIds: string[];
  storyPlan: StoryPlan;
};

let state: BridgeState = {
  spec: { tracks: createDefaultTracks(), clips: [], captions: [], overlays: [], textClips: [] },
  currentTime: 0,
  workspaceFolder: null,
  selectedClipId: null,
  selectedTrackId: null,
  selectedClipIds: [],
  storyPlan: createEmptyStoryPlan(),
};

export function updateBridgeState(partial: Partial<BridgeState>): void {
  state = { ...state, ...partial };
}

export function getBridgeStoryPlan(): StoryPlan {
  return state.storyPlan;
}

export function setBridgeStoryPlan(plan: StoryPlan): void {
  state.storyPlan = plan;
  sendPlanUpdateToRenderer(plan);
}

type StorySegmentRow = StoryPlan['segments'][0];

const VISUAL_TYPE_LABELS: Record<StorySegmentRow['visualType'], string> = {
  stock_footage: 'Stock footage',
  infographic: 'Infographic',
  motion_graphic: 'Motion graphic',
  existing_clip: 'Existing clip',
};

function slugifyFilenameBase(s: string): string {
  const t = s.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  return t.length ? t : 'story-plan';
}

/** Markdown export for workspace archival (also used by HTTP tool + IPC). */
export function storyPlanToMarkdown(plan: StoryPlan): string {
  const lines: string[] = [];
  lines.push(`# ${plan.title.trim() || 'Untitled story'}`);
  lines.push('');
  if (plan.description?.trim()) {
    lines.push(`> ${plan.description.trim().replace(/\n/g, '\n> ')}`);
    lines.push('');
  }
  if (plan.script?.trim()) {
    lines.push('**Script:**');
    lines.push('');
    lines.push('```');
    lines.push(plan.script);
    lines.push('```');
    lines.push('');
  }
  lines.push('---');
  lines.push('');
  lines.push('## Segments');
  lines.push('');

  for (const seg of plan.segments as StorySegmentRow[]) {
    const vt = VISUAL_TYPE_LABELS[seg.visualType];
    lines.push(`### ${seg.id} — ${seg.startTime}–${seg.endTime} · ${vt}`);
    lines.push('');
    lines.push(`**Topic:** ${seg.topic}`);
    lines.push(`**Search:** ${seg.searchQuery}`);
    if (seg.clip) {
      const c = seg.clip;
      const src =
        c.source === 'workspace'
          ? 'workspace'
          : c.source === 'pexels'
            ? 'pexels'
            : c.source === 'youtube'
              ? 'youtube'
              : 'manual / none';
      const file = c.filename || c.localPath || '—';
      lines.push(`**Clip:** ${src} — ${file}`);
      if (c.pexelsId) lines.push(`**Pexels ID:** ${c.pexelsId}`);
      if (c.source === 'youtube' && c.youtubeUrl?.trim()) {
        lines.push(`**YouTube URL:** ${c.youtubeUrl.trim()}`);
      }
    } else {
      lines.push('**Clip:** (not sourced)');
    }
    if (seg.overlay?.text) {
      const pos = seg.overlay.position ?? '—';
      lines.push(`**Overlay:** "${seg.overlay.text}" (${pos}, ${seg.overlay.style ?? 'default'})`);
    }
    if (seg.scriptText?.trim()) {
      lines.push(`**Script line:** "${seg.scriptText.trim()}"`);
    }
    if (seg.notes?.trim()) {
      lines.push(`**Notes:** ${seg.notes.trim()}`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  if (plan.sourcingSummary) {
    const s = plan.sourcingSummary;
    const yt = s.downloadedFromYouTube ?? 0;
    lines.push(
      `*Sourcing: ${s.fromWorkspace} workspace, ${s.downloadedFromPexels} Pexels, ${yt} YouTube, ${s.needsManualSourcing} manual*`
    );
  }
  lines.push(`*Saved: ${new Date().toISOString()}*`);
  return lines.join('\n');
}

export async function saveStoryPlanMarkdownToWorkspace(params: {
  filename?: string;
}): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const ws = state.workspaceFolder;
  if (!ws) return { ok: false, error: 'No workspace folder open.' };
  const base =
    params.filename?.trim().replace(/\.md$/i, '') ||
    slugifyFilenameBase(state.storyPlan.title || 'story-plan');
  const safe = slugifyFilenameBase(base);
  const dir = path.join(ws, 'plans');
  await fsp.mkdir(dir, { recursive: true });
  const outPath = path.join(dir, `${safe}.md`);
  const md = storyPlanToMarkdown(state.storyPlan);
  await fsp.writeFile(outPath, md, 'utf-8');
  return { ok: true, path: outPath };
}

function sendPlanUpdateToRenderer(plan: StoryPlan): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent:plan_update', plan);
  }
}

function getDestFolder(forStoryPlan = false): string {
  const base = state.workspaceFolder ?? process.cwd();
  return forStoryPlan ? `${base}/footage/auto` : `${base}/downloads`;
}

export type AgentEditResultMetrics = {
  clipCount: number;
  approxDurationSec: number;
  specHash: string;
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

/** Shift word timings from clip-relative (0..duration) to absolute timeline seconds. */
function offsetTimedWords(words: TimedWord[], offset: number): TimedWord[] {
  return words.map((w) => ({
    text: w.text,
    start: w.start + offset,
    end: w.end + offset,
  }));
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
  let approxDurationSec = 0;
  for (const c of spec.clips) {
    const len = Math.max(0, c.end - c.start);
    approxDurationSec = Math.max(approxDurationSec, c.timelineStart + len);
  }
  for (const a of spec.audioClips ?? []) {
    approxDurationSec = Math.max(approxDurationSec, a.end);
  }
  for (const cap of spec.captions) {
    approxDurationSec = Math.max(approxDurationSec, cap.end);
  }
  for (const o of spec.overlays) {
    approxDurationSec = Math.max(approxDurationSec, o.end);
  }
  for (const tc of spec.textClips ?? []) {
    approxDurationSec = Math.max(approxDurationSec, tc.end);
  }
  return {
    clipCount: spec.clips.length,
    captionCount: spec.captions.length,
    overlayCount: spec.overlays.length,
    textClipCount: spec.textClips?.length ?? 0,
    audioClipCount: spec.audioClips?.length ?? 0,
    trackCount: spec.tracks.length,
    approxDurationSec,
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
  return JSON.stringify({ path: outFile, timeSeconds, success: true });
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

  return JSON.stringify({
    path: outFile,
    startSeconds,
    endSeconds,
    durationSeconds: duration,
    success: true,
  });
}

/** Resolve a video or audio clip id to an absolute file path (for analysis / ffmpeg). */
function resolveMediaPathByClipId(spec: EditSpec, clipId: string): { path: string; kind: 'video' | 'audio' } | null {
  const vc = spec.clips.find((c) => c.id === clipId);
  if (vc) return { path: vc.videoPath, kind: 'video' };
  const ac = spec.audioClips?.find((a) => a.id === clipId);
  if (ac) return { path: ac.audioPath, kind: 'audio' };
  return null;
}

function parseSilenceDetectStderr(stderr: string): Array<{ start: number; end: number; duration: number }> {
  const sections: Array<{ start: number; end: number; duration: number }> = [];
  let pendingStart: number | null = null;
  const lines = stderr.split('\n');
  for (const line of lines) {
    const mStart = /silence_start:\s*([\d.]+)/.exec(line);
    if (mStart) {
      pendingStart = parseFloat(mStart[1]);
      continue;
    }
    const mEnd = /silence_end:\s*([\d.]+)/.exec(line);
    if (mEnd && pendingStart != null) {
      const end = parseFloat(mEnd[1]);
      const durMatch = /silence_duration:\s*([\d.]+)/.exec(line);
      const duration = durMatch ? parseFloat(durMatch[1]) : end - pendingStart;
      sections.push({ start: pendingStart, end, duration });
      pendingStart = null;
    }
  }
  return sections;
}

async function handleFindSilentSections(
  mediaPath: string,
  opts?: { minSilenceDurationSec?: number; noiseDb?: number }
): Promise<string> {
  if (!mediaPath) throw new Error('path required');
  if (!fs.existsSync(mediaPath)) throw new Error(`File not found: ${mediaPath}`);
  const d = opts?.minSilenceDurationSec ?? 0.5;
  const noise = opts?.noiseDb ?? -50;
  const af = `silencedetect=noise=${noise}dB:d=${d}`;

  const stderr = await new Promise<string>((resolve, reject) => {
    const proc = spawn('ffmpeg', ['-hide_banner', '-nostats', '-i', mediaPath, '-af', af, '-f', 'null', '-']);
    let err = '';
    proc.stderr?.on('data', (chunk) => {
      err += chunk.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0 && code != null) {
        reject(new Error(err || `ffmpeg exited ${code}`));
        return;
      }
      resolve(err);
    });
  });

  const sections = parseSilenceDetectStderr(stderr);
  return JSON.stringify({ path: mediaPath, minSilenceDurationSec: d, noiseDb: noise, sections });
}

function buildCachedVideoAnalysis(filePath: string): AssetAnalysis | null {
  const asset = getAssetByPath(filePath);
  if (!asset || asset.type !== 'video') return null;
  const segments = getSegmentsForAsset(asset.id);
  if (segments.length === 0) return null;

  const descriptions = segments.map((s) => s.description).filter(Boolean) as string[];
  const description = descriptions.join('\n\n') || 'Indexed video';

  const tagSet = new Set<string>();
  for (const s of segments) {
    if (s.tags_json) {
      try {
        const arr = JSON.parse(s.tags_json) as unknown;
        if (Array.isArray(arr)) {
          for (const t of arr) {
            if (typeof t === 'string') tagSet.add(t);
          }
        }
      } catch {
        /* ignore */
      }
    }
  }

  const key_moments: Array<{ offset: number; description: string }> = [];
  for (const s of segments) {
    if (!s.key_moments_json) continue;
    try {
      const km = JSON.parse(s.key_moments_json) as Array<{ offset: number; description: string }>;
      if (!Array.isArray(km)) continue;
      for (const m of km) {
        if (
          m &&
          typeof m.offset === 'number' &&
          typeof m.description === 'string'
        ) {
          key_moments.push({
            offset: s.start_time + m.offset,
            description: m.description,
          });
        }
      }
    } catch {
      /* ignore */
    }
  }

  const transcripts = getTranscriptsForAsset(asset.id);
  const transcript =
    transcripts.length > 0 ? transcripts.map((t) => t.text).join(' ').trim() || null : null;

  return {
    assetType: 'video',
    description,
    tags: [...tagSet],
    key_moments,
    transcript,
  };
}

async function handleAnalyseAsset(filePath: string, contextPrompt?: string): Promise<string> {
  if (!filePath) throw new Error('path required');
  if (!fs.existsSync(filePath)) throw new Error(`File not found: ${filePath}`);

  const cached = buildCachedVideoAnalysis(filePath);
  if (cached) {
    return JSON.stringify({ path: filePath, cached: true, ...cached });
  }

  const analysis = await analyseAssetDirect(filePath, contextPrompt);
  return JSON.stringify({ path: filePath, cached: false, ...analysis });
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

async function handleSearchPexels(query: string, perPage = 10): Promise<string> {
  const result = await searchPexels(query, perPage);
  return JSON.stringify(result);
}

async function handleSearchYouTube(query: string, maxResults = 10): Promise<string> {
  const results = await searchYouTube(query, maxResults);
  return JSON.stringify({ query, results });
}

async function handleSearchYouTubeTranscript(
  url: string,
  termsCsv: string,
  contextSec = 15
): Promise<string> {
  const terms = termsCsv
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const result = await searchYouTubeTranscript(url, terms, contextSec);
  return JSON.stringify(result);
}

async function handleDownloadVideo(
  source: string,
  query?: string,
  videoId?: number,
  forStoryPlan = false,
  youtubeUrl?: string,
  startSeconds?: number,
  endSeconds?: number
): Promise<string> {
  const destFolder = getDestFolder(forStoryPlan);
  if (source === 'pexels') {
    if (videoId != null) {
      const destPath = await downloadPexelsById(videoId, destFolder);
      return JSON.stringify({ path: destPath, success: true });
    }
    if (!query) throw new Error('query or videoId required for Pexels');
    const destPath = await downloadFromPexels(query, destFolder);
    return JSON.stringify({ path: destPath, success: true });
  }
  if (source === 'youtube') {
    if (!youtubeUrl?.trim()) throw new Error('youtubeUrl required for YouTube download');
    if (typeof startSeconds !== 'number' || typeof endSeconds !== 'number') {
      throw new Error('startSeconds and endSeconds required for YouTube clip download');
    }
    const destPath = await downloadYouTubeClip(youtubeUrl.trim(), startSeconds, endSeconds, destFolder);
    return JSON.stringify({ path: destPath, success: true });
  }
  throw new Error('source must be pexels or youtube');
}

export function startBridge(win: BrowserWindow): void {
  if (server) {
    console.log('[OpenCode Bridge] Already running');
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

    try {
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
          const body = await handleAnalyseAsset(resolved.path);
          setJson(body);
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

      // GET /api/search-pexels?query=...&per_page=10
      if (pathname === '/api/search-pexels' && req.method === 'GET') {
        const query = url.searchParams.get('query') ?? '';
        const perPage = Math.min(
          20,
          Math.max(1, parseInt(url.searchParams.get('per_page') ?? '10', 10) || 10)
        );
        const body = await handleSearchPexels(query, perPage);
        setJson(body);
        return;
      }

      // GET /api/search-youtube?query=...&max_results=10
      if (pathname === '/api/search-youtube' && req.method === 'GET') {
        const query = url.searchParams.get('query') ?? '';
        const maxResults = Math.min(
          50,
          Math.max(1, parseInt(url.searchParams.get('max_results') ?? '10', 10) || 10)
        );
        try {
          const body = await handleSearchYouTube(query, maxResults);
          setJson(body);
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // GET /api/search-youtube-transcript?url=...&terms=...&context_sec=15
      if (pathname === '/api/search-youtube-transcript' && req.method === 'GET') {
        const ytUrl = url.searchParams.get('url') ?? '';
        const terms = url.searchParams.get('terms') ?? '';
        const contextSec = parseFloat(url.searchParams.get('context_sec') ?? '15') || 15;
        try {
          const body = await handleSearchYouTubeTranscript(ytUrl, terms, contextSec);
          setJson(body);
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // POST /api/fetch-url
      if (pathname === '/api/fetch-url' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { url: fetchUrl } = JSON.parse(body) as { url: string };
        const text = await handleFetchUrl(fetchUrl);
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(text);
        return;
      }

      // POST /api/search-web
      if (pathname === '/api/search-web' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { query } = JSON.parse(body) as { query: string };
        const result = await handleSearchWeb(query);
        setJson(result);
        return;
      }

      // POST /api/download-video
      if (pathname === '/api/download-video' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { source, query, videoId, forStoryPlan, youtubeUrl, startSeconds, endSeconds } = JSON.parse(
          body
        ) as {
          source: string;
          query?: string;
          videoId?: number;
          forStoryPlan?: boolean;
          youtubeUrl?: string;
          startSeconds?: number;
          endSeconds?: number;
        };
        try {
          const result = await handleDownloadVideo(
            source,
            query,
            videoId,
            forStoryPlan,
            youtubeUrl,
            startSeconds,
            endSeconds
          );
          setJson(result);
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // POST /api/generate-tts
      if (pathname === '/api/generate-tts' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { text, provider, voiceId, voiceName, destFolder } = JSON.parse(body) as {
          text: string;
          provider?: 'elevenlabs' | 'gemini';
          voiceId?: string;
          voiceName?: string;
          destFolder?: string;
        };
        const dest = destFolder ?? getDestFolder(false);
        const result = await generateTts(text, dest, {
          provider,
          voiceId,
          voiceName,
        });
        setJson(JSON.stringify(result));
        return;
      }

      // POST /api/generate-voiceover — TTS + synced word-timed caption on timeline (atomic IPC pair)
      if (pathname === '/api/generate-voiceover' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const parsed = JSON.parse(body) as {
          text: string;
          provider?: 'elevenlabs' | 'gemini';
          voiceId?: string;
          voiceName?: string;
          destFolder?: string;
          timelineStart?: number;
          trackId?: string;
          captionTrackId?: string;
        };
        const { text, provider, voiceId, voiceName, destFolder, trackId, captionTrackId } = parsed;
        if (!text?.trim()) {
          setJson(JSON.stringify({ error: 'text required' }), 400);
          return;
        }
        const timelineStart =
          typeof parsed.timelineStart === 'number' ? parsed.timelineStart : state.currentTime;
        const dest = destFolder ?? getDestFolder(false);
        const result = await generateTts(text, dest, {
          provider,
          voiceId,
          voiceName,
        });
        const { path: audioPath, durationSeconds, words } = result;
        const timelineEnd = timelineStart + durationSeconds;
        const wordsAbs = offsetTimedWords(words, timelineStart);
        const capTrack = captionTrackId ?? CAPTIONS_TRACK_ID;

        await sendEditToRenderer('add_audio_clip', {
          path: audioPath,
          start: timelineStart,
          end: timelineEnd,
          trackId,
        });
        await sendEditToRenderer('add_text_clip', {
          text: text.trim(),
          start: timelineStart,
          end: timelineEnd,
          mode: 'word_timed',
          words: wordsAbs,
          trackId: capTrack,
        });
        setJson(
          JSON.stringify({
            path: audioPath,
            durationSeconds,
            timelineStart,
            timelineEnd,
          })
        );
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

      // POST /api/extract-frame  { path, timeSeconds }
      if (pathname === '/api/extract-frame' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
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
        let body = '';
        for await (const chunk of req) body += chunk;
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
        let body = '';
        for await (const chunk of req) body += chunk;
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
          setJson(result);
        } catch (e) {
          setJson(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), 500);
        }
        return;
      }

      // POST /api/analyse-asset  { path, contextPrompt? }
      if (pathname === '/api/analyse-asset' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const parsed = JSON.parse(body) as { path?: string; contextPrompt?: string };
        const result = await handleAnalyseAsset(parsed.path ?? '', parsed.contextPrompt);
        setJson(result);
        return;
      }

      // --- Story Plan API ---
      if (pathname === '/api/plan' && req.method === 'GET') {
        setJson(JSON.stringify(state.storyPlan));
        return;
      }

      if (pathname === '/api/plan/set-script' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { title, description, script } = JSON.parse(body) as {
          title?: string;
          description?: string;
          script?: string;
        };
        state.storyPlan = {
          ...state.storyPlan,
          title: title ?? state.storyPlan.title,
          description: description ?? state.storyPlan.description,
          script: script ?? state.storyPlan.script,
          updatedAt: Date.now(),
        };
        sendPlanUpdateToRenderer(state.storyPlan);
        setJson(JSON.stringify({ ok: true }));
        return;
      }

      if (pathname === '/api/plan/set-segments' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { segments } = JSON.parse(body) as { segments: StoryPlan['segments'] };
        state.storyPlan = {
          ...state.storyPlan,
          segments: segments ?? [],
          updatedAt: Date.now(),
        };
        sendPlanUpdateToRenderer(state.storyPlan);
        setJson(JSON.stringify({ ok: true }));
        return;
      }

      if (pathname === '/api/plan/update-segment' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { segmentId, updates } = JSON.parse(body) as {
          segmentId: string;
          updates: Partial<StoryPlan['segments'][0]>;
        };
        const idx = state.storyPlan.segments.findIndex((s) => s.id === segmentId);
        if (idx >= 0) {
          state.storyPlan = {
            ...state.storyPlan,
            segments: state.storyPlan.segments.map((s, i) =>
              i === idx ? { ...s, ...updates } : s
            ),
            updatedAt: Date.now(),
          };
          sendPlanUpdateToRenderer(state.storyPlan);
        }
        setJson(JSON.stringify({ ok: true }));
        return;
      }

      if (pathname === '/api/plan/remove-segment' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { segmentId } = JSON.parse(body) as { segmentId: string };
        state.storyPlan = {
          ...state.storyPlan,
          segments: state.storyPlan.segments.filter((s) => s.id !== segmentId),
          updatedAt: Date.now(),
        };
        sendPlanUpdateToRenderer(state.storyPlan);
        setJson(JSON.stringify({ ok: true }));
        return;
      }

      if (pathname === '/api/plan/set-summary' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { sourcingSummary } = JSON.parse(body) as {
          sourcingSummary: StoryPlan['sourcingSummary'];
        };
        state.storyPlan = {
          ...state.storyPlan,
          sourcingSummary: sourcingSummary ?? null,
          updatedAt: Date.now(),
        };
        sendPlanUpdateToRenderer(state.storyPlan);
        setJson(JSON.stringify({ ok: true }));
        return;
      }

      if (pathname === '/api/plan/clear' && req.method === 'POST') {
        state.storyPlan = createEmptyStoryPlan();
        sendPlanUpdateToRenderer(state.storyPlan);
        setJson(JSON.stringify({ ok: true }));
        return;
      }

      if (pathname === '/api/plan/save-markdown' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { filename } = (body ? JSON.parse(body) : {}) as { filename?: string };
        const result = await saveStoryPlanMarkdownToWorkspace({ filename });
        if (result.ok === false) {
          setJson(JSON.stringify({ ok: false, error: result.error }), 400);
          return;
        }
        setJson(JSON.stringify({ ok: true, path: result.path }));
        return;
      }

      // POST /api/batch-edit — multiple validated edits, sequential ack with final metrics
      if (pathname === '/api/batch-edit' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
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
          last = await sendEditToRenderer(validated.type, validated.params);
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
        let body = '';
        for await (const chunk of req) body += chunk;
        const validated = validateBridgeEditBody(pathname, body);
        if (validated.ok === false) {
          setJson(JSON.stringify({ error: validated.error }), 400);
          return;
        }
        try {
          const metrics = await sendEditToRenderer(validated.type, validated.params);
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
      console.error('[OpenCode Bridge] Error:', err);
      setJson(
        JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
        500
      );
    }
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[OpenCode Bridge] Listening on http://127.0.0.1:${PORT}`);
  });
}

export function stopBridge(): void {
  if (server) {
    server.close();
    server = null;
    mainWindow = null;
    console.log('[OpenCode Bridge] Stopped');
  }
}
