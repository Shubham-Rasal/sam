import { describe, it, expect } from 'vitest';
import { parseStoryPlanFromMarkdown } from '../story-plan-markdown';

describe('parseStoryPlanFromMarkdown', () => {
  it('parses SAM-style storyboard markdown', () => {
    const md = `# Napoleon

> Waterloo beat sheet

**Script:**

\`\`\`
Line one
\`\`\`

---

## Segments

### seg_01 — 0:05–0:30 · Stock footage

**Topic:** The charge
**Search:** cavalry battle
**Clip:** (not sourced)

### seg_02 — 0:31–1:00 · Infographic

**Topic:** Casualties
**Search:** war chart
**Clip:** workspace — clip.mp4

---

*Sourcing: 1 workspace, 0 Pexels, 1 manual*
`;

    const p = parseStoryPlanFromMarkdown(md);
    expect(p).not.toBeNull();
    expect(p!.title).toBe('Napoleon');
    expect(p!.description).toContain('Waterloo');
    expect(p!.script?.trim()).toBe('Line one');
    expect(p!.segments).toHaveLength(2);
    expect(p!.segments[0].id).toBe('seg_01');
    expect(p!.segments[0].visualType).toBe('stock_footage');
    expect(p!.segments[1].clip?.source).toBe('workspace');
    expect(p!.sourcingSummary?.fromWorkspace).toBe(1);
  });

  it('returns null for empty unrelated text', () => {
    expect(parseStoryPlanFromMarkdown('just some notes')).toBeNull();
  });
});
