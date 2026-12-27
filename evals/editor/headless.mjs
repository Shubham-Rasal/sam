/**
 * SAM's editor bridge without Electron, so an agent can edit a timeline in an eval.
 *
 * Everything that matters is the real code of the ref under test: the HTTP bridge, the MCP tool list, the timeline
 * operations, and the `switch` that applies agent edits, which is lifted out of VideoEditor.tsx at build time. Only
 * Electron, the asset database and the transcriber are stubbed. It listens on SAM_EVAL_PORT, never on SAM's 7824.
 *
 *   node headless.mjs <repo root> <spec.json> <port>      writes the spec back to <spec.json> after every edit
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [root, specPath, port] = process.argv.slice(2);
const src = join(resolve(root), 'apps/electron/src');
const require = createRequire(join(import.meta.dirname, '../../node_modules/.bin/x'));
const esbuild = require(join(import.meta.dirname, '../../node_modules/esbuild'));

/** The body of `switch (type) { ... }` in the agent-edit effect of VideoEditor.tsx, and its imports. */
function agentEditModule() {
  const text = readFileSync(join(src, 'editor/VideoEditor.tsx'), 'utf8');
  const effect = text.indexOf('onApplyEdit?.(');
  const start = text.indexOf('switch (type) {', effect);
  if (effect < 0 || start < 0) throw new Error('The agent edit switch is no longer in VideoEditor.tsx: update evals/editor/headless.mjs.');
  let depth = 0, end = start;
  for (let i = text.indexOf('{', start); i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth === 0) { end = i + 1; break; }
  }
  const body = text.slice(start, end);
  const imports = [...text.matchAll(/import (?:type )?\{[^}]*\} from '(\.\/(?:timeline-ops|spec-utils|text-clip-sync|types)|\.\.\/services\/silence-detection)';/g)].map((m) => m[0]).join('\n');
  const handlers = [...new Set(body.match(/\bhandle[A-Z]\w+/g))];
  return `${imports}
export async function applyEdit(type: string, p: any, ctx: any) {
  const { store, commit, requireClip, editOrThrow, currentTimeRef, specRef, probeDuration, generateId, setAspectRatio, setSelectedTrackId, agentUndo, report } = ctx;
  const { ${handlers.join(', ')} } = ctx.handlers;
  let agentEditExtras: any;
  ${body}
  return agentEditExtras;
}`;
}

const stub = {
  electron: `export const handlers = (globalThis as any).__ipc ??= new Map(); export const ipcMain = { handle: (c, f) => handlers.set(c, f) };
export const app = { getPath: () => ${JSON.stringify(join(import.meta.dirname, '../.cache/editor', port))} };`,
  database: `export const hybridSearch = () => []; export const getAssetByPath = () => undefined; export const getTranscriptsForAsset = () => [];`,
  embedding: `export const generateEmbedding = async () => { throw new Error('off'); };`,
  transcribe: `export const transcribeMediaFileRange = async () => { throw new Error('Transcription is not available in this eval.'); };`,
  duration: `import { execFileSync } from 'node:child_process';
export const getMediaDurationSec = async (p) => Number(execFileSync('ffprobe', ['-v','error','-show_entries','format=duration','-of','csv=p=0', p], { encoding: 'utf8' }));`,
};

const out = join(import.meta.dirname, '../.cache/editor', `${port}.mjs`);
mkdirSync(dirname(out), { recursive: true });
await esbuild.build({
  stdin: {
    contents: `export * from './services/editor-bridge'; export { applyEdit } from 'sam:edits'; export { createEditStore } from './editor/edit-store';
export { computeSpecMetrics } from './shared/spec-metrics'; export { normalizeSpec } from './editor/spec-utils'; export { handlers } from 'electron';
export { getTextTracks } from './editor/spec-utils';`,
    resolveDir: src, loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error',
  banner: { js: `import { createRequire as __cr } from 'node:module'; const require = __cr(${JSON.stringify(pathToFileURL(join(src, 'x.js')).href)});` },
  plugins: [{
    name: 'headless',
    setup(b) {
      const to = (filter, name) => b.onResolve({ filter }, () => ({ path: name, namespace: 'stub' }));
      to(/^electron$/, 'electron'); to(/^\.\.\/database$/, 'database'); to(/embedding-service$/, 'embedding');
      to(/transcribe-media-range$/, 'transcribe'); to(/video-understanding-service$/, 'duration');
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stub[a.path], loader: 'ts', resolveDir: src }));
      b.onResolve({ filter: /^sam:edits$/ }, () => ({ path: 'edits', namespace: 'edits' }));
      b.onLoad({ filter: /.*/, namespace: 'edits' }, () => ({ contents: agentEditModule(), loader: 'ts', resolveDir: join(src, 'editor') }));
      b.onLoad({ filter: /bridge-port\.ts$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8').replace('|| 7824', `|| ${Number(port)}`), loader: 'ts' }));
    },
  }],
});

const sam = await import(pathToFileURL(out).href);
const store = sam.createEditStore(sam.normalizeSpec(JSON.parse(readFileSync(specPath, 'utf8'))));
const undo = [];
let n = 0;
const generateId = () => `new-${++n}`;
const commit = (next) => store.commit(next);
const specRef = { get current() { return store.getSpec(); } };
const textTrack = () => sam.getTextTracks(store.getSpec())[0]?.id;
const addText = (t) => commit((s) => ({ ...s, textClips: [...(s.textClips ?? []), { id: generateId(), trackId: textTrack(), ...t }] }));
const media = await import('node:child_process');
const probeDuration = async (p) => (existsSync(p) ? Number(media.execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], { encoding: 'utf8' })) : null);
const ctx = {
  store, commit, specRef, probeDuration, generateId,
  currentTimeRef: { current: 0 }, setAspectRatio() {}, setSelectedTrackId() {}, report: async (_ok, e) => { throw new Error(e); },
  agentUndo: () => { const s = undo.pop(); if (s) commit(s); },
  requireClip: (id) => { if (!store.getSpec().clips.some((c) => c.id === id)) throw new Error(`Clip not found: ${id}`); },
  editOrThrow: (fn, problem) => { const a = store.getSpec(), b = fn(a); if (a === b) throw new Error(problem); commit(b); },
  handlers: {
    handleSeek() {}, handleSetInPointAt() {}, handleSetOutPointAt() {}, handleSetRoughCut() {},
    handleAddClip: async () => 'Adding clips is not part of this eval.',
    handleAddCaption: (text, start, end, o) => addText({ text, start, end, mode: 'block', ...o }),
    handleAddOverlay: (_type, text, start, end, o) => addText({ text, start, end, mode: 'block', ...o }),
    handleAddTextClip: (t) => addText(t),
  },
};
const sync = () => {
  sam.updateBridgeState({ spec: store.getSpec() });
  writeFileSync(specPath, JSON.stringify(store.getSpec(), null, 1));
};
sam.registerAgentEditResultHandler();
sync();
sam.startBridge({
  isDestroyed: () => false,
  webContents: {
    send: async (channel, d) => {
      if (channel !== 'agent:apply_edit') return;
      const done = (payload) => sam.handlers.get('agent:apply_edit_result')({}, { requestId: d.requestId, ...payload });
      try {
        if (d.type !== 'undo') undo.push(store.getSpec());
        const extras = await sam.applyEdit(d.type, d.params, ctx);
        sync();
        done({ ok: true, ...sam.computeSpecMetrics(store.getSpec()), ...extras });
      } catch (e) {
        done({ ok: false, error: e.message });
      }
    },
  },
});
console.log('ready');
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
