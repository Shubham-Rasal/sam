/**
 * Story plan tools for the SAM video editor. Call the Electron HTTP bridge.
 * Used in Explore mode to build a script-to-video plan without touching the timeline.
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

export const story_set_script = tool({
  description:
    'Store the raw script text, title, and description for the story plan. Call this when the user provides or pastes a script.',
  args: {
    title: tool.schema.string().optional().describe('Story title'),
    description: tool.schema.string().optional().describe('Story description'),
    script: tool.schema.string().optional().describe('Raw script text (plain or timestamped)'),
  },
  async execute(args) {
    return bridgeFetch('/api/plan/set-script', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

const segmentSchema = tool.schema.object({
  id: tool.schema.string().describe('Segment id, e.g. seg_01'),
  startTime: tool.schema.string().describe('Start time, e.g. 0:05'),
  endTime: tool.schema.string().describe('End time, e.g. 0:30'),
  topic: tool.schema.string().describe('One sentence summary of what is being said'),
  visualType: tool.schema
    .enum(['stock_footage', 'infographic', 'motion_graphic', 'existing_clip'])
    .describe('Visual type for this segment'),
  searchQuery: tool.schema.string().describe('2-5 word visual search query'),
  overlay: tool.schema
    .object({
      text: tool.schema.string().optional().nullable(),
      position: tool.schema.enum(['top', 'bottom', 'center']).optional().nullable(),
      style: tool.schema.enum(['stat_card', 'lower_third', 'full_screen']).optional().nullable(),
    })
    .optional()
    .nullable(),
  notes: tool.schema.string().optional().describe('Production notes'),
  scriptText: tool.schema.string().optional().describe('Exact script text for this segment'),
});

export const story_set_segments = tool({
  description:
    'Replace the entire segments array. Call this after analyzing the script — break it into logical segments by topic shifts. Each segment needs a clear visual concept and search query.',
  args: {
    segments: tool.schema.array(segmentSchema).describe('Array of segment objects'),
  },
  async execute(args) {
    return bridgeFetch('/api/plan/set-segments', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const story_update_segment = tool({
  description:
    'Update a single segment by id. Use after sourcing a clip: attach clip info (source, localPath, filename, etc.) from workspace search or Pexels download.',
  args: {
    segmentId: tool.schema.string().describe('ID of the segment to update'),
    updates: tool.schema
      .object({})
      .passthrough()
      .describe(
        'Partial updates: topic, searchQuery, clip (source, filename, localPath, durationSeconds, pexelsId, etc.), overlay, notes, scriptText'
      ),
  },
  async execute(args) {
    return bridgeFetch('/api/plan/update-segment', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const story_remove_segment = tool({
  description: 'Remove a segment from the plan by id.',
  args: {
    segmentId: tool.schema.string().describe('ID of the segment to remove'),
  },
  async execute(args) {
    return bridgeFetch('/api/plan/remove-segment', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const story_set_summary = tool({
  description:
    'Set the sourcing summary after completing the sourcing pass. Reports how many segments came from workspace vs Pexels vs YouTube vs manual.',
  args: {
    source: tool.schema
      .object({
        totalSegments: tool.schema.number(),
        fromWorkspace: tool.schema.number(),
        downloadedFromPexels: tool.schema.number(),
        downloadedFromYouTube: tool.schema.number(),
        needsManualSourcing: tool.schema.number(),
      })
      .describe('Sourcing counts'),
  },
  async execute(args) {
    return bridgeFetch('/api/plan/set-summary', {
      method: 'POST',
      body: JSON.stringify({ sourcingSummary: args.source }),
    });
  },
});

export const story_clear = tool({
  description: 'Clear the entire story plan (title, description, segments, summary).',
  args: {},
  async execute() {
    return bridgeFetch('/api/plan/clear', { method: 'POST', body: '{}' });
  },
});

export const story_get_plan = tool({
  description: 'Get the current story plan (title, segments, sourcing summary).',
  args: {},
  async execute() {
    return bridgeFetch('/api/plan');
  },
});

export const story_save_plan = tool({
  description:
    'Save the current story plan as a markdown file under workspace/plans/ for archival. Call when the user asks to save, export, or finalize the plan.',
  args: {
    filename: tool.schema
      .string()
      .optional()
      .describe('Filename without extension, e.g. "anime-explainer-plan". Defaults to a slug from the story title.'),
  },
  async execute(args) {
    return bridgeFetch('/api/plan/save-markdown', {
      method: 'POST',
      body: JSON.stringify({ filename: args.filename }),
    });
  },
});
