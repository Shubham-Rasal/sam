/**
 * Display path for a file under a workspace root (supports nested folders).
 * Uses forward slashes for display consistency.
 * On case-insensitive volumes (macOS default), still match when casing differs.
 */
export function relativePathFromWorkspace(workspaceRoot: string, fullPath: string): string {
  const norm = (s: string) => s.replace(/\\/g, '/');
  const wf = norm(workspaceRoot).replace(/\/$/, '');
  const fp = norm(fullPath);
  if (fp.startsWith(wf + '/')) {
    return fp.slice(wf.length + 1);
  }
  if (fp === wf) {
    const parts = fullPath.split(/[/\\]/);
    return parts[parts.length - 1] ?? fullPath;
  }
  const wfL = wf.toLowerCase();
  const fpL = fp.toLowerCase();
  if (fpL.startsWith(wfL + '/')) {
    return fp.slice(wf.length + 1);
  }
  if (fpL === wfL) {
    const parts = fullPath.split(/[/\\]/);
    return parts[parts.length - 1] ?? fullPath;
  }
  const parts = fullPath.split(/[/\\]/);
  return parts[parts.length - 1] ?? fullPath;
}

/** True if `fullPath` is inside `<workspaceRoot>/assets/` (already part of the project library on disk). */
export function isPathUnderWorkspaceAssets(workspaceRoot: string, fullPath: string): boolean {
  const rel = relativePathFromWorkspace(workspaceRoot, fullPath);
  const n = rel.replace(/\\/g, '/').toLowerCase();
  return n.startsWith('assets/') || n === 'assets';
}

/**
 * Join workspace root with a project-relative path (slashes in `relativePath` are ok).
 */
export function joinWorkspacePath(workspaceRoot: string, relativePath: string): string {
  const cleanWs = workspaceRoot.replace(/[/\\]+$/, '');
  const segments = relativePath.replace(/^[/\\]+/, '').split(/[/\\]+/).filter(Boolean);
  const isWin = /^[a-zA-Z]:/.test(cleanWs) || cleanWs.startsWith('\\\\');
  const sep = isWin ? '\\' : '/';
  return [cleanWs, ...segments].join(sep);
}
