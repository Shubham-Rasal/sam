/** Headless Chrome for web references (screenshots with highlight boxes) and HTML stills (thumbnails, cards). */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'puppeteer-core';
import { bins, run } from './media.js';

async function chromePath(): Promise<string> {
  if (process.env.SAM_CHROME) return process.env.SAM_CHROME;
  const hf = bins.hyperframes();
  if (hf) {
    const r = await run(hf, ['browser', 'path'], { allowFail: true });
    const p = r.stdout.trim().split('\n').pop()?.trim();
    if (p && existsSync(p)) return p;
  }
  for (const p of ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium']) {
    if (existsSync(p)) return p;
  }
  throw new Error('No Chrome found. Install hyperframes (npm i -g hyperframes, then `hyperframes browser ensure`) or set SAM_CHROME.');
}

async function withBrowser<T>(fn: (b: Browser) => Promise<T>, signal?: AbortSignal): Promise<T> {
  // Loaded on first use: every agent session keeps a Sam server open, and few of them need Chrome.
  const { default: puppeteer } = await import('puppeteer-core');
  const b = await puppeteer.launch({ executablePath: await chromePath(), headless: true, args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const close = () => b.close().catch(() => {});
  signal?.addEventListener('abort', close, { once: true });
  try {
    return await fn(b);
  } finally {
    signal?.removeEventListener('abort', close);
    await close();
  }
}

export interface Section {
  /** File name for this crop (no extension). */
  id: string;
  /** Text inside the first block of the crop. */
  from: string;
  /** Text inside the last block of the crop (default: same block as `from`). */
  to?: string;
  /** Phrases to highlight, exactly as written on the page. */
  marks?: string[];
}

export interface CaptureResult {
  page: string;
  full?: string;
  sections: Record<string, { file: string; w: number; h: number; scale: number; marks: Array<{ text: string; lines: Array<{ x: number; y: number; w: number; h: number }>; missing?: boolean }> } | { error: string }>;
}

/**
 * Screenshot sections of a web page (an article, docs, a tweet) at 2x, and measure
 * where each highlight phrase sits inside each crop (CSS px; multiply by `scale`
 * for image px), so a composition can sweep a highlighter across those lines.
 */
export async function capturePage(url: string, outDir: string, sections: Section[], opts: { width?: number; full?: boolean; signal?: AbortSignal } = {}): Promise<CaptureResult> {
  mkdirSync(outDir, { recursive: true });
  const width = opts.width ?? 1100;
  return withBrowser(async (b) => {
    const page = await b.newPage();
    await page.setViewport({ width, height: 1400, deviceScaleFactor: 2 });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 90_000 });
    await new Promise((r) => setTimeout(r, 1200));
    // Hide sticky headers, cookie banners and chat bubbles: they would land in every crop.
    await page.evaluate(() => {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
        const p = getComputedStyle(el).position;
        if (p === 'fixed' || p === 'sticky') el.style.display = 'none';
      }
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('[id*=cookie i],[class*=cookie i],[class*=consent i]'))) el.style.display = 'none';
    });
    // A viewport as tall as the page, so measured boxes and the screenshot agree.
    const fullH = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewport({ width, height: Math.min(fullH, 30_000), deviceScaleFactor: 2 });
    await new Promise((r) => setTimeout(r, 600));
    const result: CaptureResult = { page: url, sections: {} };
    if (opts.full) {
      result.full = join(outDir, 'page.png');
      await page.screenshot({ path: result.full as `${string}.png`, fullPage: true });
    }
    for (const s of sections) {
      const info = await page.evaluate((s: Section) => {
        const blocks = Array.from(document.querySelectorAll('h1,h2,h3,h4,p,li,pre,blockquote,figure,table,ol,ul'));
        const find = (t: string) => blocks.filter((x) => x.textContent?.includes(t)).sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0))[0];
        const a = find(s.from);
        const z = find(s.to ?? s.from);
        if (!a || !z) return { error: `text not found on the page: "${!a ? s.from : s.to}"` };
        const ra = a.getBoundingClientRect();
        const rz = z.getBoundingClientRect();
        const left = Math.min(ra.left, rz.left);
        const right = Math.max(ra.right, rz.right);
        const clip = { x: Math.max(0, left - 26), y: ra.top + scrollY - 10, width: right - left + 52, height: rz.bottom - ra.top + 18 };
        // Index every text node once so a phrase can span inline elements (links, bold).
        const nodes: Array<[Text, number]> = [];
        let all = '';
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n: Node | null; (n = walker.nextNode()); ) {
          nodes.push([n as Text, all.length]);
          all += n.textContent;
        }
        const at = (k: number): [Text, number] => {
          let i = nodes.length - 1;
          while (nodes[i][1] > k) i--;
          return [nodes[i][0], k - nodes[i][1]];
        };
        const norm = (t: string) => t.replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
        const hay = norm(all);
        const marks = (s.marks ?? []).map((m) => {
          const needle = norm(m);
          let from = 0;
          for (let idx; (idx = hay.indexOf(needle, from)) >= 0; from = idx + 1) {
            const r = document.createRange();
            const [n0, o0] = at(idx);
            const [n1, o1] = at(idx + needle.length - 1);
            r.setStart(n0, o0);
            r.setEnd(n1, o1 + 1);
            const rects = Array.from(r.getClientRects())
              .filter((q) => q.width > 2)
              .map((q) => ({ x: q.left - clip.x, y: q.top + scrollY - clip.y, w: q.width, h: q.height }));
            if (!rects.length || rects[0].y < 0 || rects[0].y > clip.height) continue;
            const lines: typeof rects = [];
            for (const q of rects) {
              const L = lines.find((l) => Math.abs(l.y - q.y) < q.h / 2);
              if (L) {
                const x2 = Math.max(L.x + L.w, q.x + q.w);
                L.x = Math.min(L.x, q.x);
                L.w = x2 - L.x;
              } else lines.push({ ...q });
            }
            return { text: m, lines: lines.map((l) => ({ x: Math.round(l.x), y: Math.round(l.y), w: Math.round(l.w), h: Math.round(l.h) })) };
          }
          return { text: m, lines: [], missing: true };
        });
        return { clip, marks };
      }, s);
      if ('error' in info) {
        result.sections[s.id] = { error: info.error as string };
        continue;
      }
      const file = join(outDir, `${s.id}.png`);
      await page.screenshot({ path: file as `${string}.png`, clip: info.clip, captureBeyondViewport: false });
      result.sections[s.id] = { file, w: Math.round(info.clip.width), h: Math.round(info.clip.height), scale: 2, marks: info.marks };
    }
    writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(result, null, 1));
    return result;
  }, opts.signal);
}

/** Render one HTML file to a PNG (a thumbnail, a title card, a poster). */
export async function renderStill(html: string, out: string, width: number, height: number, signal?: AbortSignal) {
  return withBrowser(async (b) => {
    const page = await b.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.goto('file://' + html, { waitUntil: 'networkidle0', timeout: 60_000 });
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: out as `${string}.png`, type: 'png' });
    return out;
  }, signal);
}
