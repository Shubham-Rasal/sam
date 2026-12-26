/**
 * Reading and writing `<workspace>/.sam/project.json`.
 *
 * The editor saves on its own, so a bad write would destroy work without anyone pressing Save.
 * Writes are therefore queued per workspace and atomic, an earlier good version is kept as a backup, and a file that cannot be read is set aside instead of being overwritten.
 */
import * as fs from 'fs/promises';
import * as path from 'path';

const queues = new Map<string, Promise<unknown>>();
/** When the backup was last refreshed, per workspace. */
const backedUpAt = new Map<string, number>();
const BACKUP_EVERY_MS = 10 * 60 * 1000;
let tmpCounter = 0;

function inQueue<T>(workspace: string, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(workspace) ?? Promise.resolve()).then(job, job);
  queues.set(
    workspace,
    run.catch(() => undefined)
  );
  return run;
}

/** Resolves when every write that was asked for so far has reached the disk. */
export async function finishProjectWrites(): Promise<void> {
  await Promise.all(queues.values());
}

function paths(workspace: string) {
  const dir = path.join(workspace, '.sam');
  return { dir, project: path.join(dir, 'project.json'), backup: path.join(dir, 'project.backup.json') };
}

async function readJson(file: string): Promise<{ state: 'ok'; data: unknown } | { state: 'missing' | 'broken' }> {
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { state: 'missing' };
    throw err;
  }
  try {
    const data: unknown = JSON.parse(raw);
    return data && typeof data === 'object' ? { state: 'ok', data } : { state: 'broken' };
  } catch {
    return { state: 'broken' };
  }
}

async function writeAtomic(workspace: string, state: unknown): Promise<void> {
  const p = paths(workspace);
  await fs.mkdir(p.dir, { recursive: true });
  if (Date.now() - (backedUpAt.get(workspace) ?? 0) > BACKUP_EVERY_MS && (await readJson(p.project)).state === 'ok') {
    await fs.copyFile(p.project, p.backup);
    backedUpAt.set(workspace, Date.now());
  }
  tmpCounter += 1;
  const tmp = `${p.project}.${process.pid}.${Date.now()}.${tmpCounter}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(state, null, 2), 'utf-8');
  await fs.rename(tmp, p.project);
}

export function saveProjectFile(workspace: string, state: unknown): Promise<void> {
  return inQueue(workspace, () => writeAtomic(workspace, state));
}

/** Update only the library list, leaving the timeline and everything else as saved. */
export function saveProjectAssetsFile(workspace: string, videoAssets: unknown): Promise<void> {
  return inQueue(workspace, async () => {
    const current = await readJson(paths(workspace).project);
    if (current.state === 'broken') throw new Error('project.json cannot be read, so it was not changed');
    const existing = current.state === 'ok' ? (current.data as Record<string, unknown>) : {};
    await writeAtomic(workspace, {
      ...existing,
      version: typeof existing.version === 'number' ? existing.version : 1,
      videoAssets,
      savedAt: new Date().toISOString(),
    });
  });
}

/**
 * The saved project, or null when there is none. When the file was damaged, `loadNotice` says what
 * was opened instead.
 */
export function loadProjectFile(workspace: string): Promise<unknown> {
  return inQueue(workspace, async () => {
    const p = paths(workspace);
    const current = await readJson(p.project);
    if (current.state === 'ok') return current.data;
    if (current.state === 'missing') return null;
    const aside = path.join(p.dir, `project.corrupt-${Date.now()}.json`);
    await fs.rename(p.project, aside);
    console.error(`[project] project.json could not be read; kept as ${aside}`);
    const backup = await readJson(p.backup);
    // Put it in place now: closing without an edit must not leave the project without a file.
    if (backup.state === 'ok') await fs.copyFile(p.backup, p.project);
    const kept = `The damaged file is kept as .sam/${path.basename(aside)}.`;
    return backup.state === 'ok'
      ? { ...(backup.data as object), loadNotice: `The project file was damaged, so an earlier backup was opened. ${kept}` }
      : { loadNotice: `The project file was damaged and there is no backup, so the timeline is empty. ${kept}` };
  });
}
