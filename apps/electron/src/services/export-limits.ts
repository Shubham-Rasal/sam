/**
 * The export reads its frames from a private copy of each source file, made before the first frame is
 * drawn. For long recordings that copy takes minutes and a lot of room on the disk.
 */
import fs from 'node:fs/promises';
import os from 'node:os';

const BASE_WAIT_MS = 60_000;
/** Slower than an old external drive with several files being copied at once. */
const SLOWEST_BYTES_PER_MS = 10_000;
const GB = 1e9;

/** How much there is to copy. Files that are gone count as nothing: the export itself reports them. */
export async function totalFileSize(paths: Iterable<string>): Promise<number> {
  const sizes = await Promise.all([...paths].map((p) => fs.stat(p).then((s) => s.size, () => 0)));
  return sizes.reduce((sum, size) => sum + size, 0);
}

/** How long one frame may take. The first one waits for the copy, so it depends on the footage. */
export function frameTimeoutMs(copyBytes: number): number {
  return BASE_WAIT_MS + Math.ceil(copyBytes / SLOWEST_BYTES_PER_MS);
}

/**
 * Why an export probably failed when the disk had no room for the copy, or null. Not checked before the
 * export: macOS can free more than it reports, so a disk that looks too full may still do.
 */
export function noSpaceMessage(copyBytes: number, freeBytes: number): string | null {
  if (copyBytes <= freeBytes) return null;
  const gb = (n: number) => (n / GB).toFixed(1);
  return `The export stopped, probably because the disk is full. SAM needs ${gb(copyBytes)} GB for a temporary copy of the footage, and ${gb(freeBytes)} GB was free. Make some room and try again.`;
}

/** Free space where the renderer keeps its copies. Unknown counts as plenty. */
export async function freeTempSpace(): Promise<number> {
  try {
    const { bavail, bsize } = await fs.statfs(os.tmpdir());
    return bavail * bsize;
  } catch {
    return Infinity;
  }
}
