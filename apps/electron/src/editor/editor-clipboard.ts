import type { TimelineClipboard } from './timeline-ops';

/** One clipboard for the whole editor, so items can be copied between the main timeline and the playground. */
export const editorClipboard: { current: TimelineClipboard | null } = { current: null };
