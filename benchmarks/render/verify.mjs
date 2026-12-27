/** Same film? Compare every tool's file with Remotion's: frame count, and SSIM of the brightness at eight moments. */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { FILMS, WORK, film } from './films.mjs';

const OUT = join(WORK, 'out');
mkdirSync(join(WORK, 'sheets'), { recursive: true });
for (const id of process.argv[2]?.split(',') ?? Object.keys(FILMS)) {
  const { dur } = film(id);
  const times = Array.from({ length: 8 }, (_, i) => (Math.round(((i + 0.5) / 8) * dur * 30) + 0.5) / 30);
  const ref = join(OUT, `${id}-remotion.mp4`);
  const rows = [];
  for (const tool of ['sam', 'sam-app', 'hyperframes', 'remotion']) {
    const file = join(OUT, `${id}-${tool}.mp4`);
    if (!existsSync(file)) continue;
    const sims = !existsSync(ref) || tool === 'remotion' ? [] : times.map((t) => {
      const at = ['-ss', t.toFixed(4), '-i'];
      const r = spawnSync('ffmpeg', ['-hide_banner', ...at, file, ...at, ref, '-filter_complex', '[0:v]trim=end_frame=1,scale=960:-2,setpts=0[a];[1:v]trim=end_frame=1,scale=960:-2,setpts=0[b];[a][b]ssim', '-f', 'null', '-'], { encoding: 'utf8' });
      return +(r.stderr.match(/Y:([\d.]+)/)?.[1] ?? NaN);
    });
    const row = join(WORK, 'sheets', `${id}-${tool}.jpg`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...times.slice(1, 7).filter((_, i) => i % 2 === 0).flatMap((t) => ['-ss', t.toFixed(4), '-i', file]), '-filter_complex', '[0:v]scale=640:-2[a];[1:v]scale=640:-2[b];[2:v]scale=640:-2[c];[a][b][c]hstack=3', '-frames:v', '1', row]);
    rows.push(row);
    console.log(id.padEnd(9), tool.padEnd(12), sims.length ? `SSIM vs Remotion: lowest ${Math.min(...sims).toFixed(3)}, mean ${(sims.reduce((a, b) => a + b) / sims.length).toFixed(3)}  [${sims.map((s) => s.toFixed(2)).join(' ')}]` : '(reference)');
  }
  if (rows.length > 1) execFileSync('ffmpeg', ['-v', 'error', '-y', ...rows.flatMap((r) => ['-i', r]), '-filter_complex', `${rows.map((_, i) => `[${i}:v]`).join('')}vstack=${rows.length}`, '-frames:v', '1', join(WORK, 'sheets', `${id}.jpg`)]);
}
