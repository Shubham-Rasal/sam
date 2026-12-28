/**
 * The storyboard, end to end: the tools over stdio, then the real view in headless Chrome inside a small MCP Apps
 * host (sandboxed frame, the content policy Claude uses, calls passed on to the real server). About ten seconds.
 *
 *   npm run build && npm run test:storyboard
 *
 * Needs ffmpeg and Chrome. Leaves pictures of the view in test/out-storyboard.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import puppeteer, { type Frame, type Page } from 'puppeteer-core';
import { chromePath } from '../src/browser.js';
import { childEnv } from '../src/platform.js';

Object.assign(process.env, childEnv());
const OUT = join(import.meta.dirname, 'out-storyboard');
let failures = 0;
const ok = (cond: unknown, msg: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}${process.env.TIMES ? `  [${(performance.now() / 1000).toFixed(1)} s]` : ''}`);
  if (!cond) failures++;
};
const until = async (what: string, f: () => unknown, ms = 10_000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 50))) if (await f()) return ok(true, what);
  ok(false, `${what} (waited ${ms / 1000} s)`);
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'p', 'source'), { recursive: true });
mkdirSync(join(OUT, 'p', 'work'), { recursive: true });
const clip = join(OUT, 'p', 'source', 'talk.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=20', '-f', 'lavfi', '-i', 'sine=440:duration=20', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip]);
const wordsJson = join(OUT, 'p', 'work', 'talk.words.json');
writeFileSync(wordsJson, JSON.stringify({ words: Array.from({ length: 40 }, (_, i) => ({ w: `w${i}`, s: i / 2, e: i / 2 + 0.4 })) }));

// ---------------------------------------------------------------- the tools
const connect = async (extensions?: Record<string, unknown>, pin = true) => {
  const c = new Client({ name: 'sam-storyboard-test', version: '1' }, { capabilities: extensions ? { extensions } : {}, ...(pin ? { versionNegotiation: { mode: { pin: '2026-07-28' } } } : {}) } as any);
  await c.connect(new StdioClientTransport({ command: 'node', args: ['dist/index.js'] }));
  return c;
};
const UI = { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } };
const c = await connect(UI);
const call = async (name: string, args: any): Promise<any> => c.callTool({ name, arguments: args });

const tools: any[] = (await c.listTools()).tools;
const meta = (n: string) => tools.find((t) => t.name === n)?._meta?.ui;
ok(meta('show_storyboard')?.resourceUri === 'ui://sam/storyboard.html', 'show_storyboard points at its view');
ok(['storyboard_save', 'storyboard_frames', 'storyboard_clip'].every((n) => JSON.stringify(meta(n)?.visibility) === '["app"]'), 'the view\'s own tools are hidden from the model');
const res: any = await c.readResource({ uri: 'ui://sam/storyboard.html' });
ok(res.contents[0].mimeType === 'text/html;profile=mcp-app' && res.contents[0].text.startsWith('<!doctype html>'), 'the view is served as an MCP App');
ok((await c.listResources()).resources.some((r) => r.uri === 'ui://sam/storyboard.html'), 'and listed');

const plan = {
  title: 'Why frequency wins', source: clip, words_json: wordsJson, aspect: '9:16',
  shots: [
    { label: 'Hook', from: 8, to: 11, note: 'Punch in on "everything"' },
    { label: 'Setup', from: 0, to: 4.4 },
    { label: 'The number', duration: 2.5, text: '3 in 4 buyers', note: 'Full-screen count-up' },
    { label: 'Proof', from: 12, to: 16.9 },
    { label: 'Close', from: 17, to: 25 },
  ],
};
const shown = await call('show_storyboard', plan);
const path = shown.structuredContent?.path;
ok(!shown.isError && path === join(OUT, 'p', 'work', 'storyboard.json') && existsSync(path), 'the storyboard is saved in the project');
const b0 = shown.structuredContent.board;
ok(b0.shots[0].text === 'w16 w17 w18 w19 w20 w21 w22', `words fill in what a shot says (${b0.shots[0].text})`);
ok(b0.shots[4].to === 20, 'a shot stops where its clip stops');
ok(/interactive storyboard, so do not repeat/.test(shown.content[0].text) && !JSON.stringify(shown).includes('base64'), 'the answer is short text for the model, no pictures');
const early = await call('read_storyboard', { path });
ok(/not approved yet/.test(early.content[0].text) && !early.structuredContent.ranges, 'read_storyboard before the person answers');
for (const [why, args, re] of [
  ['a clip that is not there', { ...plan, source: '/nope.mp4' }, /Not found/],
  ['a shot past the end', { ...plan, shots: [{ from: 30, to: 31 }] }, /20 s long/],
  ['a shot with no length', { ...plan, shots: [{ label: 'x' }] }, /duration/],
  ['an id used twice', { ...plan, shots: [{ id: 'a', duration: 1 }, { id: 'a', duration: 1 }] }, /used twice/],
  ['a file that is something else', { ...plan, path: wordsJson }, /not a storyboard/],
] as const) {
  const r = await call('show_storyboard', args);
  ok(r.isError && re.test(r.content[0].text), `refuses ${why}`);
}
const stale = await call('storyboard_save', { path, rev: 99, shots: b0.shots.map((s: any) => ({ id: s.id })) });
ok(stale.structuredContent?.conflict && stale.structuredContent.board.rev === b0.rev, 'a view that is behind cannot overwrite the plan');
ok((await call('storyboard_save', { path, rev: b0.rev, shots: [{ id: 's1' }] })).isError, 'nor lose shots');
const [plain1, plain2, u] = await Promise.all([connect(undefined, true), connect(undefined, false), connect(UI, false)]);
for (const [t, pin] of [[plain1, true], [plain2, false]] as const) {
  const plain: any = await t.callTool({ name: 'show_storyboard', arguments: { path } });
  ok(/shows no interactive storyboard/.test(plain.content[0].text) && /1\. Hook, 8-11/.test(plain.content[0].text), `a client without views gets the list (${pin ? '2026-07-28' : 'initialize'})`);
  await t.close();
}
ok(/interactive storyboard, so/.test(((await u.callTool({ name: 'show_storyboard', arguments: { path } })) as any).content[0].text), 'views are recognised after an initialize handshake too');
await u.close();

// ---------------------------------------------------------------- the view, in a host
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data:; font-src 'self' data:; media-src 'self' blob: data:; worker-src 'self' blob:; frame-src blob: data:; base-uri 'self'; object-src 'none'";
const html = res.contents[0].text.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${CSP}">`);
const browser = await puppeteer.launch({ executablePath: await chromePath(), headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });

interface Seen { messages: any[]; context: any[]; calls: string[]; errors: string[] }
async function open(o: { width?: number; dark?: boolean; tools?: boolean; result?: any } = {}): Promise<{ page: Page; view: Frame; seen: Seen }> {
  const page = await browser.newPage();
  await page.setViewport({ width: o.width ?? 720, height: 1100, deviceScaleFactor: 2 });
  const seen: Seen = { messages: [], context: [], calls: [], errors: [] };
  page.on('pageerror', (e: any) => seen.errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') seen.errors.push(m.text()); });
  await page.exposeFunction('onRequest', async (m: any) => {
    if (m.method === 'ui/initialize') {
      return { result: { protocolVersion: '2026-01-26', hostInfo: { name: 'test', version: '1' }, hostCapabilities: { serverTools: {}, message: { text: {} }, updateModelContext: { text: {} } }, hostContext: { theme: o.dark ? 'dark' : 'light', displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'] } } };
    }
    if (m.method === 'tools/call') {
      seen.calls.push(m.params.name);
      if (o.tools === false) return { error: { code: -32603, message: 'IPC not available for MCP tool call' } };
      return { result: await c.callTool(m.params) };
    }
    if (m.method === 'ui/message') seen.messages.push(m.params);
    if (m.method === 'ui/update-model-context') seen.context.push(m.params);
    return { result: {} };
  });
  await page.setContent(`<body style="margin:20px;background:${o.dark ? '#1b1a19' : '#fff'}"><iframe sandbox="allow-scripts" style="width:100%;height:80px;border:0"></iframe></body>`);
  // As text: the TypeScript runner adds helpers to functions that do not exist in the page.
  await page.evaluate(`(() => {
    const f = document.querySelector('iframe'), result = ${JSON.stringify(o.result ?? shown)};
    addEventListener('message', async (e) => {
      const m = e.data;
      if (e.source !== f.contentWindow || !m.method) return;
      const send = (x) => f.contentWindow.postMessage({ jsonrpc: '2.0', ...x }, '*');
      if (m.id !== undefined) send({ id: m.id, ...(await window.onRequest(m)) });
      else if (m.method === 'ui/notifications/size-changed') f.style.height = m.params.height + 'px';
      else if (m.method === 'ui/notifications/initialized') send({ method: 'ui/notifications/tool-result', params: result });
    });
    f.srcdoc = ${JSON.stringify(html).replaceAll('</', '<\\/')};
  })()`);
  let view: Frame | undefined;
  for (let i = 0; i < 100 && !view; i++) {
    view = page.frames().find((f) => f !== page.mainFrame());
    if (!view) await new Promise((r) => setTimeout(r, 20));
  }
  await view!.waitForSelector('#shots:not([hidden])', { timeout: 10_000 }).catch(() => { throw new Error(`the view did not start: ${seen.errors.join(' | ')}`); });
  return { page, view: view!, seen };
}
const disk = () => JSON.parse(readFileSync(path, 'utf8'));
const order = () => disk().shots.map((s: any) => s.id).join();
const said = (v: Frame, sel: string) => v.$eval(sel, (e) => e.textContent ?? '');

try {
  const { page, view, seen } = await open();
  await until('every shot with footage gets its picture', async () => (await view.$$eval('.shot img', (l) => l.filter((i) => !i.hidden && (i as HTMLImageElement).naturalWidth === 480).length)) === 4);
  ok((await said(view, '#meta')) === '5 shots · 0:18 · 9:16', `the header sums it up (${await said(view, '#meta')})`);
  await page.screenshot({ path: join(OUT, 'light.png') as any });

  await (await view.$$('.shot > button'))[1].click();
  await view.click('#play');
  await until('a shot plays in the view', () => view.$eval('#panel', (p) => { const v = p.querySelector('video'); return !!v && v.readyState >= 2 && Math.abs(v.duration - 4.4) < 0.2; }).catch(() => false));
  await page.screenshot({ path: join(OUT, 'open.png') as any });

  await view.$eval('#to', (e: any) => { e.value = '3'; e.dispatchEvent(new Event('change')); });
  await until('a trim is saved, with the words that are left', () => { const s = disk().shots[1]; return s.to === 3 && s.text === 'w0 w1 w2 w3 w4 w5 w6'; });
  await view.click('#note');
  await view.type('#note', 'Slow zoom, no caption', { delay: 5 });
  await until('a note is saved', () => disk().shots[1].note === 'Slow zoom, no caption');
  ok(await view.$eval('#note', (e) => document.activeElement === e), 'and typing is not interrupted');
  await view.click('#right');
  await until('Move later moves the shot', () => order() === 's1,s3,s2,s4,s5');

  await (await view.$$('.shot > button'))[3].click();
  await view.click('#drop');
  await until('Drop shot drops it', () => disk().shots[3].dropped === true);
  await view.click('.shot[data-on="true"] > button');

  const box = async (i: number) => (await (await view.$$('.shot .frame'))[i].boundingBox())!;
  const [a, z] = [await box(0), await box(4)];
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(z.x + z.width * 0.6, z.y + z.height / 2, { steps: 8 });
  await page.mouse.move(z.x + z.width * 0.9, z.y + z.height / 2, { steps: 4 });
  await page.mouse.up();
  await until('dragging a shot moves it', () => order() === 's3,s2,s4,s5,s1');
  ok(!(await view.$('#panel')), 'and does not open it');
  await until('Claude is told, quietly', () => /dropped shot 4 \(Proof\)/.test(seen.context.at(-1)?.content[0].text ?? ''));

  await until('the view has caught up', async () => (await said(view, '#status')) === 'Changes saved.');
  await view.click('#use');
  await until('approving sends one message', () => seen.messages.length === 1);
  const msg = seen.messages[0].content[0].text;
  ok(/4 shots/.test(msg) && /new order: 3, 2, 5, 1/.test(msg) && /note on shot 2 \(Setup\): Slow zoom/.test(msg) && msg.includes(path), 'that says what changed and where it is');
  await page.screenshot({ path: join(OUT, 'approved.png') as any });
  const back = await call('read_storyboard', { path });
  ok(/approved by the person/.test(back.content[0].text) && /trimmed shot 2 \(Setup\) from 0-4\.4 to 0-3/.test(back.content[0].text), 'read_storyboard tells Claude the same');

  // The same card in a chat opened again: the old result, then what is on disk.
  const again = await open({ dark: true, width: 420 });
  await until('a reopened chat shows the latest plan', async () => (await said(again.view, '.shot .cap b')) === 'The number' && (await said(again.view, '#use')) === 'Approved');
  await until('with pictures', async () => (await again.view.$$eval('.shot img', (l) => l.filter((i) => !i.hidden).length)) === 4);
  await (await again.view.$$('.shot > button'))[1].click();
  await again.page.screenshot({ path: join(OUT, 'dark-narrow.png') as any });

  // Two cards on one plan: the one that is behind catches up instead of overwriting.
  await again.view.click('#drop');
  await until('editing takes the approval back', () => disk().status === 'draft' && disk().shots[1].dropped);
  await (await view.$$('.shot > button'))[0].click();
  await view.click('#right');
  await until('a card that is behind shows the latest and says so', async () => /changed somewhere else/.test(await said(view, '#status')));
  ok(order() === 's3,s2,s4,s5,s1' && disk().shots[1].dropped, 'and overwrites nothing');
  await view.click('#reset');
  await until('Undo all changes goes back to the plan', () => order() === 's1,s2,s3,s4,s5' && !disk().shots.some((s: any) => s.dropped) && disk().shots[1].to === 4.4);

  await again.view.evaluate(() => { (document.querySelector('.shot > button') as HTMLElement).click(); (document.querySelector('#right') as HTMLElement).click(); (document.querySelector('#use') as HTMLElement).click(); });
  await until('a card that is behind does not approve a plan nobody looked at', async () => /Not sent: it was changed somewhere else/.test(await said(again.view, '#status')));
  ok(disk().status === 'draft' && !again.seen.messages.length, 'and sends nothing');

  // ------------------------------------------------ text written by hand
  const own = await call('show_storyboard', { ...plan, path: join(OUT, 'own.json'), shots: [{ label: 'Mine', from: 0, to: 4.4, text: 'My own caption' }, { label: 'Said', from: 8, to: 11 }] });
  const trimmed = await call('storyboard_save', { path: own.structuredContent.path, rev: own.structuredContent.board.rev, shots: own.structuredContent.board.shots.map((s: any) => ({ id: s.id, from: s.from, to: s.to - 1 })) });
  const [mine, spoken] = trimmed.structuredContent.board.shots;
  ok(mine.to === 3.4 && mine.text === 'My own caption', `a trim keeps text written by hand (${mine.text})`);
  ok(spoken.to === 10 && spoken.text === 'w16 w17 w18 w19 w20', `and still trims what is said (${spoken.text})`);

  // ------------------------------------------------ comments pinned to a spot, a moment and some words
  const pinned = await call('show_storyboard', { ...plan, path: join(OUT, 'pins.json') });
  const pins = () => JSON.parse(readFileSync(pinned.structuredContent.path, 'utf8')).shots;
  const n = await open({ result: pinned });
  const v = n.view;
  const card = async (i: number) => (await v.$$('.shot > button'))[i].click();
  const write = async (text: string) => { await v.type('#comment', text); await n.page.keyboard.press('Enter'); };
  await until('pictures are in before pinning', async () => (await v.$$eval('.shot img', (l) => l.filter((i) => !i.hidden).length)) === 4);
  await card(0);
  await until('the open shot can be pinned', () => v.$eval('#pins', (e) => !(e as HTMLElement).hidden && e.clientWidth > 100));
  ok((await said(v, '#on-moment')) === 'Comment at 1.2 s' && (await said(v, '#time')) === '1.2 / 3.0 s', 'the player shows its time as soon as a shot opens');
  const at = async (x: number, y: number) => { const b = (await (await v.$('#pins'))!.boundingBox())!; return [b.x + b.width * x, b.y + b.height * y] as const; };
  await n.page.mouse.click(...(await at(0.25, 0.75)));
  ok(await v.$eval('#comment', (e) => document.activeElement === e), 'a click on the picture opens a comment there');
  await write('Blur this logo');
  await until('a spot is saved, on the clip clock', () => { const c0 = pins()[0].comments?.[0]; return c0?.text === 'Blur this logo' && Math.abs(c0.box[0] - 0.25) < 0.01 && Math.abs(c0.box[1] - 0.75) < 0.01 && c0.box[2] === 0 && c0.at === 9.2; });

  await v.$eval('#seek', (e: any) => { e.value = '2'; e.dispatchEvent(new Event('input')); });
  await until('the player goes to a moment', async () => (await said(v, '#on-moment')) === 'Comment at 2.0 s');
  await n.page.mouse.move(...(await at(0.5, 0.1)));
  await n.page.mouse.down();
  await n.page.mouse.move(...(await at(0.9, 0.4)), { steps: 5 });
  await n.page.mouse.up();
  await write('Headline goes here');
  await until('an area is saved with that moment', () => { const c1 = pins()[0].comments?.[1]; return c1 && Math.abs(c1.at - 10) < 0.05 && [0.5, 0.1, 0.4, 0.3].every((x, i) => Math.abs(c1.box[i] - x) < 0.01); });
  ok((await v.$$('#pins button.pin')).length === 1, 'only pins of the moment on screen are drawn');
  await v.click('#on-moment');
  await write('Sound hit');
  await until('a moment is saved without a spot', () => { const c2 = pins()[0].comments?.[2]; return c2 && !c2.box && Math.abs(c2.at - 10) < 0.05; });

  await v.$eval('#words', (e) => {
    const w = e.querySelectorAll('[data-i]'), r = document.createRange();
    r.setStart(w[2].firstChild!, 1); // from the middle of a word: whole words are taken
    r.setEnd(w[3].firstChild!, 2);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  });
  await until('selected words can be commented on', async () => (await said(v, '#on-words')) === 'Comment on “w18 w19”');
  await v.click('#on-words');
  await write('Put this on screen');
  await until('words are saved with their times', () => { const w = pins()[0].comments?.[3]?.words; return w?.text === 'w18 w19' && w.from === 9 && w.to === 9.9 && w.index === 2; });
  ok((await v.$$eval('#words mark', (l) => l.map((m) => m.textContent).join(' '))) === 'w18 w19', 'and stay marked');
  ok((await said(v, '.shot .c')) === '4 comments', 'the card counts them');
  await n.page.screenshot({ path: join(OUT, 'comments.png') as any });

  await v.$eval('#from', (e: any) => { e.value = '8.5'; e.dispatchEvent(new Event('change')); });
  await until('a trim moves neither the words', () => { const s0 = pins()[0]; return s0.from === 8.5 && s0.comments[3].words.index === 1 && s0.comments[3].words.from === 9; });
  ok(pins()[0].comments[0].at === 9.2, 'nor the moment');
  await v.$eval('#from', (e: any) => { e.value = '9.5'; e.dispatchEvent(new Event('change')); });
  await until('what is trimmed out says so', async () => /now trimmed out/.test(await said(v, '#comments li:nth-child(4)')) && pins()[0].comments[3].words.index === undefined);

  await v.evaluate(() => { (window as any).kept = document.querySelector('#comments .link'); });
  await v.type('#note', '!');
  await until('a save', () => pins()[0].note?.includes('!'));
  await until('leaves the comments in place, so no click on them is lost', async () => (await said(v, '#status')) === 'Changes saved.' && v.evaluate(() => (window as any).kept.isConnected));
  await v.click('#comments li:nth-child(3) .link:nth-of-type(3)');
  await until('a comment can be deleted', () => pins()[0].comments.length === 3);
  await v.click('#comments li:nth-child(1) .link:nth-of-type(2)');
  await v.$eval('#comment', (e: any) => { e.value = ''; });
  await write('Blur this badge');
  await until('and edited', () => pins()[0].comments[0].text === 'Blur this badge' && pins()[0].comments[0].at === 9.2);

  await card(3);
  await until('the next shot can be pinned', () => v.$eval('#pins', (e) => !(e as HTMLElement).hidden));
  await v.click('#on-moment');
  await v.type('#comment', 'Not sent with a button');
  await card(4);
  await until('moving on keeps a comment being written', () => pins()[3].comments?.[0]?.text === 'Not sent with a button');
  await v.click('#use');
  await until('the message lists the comments', () => /comment on shot 1 \(Hook\), on the spot 25% across, 75% down the picture, at 9\.2 s in the clip, .*trimmed out: Blur this badge/.test(n.seen.messages[0]?.content[0].text ?? ''));

  const heard = await call('read_storyboard', { path: pinned.structuredContent.path });
  const frames = heard.content.filter((x: any) => x.type === 'image');
  ok(/Their comments, each to act on:\n1\. shot 1 \(Hook\)/.test(heard.content[0].text) && frames.length === 3, `Claude gets the comments and ${frames.length} marked frames`);
  frames.forEach((f: any, i: number) => writeFileSync(join(OUT, `marked-${i + 1}.jpg`), Buffer.from(f.data, 'base64')));
  const px = (file: string, x: number, y: number) => [...execFileSync('ffmpeg', ['-v', 'error', '-i', join(OUT, file), '-vf', `crop=2:2:${x}:${y},scale=1:1`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'])];
  const [red] = [px('marked-2.jpg', 600, 54)]; // on the top edge of the area: 50-90 % across, 10 % down 960x540
  ok(red[0] > 180 && red[1] < 90 && red[2] < 90, `with the area drawn where it was dragged (${red})`);
  ok((await call('read_storyboard', { path: pinned.structuredContent.path, pictures: false })).content.length === 1, 'the view asks for no frames');
  await v.click('#reset');
  ok(/delete 4 comments\?/.test(await said(v, '#reset')) && pins()[0].comments.length === 3, 'undoing everything asks before it deletes comments');
  const redone = await call('show_storyboard', { ...plan, path: pinned.structuredContent.path });
  ok(/cleared the person's comments.*\n- shot 1 \(Hook\).*Blur this badge/.test(redone.content[0].text) && !redone.structuredContent.board.shots[0].comments, 'a new plan starts clean and reminds Claude what was asked');

  // cut_video takes what read_storyboard gives when every shot is footage from one clip.
  const two = await call('show_storyboard', { source: clip, path: join(OUT, 'two.json'), shots: [{ from: 5, to: 7 }, { from: 1, to: 2 }] });
  const r2 = await call('read_storyboard', { path: two.structuredContent.path });
  ok(JSON.stringify(r2.structuredContent.ranges) === '[{"from":5,"to":7},{"from":1,"to":2}]' && r2.structuredContent.source === clip, 'read_storyboard gives ranges for cut_video');

  // An app that draws the view but does not pass its calls on (Claude desktop before 19.9903).
  const alone = await open({ tools: false });
  await until('without tool calls the plan is still shown', async () => (await alone.view.$$('.shot')).length === 5);
  await (await alone.view.$$('.shot > button'))[0].click();
  await alone.view.click('#right');
  await alone.view.$eval('#words', (e) => getSelection()!.selectAllChildren(e.querySelector('[data-i="0"]')!));
  await alone.view.click('#on-words');
  await alone.view.type('#comment', 'Louder');
  await alone.view.click('#use');
  await until('and the message carries the whole plan', () => /1\. Setup, 0-4\.4 s\n2\. Hook, 8-11 s\. Punch in on "everything"\n {3}Comment\. On “w16”: Louder/.test(alone.seen.messages[0]?.content[0].text ?? ''));

  // A tall clip gets tall cards.
  const tall = join(OUT, 'tall.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=12', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', tall]);
  const tallShown = await call('show_storyboard', { source: tall, title: 'Tall', shots: Array.from({ length: 6 }, (_, i) => ({ label: `Beat ${i + 1}`, from: i * 2, to: i * 2 + 1.5, text: 'What is said here runs on for a line or two.' })) });
  const t = await open({ result: tallShown });
  await until('vertical footage loads', async () => (await t.view.$$eval('.shot img', (l) => l.filter((i) => !i.hidden).length)) === 6);
  await (await t.view.$$('.shot > button'))[2].click();
  await t.page.screenshot({ path: join(OUT, 'tall.png') as any });

  const wide = await Promise.all([view, again.view, n.view, t.view].map((v) => v.$eval('html', (e) => e.scrollWidth <= e.clientWidth)));
  ok(wide.every(Boolean), 'nothing runs past the side of the view');
  const errors = [...seen.errors, ...again.seen.errors, ...alone.seen.errors, ...n.seen.errors, ...t.seen.errors];
  ok(!errors.length, `no errors in the view${errors.length ? `: ${errors.join(' | ')}` : ''}`);
} finally {
  await browser.close();
  await c.close();
}
console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
