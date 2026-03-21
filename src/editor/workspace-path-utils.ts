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
