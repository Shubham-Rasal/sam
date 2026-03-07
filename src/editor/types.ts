export interface Clip {
  id: string;
  videoPath: string;
  start: number;
  end: number;
}

export interface Caption {
  id: string;
  text: string;
  start: number;
  end: number;
}

export interface Overlay {
  id: string;
  type: 'title' | 'lower-third';
  text: string;
  start: number;
  end: number;
}

export interface EditSpec {
  clips: Clip[];
  captions: Caption[];
  overlays: Overlay[];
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
