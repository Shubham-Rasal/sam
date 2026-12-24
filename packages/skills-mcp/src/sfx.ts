/** Sound effects synthesized with ffmpeg: no downloads, no licence to track, safe to publish. */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { need, run } from './media.js';

const noise = '(random(0)*2-1)';

/** name -> length (s), aevalsrc expression, filter chain. Each peaks well under full scale. */
const RECIPES = {
  whoosh: { d: 0.45, expr: `${noise}*pow(sin(PI*t/0.45),3)`, af: 'highpass=f=300,lowpass=f=3500,aphaser=speed=2,volume=0.9' },
  pop: { d: 0.14, expr: 'sin(2*PI*(720*t-2000*t*t))*exp(-28*t)', af: 'volume=0.7' },
  click: { d: 0.05, expr: `(sin(2*PI*2400*t)+0.4*${noise})*exp(-160*t)`, af: 'highpass=f=900,volume=0.5' },
  impact: { d: 0.7, expr: `sin(2*PI*(120*t-70*t*t))*exp(-6*t)+0.35*${noise}*exp(-70*t)`, af: 'lowpass=f=2500,volume=0.8' },
  riser: { d: 1.0, expr: `(0.6*sin(2*PI*(180*t+260*t*t))+0.25*${noise})*t*t`, af: 'highpass=f=200,lowpass=f=5000,afade=t=out:st=0.94:d=0.06,volume=0.6' },
} as const;

/** Write <dir>/<name>.wav for every effect and return their paths, ready to pass as the overlay kit's sfx_kit. */
export async function makeSfx(dir: string, signal?: AbortSignal): Promise<Record<keyof typeof RECIPES, string>> {
  mkdirSync(dir, { recursive: true });
  const out = {} as Record<keyof typeof RECIPES, string>;
  for (const [name, r] of Object.entries(RECIPES)) {
    const file = join(dir, `${name}.wav`);
    await run(
      need('ffmpeg'),
      ['-hide_banner', '-y', '-f', 'lavfi', '-i', `aevalsrc=exprs='${r.expr}':s=48000:d=${r.d}`, '-af', `${r.af},afade=t=in:d=0.004`, '-ac', '2', '-c:a', 'pcm_s16le', file],
      { signal },
    );
    out[name as keyof typeof RECIPES] = file;
  }
  return out;
}
