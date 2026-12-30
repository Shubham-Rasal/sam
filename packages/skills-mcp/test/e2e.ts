/**
 * End-to-end test of Sam over stdio on protocol revision 2026-07-28:
 * skills (skills/list, resources/read with digest checks), the tool list, quick tools,
 * and long tools answered as MCP tasks and polled with tasks/get, the way Claude Code does.
 *
 *   npm run build && npm test
 *
 * Needs ffmpeg, whisper-cli + a model, Python 3, HyperFrames, and a computer voice to make a talking test clip
 * (built in on a Mac and Windows; espeak-ng on Linux).
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
// @ts-expect-error plain JavaScript from the reel template; using it here tests it on every system
import { speak } from '../skills/known-face-reel/templates/reel/scripts/lib.mjs';
import { childEnv } from '../src/platform.js';

const OUT = join(import.meta.dirname, 'out');
const SERVER = ['dist/index.js'];
// The test runs ffmpeg and Python by name, and finds them where Sam does.
Object.assign(process.env, childEnv());
let failures = 0;
const ok = (cond: unknown, msg: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
};

// ---------------------------------------------------------------- a talking clip
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const clip = join(OUT, 'talk.mp4');
await speak('The one thing that changes everything is frequency. You know why? Because you are providing value to the buyer.', join(OUT, 'v.mp3'));
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-i', join(OUT, 'v.mp3'),
  '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip]);

// ---------------------------------------------------------------- skills, via the SDK client
const c = new Client({ name: 'sam-e2e', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } } as any);
await c.connect(new StdioClientTransport({ command: 'node', args: SERVER }));
ok((c as any).getNegotiatedProtocolVersion?.() === '2026-07-28', 'negotiated 2026-07-28');
const caps: any = c.getServerCapabilities();
ok(caps?.extensions?.['io.modelcontextprotocol/skills'], 'advertises skills extension');
ok(caps?.extensions?.['io.modelcontextprotocol/tasks'], 'advertises tasks extension');
const sk = new SkillsClient(c);
const list = await sk.list();
const names = list.skills.map((s: any) => s.frontmatter.name).sort();
console.log('     skills:', names.join(', '));
ok(names.includes('sam') && names.length >= 7, 'lists the skills');
ok(!(list as any).invalid?.length, 'no invalid skills');
let verified = 0;
for (const s of list.skills as any[]) {
  for (const r of s.resources) {
    const f: any = await sk.read(s, r.uri.slice(s.uri.length - 'SKILL.md'.length));
    const bytes = f.bytes instanceof Uint8Array ? f.bytes : new TextEncoder().encode(f.text);
    const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex');
    if (digest === r.digest && bytes.length === r.size) verified++;
    else ok(false, `digest of ${r.uri}`);
  }
}
ok(verified > 0, `read and verified ${verified} skill files`);
const tools = (await c.listTools()).tools.map((t) => t.name).sort();
console.log('     tools:', tools.join(', '));
ok(tools.includes('cut_video') && tools.includes('transcribe'), 'lists tools');
const st: any = await c.callTool({ name: 'sam_status', arguments: {} });
ok(!st.isError && st.structuredContent?.ffmpeg?.path, 'sam_status');
const PYTHON = st.structuredContent?.python?.command;
ok(PYTHON, `sam_status names the Python command (${PYTHON})`);
await c.close();

// ---------------------------------------------------------------- tasks, raw JSON-RPC like Claude Code
const proc = spawn('node', SERVER, { stdio: ['pipe', 'pipe', 'inherit'] });
let buf = '';
const waiting = new Map<number, (m: any) => void>();
proc.stdout.on('data', (d) => {
  buf += d;
  for (let i; (i = buf.indexOf('\n')) >= 0; ) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    if (m.id !== undefined && waiting.has(m.id)) waiting.get(m.id)!(m), waiting.delete(m.id);
  }
});
let nextId = 1;
const env = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientInfo': { name: 'raw-e2e', version: '1' },
  'io.modelcontextprotocol/clientCapabilities': { extensions: { 'io.modelcontextprotocol/tasks': {} } },
};
const rpc = (method: string, params: any = {}) =>
  new Promise<any>((res) => {
    const id = nextId++;
    waiting.set(id, res);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params: { ...params, _meta: env } }) + '\n');
  });
const disc = await rpc('server/discover');
ok(disc.result?.supportedVersions?.includes('2026-07-28'), 'server/discover answers');

async function asTask(name: string, args: any, maxS = 300) {
  const r = await rpc('tools/call', { name, arguments: args });
  if (r.error) return { error: r.error };
  if (r.result?.resultType !== 'task') return { inline: r.result };
  const t0 = Date.now();
  let wait = r.result.pollIntervalMs;
  for (;;) {
    await new Promise((s) => setTimeout(s, wait));
    const g = await rpc('tasks/get', { taskId: r.result.taskId });
    if (g.error) return { error: g.error };
    wait = g.result.pollIntervalMs;
    if (g.result.status !== 'working') return { task: r.result, final: g.result };
    if (Date.now() - t0 > maxS * 1000) return { timeout: true };
  }
}

const tx: any = await asTask('transcribe', { path: clip });
ok(tx.task && tx.final?.status === 'completed', `transcribe ran as a task (${tx.final?.status ?? JSON.stringify(tx)})`);
const txText = tx.final?.result?.content?.[0]?.text ?? '';
console.log('     ' + txText.split('\n').slice(0, 3).join('\n     '));
const wordsJson = tx.final?.result?.structuredContent?.wordsJson;
ok(wordsJson && existsSync(wordsJson), 'words JSON written');

// After a pause a word starts where its sound starts, or a cut there clips its first syllable.
{
  const heard = spawnSync('ffmpeg', ['-hide_banner', '-i', clip, '-af', 'highpass=f=75,silencedetect=n=-38dB:d=0.25', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const ends = [...heard.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const tw = JSON.parse(readFileSync(wordsJson, 'utf8')), list = Array.isArray(tw) ? tw : tw.words;
  const late = ends.map((t) => ({ t, w: list.find((w: any) => w.e > t) })).filter((x) => x.w && x.w.s - x.t > 0.12 && x.w.s - x.t < 0.4);
  ok(!late.length, `words after a pause start on their sound (${ends.length} pauses${late.length ? ', late: ' + late.map((x) => x.w.w).join(' ') : ''})`);
}
// Re-listening to one stretch keeps the source's clock, and a clip that starts talking at 0 keeps its first word.
{
  const all = JSON.parse(readFileSync(wordsJson, 'utf8')).words, first = all[0];
  const part = join(OUT, 'part.words.json'), tight = join(OUT, 'tight.mp4'), tightJson = join(OUT, 'tight.words.json');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.max(0, first.s)), '-i', clip, '-t', '4', '-vn', '-c:a', 'aac', tight]);
  await asTask('transcribe', { path: clip, from: 2, to: 6, out: part });
  await asTask('transcribe', { path: tight, out: tightJson });
  const pw = JSON.parse(readFileSync(part, 'utf8')).words, tw = JSON.parse(readFileSync(tightJson, 'utf8')).words;
  ok(pw.length > 3 && pw.every((w: any) => w.s >= 2 && w.e <= 6.2), 'transcribe from/to stays on the source clock');
  const bare = (w?: string) => (w ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  ok(bare(tw[0]?.w) === bare(first.w) && tw[0].s < 0.4, `a clip that starts talking at once keeps its first word (${tw[0]?.w})`);
}
const fp: any = await rpc('tools/call', { name: 'find_phrase', arguments: { words_json: wordsJson, phrases: ['you know why', 'providing value'] } });
const hits = fp.result?.structuredContent?.hits ?? [];
ok(hits.length === 2 && hits.every((h: any) => h.start !== undefined), `find_phrase ${JSON.stringify(hits.map((h: any) => [h.start, h.end]))}`);

const cutOut = join(OUT, 'base.mp4');
const why = hits[0]?.start ?? 3;
const ct: any = await asTask('cut_video', { source: clip, out: cutOut, words_json: wordsJson, ranges: [{ from: Math.max(0, why - 0.08), to: 100 }, { from: 0, to: Math.max(0.5, why - 0.1) }].map((r) => ({ ...r, to: Math.min(r.to, 30) })) });
ok(ct.final?.status === 'completed', `cut_video ran as a task (${ct.final?.status ?? JSON.stringify(ct).slice(0, 300)})`);
ok(existsSync(cutOut) && existsSync(join(OUT, 'base.edit.json')), 'cut and edit map written');

const vf: any = await rpc('tools/call', { name: 'view_frames', arguments: { path: cutOut, count: 2, width: 320 } });
ok(vf.result?.content?.filter((x: any) => x.type === 'image').length === 2, 'view_frames returns images');

const ld: any = await rpc('tools/call', { name: 'measure_loudness', arguments: { path: cutOut } });
const lufs = ld.result?.structuredContent?.lufs;
ok(lufs !== undefined && Math.abs(lufs + 14) < 1.5, `loudness ${lufs} LUFS`);

ok(/LUFS/.test(ld.result?.structuredContent?.message ?? ''), 'structured answers carry the text too (Claude Code shows only them)');
const an: any = await asTask('analyze_clip', { path: cutOut });
ok(an.final?.status === 'completed' && existsSync(join(OUT, 'base.analysis.json')), `analyze_clip ran as a task (${an.final?.status})`);
const anJ = JSON.parse(readFileSync(join(OUT, 'base.analysis.json'), 'utf8'));
ok(anJ.target_effects >= 2 && Array.isArray(anJ.heads) && Array.isArray(anJ.numbers), `analysis written (target ${anJ.target_effects} effects)`);
const timing = join(OUT, 'timing.json');
writeFileSync(timing, JSON.stringify([{ id: 'a', s: 0.2, e: 1.6, kind: 'title' }, { id: 'b', s: 1.8, e: 3, kind: 'full' }]));
const rv: any = await rpc('tools/call', { name: 'review_effects', arguments: { video: cutOut, timing_json: timing } });
ok(rv.result?.content?.filter((x: any) => x.type === 'image').length === 1, 'review_effects returns a sheet');

// a clip with no sound, generated effects, a size-capped export, contact sheets and the kit in a new project
const mute = join(OUT, 'mute.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', cutOut, '-an', '-c:v', 'copy', mute]);
const mc: any = await asTask('cut_video', { source: mute, out: join(OUT, 'mute-cut.mp4'), ranges: [{ from: 0, to: 2 }] });
ok(mc.final?.status === 'completed' && !mc.final.result.isError, 'cut_video takes a clip with no audio');
const fx: any = await rpc('tools/call', { name: 'make_sfx', arguments: { out_dir: join(OUT, 'sfx') } });
const kit = Object.values<string>(fx.result?.structuredContent?.sfx_kit ?? {});
ok(kit.length === 5 && kit.every((f) => existsSync(f)), 'make_sfx writes five effects');
const cues = join(OUT, 'cues.json');
writeFileSync(cues, JSON.stringify({ cues: [{ t: 0.96, name: 'pop', step: 2 }, { t: 3.84, name: 'crash', gain: 1 }] }));
const scoreArgs = { bpm: 125, duration: 7.68, end: 12, cues_json: cues, sections: [{ from: 0, to: 4, level: 1 }, { from: 4, to: 7, level: 4 }, { from: 7, to: 8, level: 0 }, { from: 8, to: 12, level: 3 }] };
const s1: any = await asTask('make_score', { out_dir: join(OUT, 'score'), ...scoreArgs });
const sr = s1.final?.result?.structuredContent;
ok(s1.final?.status === 'completed' && Math.abs(sr?.loudness?.lufs + 14) <= 1 && sr?.loudness?.truePeak <= -2.8, `make_score masters to -14 LUFS (${sr?.loudness?.lufs}, peak ${sr?.loudness?.truePeak})`);
await asTask('make_score', { out_dir: join(OUT, 'score2'), ...scoreArgs });
ok(readFileSync(join(OUT, 'score', 'score.wav')).equals(readFileSync(join(OUT, 'score2', 'score.wav'))), 'make_score gives the same file twice');
const mw = readFileSync(join(OUT, 'score', 'music.wav'));
ok(mw.subarray(44 + Math.round(3.5 * 48000) * 4, 44 + Math.round(3.8 * 48000) * 4).every((x) => x === 0), 'make_score level 0 is silent');
const bad: any = await asTask('make_score', { out_dir: join(OUT, 'score3'), ...scoreArgs, cues: [{ t: 1, name: 'nope' }] });
ok(JSON.stringify(bad.final ?? bad).includes('Unknown effect'), 'make_score names an unknown effect');
const small = join(OUT, 'small.mp4');
const sx: any = await asTask('export_for', { path: cutOut, platform: 'x', out: small, max_mb: 1 });
ok(sx.final?.status === 'completed' && statSync(small).size <= 1e6, 'export_for keeps under max_mb');
// a second recording of the same take, a pumping exposure, music at a measured level, and times when only a stretch is heard
const cam = join(OUT, 'cam.mp4'), lav = join(OUT, 'lav.m4a');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x808890:s=640x360:r=30', '-i', clip, '-shortest', '-filter_complex', "[0:v]eq=brightness='0.1*sin(2*PI*t/2)':eval=frame[v];[1:a]volume=-12dB[a]", '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', cam]);
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', clip, '-vn', '-af', 'adelay=730:all=1', lav]);
const two: any = await asTask('cut_video', { source: cam, out: join(OUT, 'two.mp4'), ranges: [{ from: 0, to: 4 }], punch_in: 1, audio: { path: lav }, steady_exposure: true });
const twoText: string = two.final?.result?.content?.[0]?.text ?? JSON.stringify(two);
ok(Math.abs(Number(twoText.match(/offset ([\d.-]+) s/)?.[1]) - 0.73) < 0.03, `cut_video lines up a second recording (${twoText.match(/offset.*/)?.[0] ?? twoText})`);
const level = execFileSync('ffmpeg', ['-v', 'error', '-i', join(OUT, 'two.mp4'), '-vf', 'scale=1:1,format=gray', '-an', '-f', 'rawvideo', '-']);
ok(Math.max(...level) - Math.min(...level) <= 8, `steady_exposure holds the picture level (${Math.min(...level)}-${Math.max(...level)})`);
const other: any = await asTask('cut_video', { source: cam, out: join(OUT, 'three.mp4'), ranges: [{ from: 0, to: 4 }], audio: { path: join(OUT, 'score', 'music.wav') } });
ok(/Could not line up/.test(JSON.stringify(other)), 'cut_video refuses to guess when the recordings do not match');
const am: any = await asTask('add_music', { video: cutOut, music: join(OUT, 'score', 'music.wav'), out: join(OUT, 'music.mp4') });
const al = am.final?.result?.structuredContent?.loudness?.lufs;
ok(existsSync(join(OUT, 'music.mp4')) && Math.abs(al - lufs) < 0.6, `add_music keeps the voice level (${lufs} -> ${al})`);
const md5 = (f: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v', '-c', 'copy', '-f', 'md5', '-'], { encoding: 'utf8' });
ok(md5(cutOut) === md5(join(OUT, 'music.mp4')), 'add_music copies the picture');
const ml: any = await rpc('tools/call', { name: 'measure_loudness', arguments: { path: mute } });
ok(ml.result?.isError && /no sound/.test(ml.result.content[0].text), 'measure_loudness says when a file has no sound');
const part: any = await asTask('transcribe', { path: clip, from: 2, to: 6, out: join(OUT, 'part.json') });
const partWords = JSON.parse(readFileSync(join(OUT, 'part.json'), 'utf8')).words;
ok(!part.final?.result?.isError && partWords.length > 3 && partWords.every((x: any) => x.s >= 1.9 && x.e <= 6.5), 'transcribe from/to gives times on the clip clock');

const sheet: any = await rpc('tools/call', { name: 'view_frames', arguments: { path: cutOut, every: 0.5 } });
ok(sheet.result?.content?.filter((x: any) => x.type === 'image').length >= 1, 'view_frames every -> contact sheet');
const zoom: any = await rpc('tools/call', { name: 'view_frames', arguments: { path: cutOut, every: 0.04, from: 1, to: 1.2 } });
ok(/1\.00, 1\.04, 1\.08, 1\.12, 1\.16 s/.test(zoom.result?.content?.[0]?.text ?? ''), 'view_frames from/to steps through a stretch');
// Each cell must show the frame its label says, whether the sheet is decoded in one pass (0.1 s) or by seeking (1.5 s).
const ramp = join(OUT, 'ramp.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', "nullsrc=s=320x180:r=10:d=20,format=gray,geq=lum='10+mod(N*8,240)'", '-c:v', 'libx264', '-g', '10', '-crf', '4', '-pix_fmt', 'yuv420p', ramp]);
for (const [every, to] of [[0.1, 1.6], [1.5, 20]]) {
  const r: any = await rpc('tools/call', { name: 'view_frames', arguments: { path: ramp, every, to } });
  const jpg = join(OUT, 'ramp.jpg');
  writeFileSync(jpg, Buffer.from(r.result.content.find((x: any) => x.type === 'image').data, 'base64'));
  const grey = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', jpg, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1e8 });
  const n = Math.ceil(to / every - 1e-6), W = 4 * 480 + 3 * 6;
  const wrong = Array.from({ length: n }, (_, c) => Math.abs(grey[(Math.floor(c / 4) * 276 + 135) * W + (c % 4) * 486 + 240] - 10 - (Math.round(c * every * 10) * 8) % 240)).filter((d) => d > 3);
  ok(!wrong.length, `view_frames every ${every}: each cell shows its own time`);
}
// Sound often runs a little past the picture. A page or a still that starts there shows the last frame.
for (const [fps, ext, sound] of [[60, 'mp4', 8.01], [30, 'mkv', 8.04], [50, 'mp4', 12]] as const) {
  const f = join(OUT, `tail${fps}.${ext}`);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=320x180:r=${fps}:d=8`, '-f', 'lavfi', '-i', `sine=440:d=${sound}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f]);
  for (const ask of [{ every: 0.5 }, { every: 2 }, { every: 0.02, from: 7.9 }, { times: [7.99, 8, 20] }, { count: 4 }]) {
    const r: any = await rpc('tools/call', { name: 'view_frames', arguments: { path: f, ...ask } });
    ok(!r.result?.isError && r.result?.content?.some((x: any) => x.type === 'image'), `view_frames ${JSON.stringify(ask)} at the end of a ${fps} fps ${ext} (${r.result?.isError ? r.result.content[0].text.slice(-120) : 'ok'})`);
  }
}
const mint = join(OUT, 'mint.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=0x7FE3BE:s=1280x720:r=25:d=1', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', mint]);
const col: any = await rpc('tools/call', { name: 'view_frames', arguments: { path: mint, times: [0.5] } });
writeFileSync(join(OUT, 'mint.jpg'), Buffer.from(col.result.content.find((x: any) => x.type === 'image').data, 'base64'));
const px = execFileSync('ffmpeg', ['-v', 'error', '-i', join(OUT, 'mint.jpg'), '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
ok([0x7f, 0xe3, 0xbe].every((v, i) => Math.abs(px[i] - v) <= 6), `view_frames keeps HD colours (${[...px].join(',')})`);
const np: any = await rpc('tools/call', { name: 'new_project', arguments: { name: 'p', root: OUT, sources: [clip] } });
ok((np.result?.structuredContent?.sources ?? []).length === 1 && existsSync(np.result.structuredContent.sources[0]), 'new_project links the clip');
ok(!np.result?.isError && existsSync(join(OUT, 'p', 'work', 'overlay_kit.py')), 'new_project includes the graphics kit');
// The kit, on the cut made above, with text that an old Windows code page cannot hold.
const edit = join(OUT, 'p', 'work', 'build.py');
writeFileSync(edit, `from overlay_kit import Film
f = Film(${JSON.stringify(cutOut.replace(/\.mp4$/, '.edit.json'))}, 'hf')
f.title('t1', 0.2, '\u00e9l\u00e8ve \u2192 \u65e5\u672c')
f.captions()
f.write()
print('\u2192 \u65e5\u672c')
`, 'utf8');
const built = execFileSync(PYTHON, ['build.py'], { cwd: join(OUT, 'p', 'work'), encoding: 'utf8' });
const page = join(OUT, 'p', 'work', 'hf', 'index.html');
ok(existsSync(page) && built.includes('\u2192 \u65e5\u672c') && readFileSync(join(OUT, 'p', 'work', 'hf', 'compositions', 't1.html'), 'utf8').includes('\u65e5'), 'the graphics kit builds a page with any text in it');
// The short-form kit, on the cut made above: it lays out, times and writes a vertical short.
const shortDir = join(OUT, 'short');
mkdirSync(shortDir, { recursive: true });
for (const k of ['overlay_kit.py', 'short_kit.py']) copyFileSync(join(OUT, 'p', 'work', k), join(shortDir, k));
const vcut: any = await asTask('cut_video', { source: clip, out: join(shortDir, 'base.mp4'), words_json: wordsJson, ranges: [{ from: 0, to: 8 }], aspect: '9:16', max_pause: 0.3 });
ok(!vcut.error && existsSync(join(shortDir, 'base.edit.json')), 'a vertical cut for the short kit');
writeFileSync(join(shortDir, 'build.py'), `from short_kit import Short, LOOKS
for look in LOOKS:
    f = Short('base.edit.json', 'hf-' + look, look=look)
    f.hook('One thing changes everything \u2192 \u00e9l\u00e8ve'); f.captions(); f.wave(); f.progress(); f.fill_gaps(); f.write()
`, 'utf8');
const shorts = execFileSync(PYTHON, ['build.py'], { cwd: shortDir, encoding: 'utf8' });
const looks = ['bold', 'pop', 'stack', 'native', 'karaoke', 'serif', 'neon'];
ok(looks.every((l) => existsSync(join(shortDir, `hf-${l}`, 'index.html')) && existsSync(join(shortDir, `hf-${l}`, 'compositions', 'parts.html'))) && /captions/.test(shorts), 'the short kit builds every look');
const shortChecks = await Promise.all(['karaoke', 'native'].map((l) => asTask('check_composition', { dir: join(shortDir, `hf-${l}`) })));
ok(shortChecks.every((r: any) => /ok: true/.test(JSON.stringify(r.final ?? r.inline ?? ''))), 'and they pass the layout check');
const np0: any = await rpc('tools/call', { name: 'new_project', arguments: { name: 'scratch', root: OUT } });
ok(!np0.result?.isError && existsSync(join(OUT, 'scratch', 'project.json')), 'new_project works with no sources');
const reel = join(OUT, 'reel', 'work', 'reel');
const npr: any = await rpc('tools/call', { name: 'new_project', arguments: { name: 'reel', root: OUT, template: 'known-face-reel' } });
ok(!npr.result?.isError && existsSync(join(reel, 'src', 'Root.tsx')) && existsSync(join(reel, 'public', 'fx', 'grain.png')), 'new_project copies the reel template');
writeFileSync(join(reel, 'mine.txt'), 'x');
await rpc('tools/call', { name: 'new_project', arguments: { name: 'reel', root: OUT, template: 'known-face-reel' } });
ok(existsSync(join(reel, 'mine.txt')), 'new_project leaves a started reel alone');
const made = execFileSync('node', ['scripts/new-subject.mjs', 'ada-lovelace', 'Ada Lovelace'], { cwd: reel, encoding: 'utf8' });
ok(made.includes('Created src/subjects/ada-lovelace.ts') && readFileSync(join(reel, 'src/subjects/index.ts'), 'utf8').includes('ada-lovelace'), 'the reel template makes a new subject');
let gate = '';
try { execFileSync('node', ['scripts/check.mjs', 'ada-lovelace'], { cwd: reel, encoding: 'utf8', stdio: 'pipe' }); } catch (e: any) { gate = e.stdout; }
ok(/FAIL +preflight\.stakes/.test(gate), 'the reel check refuses an unanswered story');
const cpr: any = await rpc('tools/call', { name: 'new_project', arguments: { name: 'cinetic', root: OUT, template: 'cinetic' } });
const cinetic = join(OUT, 'cinetic', 'work', 'cinetic');
ok(!cpr.result?.isError && ['film.py', 'fonts/Geist.ttf', 'studio/LICENSE.txt', 'studio/scripts/stage.py', 'studio/references/catalog.json'].every((f) => existsSync(join(cinetic, f))), 'new_project copies the Cinetic kit');
ok(!/npm install/.test(cpr.result?.content?.[0]?.text ?? 'npm install'), 'the Cinetic kit is not set up with npm');
const mpr: any = await rpc('tools/call', { name: 'new_project', arguments: { name: 'manim', root: OUT, template: 'manim-film' } });
const manim = join(OUT, 'manim', 'work', 'manim');
ok(!mpr.result?.isError && ['film.py', 'engine.py', 'render.py', 'requirements.txt', 'examples/jepa.py'].every((f) => existsSync(join(manim, f))), 'new_project copies the Manim kit');
ok(/usage: render\.py/.test(execFileSync(PYTHON, ['render.py', '-h'], { cwd: manim, encoding: 'utf8' })), 'the Manim kit renderer starts');
const skr: any = await rpc('tools/call', { name: 'new_project', arguments: { name: 'sketch', root: OUT, template: 'sketch-slides' } });
ok(!skr.result?.isError && ['index.html', 'slides.js', 'sketch.js', 'draw.js', 'font.js', 'Excalifont.woff2', 'Excalifont.LICENSE.txt', 'rough.js', 'rough.LICENSE.txt'].every((f) => existsSync(join(OUT, 'sketch', 'work', 'sketch', f))), 'new_project copies the sketch slides kit');
const ipr: any = await rpc('tools/call', { name: 'new_project', arguments: { name: 'ink', root: OUT, template: 'comic-ink' } });
const ink = join(OUT, 'ink', 'work', 'comic-ink');
ok(!ipr.result?.isError && ['film.py', 'ink_kit.py', 'ink_runtime.js', 'examples/snip.py'].every((f) => existsSync(join(ink, f))), 'new_project copies the comic-ink kit');
for (const f of ['film.py', 'examples/snip.py', 'examples/gaps.py', 'examples/duck_edit.py']) execFileSync(PYTHON, [f], { cwd: ink, encoding: 'utf8' });
ok(['hf', 'hf-snip', 'hf-gaps', 'hf-duck'].every((d) => JSON.parse(readFileSync(join(ink, d, 'cues.json'), 'utf8')).cues.length > 5), 'the comic-ink starter and examples write their films and cues');
const inkCheck: any = await asTask('check_composition', { dir: join(ink, 'hf') });
ok(/ok: true/.test(JSON.stringify(inkCheck.final ?? inkCheck.inline ?? '')), 'and the starter passes the layout check');
const minr: any = await rpc('tools/call', { name: 'new_project', arguments: { name: 'mini', root: OUT, template: 'miniature-film' } });
const mini = join(OUT, 'mini', 'work', 'miniature');
const miniFiles = ['film.py', 'engine.py', 'nature.py', 'people.py', 'render.py', 'examples/shade.py'];
ok(!minr.result?.isError && miniFiles.every((f) => existsSync(join(mini, f))), 'new_project copies the miniature kit');
// Blender is not on the test machines, so check the parts that run without it: every file parses, and the finish draws a frame.
execFileSync(PYTHON, ['-m', 'py_compile', ...miniFiles], { cwd: mini });
ok(/usage: render\.py/.test(execFileSync(PYTHON, ['render.py', '-h'], { cwd: mini, encoding: 'utf8' })), 'the miniature kit parses and its renderer starts');
const finish = execFileSync(PYTHON, ['-c', `
import subprocess; from pathlib import Path; import render as r
ff = lambda *a: subprocess.run([r.FFMPEG, '-v', 'error', '-y', *a], check=True)
r.look(Path('look.cube')); r.corners(Path('corners.pgm'))
ff('-f', 'lavfi', '-i', 'color=0x808080:s=640x360', '-frames:v', '1', 'in.png'); ff('-f', 'lavfi', '-i', 'color=black:s=640x360', '-vf', 'drawbox=250:100:120:200:white:fill', '-frames:v', '1', 'mask.png')
def score(col):
    ff('-i', 'in.png', '-i', 'corners.pgm', '-filter_complex', r.graph(640, 360) + f'drawbox=250:100:120:200:{col}:fill,format=rgb24[v]', '-map', '[v]', '-frames:v', '1', 'out.png'); return r.separation('out.png', 'mask.png')
ff('-i', 'in.png', '-i', 'corners.pgm', '-loop', '1', '-t', '1', '-i', 'mask.png', '-filter_complex', r.graph(640, 360, [(0.1, .9, 'words')]) + 'format=yuv420p[v]', '-map', '[v]', '-frames:v', '1', 'captioned.mp4')
clear, melted = score('0xd9643a'), score('0x8c8880'); print('tells them apart' if clear[0] > 35 and clear[1] < 5 and melted[0] < 30 and melted[1] > 50 else (clear, melted))
`], { cwd: mini, encoding: 'utf8' });
ok(/tells them apart/.test(finish), `the miniature finish and its people-against-background check work: ${finish.trim()}`);
const rs: any = await rpc('tools/call', { name: 'read_skill', arguments: { name: 'known-face-reel' } });
const rt: string = rs.result?.content?.[0]?.text ?? '';
ok(rt.includes(join('templates', 'reel') + sep) && !rt.includes('Root.tsx'), 'read_skill lists a starter project as one folder');

// cancel: start an export and cancel it at once
const ex = await rpc('tools/call', { name: 'export_for', arguments: { path: cutOut, platform: 'youtube', out: join(OUT, 'yt.mp4') } });
if (ex.result?.resultType === 'task') {
  await rpc('tasks/cancel', { taskId: ex.result.taskId });
  await new Promise((s) => setTimeout(s, 800));
  const g = await rpc('tasks/get', { taskId: ex.result.taskId });
  ok(['cancelled', 'completed'].includes(g.result?.status), `tasks/cancel -> ${g.result?.status}`);
}
const unk = await rpc('tasks/get', { taskId: 'nope' });
ok(unk.error?.code === -32602, 'unknown task id -> -32602');

// two sessions share one place: the second waits, says so, then runs
const slow = spawn('node', ['dist/heavy.js', 'node', '-e', 'setTimeout(() => {}, 3000)'], { env: { ...process.env, SAM_HEAVY_SLOTS: '1' }, stdio: 'ignore' });
await new Promise((s) => setTimeout(s, 700));
const second = spawn('node', ['dist/heavy.js', 'node', '-e', 'console.log("my turn")'], { env: { ...process.env, SAM_HEAVY_SLOTS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let said = '';
second.stdout.on('data', (d) => (said += d));
second.stderr.on('data', (d) => (said += d));
await new Promise((s) => second.on('close', s));
ok(/waiting, 1 job\(s\) ahead[\s\S]*my turn/.test(said) && slow.exitCode === 0, 'sam-heavy waits for another session');

// the session ends in the middle of an export: the encode stops with it
const long = join(OUT, 'long.mp4');
const longOut = join(OUT, 'abandoned.mp4');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-stream_loop', '60', '-i', clip, '-c', 'copy', long]);
const running = () =>
  process.platform === 'win32'
    ? execFileSync('powershell.exe', ['-NoProfile', '-Command', "(Get-CimInstance Win32_Process -Filter \"Name = 'ffmpeg.exe'\").CommandLine"], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n')
    : execFileSync('ps', ['-axww', '-o', 'command='], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter((l) => /^\S*ffmpeg /.test(l));
const encoding = () => running().some((l) => l.includes(longOut));
const until = async (want: boolean, s: number) => {
  for (const end = Date.now() + s * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if (encoding() === want) return true;
  return false;
};
await rpc('tools/call', { name: 'export_for', arguments: { path: long, platform: 'youtube', out: longOut } });
const began = await until(true, 20);
proc.stdin.end();
ok(began && (await until(false, 4)), 'an export stops when the session ends');

proc.kill();
console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
