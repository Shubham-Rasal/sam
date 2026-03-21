/**
 * Search tools for the SAM video editor. Call the Electron HTTP bridge.
 */
import { tool } from '@opencode-ai/plugin';

const BRIDGE = process.env.SAM_BRIDGE_URL ?? 'http://127.0.0.1:7824';

async function bridgeFetch(path: string, init?: RequestInit): Promise<string> {
  const res = await fetch(`${BRIDGE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${text}`);
  return text;
}

export const search_local_assets = tool({
  description: 'Search the user workspace for video clips by keyword',
  args: {
    query: tool.schema.string().describe('Search keywords'),
  },
  async execute(args) {
    const q = encodeURIComponent(args.query);
    return bridgeFetch(`/api/search-assets?query=${q}`);
  },
});

export const fetch_url = tool({
  description: 'Fetch and extract text from a URL (articles, web pages)',
  args: {
    url: tool.schema.string().url().describe('URL to fetch'),
  },
  async execute(args) {
    return bridgeFetch('/api/fetch-url', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const search_web = tool({
  description: 'Search the web for research (b-roll ideas, facts). Requires TAVILY_API_KEY.',
  args: {
    query: tool.schema.string().describe('Search query'),
  },
  async execute(args) {
    return bridgeFetch('/api/search-web', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const search_pexels = tool({
  description:
    'Search Pexels for stock footage clips. Returns metadata (id, thumbnail, duration). Use download_video to fetch a specific result.',
  args: {
    query: tool.schema.string().describe('Search keywords, e.g. "city skyline timelapse"'),
    per_page: tool.schema.number().optional().describe('Results to return (default 10, max 20)'),
  },
  async execute(args) {
    const q = encodeURIComponent(args.query);
    const n = args.per_page ?? 10;
    return bridgeFetch(`/api/search-pexels?query=${q}&per_page=${n}`);
  },
});
