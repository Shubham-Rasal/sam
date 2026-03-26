/**
 * YouTube clip finder: yt-dlp for search/download; transcript search ported from ytsearch.py
 * using youtube-transcript (same captions as Python youtube-transcript-api).
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';
import { YoutubeTranscript } from 'youtube-transcript';

/** Segment shape aligned with ytsearch.py get_transcript output */
export interface TranscriptSegment {
  text: string;
  start: number;
  duration: number;
}

export interface YouTubeSearchResult {
  id: string;
  title: string;
  url: string;
  duration: number | null;
  uploader: string | null;
  thumbnail: string | null;
}

export interface TranscriptSearchLine {
  timestamp: string;
  start: number;
  text: string;
  match: boolean;
}

export interface TranscriptSearchSection {
  start: string;
  end: string;
  url: string;
  lines: TranscriptSearchLine[];
}

export interface TranscriptSearchJson {
  video_id: string;
  query: string[];
  matches: number;
  sections: TranscriptSearchSection[];
  /** When search terms are empty: full transcript (ytsearch.py dump as JSON). */
  lines?: Array<{ timestamp: string; start: number; text: string }>;
}

/** Same as ytsearch.py fmt_ts (integer seconds). */
function fmtTs(seconds: number): string {
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const rem = total % 3600;
  const m = Math.floor(rem / 60);
  const s = rem % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function ytWatchUrl(videoId: string, seconds: number): string {
  return `https://www.youtube.com/watch?v=${videoId}&t=${Math.floor(seconds)}s`;
}

/** Same patterns as ytsearch.py extract_video_id */
export function extractVideoId(url: string): string {
  const patterns = [/(?:v=|\/v\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/, /^([a-zA-Z0-9_-]{11})$/];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  throw new Error(`Could not extract video ID from: ${url}`);
}

/**
 * Same merge logic as ytsearch.py build_clusters.
 * Returns match indices and merged context windows (start,end) in seconds.
 */
export function buildClusters(
  segments: TranscriptSegment[],
  terms: string[],
  contextSec: number
): { matchIndices: number[]; clusters: Array<[number, number]> } {
  const termsLower = terms.map((t) => t.toLowerCase());
  const matches: number[] = [];

  for (let i = 0; i < segments.length; i++) {
    const textLower = segments[i].text.toLowerCase();
    if (termsLower.some((t) => textLower.includes(t))) {
      matches.push(i);
    }
  }

  if (matches.length === 0) {
    return { matchIndices: [], clusters: [] };
  }

  const clusters: Array<[number, number]> = [];
  for (const idx of matches) {
    const seg = segments[idx];
    const start = seg.start;
    const end = start + seg.duration;
    const ctxStart = Math.max(0, start - contextSec);
    const ctxEnd = end + contextSec;
    if (clusters.length > 0 && ctxStart <= clusters[clusters.length - 1][1]) {
      const last = clusters[clusters.length - 1];
      clusters[clusters.length - 1] = [last[0], Math.max(last[1], ctxEnd)];
    } else {
      clusters.push([ctxStart, ctxEnd]);
    }
  }

  return { matchIndices: matches, clusters };
}

function buildSearchJson(
  videoId: string,
  segments: TranscriptSegment[],
  terms: string[],
  contextSec: number
): TranscriptSearchJson {
  const { matchIndices, clusters } = buildClusters(segments, terms, contextSec);
  const termsLower = terms.map((t) => t.toLowerCase());

  if (matchIndices.length === 0) {
    return { video_id: videoId, query: terms, matches: 0, sections: [] };
  }

  const sections: TranscriptSearchSection[] = [];
  for (const [cStart, cEnd] of clusters) {
    const lines: TranscriptSearchLine[] = [];
    for (const seg of segments) {
      if (seg.start + seg.duration < cStart) continue;
      if (seg.start > cEnd) break;
      lines.push({
        timestamp: fmtTs(seg.start),
        start: Math.round(seg.start * 100) / 100,
        text: seg.text,
        match: termsLower.some((t) => seg.text.toLowerCase().includes(t)),
      });
    }
    sections.push({
      start: fmtTs(cStart),
      end: fmtTs(cEnd),
      url: ytWatchUrl(videoId, cStart),
      lines,
    });
  }

  return {
    video_id: videoId,
    query: terms,
    matches: matchIndices.length,
    sections,
  };
}

async function fetchTranscriptSegments(videoIdOrUrl: string): Promise<TranscriptSegment[]> {
  const rows = await YoutubeTranscript.fetchTranscript(videoIdOrUrl, { lang: 'en' });
  return rows.map((r) => ({
    text: r.text,
    start: r.offset,
    duration: r.duration,
  }));
}

/**
 * Search transcript for phrases (OR match within segment text), or dump full transcript JSON if terms empty.
 * Mirrors ytsearch.py --json behavior.
 */
export async function searchYouTubeTranscript(
  url: string,
  terms: string[],
  contextSec = 15
): Promise<TranscriptSearchJson> {
  const videoId = extractVideoId(url.trim());
  const segments = await fetchTranscriptSegments(videoId);

  const trimmedTerms = terms.map((t) => t.trim()).filter(Boolean);
  if (trimmedTerms.length === 0) {
    const lines = segments.map((seg) => ({
      timestamp: fmtTs(seg.start),
      start: Math.round(seg.start * 100) / 100,
      text: seg.text,
    }));
    return {
      video_id: videoId,
      query: [],
      matches: 0,
      sections: [],
      lines,
    };
  }

  return buildSearchJson(videoId, segments, trimmedTerms, contextSec);
}

function runYtDlp(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn('yt-dlp', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    proc.stdout?.on('data', (d) => {
      out += d.toString();
    });
    proc.stderr?.on('data', (d) => {
      err += d.toString();
    });
    proc.on('error', (e) => {
      reject(new Error(`yt-dlp not found or failed to start: ${e instanceof Error ? e.message : String(e)}`));
    });
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(err.trim() || `yt-dlp exited with code ${code}`));
        return;
      }
      resolve(out);
    });
  });
}

function parseYtDlpPlaylistJson(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

/**
 * Keyword search on YouTube via yt-dlp ytsearchN.
 */
export async function searchYouTube(query: string, maxResults = 10): Promise<YouTubeSearchResult[]> {
  const n = Math.min(50, Math.max(1, maxResults));
  const q = query.trim();
  if (!q) return [];

  const raw = await runYtDlp([`ytsearch${n}:${q}`, '--flat-playlist', '-J', '--no-download']);
  const parsed = parseYtDlpPlaylistJson(raw) as {
    entries?: Array<Record<string, unknown> | null> | null;
  } | null;

  if (!parsed || !Array.isArray(parsed.entries)) {
    return [];
  }

  const out: YouTubeSearchResult[] = [];
  for (const e of parsed.entries) {
    if (!e || typeof e !== 'object') continue;
    const id = typeof e.id === 'string' ? e.id : null;
    if (!id) continue;
    const title = typeof e.title === 'string' ? e.title : '';
    const webpageUrl =
      typeof e.webpage_url === 'string'
        ? e.webpage_url
        : typeof e.url === 'string' && e.url.startsWith('http')
          ? e.url
          : `https://www.youtube.com/watch?v=${id}`;
    const duration = typeof e.duration === 'number' ? e.duration : null;
    const uploader = typeof e.uploader === 'string' ? e.uploader : null;
    const thumbs = e.thumbnails as Array<{ url?: string }> | undefined;
    const lastThumb = thumbs && thumbs.length > 0 ? thumbs[thumbs.length - 1] : undefined;
    const thumbnail =
      typeof e.thumbnail === 'string'
        ? e.thumbnail
        : lastThumb && typeof lastThumb.url === 'string'
          ? lastThumb.url
          : null;

    out.push({
      id,
      title,
      url: webpageUrl,
      duration,
      uploader,
      thumbnail,
    });
  }
  return out;
}

function formatSectionRange(startSec: number, endSec: number): string {
  return `*${startSec}-${endSec}`;
}

/**
 * Download a time-bounded clip with yt-dlp (no full video file beyond the section).
 */
export async function downloadYouTubeClip(
  url: string,
  startSeconds: number,
  endSeconds: number,
  destFolder: string
): Promise<string> {
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds)) {
    throw new Error('startSeconds and endSeconds must be finite numbers');
  }
  if (startSeconds < 0) throw new Error('startSeconds must be >= 0');
  if (endSeconds <= startSeconds) throw new Error('endSeconds must be greater than startSeconds');

  const videoId = extractVideoId(url.trim());
  await fs.mkdir(destFolder, { recursive: true });
  const safeStem = `youtube_${videoId}_${Date.now()}`;
  const outTemplate = path.join(destFolder, `${safeStem}.%(ext)s`);

  const sectionArg = formatSectionRange(startSeconds, endSeconds);

  await runYtDlp([
    url.trim(),
    '--download-sections',
    sectionArg,
    '-f',
    'bestvideo+bestaudio/best',
    '--merge-output-format',
    'mp4',
    '-o',
    outTemplate,
    '--no-playlist',
  ]);

  const mp4Path = path.join(destFolder, `${safeStem}.mp4`);
  try {
    await fs.access(mp4Path);
    return mp4Path;
  } catch {
    /* yt-dlp may use webm etc. */
  }

  const files = await fs.readdir(destFolder);
  const prefix = `${safeStem}.`;
  const match = files.find((f) => f.startsWith(prefix));
  if (match) {
    return path.join(destFolder, match);
  }

  throw new Error(`Expected output file not found under ${destFolder} for ${safeStem}`);
}
