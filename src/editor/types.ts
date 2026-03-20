export type TrackType = 'video' | 'audio';

/** Standard aspect ratio presets for preview and export */
export type AspectRatioId = '16:9' | '9:16' | '1:1';

export interface AspectRatioPreset {
  id: AspectRatioId;
  label: string;
  width: number;
  height: number;
}

export const ASPECT_RATIO_PRESETS: Record<AspectRatioId, AspectRatioPreset> = {
  '16:9': { id: '16:9', label: '16:9', width: 1280, height: 720 },
  '9:16': { id: '9:16', label: '9:16', width: 720, height: 1280 },
  '1:1': { id: '1:1', label: '1:1', width: 1080, height: 1080 },
};

export interface Track {
  id: string;
  type: TrackType;
  name?: string;
  /** Sort order in the timeline (ascending): lower = higher row in the stack list (top). In the preview, the top row is composited on top when clips overlap — same as Premiere / Resolve / FCP. */
  order: number;
}

export interface Clip {
  id: string;
  trackId: string;
  /** Absolute path to a video file or image file */
  videoPath: string;
  /** When `image`, `start`/`end` are duration windows only (usually start=0, end=duration on the timeline). */
  mediaType?: 'video' | 'image';
  start: number; // trim start in source (seconds), or 0 for images
  end: number; // trim end in source (seconds), or timeline duration for images
  timelineStart: number; // position on timeline (seconds)
}

export type TextPosition = 'top' | 'center' | 'bottom';
export type TextAlign = 'left' | 'center' | 'right';

export interface Caption {
  id: string;
  text: string;
  start: number;
  end: number;
  position?: TextPosition;
  align?: TextAlign;
  x?: number;
  y?: number;
  fontSize?: number;
}

export interface Overlay {
  id: string;
  type: 'title' | 'lower-third';
  text: string;
  start: number;
  end: number;
  position?: TextPosition;
  align?: TextAlign;
  x?: number;
  y?: number;
  fontSize?: number;
}

export interface AudioClip {
  id: string;
  trackId: string;
  audioPath: string;
  start: number; // timeline start (seconds)
  end: number; // timeline end (seconds)
  volume?: number;
  trimBefore?: number;
  trimAfter?: number;
}

export type TransitionType = 'none' | 'crossfade' | 'fade';

export interface DefaultTransition {
  type: TransitionType;
  durationSeconds?: number;
}

export interface EditSpec {
  tracks: Track[];
  clips: Clip[];
  captions: Caption[];
  overlays: Overlay[];
  audioClips?: AudioClip[];
  defaultTransition?: DefaultTransition;
}

export type RenderStatus =
  | 'idle'
  | 'queued'
  | 'processing'
  | 'remotion_rendering'
  | 'ffmpeg_processing'
  | 'uploading'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface RenderProgress {
  status: RenderStatus;
  progress: number;
  message?: string;
  outputPath?: string;
  error?: string;
}

export interface SearchResult {
  path: string;
  tags: string[];
  caption: string | null;
  score: number;
}
