/**
 * HTTP bridge for OpenCode tools. Runs in Electron main process.
 * OpenCode tools call http://localhost:7824/api/* to access timeline state and execute edits.
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { BrowserWindow } from 'electron';
import { hybridSearch, getAssetByPath, getTranscriptsForAsset } from '../database';
import { generateEmbedding } from './embedding-service';
import { downloadFromPexels, downloadFromYoutube } from './download-service';
import { parse } from 'node-html-parser';
import type { Clip, EditSpec } from '../editor/types';
import { createDefaultTracks } from '../editor/spec-utils';

const PORT = 7824;

let server: http.Server | null = null;
let mainWindow: BrowserWindow | null = null;

export type BridgeState = {
  spec: EditSpec;
  currentTime: number;
  workspaceFolder: string | null;
  selectedClipId: string | null;
  selectedTrackId: string | null;
  selectedClipIds: string[];
};

let state: BridgeState = {
  spec: { tracks: createDefaultTracks(), clips: [], captions: [], overlays: [] },
  currentTime: 0,
  workspaceFolder: null,
  selectedClipId: null,
  selectedTrackId: null,
  selectedClipIds: [],
};

export function updateBridgeState(partial: Partial<BridgeState>): void {
  state = { ...state, ...partial };
}

function getDestFolder(): string {
  return state.workspaceFolder
    ? `${state.workspaceFolder}/downloads`
    : `${process.cwd()}/downloads`;
}

function sendEditToRenderer(type: string, params: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent:apply_edit', { type, params });
  }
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
  return {
    clipCount: spec.clips.length,
    captionCount: spec.captions.length,
    overlayCount: spec.overlays.length,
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

async function handleDownloadVideo(source: string, query?: string, url?: string): Promise<string> {
  const destFolder = getDestFolder();
  if (source === 'pexels') {
    if (!query) throw new Error('query required for Pexels');
    const path = await downloadFromPexels(query, destFolder);
    return JSON.stringify({ path, success: true });
  }
  if (source === 'youtube') {
    if (!url) throw new Error('url required for YouTube');
    const path = await downloadFromYoutube(url, destFolder);
    return JSON.stringify({ path, success: true });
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

      // GET /api/search-assets?query=...
      if (pathname === '/api/search-assets' && req.method === 'GET') {
        const query = url.searchParams.get('query') ?? '';
        const body = await handleSearchAssets(query);
        setJson(body);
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
        const { source, query, url: ytUrl } = JSON.parse(body) as {
          source: string;
          query?: string;
          url?: string;
        };
        const result = await handleDownloadVideo(source, query, ytUrl);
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

      // Editor mutations - forward to renderer
      const editRoutes: Record<string, string> = {
        '/api/add-clip': 'add_clip',
        '/api/delete-clip': 'delete_clip',
        '/api/split-at-time': 'split_at_time',
        '/api/add-caption': 'add_caption',
        '/api/add-overlay': 'add_overlay',
        '/api/seek-to': 'seek_to',
        '/api/set-in-point': 'set_in_point',
        '/api/set-out-point': 'set_out_point',
        '/api/undo': 'undo',
      };

      const editType = editRoutes[pathname];
      if (editType && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const params = body ? JSON.parse(body) : {};
        sendEditToRenderer(editType, params);
        setJson(JSON.stringify({ ok: true }));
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
