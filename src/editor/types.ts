export type TrackType = 'video' | 'audio';

export interface Track {
  id: string;
  type: TrackType;
  name?: string;
  order: number; // render order: lower = behind/bottom
}

export interface Clip {
  id: string;
  trackId: string;
  videoPath: string;
  start: number; // trim start in source (seconds)
  end: number; // trim end in source (seconds)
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
