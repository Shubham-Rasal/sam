/**
 * Per-panel visibility for the dock layout (AI, Media, Transcript/inspector, Timeline).
 * Persisted separately from DockView JSON (splitter positions).
 */

export type LayoutPanelKey = 'ai' | 'media' | 'transcript' | 'timeline';

export interface EditorLayoutPanelVisibility {
  ai: boolean;
  media: boolean;
  transcript: boolean;
  timeline: boolean;
}

export const DEFAULT_EDITOR_LAYOUT_PANEL_VISIBILITY: EditorLayoutPanelVisibility = {
  ai: true,
  media: true,
  transcript: true,
  timeline: true,
};

const STORAGE_KEY = 'sam:layout-panel-visibility';

export function loadEditorLayoutPanelVisibility(): EditorLayoutPanelVisibility {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const o = JSON.parse(raw) as Partial<EditorLayoutPanelVisibility>;
      return {
        ai: typeof o.ai === 'boolean' ? o.ai : true,
        media: typeof o.media === 'boolean' ? o.media : true,
        transcript: typeof o.transcript === 'boolean' ? o.transcript : true,
        timeline: typeof o.timeline === 'boolean' ? o.timeline : true,
      };
    }
  } catch {
    /* ignore */
  }
  try {
    if (localStorage.getItem('sam:chat-collapsed') === '1') {
      return { ai: false, transcript: false, media: true, timeline: true };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_EDITOR_LAYOUT_PANEL_VISIBILITY };
}

export function saveEditorLayoutPanelVisibility(v: EditorLayoutPanelVisibility): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}
