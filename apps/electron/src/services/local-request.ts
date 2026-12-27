import type { IncomingHttpHeaders } from 'node:http';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function isLoopback(url: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * Whether a request to a local server comes from a program on this computer rather than from a web
 * page. A page sends its own `Origin`; one that points its domain at 127.0.0.1 sends that `Host`.
 */
export function isLocalRequest(headers: Pick<IncomingHttpHeaders, 'host' | 'origin'>): boolean {
  if (!headers.host || !isLoopback(`http://${headers.host}`)) return false;
  return headers.origin === undefined || isLoopback(headers.origin);
}
