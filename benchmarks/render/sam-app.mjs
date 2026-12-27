/**
 * SAM's Mac app export, outside Electron: the app's own services/export-video.ts, with the ffmpeg that ships in the app
 * if it is built (apps/electron/scripts/build-ffmpeg.sh). A checkout from before that file existed gets the calls
 * `editor:render` made then. Installed copies ship the Remotion bundle, so bundling is done beforehand (--bundle), untimed.
 */
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { build } from 'esbuild';
import { createReadStream, existsSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { ASSETS, HERE, WORK, film } from './films.mjs';

const app = join(process.env.SAM_DIR, 'apps/electron');
const outDir = join(WORK, 'sam-app-bundle');
const exportCode = join(app, 'src/services/export-video.ts');
const exportBuilt = join(HERE, '.work-export.mjs'); // here, so that it finds @remotion/renderer
if (process.argv[2] === '--bundle') {
  rmSync(outDir, { recursive: true, force: true });
  await bundle({ entryPoint: join(app, 'src/remotion/index.tsx'), outDir });
  if (existsSync(exportCode)) await build({ entryPoints: [exportCode], outfile: exportBuilt, bundle: true, platform: 'node', format: 'esm', external: ['@remotion/renderer', 'react', 'remotion'] });
  process.exit(0);
}
const [id, out] = process.argv.slice(2);
const f = film(id);
const at = (n) => join(ASSETS, n);
// The other tools zoom about a point 40 % down the frame; the app zooms about the clip's centre, so that moves instead.
const pct = (px, all) => (px / all) * 100;
const spec = {
  tracks: [
    { id: 'pip', type: 'video', name: 'PiP', order: 0 }, { id: 'v', type: 'video', name: 'Video', order: 1 },
    { id: 'a', type: 'audio', name: 'Voice', order: 0 }, { id: 'm', type: 'audio', name: 'Music', order: 1 },
    { id: 't', type: 'text', name: 'Text', order: 0 },
  ],
  captions: [], overlays: [],
  clips: f.videos.map((v, i) => {
    const shot = v.role === 'shot';
    const last = i === f.videos.filter((x) => x.role === 'shot').length - 1;
    const dur = shot && !last ? v.dur - 0.5 : v.dur; // the app overlaps a transition itself
    return {
      id: `c${i}`, trackId: v.role === 'pip' ? 'pip' : 'v', videoPath: at(v.src), start: v.from, end: v.from + dur, timelineStart: v.start,
      ...(v.zoom && v.zoom !== 1 ? { previewScale: v.zoom, previewY: 40 + 10 * v.zoom } : {}),
      ...(v.role === 'pip' ? { previewX: pct(1440, 1920), previewY: pct(382, 1080), previewScale: 0.375, colorGrade: { contrast: 1.4, saturation: 1.5 } } : {}),
      ...(shot ? { colorGrade: { contrast: 1.45, saturation: 1.8, brightness: -0.12 }, ...(last ? {} : { outTransition: { type: 'crossfade', durationSeconds: 0.5 } }) } : {}),
    };
  }),
  audioClips: f.audios.map((a, i) => ({ id: `a${i}`, trackId: a.src.startsWith('music') ? 'm' : 'a', audioPath: at(a.src), start: a.start, end: a.start + a.dur, trimBefore: a.from, trimAfter: a.from + a.dur, volume: a.gain })),
  textClips: (f.groups ?? []).map((g, i) => ({
    id: `t${i}`, trackId: 't', start: g.start, end: g.end, mode: 'word_timed', text: g.words.map((w) => w.w).join(' '),
    words: g.words.map((w) => ({ text: w.w, start: w.s, end: w.e })), captionStyle: 'karaoke', fontSize: 74, previewY: 85, textColor: '#ffffff', highlightColor: '#ffd60a',
  })),
};
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').searchParams.get('path') ?? '');
  if (!p.startsWith(ASSETS) || !existsSync(p)) return res.writeHead(404).end();
  const size = statSync(p).size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  const start = m?.[1] ? +m[1] : 0, end = m?.[2] ? Math.min(+m[2], size - 1) : size - 1;
  res.writeHead(m ? 206 : 200, { 'Content-Type': p.endsWith('.wav') ? 'audio/wav' : 'video/mp4', 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Cross-Origin-Resource-Policy': 'cross-origin', ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
  createReadStream(p, { start, end }).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const mediaBaseUrl = `http://127.0.0.1:${server.address().port}`;
const durationInFrames = Math.round(f.dur * 30);
const browserExecutable = process.env.BENCH_REMOTION_CHROME;
if (existsSync(exportCode)) {
  const { exportVideo } = await import(exportBuilt);
  const shipped = join(HERE, '../../apps/electron/.release/bin');
  const tool = (n) => (existsSync(join(shipped, n)) ? join(shipped, n) : n);
  const everyFrame = await exportVideo({
    spec, width: 1920, height: 1080, durationInFrames, gain: 1, workspaceFolder: null, outputPath: out, mediaBaseUrl, browserExecutable,
    ffmpegPath: tool('ffmpeg'), ffprobePath: tool('ffprobe'), getServeUrl: async () => outDir, signal: new AbortController().signal, onProgress: () => {},
  });
  console.log(everyFrame ? `drew every frame in the browser: ${everyFrame}` : 'fast route');
  process.exit(0);
}
const inputProps = { spec, workspaceFolder: null, durationInFrames, renderWidth: 1920, renderHeight: 1080, mediaBaseUrl, exportAudioGain: 1 };
const composition = await selectComposition({ serveUrl: outDir, id: 'main', inputProps, browserExecutable });
await renderMedia({ serveUrl: outDir, composition, codec: 'h264', outputLocation: out, inputProps, browserExecutable, chromiumOptions: { disableWebSecurity: true } });
process.exit(0);
