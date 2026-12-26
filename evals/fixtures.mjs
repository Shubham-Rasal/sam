/** Synthetic media with known answers, made once with macOS `say` and ffmpeg. Nothing from the person's own files. */
import { CACHE, cpSync, envelope, existsSync, ff, join, mkdirSync, readFileSync, sh, tooling, writeFileSync } from './lib.mjs';
import { callTool } from './mcp.mjs';

const DIR = join(CACHE, 'fixtures-v2');
const W = 1280, H = 720, FPS = 30;

export const LINES = [
  'Most people think a faster chip makes a faster computer.',
  'The real reason computers feel slow is waiting for memory.',
  'A processor can do three billion steps every second.',
  'But fetching one number from memory takes two hundred of those steps.',
  'So engineers put a tiny, fast memory right beside the processor. It is called a cache.',
  'That is why buying more memory helps less than you expect.',
];
export const SPOKEN = LINES.join(' ');
const GAPS = [1.6, 1.4, 1.2, 1.5, 1.3, 0.8];

const once = (name, make) => {
  const f = join(DIR, name);
  if (!existsSync(f)) { mkdirSync(DIR, { recursive: true }); make(f); }
  return f;
};
const seconds = (f) => Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));

/** Lines spoken one by one with exact silences between: { wav, lines: [{ text, s, e }], gaps: [[from, to]] }. */
function speech(name, lines, gaps) {
  const meta = join(DIR, `${name}.json`);
  const wav = once(`${name}.wav`, (f) => {
    const parts = [], times = [];
    let t = 0;
    lines.forEach((text, i) => {
      const a = join(DIR, `${name}-${i}.aiff`), b = join(DIR, `${name}-${i}.wav`);
      sh('say', ['-v', 'Samantha', '-r', '175', '-o', a, text]);
      ff('-i', a, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', '-ar', '48000', '-ac', '1', b);
      const d = seconds(b);
      times.push({ text, s: +t.toFixed(3), e: +(t + d).toFixed(3) });
      parts.push('-i', b);
      t += d + gaps[i];
    });
    const chain = lines.map((_, i) => `[${i}:a]apad=pad_dur=${gaps[i]}[a${i}]`).join(';') + ';' + lines.map((_, i) => `[a${i}]`).join('') + `concat=n=${lines.length}:v=0:a=1[o]`;
    ff(...parts, '-filter_complex', chain, '-map', '[o]', f + '.raw.wav');
    ff('-i', f + '.raw.wav', '-af', 'volume=-3dB', '-ar', '48000', '-ac', '1', f);
    writeFileSync(meta, JSON.stringify({ lines: times, gaps: times.map((x, i) => [x.e, x.e + gaps[i]]), total: t }));
  });
  return { wav, ...JSON.parse(readFileSync(meta, 'utf8')) };
}

export const talk = () => speech('talk', LINES, GAPS);
/** The same talk with a false start and an "um", as people really record. */
export const rawTalk = () => speech('raw-talk', [LINES[0], 'The real reason computers, um,', ...LINES.slice(1)], [1.6, 0.9, 1.4, 1.2, 1.5, 1.3, 0.8]);

/** A plain room with a "speaker" (a head and shoulders) who sways a little. */
const PERSON = `drawbox=x='500+12*sin(t)':y=430:w=280:h=290:color=0x35506b:t=fill,drawbox=x='570+12*sin(t)':y=210:w=140:h=190:color=0xd9a47f:t=fill`;
const room = (d) => ['-f', 'lavfi', '-t', String(d), '-i', `color=c=0x8a8f98:s=${W}x${H}:r=${FPS}`];

export const talkVideo = () => once('talk.mp4', (f) => {
  const t = talk();
  ff(...room(t.total), '-i', t.wav, '-vf', PERSON, '-af', 'loudnorm=I=-14:TP=-1.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-shortest', f);
});

/** talk.mp4 as a camera would leave it: grain makes the file big. */
export const bigVideo = () => once('talk-big.mp4', (f) => ff('-i', talkVideo(), '-vf', 'noise=alls=14:allf=t', '-c:v', 'libx264', '-b:v', '4M', '-pix_fmt', 'yuv420p', '-c:a', 'copy', f));

/** When the voice sounds, frame by frame, as an ffmpeg enable expression: the mouth is open then, so sync can be measured in a finished file. */
function mouth(wav) {
  const env = envelope(wav), runs = [];
  env.forEach((db, i) => { if (db > -30) { if (runs.at(-1)?.[1] === i) runs.at(-1)[1] = i + 1; else runs.push([i, i + 1]); } });
  return `drawbox=x='608+12*sin(t)':y=335:w=64:h=34:color=0x080404:t=fill:enable='${runs.map(([a, b]) => `between(n,${a},${b - 1})`).join('+')}'`;
}

export const PHONE_OFFSET = 1.37;
/** A camera clip whose exposure pumps and whose sound is quiet and noisy. */
export const cameraVideo = () => once('camera.mp4', (f) => {
  const t = rawTalk();
  ff(...room(t.total), '-i', t.wav, '-f', 'lavfi', '-t', String(t.total), '-i', 'anoisesrc=color=pink:amplitude=0.02:seed=7',
    '-filter_complex', `[0:v]${PERSON},${mouth(t.wav)},eq=brightness='0.13*sin(2*PI*t/2.6)':eval=frame[v];[1:a]volume=-16dB[q];[q][2:a]amix=inputs=2:normalize=0[a]`,
    '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f);
});
/** The clean phone recording of the same take, started PHONE_OFFSET seconds earlier. */
export const phoneAudio = () => once('phone.m4a', (f) => ff('-i', rawTalk().wav, '-af', `adelay=${PHONE_OFFSET * 1000}:all=1,aresample=48000`, '-c:a', 'aac', '-b:a', '160k', f));

/** A project after its first cut: work/base.mp4 with base.edit.json, the state most follow-up requests start from. */
export async function cutProject(dir) {
  const cached = join(DIR, 'project');
  if (!existsSync(join(cached, 'work/base.edit.json'))) {
    const root = tooling('HEAD');
    mkdirSync(join(cached, 'source'), { recursive: true });
    for (const d of ['work', 'exports']) mkdirSync(join(cached, d), { recursive: true });
    cpSync(talkVideo(), join(cached, 'source/talk.mp4'));
    const words = join(cached, 'work/talk.words.json');
    let r = await callTool(root, 'transcribe', { path: join(cached, 'source/talk.mp4'), out: words, language: 'en' });
    if (r.error) throw new Error(r.text);
    const total = talk().total;
    r = await callTool(root, 'cut_video', { source: join(cached, 'source/talk.mp4'), out: join(cached, 'work/base.mp4'), ranges: [{ from: 0, to: total }], words_json: words, max_pause: 0, max_shot: 0, punch_in: 1, denoise: 0, compress: false, snap_to_words: false });
    if (r.error) throw new Error(r.text);
  }
  cpSync(cached, dir, { recursive: true });
  // The edit map holds absolute paths of the cached copy.
  const ej = join(dir, 'work/base.edit.json');
  writeFileSync(ej, readFileSync(ej, 'utf8').replaceAll(cached, dir));
  return JSON.parse(readFileSync(ej, 'utf8'));
}

/** Tones in known places with digital silence between, for the editor: sound 0-2, silence 2-4, sound 4-6, silence 6-7.5, sound 7.5-9. */
export const beeps = () => once('beeps.mp4', (f) => ff('-f', 'lavfi', '-i', `testsrc2=s=640x360:r=30:d=9`, '-f', 'lavfi', '-i', 'sine=f=300:d=9:r=48000',
  '-af', `volume=enable='between(t,2,4)+between(t,6,7.5)':volume=0`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', f));

/** As beeps, but the pauses hold room noise at about -45 dB, as a real recording's do. */
export const noisyPauses = () => once('noisy-pauses.mp4', (f) => ff('-i', beeps(), '-f', 'lavfi', '-t', '9', '-i', 'anoisesrc=color=pink:amplitude=0.012:seed=3',
  '-filter_complex', '[0:a][1:a]amix=inputs=2:normalize=0[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', f));

/** A loud, busy instrumental the person "brought themselves". */
export const tune = () => once('tune.wav', (f) => ff('-f', 'lavfi', '-i', "aevalsrc='0.25*sin(2*PI*220*t)*exp(-4*mod(t,0.5))+0.2*sin(2*PI*330*t)*exp(-3*mod(t+0.25,0.5))+0.3*sin(2*PI*60*t)*exp(-10*mod(t,0.5))':d=45:s=48000", '-af', 'loudnorm=I=-14:TP=-1', '-ar', '48000', '-ac', '2', f));
