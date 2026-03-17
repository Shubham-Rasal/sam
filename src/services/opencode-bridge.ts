/**
 * HTTP bridge for OpenCode tools. Runs in Electron main process.
 * OpenCode tools call http://localhost:7824/api/* to access timeline state and execute edits.
 */
import http from 'node:http';
import type { BrowserWindow } from 'electron';
import { hybridSearch, getAssetByPath } from '../database';
import { generateEmbedding } from './embedding-service';
import { downloadFromPexels, downloadFromYoutube } from './download-service';
import { parse } from 'node-html-parser';
import type { EditSpec } from '../editor/types';
import { createDefaultTracks } from '../editor/spec-utils';

const PORT = 7824;

let server: http.Server | null = null;
let mainWindow: BrowserWindow | null = null;

export type BridgeState = {
  spec: EditSpec;
  currentTime: number;
  workspaceFolder: string | null;
};

let state: BridgeState = {
  spec: { tracks: createDefaultTracks(), clips: [], captions: [], overlays: [] },
  currentTime: 0,
  workspaceFolder: null,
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
