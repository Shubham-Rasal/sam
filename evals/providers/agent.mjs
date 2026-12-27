/**
 * promptfoo provider: gives one brief to one coding agent with one tool kit, in a clean folder, and returns the video it made.
 * agent: claude | codex     kit: none | sam | hyperframes | remotion
 * A finished run is kept in runs/<set>/<agent>-<kit>/<task>/ and reused, so an interrupted eval picks up where it stopped.
 */
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statfsSync, symlinkSync, writeFileSync, copyFileSync, statSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const EV = join(dirname(fileURLToPath(import.meta.url)), '..'), HOME = homedir(), V = join(EV, '.vendor');
const RUNS = join(EV, 'runs', process.env.EVAL_SET ?? 'main'), WORK = process.env.EVAL_WORK ?? tmpdir();
const NODE = process.env.EVAL_NODE_BIN ?? join(HOME, '.nvm/versions/node/v24.13.1/bin'), MODEL = process.env.EVAL_WHISPER ?? join(V, 'models/ggml-large-v3-turbo-q5_0.bin')   // a real file: ~/.sam/models links into a folder the sandbox hides;
const CHROME = join(EV, 'bin/chrome-nosandbox'), LIMIT_MIN = Number(process.env.EVAL_MINUTES ?? 12);
const MIN_FREE_GB = Number(process.env.EVAL_MIN_FREE_GB ?? 1.2), MAX_5H = Number(process.env.EVAL_MAX_5H ?? 0.85), MAX_WEEK = Number(process.env.EVAL_MAX_WEEK ?? 0.8);
export const MODELS = { claude: process.env.EVAL_CLAUDE_MODEL ?? 'claude-sonnet-5-6', codex: process.env.EVAL_CODEX_MODEL ?? 'gpt-6.3-astra' };
const MAX_LOAD = Number(process.env.EVAL_MAX_LOAD ?? 40);
const EFFORT = process.env.EVAL_EFFORT ?? 'medium';
const HF_SKILLS = ['hyperframes', 'hyperframes-animation', 'hyperframes-audio', 'hyperframes-cli', 'hyperframes-core', 'hyperframes-creative', 'hyperframes-keyframes', 'hyperframes-registry', 'hyperframes-studio', 'general-video', 'motion-graphics', 'media-use'];
const KIT = {
  none: '',
  sam: 'Use Sam for this edit: the tools of the "sam" MCP server and the skills it serves.',
  hyperframes: 'Use HyperFrames for this edit: its skills are installed in this folder and the hyperframes command is on the PATH.',
  remotion: 'Use Remotion for this edit: its skill is installed in this folder, and ./remotion is a ready project with its packages installed.',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => process.stderr.write(`[${new Date().toTimeString().slice(0, 8)}] ${a.join(' ')}\n`);
const limitsFile = join(EV, 'runs/limits.json');
const limits = () => { try { return JSON.parse(readFileSync(limitsFile, 'utf8')); } catch { return {}; } };

/** Wait for disk space, and for room in the Claude plan: never run on paid extra usage. */
async function gate(agent, name) {
  for (let i = 0; ; i++) {
    const s = statfsSync(WORK), gb = (s.bavail * s.bsize) / 1e9; let why = gb < MIN_FREE_GB ? `only ${gb.toFixed(1)} GB free` : loadavg()[0] > MAX_LOAD ? `computer busy, load ${Math.round(loadavg()[0])}` : '';
    if (agent === 'claude' && !why) {
      const l = limits(), now = Date.now() / 1000;
      if (l.five?.u >= MAX_5H && l.five.reset > now) why = `Claude 5-hour limit at ${Math.round(l.five.u * 100)}%`;
      else if (l.week?.u >= MAX_WEEK && l.week.reset > now) throw new Error(`stopped: Claude weekly limit at ${Math.round(l.week.u * 100)}%`);
    }
    if (!why) return;
    if (i % 10 === 0) log(`waiting ${name}: ${why}`);
    await sleep(30_000);
  }
}
const PROFILE = `(version 1)
(allow default)
(deny file-write* (subpath "${HOME}"))
(allow file-write* (subpath (param "RUN")) (subpath "${HOME}/.claude") (regex #"^${HOME.replace(/\./g, '\\.')}/\\.claude\\.json") (subpath "${HOME}/.codex") (subpath "${HOME}/.cache/hyperframes") (subpath "${HOME}/.hyperframes") (subpath "${HOME}/Library/Caches") (subpath "${HOME}/Library/Keychains"))
(deny file-write* (subpath "${HOME}/.claude/skills") (subpath "${HOME}/.claude/plugins") (subpath "${HOME}/.codex/skills") (literal "${HOME}/.claude/settings.json") (literal "${HOME}/.claude/CLAUDE.md") (literal "${HOME}/.codex/config.toml") (literal "${HOME}/.codex/AGENTS.md"))
(deny file-read* (subpath "${HOME}/dev") (subpath "${HOME}/Developer") (subpath "${HOME}/.agents") (subpath "${HOME}/.claude/skills") (subpath "${HOME}/.claude/projects") (subpath "${HOME}/.codex/skills") (subpath "${HOME}/.codex/AGENTS.md") (subpath "${HOME}/.gorg") (subpath "${HOME}/.ssh") (subpath "${HOME}/.aws") (subpath "${HOME}/Documents") (subpath "${HOME}/Desktop") (subpath "${HOME}/Downloads"))
(allow file-read* (subpath (param "RUN")) (subpath "${EV}/bin") (subpath "${V}"))
(allow file-read-metadata)
`;
function setUp(run, kit, task) {
  const w = join(run, 'work'), bin = join(run, 'bin'), home = join(run, 'home'), tmp = join(run, 'tmp'); for (const d of [w, bin, home, tmp]) mkdirSync(d, { recursive: true });
  cpSync(join(EV, 'fixtures/media', task), w, { recursive: true });
  const link = (n, to) => existsSync(to) && symlinkSync(to, join(bin, n));
  for (const n of ['node', 'npm', 'npx', 'claude', 'codex', 'ffmpeg', 'ffprobe', 'whisper-cli', 'python3', 'jq', 'rg']) link(n, [NODE, join(HOME, '.local/bin'), '/usr/local/bin', '/opt/homebrew/bin'].map((d) => join(d, n)).find(existsSync) ?? '');
  if (kit === 'sam' || kit === 'hyperframes') link('hyperframes', join(NODE, 'hyperframes'));
  const skills = (names) => { for (const root of ['.claude/skills', '.agents/skills']) for (const n of names) cpSync(realpathSync(join(HOME, '.agents/skills', n)), join(w, root, n), { recursive: true }); };
  if (kit === 'hyperframes') skills(HF_SKILLS);
  if (kit === 'remotion') {
    skills(['remotion-best-practices']); const r = join(w, 'remotion'); cpSync(join(EV, 'providers/remotion-base'), r, { recursive: true }); mkdirSync(join(r, 'public'), { recursive: true });
    symlinkSync(join(V, 'remotion/node_modules'), join(r, 'node_modules'));
  }
  const env = { PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, HOME, USER: process.env.USER, LANG: 'en_US.UTF-8', TERM: 'dumb', SHELL: '/bin/zsh', TMPDIR: tmp + '/', WHISPER_MODEL: MODEL, npm_config_offline: 'true', PIP_NO_INDEX: '1',
    HYPERFRAMES_BROWSER_PATH: CHROME, HYPERFRAMES_NO_TELEMETRY: '1', HYPERFRAMES_NO_UPDATE_CHECK: '1', HYPERFRAMES_SKIP_SKILLS: '1', REMOTION_BROWSER: CHROME, EVAL_CHROME: CHROME, DISABLE_AUTOUPDATER: '1', MCP_TOOL_TIMEOUT: '600000', BASH_DEFAULT_TIMEOUT_MS: '300000' };
  if (kit === 'none') for (const k of Object.keys(env)) if (/HYPERFRAMES|REMOTION/.test(k)) delete env[k];
  const samEnv = { PATH: env.PATH, HOME, TMPDIR: env.TMPDIR, SAM_HOME: join(run, 'samhome'), SAM_WHISPER_MODEL: MODEL, SAM_CHROME: CHROME, SAM_CLIPS: w, HYPERFRAMES_BROWSER_PATH: CHROME, HYPERFRAMES_NO_TELEMETRY: '1', HYPERFRAMES_NO_UPDATE_CHECK: '1', HYPERFRAMES_SKIP_SKILLS: '1' };
  return { w, home, env, samEnv };
}
function command(agent, kit, prompt, s) {
  const server = join(V, 'sam/node_modules/sam-mcp/dist/index.js'), node = join(NODE, 'node');
  if (agent === 'claude') {
    const mcp = kit === 'sam' ? { sam: { command: node, args: [server], env: s.samEnv } } : {};
    return ['claude', ['-p', prompt, '--model', MODELS.claude, '--effort', EFFORT, '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: mcp }), '--permission-mode', 'bypassPermissions', '--no-session-persistence', '--output-format', 'stream-json', '--verbose',
      '--disallowedTools', 'Artifact,ArtifactComments,ArtifactData,WebSearch,CronCreate,RemoteTrigger,PushNotification,ShareOnboardingGuide,PublishPlugin,DesignSync,Workflow,Task,Agent'], s.env];
  }
  const c = (k, v) => ['-c', `${k}=${typeof v === 'string' ? JSON.stringify(v) : v}`];
  const sam = kit === 'sam' ? [...c('mcp_servers.sam.command', node), ...c('mcp_servers.sam.args', `[${JSON.stringify(server)}]`.replace(/^/, '')).map((x, i) => (i ? `mcp_servers.sam.args=[${JSON.stringify(server)}]` : x)), ...c('mcp_servers.sam.tool_timeout_sec', 600), ...c('mcp_servers.sam.startup_timeout_sec', 60), ...Object.entries(s.samEnv).flatMap(([k, v]) => c(`mcp_servers.sam.env.${k}`, v))] : [];
  return ['codex', ['exec', '--json', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check', '--dangerously-bypass-approvals-and-sandbox', '--disable', 'plugins', '-m', MODELS.codex, ...c('model_reasoning_effort', EFFORT), ...sam, prompt], { ...s.env, HOME: s.home, CODEX_HOME: join(HOME, '.codex') }];
}
function read(agent, kit, lines) {
  const mark = { sam: /mcp__sam__|"server":"sam"|"skill":"sam:/, hyperframes: /hyperframes/, remotion: /remotion/ }[kit];
  const o = { tools: {}, kitCalls: 0, turns: 0, cost: null, input: 0, cached: 0, output: 0, final: '', error: null };
  const used = (n) => (o.tools[n] = (o.tools[n] ?? 0) + 1);
  for (const l of lines) {
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (j.type === 'rate_limit_event') { const u = j.rate_limit_info?.unifiedWindows; if (u) { mkdirSync(dirname(limitsFile), { recursive: true }); writeFileSync(limitsFile, JSON.stringify({ five: { u: u.five_hour?.utilization, reset: u.five_hour?.resetsAt }, week: { u: u.seven_day?.utilization, reset: u.seven_day?.resetsAt }, overage: j.rate_limit_info.isUsingOverage })); } }
    if (mark && (j.type === 'assistant' && j.message?.content?.some((c) => c.type === 'tool_use' && mark.test(JSON.stringify(c))) || j.type === 'item.completed' && /command_execution|mcp_tool_call|file_change/.test(j.item?.type) && mark.test(`${j.item.command ?? ''} ${j.item.server ? `"server":"${j.item.server}"` : ''} ${JSON.stringify(j.item.changes ?? '')}`))) o.kitCalls++;
    if (agent === 'claude') {
      if (j.type === 'assistant') for (const c of j.message?.content ?? []) if (c.type === 'tool_use') used(c.name === 'Skill' ? `Skill:${c.input?.skill}` : c.name);
      if (j.type === 'result') { o.cost = j.total_cost_usd; o.turns = j.num_turns; const u = j.usage ?? {}; o.input = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0); o.cached = u.cache_read_input_tokens ?? 0; o.output = u.output_tokens ?? 0; o.final = j.result ?? ''; if (j.is_error) o.error = String(j.result ?? j.subtype).slice(0, 400); }
    } else {
      const it = j.item; if (j.type === 'item.completed' && it) { if (it.type === 'command_execution') used('shell'); else if (it.type === 'mcp_tool_call') used(`mcp__${it.server}__${it.tool}`); else if (it.type === 'agent_message') o.final = it.text; else if (it.type === 'file_change') used('edit'); }
      if (j.type === 'turn.completed') { o.turns++; o.input += j.usage?.input_tokens ?? 0; o.cached += j.usage?.cached_input_tokens ?? 0; o.output += j.usage?.output_tokens ?? 0; }
      if (j.type === 'error' || j.type === 'turn.failed') o.error = JSON.stringify(j.error ?? j.message ?? j).slice(0, 400);
    }
  }
  return o;
}
const INFRA = /usage limit|out of credits|refill|rate.?limit|overloaded|\b5\d\d\b.*(error|unavailable)|ENOSPC|No space left|not logged in|authentication|stream disconnected|connection (error|reset)/i;

export default class Agent {
  constructor(o) { this.config = o.config ?? {}; this.label = o.label ?? `${this.config.agent}-${this.config.kit}`; }
  id() { return this.label; }
  async callApi(prompt, ctx) {
    const { agent, kit } = this.config, task = ctx.vars.task, name = `${agent}-${kit}/${task}`, keep = join(RUNS, `${agent}-${kit}`, task), done = join(keep, 'run.json');
    if (existsSync(done)) return this.answer(JSON.parse(readFileSync(done, 'utf8')));
    await gate(agent, name);
    const run = realpathSync(mkdtempSync(join(WORK, 'edit-'))), full = KIT[kit] ? `${prompt.trim()}\n\n${KIT[kit]}` : prompt.trim();
    try {
      const s = setUp(run, kit, task), [cmd, args, env] = command(agent, kit, full, s), prof = join(run, 'run.sb'); writeFileSync(prof, PROFILE); log('start', name); const t0 = Date.now(); let least = 99, load = [];  const watch = setInterval(() => { const f = statfsSync(WORK); least = Math.min(least, (f.bavail * f.bsize) / 1e9); load.push(loadavg()[0]); }, 3000);
      const out = await new Promise((res) => {
        const p = spawn('sandbox-exec', ['-D', `RUN=${run}`, '-f', prof, join(run, 'bin', cmd), ...args], { cwd: s.w, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); let o = '', e = '', late = false;
        const kill = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch {} }; const t = setTimeout(() => { late = true; kill(); }, LIMIT_MIN * 60_000);
        p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (e = (e + d).slice(-4000))); p.on('close', (code) => { clearTimeout(t); kill(); res({ o, e, code, late }); });
      });
      clearInterval(watch); try { execFileSync('pkill', ['-9', '-f', run]); } catch {}   // preview servers the agent left running
      const secs = Math.round((Date.now() - t0) / 1000), r = read(agent, kit, out.o.split('\n')), video = join(s.w, 'out.mp4'), made = existsSync(video) && statSync(video).size > 1000;
      const low = least < 0.25;   // the disk filled up during the run: whatever came out says nothing about the agent
      const busy = load.reduce((a, b) => a + b, 0) / Math.max(1, load.length), infra = low || (out.code === null && !out.late) || (out.late && busy > 1.5 * MAX_LOAD) || (r.error && /out of credits|usage limit|rate.?limit/i.test(r.error)) || !made && !out.late && (r.error && INFRA.test(r.error) || out.code !== 0 && INFRA.test(out.e) && !r.final || (!r.final && !r.turns));
      mkdirSync(keep, { recursive: true }); writeFileSync(join(keep, 'events.jsonl.gz'), gzipSync(out.o + '\n' + JSON.stringify({ stderr: out.e }))); if (made) copyFileSync(video, join(keep, 'out.mp4'));
      if (infra) { log('INFRA', name, low ? `disk fell to ${least.toFixed(2)} GB` : out.code === null && !out.late ? 'killed from outside' : out.late ? `timed out at load ${Math.round(busy)}` : '', r.error ?? out.e.slice(-300)); return { error: `infrastructure, not the agent: ${r.error ?? out.e.slice(-300)}` }; }
      const rec = { agent, kit, task, model: MODELS[agent], effort: EFFORT, secs, load: Math.round(busy), late: out.late, code: out.code, made, video: made ? join(keep, 'out.mp4') : null, ...r, final: r.final.slice(0, 3000), at: new Date().toISOString() };
      writeFileSync(done, JSON.stringify(rec, null, 1)); log('done', name, `${secs}s`, made ? 'video' : 'NO VIDEO', out.late ? 'TIMED OUT' : '', r.cost ? `$${r.cost.toFixed(2)}` : `${r.output} tok`); return this.answer(rec);
    } finally { rmSync(run, { recursive: true, force: true, maxRetries: 3 }); }
  }
  answer(r) { return { output: JSON.stringify({ video: r.video, secs: r.secs, late: r.late, tools: r.tools, final: r.final?.slice(0, 600) }), cost: r.cost ?? undefined, latencyMs: r.secs * 1000, tokenUsage: { total: r.input + r.output, prompt: r.input, completion: r.output, cached: r.cached }, metadata: { video: r.video, tools: r.tools } }; }
}
