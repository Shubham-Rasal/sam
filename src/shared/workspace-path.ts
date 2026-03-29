import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Match renderer / DB paths with Electron `file://` URLs and resolve to an absolute filesystem path.
 * `path.resolve("file:///Users/foo")` is wrong (creates a bogus `.../file:/Users/...` path); use this instead.
 */
export function normalizeWorkspaceFolderPath(input: string): string {
  const t = input.trim();
  if (!t) return t;
  if (/^file:/i.test(t)) {
    try {
      return fileURLToPath(t);
    } catch {
      return path.resolve(t.replace(/^file:\/\//i, '/'));
    }
  }
  return path.resolve(t);
}
