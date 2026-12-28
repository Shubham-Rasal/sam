/** Feedback: what is taken out of a note, and that nothing leaves without being shown first. Needs a build. */
import { createServer } from 'node:http';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { scrub } from '../src/feedback.js';

let failures = 0;
const ok = (cond: unknown, msg: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
};
const cleans = (from: string, to: string) => ok(scrub(from, 'analopez') === to, `${from}  ->  ${scrub(from, 'analopez')}`);

cleans('cut_video failed on /Users/analopez/My Videos/Acme launch/take 1.mp4 with exit 1', 'cut_video failed on [path] with exit 1');
cleans('ffmpeg: C:\\Users\\Ana Lopez\\Videos\\a b.mov: no such file', 'ffmpeg: [path]: no such file');
cleans('could not read "/Volumes/Work Disk/clients/acme"', 'could not read [path]');
cleans('ENOENT ~/Movies/sam/base.edit.json', 'ENOENT [path]');
cleans('cannot open /Users/bo/My.acme launch film.mp4', 'cannot open [path]');
cleans('cannot open /Users/bo/Acme Launch/main cut.aep', 'cannot open [path]');
cleans('"Acme launch film.mov" has no sound', '[file] has no sound');
cleans('wrote /srv/data/out and stopped', 'wrote [path] and stopped');
cleans('acme-launch.mp4 came out silent', '[file] came out silent');
cleans('write to ana@acme.co.uk or https://acme.com/x?token=1', 'write to [email] or [link]');
cleans('key sk-proj-abcdef123456 refused, from 192.168.1.20', 'key [key] refused, from [address]');
cleans('Analopez called +44 20 7946 0958', '[name] called [number]');
// What makes a note useful stays.
for (const s of [
  'cut_video with snap=true cut "and/or" at 12.480 13.250 14.100, expected 0.35 s pauses',
  'export_for reels gave 1080x1920 at 9:16, -14.2 LUFS, 30/1 fps; ffmpeg 8.0.1, HyperFrames 0.4.12',
  'Sam could not line up the lav recording: offset -0.42 s, confidence 0.31',
]) cleans(s, s);

const got: string[] = [];
let status = 201;
const web = createServer((q, r) => {
  let b = '';
  q.on('data', (d) => (b += d)).on('end', () => {
    got.push(b);
    r.writeHead(status).end('{}');
  });
});
await new Promise<void>((s) => web.listen(0, '127.0.0.1', s));
const url = `http://127.0.0.1:${(web.address() as { port: number }).port}`;
async function sam(extra: Record<string, string> = {}) {
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/server.js'], env: { ...(process.env as Record<string, string>), SAM_FEEDBACK_URL: url, ...extra } }));
  return c;
}

const c = await sam();
const unlabelled = (await c.listTools()).tools.filter((t) => !t.annotations?.readOnlyHint && t.annotations?.destructiveHint === undefined).map((t) => t.name);
ok(!unlabelled.length, `every tool says whether it can replace a file${unlabelled.length ? `: ${unlabelled}` : ''}`);
const send = (args: object): Promise<any> => c.callTool({ name: 'send_feedback', arguments: { kind: 'bug', about: 'cut_video', message: 'It failed on /Users/bo/a.mp4 with exit 1', ...args } });
const first = await send({});
ok(!got.length && first.structuredContent.sent === false && first.content[0].text.includes('It failed on [path] with exit 1'), 'the first call shows the cleaned note and sends nothing');
await send({ approved: true, message: 'Other words that nobody has seen' });
ok(!got.length, 'words the person has not seen are not sent, even when marked approved');
status = 503;
const down = await send({ approved: true });
ok(down.isError && /not sent/.test(down.content[0].text), 'a server that is down is reported, not hidden');
status = 201;
got.length = 0;
const sent = await send({ approved: true });
ok(sent.structuredContent?.sent === true && got.length === 1, 'an approved note is sent once');
ok(got[0] === JSON.stringify(first.structuredContent.note), 'what is sent is exactly what was shown');
ok(Object.keys(JSON.parse(got[0]!)).join() === 'kind,about,message,version,system', 'nothing else goes with it');
ok((await send({ about: 'Acme launch film' }).catch(() => ({ isError: true }))).isError, '`about` takes only a tool or skill name');
await c.close();

const off = await sam({ SAM_NO_FEEDBACK: '1' });
ok(!(await off.listTools()).tools.some((t) => t.name === 'send_feedback'), 'SAM_NO_FEEDBACK removes the tool');
await off.close();
web.close();
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
