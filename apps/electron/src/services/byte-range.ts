export type ByteRange = { start: number; end: number };

/**
 * Reads one `Range: bytes=…` header. Null means "send the whole file" (no range, or one we cannot
 * read); 'unsatisfiable' means the range starts past the end of the file (HTTP 416).
 */
export function parseByteRange(header: string | null, size: number): ByteRange | 'unsatisfiable' | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const last = size - 1;
  // "bytes=-500" is the last 500 bytes, not the first.
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), last) : last;
  if (start > last) return 'unsatisfiable';
  return start <= end ? { start, end } : null;
}
