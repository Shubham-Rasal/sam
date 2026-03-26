import type { StoryPlan, StorySegment, SegmentClip, SegmentOverlay, SegmentVisualType } from './types';

const VISUAL_LABEL_TO_TYPE: Record<string, SegmentVisualType> = {
  'stock footage': 'stock_footage',
  infographic: 'infographic',
  'motion graphic': 'motion_graphic',
  'existing clip': 'existing_clip',
};

function parseVisualType(label: string): SegmentVisualType {
  const k = label.trim().toLowerCase();
  return VISUAL_LABEL_TO_TYPE[k] ?? 'stock_footage';
}

function parseClipLine(line: string): SegmentClip | null {
  const rest = line.replace(/^\*\*Clip:\*\*\s*/i, '').trim();
  if (/^\(?not sourced\)?/i.test(rest)) return null;
  const m = rest.match(/^(workspace|pexels|youtube|manual\s*\/\s*none)\s*[—–-]\s*(.+)$/i);
  if (!m) return null;
  const kind = m[1].toLowerCase().replace(/\s+/g, '');
  const filePart = m[2].trim();
  if (kind === 'manual' || kind === 'none') {
    return {
      source: 'none',
      filename: filePart === '—' ? '' : filePart,
      pexelsId: null,
      downloadUrl: null,
      durationSeconds: 0,
      localPath: '',
    };
  }
  if (kind === 'youtube') {
    return {
      source: 'youtube',
      filename: filePart.split(/\s+/)[0] ?? filePart,
      pexelsId: null,
      downloadUrl: null,
      durationSeconds: 0,
      localPath: '',
    };
  }
  return {
    source: kind === 'pexels' ? 'pexels' : 'workspace',
    filename: filePart.split(/\s+/)[0] ?? filePart,
    pexelsId: null,
    downloadUrl: null,
    durationSeconds: 0,
    localPath: kind === 'workspace' ? filePart : '',
  };
}

function parseOverlayLine(line: string): SegmentOverlay | null {
  const inner = line.replace(/^\*\*Overlay:\*\*\s*/i, '').trim();
  const q = inner.match(/^"([^"]*)"\s*\(\s*([^,]+)\s*,\s*([^)]+)\)/);
  if (!q) return null;
  const position = (['top', 'bottom', 'center'] as const).find((p) => p === q[2].trim().toLowerCase()) ?? null;
  const styleRaw = q[3].trim().toLowerCase();
  const style =
    styleRaw.includes('stat') ? 'stat_card'
    : styleRaw.includes('lower') ? 'lower_third'
    : styleRaw.includes('full') ? 'full_screen'
    : null;
  return { text: q[1], position, style };
}

/** `### id — start–end · Visual label` (SAM export; middle dot or bullet) */
const SEGMENT_HEAD =
  /^###\s+(\S+)\s+[—–-]\s+(.+?)\s+[·•]\s*(.+)$/;

/**
 * Parse markdown produced by `storyPlanToMarkdown` / SAM tools. Returns null if the body
 * does not look like a SAM story plan (caller may still render raw markdown).
 */
export function parseStoryPlanFromMarkdown(md: string): StoryPlan | null {
  const text = md.trim();
  if (!text) return null;

  const lines = text.split(/\r?\n/);

  let title = '';
  const h1 = lines.find((l) => l.startsWith('# '));
  if (h1) title = h1.replace(/^#\s+/, '').trim();

  let description = '';
  let script: string | undefined;
  const segments: StorySegment[] = [];
  let sourcingSummary: StoryPlan['sourcingSummary'] = null;

  const segIdx = lines.findIndex((l) => /^##\s+Segments\s*$/i.test(l.trim()));
  const headLines = segIdx >= 0 ? lines.slice(0, segIdx) : lines;

  // Description: blockquote lines after title, before **Script:** or ---
  let hi = 0;
  if (headLines[0]?.startsWith('# ')) hi = 1;
  while (hi < headLines.length && headLines[hi]?.trim() === '') hi++;
  const descBuf: string[] = [];
  while (hi < headLines.length && (headLines[hi].startsWith('> ') || headLines[hi].startsWith('>'))) {
    const L = headLines[hi];
    descBuf.push(L.startsWith('> ') ? L.slice(2) : L.slice(1).trim());
    hi++;
  }
  if (descBuf.length) description = descBuf.join('\n').trim();

  // Script fenced block
  const joinedHead = headLines.join('\n');
  const scriptMatch = joinedHead.match(/\*\*Script:\*\*\s*\n+\s*```[^\n]*\n([\s\S]*?)```/);
  if (scriptMatch) script = scriptMatch[1].replace(/\n$/, '');

  const segmentLines = segIdx >= 0 ? lines.slice(segIdx + 1) : lines;
  let i = 0;
  while (i < segmentLines.length) {
    const line = segmentLines[i];
    if (!line.trim().startsWith('###')) {
      i++;
      continue;
    }
    const m = line.trim().match(SEGMENT_HEAD);
    if (!m) {
      i++;
      continue;
    }
    const id = m[1];
    const timePart = m[2].trim();
    const visualLabel = m[3].trim();
    const timeBits = timePart.split(/\s*[–-]\s*/).map((s) => s.trim());
    const startTime = timeBits[0] ?? '';
    const endTime = timeBits[1] ?? '';
    i++;

    let topic = '';
    let searchQuery = '';
    let clip: SegmentClip | null = null;
    let overlay: SegmentOverlay | null = null;
    let notes = '';
    let scriptText: string | undefined;
    let pexelsId: number | null = null;
    let youtubeUrl: string | null = null;

    while (i < segmentLines.length && !segmentLines[i].trim().startsWith('###')) {
      const t = segmentLines[i].trim();
      if (t.startsWith('**Topic:**')) topic = t.replace(/^\*\*Topic:\*\*\s*/i, '').trim();
      else if (t.startsWith('**Search:**')) searchQuery = t.replace(/^\*\*Search:\*\*\s*/i, '').trim();
      else if (t.startsWith('**Clip:**')) clip = parseClipLine(t);
      else if (t.startsWith('**Pexels ID:**')) {
        const n = parseInt(t.replace(/^\*\*Pexels ID:\*\*\s*/i, ''), 10);
        if (!Number.isNaN(n)) pexelsId = n;
      } else if (t.startsWith('**YouTube URL:**')) {
        youtubeUrl = t.replace(/^\*\*YouTube URL:\*\*\s*/i, '').trim();
      } else if (t.startsWith('**Overlay:**')) overlay = parseOverlayLine(t);
      else if (t.startsWith('**Script line:**')) {
        const q = t.match(/^[^"]*"([^"]*)"/);
        if (q) scriptText = q[1];
      } else if (t.startsWith('**Notes:**')) notes = t.replace(/^\*\*Notes:\*\*\s*/i, '').trim();
      i++;
    }

    if (clip && pexelsId != null) clip = { ...clip, pexelsId };
    if (clip && youtubeUrl) clip = { ...clip, youtubeUrl };

    segments.push({
      id,
      startTime,
      endTime,
      topic,
      visualType: parseVisualType(visualLabel),
      searchQuery,
      clip,
      overlay,
      notes,
      scriptText,
    });
  }

  const sourcingLine = lines.find((l) => /\*Sourcing:/i.test(l));
  if (sourcingLine) {
    const smNew = sourcingLine.match(
      /(\d+)\s+workspace,\s*(\d+)\s+Pexels,\s*(\d+)\s+YouTube,\s*(\d+)\s+manual/i
    );
    const smOld = sourcingLine.match(/(\d+)\s+workspace,\s*(\d+)\s+Pexels,\s*(\d+)\s+manual/i);
    if (smNew) {
      sourcingSummary = {
        totalSegments: segments.length,
        fromWorkspace: parseInt(smNew[1], 10),
        downloadedFromPexels: parseInt(smNew[2], 10),
        downloadedFromYouTube: parseInt(smNew[3], 10),
        needsManualSourcing: parseInt(smNew[4], 10),
      };
    } else if (smOld) {
      sourcingSummary = {
        totalSegments: segments.length,
        fromWorkspace: parseInt(smOld[1], 10),
        downloadedFromPexels: parseInt(smOld[2], 10),
        downloadedFromYouTube: 0,
        needsManualSourcing: parseInt(smOld[3], 10),
      };
    }
  }

  const hasSegments = segments.length > 0;
  const hasTitle = title.length > 0;
  if (!hasSegments && !hasTitle) return null;

  return {
    title: title || 'Untitled story',
    description: description || '',
    script,
    segments,
    sourcingSummary,
    updatedAt: Date.now(),
  };
}
