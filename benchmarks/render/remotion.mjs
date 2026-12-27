/** One Remotion render, start to finish, with Remotion's defaults: bundle, open the composition, render. */
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { constants, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ASSETS, HERE, WORK, film } from './films.mjs';

const [id, out] = process.argv.slice(2);
const browserExecutable = process.env.BENCH_REMOTION_CHROME;
const f = film(id);
const inputProps = { film: f };
// The project's public folder: only this film's media (cloned, so this costs nothing).
const publicDir = join(WORK, 'projects', `remotion-${id}`);
const outDir = join(WORK, 'remotion-bundle');
rmSync(publicDir, { recursive: true, force: true });
mkdirSync(publicDir, { recursive: true });
for (const n of new Set([...f.videos, ...f.audios].map((m) => m.src).concat('sans.ttf'))) copyFileSync(join(ASSETS, n), join(publicDir, n), constants.COPYFILE_FICLONE);
const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: join(HERE, 'remotion', 'index.tsx'), publicDir, outDir });
const t1 = Date.now();
const composition = await selectComposition({ serveUrl, id: 'main', inputProps, browserExecutable });
await renderMedia({ serveUrl, composition, codec: 'h264', outputLocation: out, inputProps, browserExecutable });
const t2 = Date.now();
rmSync(outDir, { recursive: true, force: true }); // it holds a copy of the media
console.log(JSON.stringify({ bundle: (t1 - t0) / 1000, render: (t2 - t1) / 1000 }));
