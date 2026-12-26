/**
 * Project lifecycle: create folder layout, add assets, bulk index.
 */

import path from 'node:path';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import { app } from 'electron';
import {
  upsertWorkspace,
  addAssetToProject,
  getPendingAssetsForWorkspace,
  getProjectAssetByWorkspaceAndPath,
  deleteProjectAssetById,
  type AssetMediaType,
  type Workspace,
} from '../database';
import { removeFromQueue } from './analysis-queue';
import { enqueue, type QueueEntry } from './analysis-queue';
import { normalizeWorkspaceFolderPath } from '../shared/workspace-path';

function sanitizeProjectDirName(name: string): string {
  return name
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 120) || 'Untitled';
}

export function classifyMediaType(filePath: string): AssetMediaType | null {
  const ext = path.extname(filePath).toLowerCase();
  const video = ['.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv'];
  const image = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif', '.svg'];
  const audio = ['.mp3', '.wav', '.m4a', '.m4b', '.aac', '.flac', '.opus', '.ogg'];
  const doc = ['.txt', '.md', '.srt', '.vtt', '.json', '.csv', '.pdf'];
  if (video.includes(ext)) return 'video';
  if (image.includes(ext)) return 'image';
  if (audio.includes(ext)) return 'audio';
  if (doc.includes(ext)) return 'document';
  return null;
}

export interface CreateProjectResult {
  folderPath: string;
  workspace: Workspace;
}

/**
 * Creates `<parentDir>/<sanitizedName>/`, `assets/` subfolder, `.sam/` with placeholder project state, registers workspace.
 * When `parentDir` is omitted, uses the user Documents folder (Electron `app.getPath('documents')`).
 * With `unique`, a name that is taken gets a number instead of an error.
 */
export async function createProject(name: string, parentDir?: string | null, unique = false): Promise<CreateProjectResult> {
  const trimmedParent = parentDir?.trim();
  const parent = trimmedParent || app.getPath('documents');

  const wantedName = sanitizeProjectDirName(name);
  let safeName = wantedName;
  for (let n = 2; unique && fsSync.existsSync(path.join(parent, safeName)); n++) safeName = `${wantedName} ${n}`;
  const folderPath = path.join(parent, safeName);
  if (fsSync.existsSync(folderPath)) {
    throw new Error(`A folder already exists at: ${folderPath}`);
  }

  await fs.mkdir(folderPath, { recursive: true });
  const assetsDir = path.join(folderPath, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });
  const samDir = path.join(folderPath, '.sam');
  await fs.mkdir(samDir, { recursive: true });

  const placeholderProject: { version: number; spec: null; createdWithSam: boolean } = {
    version: 1,
    spec: null,
    createdWithSam: true,
  };
  await fs.writeFile(path.join(samDir, 'project.json'), JSON.stringify(placeholderProject, null, 2), 'utf-8');

  const workspace = upsertWorkspace(folderPath, safeName);
  return { folderPath, workspace };
}

export interface ImportedAsset {
  path: string;
  name: string;
  size: number;
  type: AssetMediaType;
}

/**
 * Copy files into `workspaceFolder/assets/` and register in DB.
 */
export async function addAssetsToProject(
  workspaceId: number,
  workspaceFolder: string,
  sourcePaths: string[]
): Promise<{ imported: ImportedAsset[]; errors: string[] }> {
  const wsFolder = normalizeWorkspaceFolderPath(workspaceFolder);
  const assetsDir = path.join(wsFolder, 'assets');
  await fs.mkdir(assetsDir, { recursive: true });

  const imported: ImportedAsset[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();

  for (const srcRaw of sourcePaths) {
    if (!srcRaw || typeof srcRaw !== 'string') continue;
    const src = path.resolve(srcRaw);
    if (seen.has(src)) continue;
    seen.add(src);
    if (!fsSync.existsSync(src)) {
      errors.push(`Missing: ${src}`);
      continue;
    }
    const st = await fs.stat(src);
    if (!st.isFile()) continue;

    const mediaType = classifyMediaType(src);
    if (!mediaType) {
      errors.push(`Unsupported type: ${path.basename(src)}`);
      continue;
    }

    const fromWorkspace = path.relative(wsFolder, src);
    if (!fromWorkspace.startsWith('..') && !path.isAbsolute(fromWorkspace)) {
      // Already in the project: use it where it is instead of making a second copy.
      addAssetToProject(workspaceId, src, mediaType, st.size);
      imported.push({ path: src, name: path.basename(src), size: st.size, type: mediaType });
      continue;
    }

    const base = path.basename(src);
    const ext = path.extname(base);
    const stem = path.basename(base, ext);
    let destName = base;
    let destPath = path.join(assetsDir, destName);
    let n = 2;
    while (fsSync.existsSync(destPath)) {
      destName = `${stem}_${n}${ext}`;
      destPath = path.join(assetsDir, destName);
      n++;
    }

    await fs.copyFile(src, destPath);
    const finalStats = await fs.stat(destPath);

    addAssetToProject(workspaceId, destPath, mediaType, finalStats.size);
    imported.push({
      path: destPath,
      name: destName,
      size: finalStats.size,
      type: mediaType,
    });
  }

  return { imported, errors };
}

function isPathUnderProjectAssets(workspaceFolder: string, filePath: string): boolean {
  const ws = path.resolve(normalizeWorkspaceFolderPath(workspaceFolder));
  const assetsDir = path.join(ws, 'assets');
  const resolved = path.resolve(filePath);
  const rel = path.relative(assetsDir, resolved);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Remove a file from the project library: unlink under `assets/`, dequeue analysis, delete DB row.
 */
export async function removeAssetFromProject(
  workspaceId: number,
  workspaceFolder: string,
  assetPath: string
): Promise<{ success: true } | { success: false; error: string }> {
  if (!workspaceId || !workspaceFolder || !assetPath || typeof assetPath !== 'string') {
    return { success: false, error: 'Invalid arguments' };
  }
  const asset = getProjectAssetByWorkspaceAndPath(workspaceId, assetPath);
  if (!asset) {
    return { success: false, error: 'Asset not found in this project' };
  }
  if (!isPathUnderProjectAssets(workspaceFolder, asset.path)) {
    return { success: false, error: 'File must be inside the project assets folder' };
  }
  removeFromQueue(asset.path);
  try {
    await fs.unlink(asset.path);
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code !== 'ENOENT') {
      return { success: false, error: err.message ?? 'Could not delete file' };
    }
  }
  if (!deleteProjectAssetById(asset.id, workspaceId)) {
    return { success: false, error: 'Could not update project database' };
  }
  return { success: true };
}

function queueEntryForAsset(assetPath: string, type: AssetMediaType, workspaceId: number, contextPrompt: string | null): QueueEntry {
  const kind =
    type === 'video' ? 'video' : type === 'image' ? 'image' : type === 'audio' ? 'audio' : 'document';
  return {
    assetPath,
    workspaceId,
    contextPrompt,
    kind,
  };
}

/**
 * Enqueue all pending assets for indexing (video / image / audio / document).
 */
export function indexProject(
  workspaceId: number,
  workspaceFolder: string,
  contextPrompt: string | null,
  sendProgress?: import('./analysis-queue').QueueProgressCallback
): { enqueued: number } {
  const pending = getPendingAssetsForWorkspace(workspaceId);
  let count = 0;
  for (const asset of pending) {
    enqueue(
      queueEntryForAsset(asset.path, asset.type, workspaceId, contextPrompt),
      sendProgress
    );
    count++;
  }
  return { enqueued: count };
}
