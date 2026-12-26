// @vitest-environment node
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadProjectFile, saveProjectAssetsFile, saveProjectFile } from '../project-file';

let ws = '';
const file = (name = 'project.json') => path.join(ws, '.sam', name);
const read = async (name?: string) => JSON.parse(await fs.readFile(file(name), 'utf8'));

beforeEach(async () => {
  ws = await fs.mkdtemp(path.join(os.tmpdir(), 'sam-project-'));
});

describe('project file', () => {
  it('saves in call order and leaves no temporary files', async () => {
    await Promise.all([1, 2, 3, 4, 5].map((n) => saveProjectFile(ws, { n })));
    expect(await loadProjectFile(ws)).toEqual({ n: 5 });
    expect((await fs.readdir(path.join(ws, '.sam'))).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('returns null when nothing was saved', async () => {
    expect(await loadProjectFile(ws)).toBeNull();
  });

  it('updates the library list without touching the timeline', async () => {
    await saveProjectFile(ws, { version: 1, spec: { clips: ['a'] }, videoAssets: [] });
    await saveProjectAssetsFile(ws, ['x.mp4']);
    expect(await read()).toMatchObject({ spec: { clips: ['a'] }, videoAssets: ['x.mp4'] });
  });

  it('sets a damaged file aside, opens the backup and never overwrites the damaged one', async () => {
    await saveProjectFile(ws, { n: 1 });
    await saveProjectFile(ws, { n: 2 });
    await fs.writeFile(file(), '{"n": 2, "spec": {');
    await expect(saveProjectAssetsFile(ws, [])).rejects.toThrow();
    const opened = (await loadProjectFile(ws)) as { n: number; loadNotice: string };
    expect(opened.n).toBe(1);
    expect(opened.loadNotice).toMatch(/backup/);
    expect(await loadProjectFile(ws)).toEqual({ n: 1 });
    const aside = (await fs.readdir(path.join(ws, '.sam'))).find((f) => f.startsWith('project.corrupt-'))!;
    expect(await fs.readFile(file(aside), 'utf8')).toBe('{"n": 2, "spec": {');
  });
});
