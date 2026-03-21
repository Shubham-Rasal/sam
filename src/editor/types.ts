export type TrackType = 'video' | 'audio' | 'text';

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

/** Export format presets for different platforms */
export type ExportFormatId = 'youtube' | 'instagram-reel' | 'instagram-square' | 'twitter' | 'custom';

export interface ExportFormatPreset {
  id: ExportFormatId;
  label: string;
  width: number;
  height: number;
  description?: string;
}

export const EXPORT_FORMAT_PRESETS: Record<ExportFormatId, ExportFormatPreset> = {
  youtube: { id: 'youtube', label: 'YouTube', width: 1920, height: 1080, description: '1080p HD' },
  'instagram-reel': { id: 'instagram-reel', label: 'Instagram Reel', width: 1080, height: 1920, description: '9:16 vertical' },
  'instagram-square': { id: 'instagram-square', label: 'Instagram Post', width: 1080, height: 1080, description: '1:1 square' },
  twitter: { id: 'twitter', label: 'Twitter / X', width: 1280, height: 720, description: '16:9' },
  custom: { id: 'custom', label: 'Custom', width: 1280, height: 720, description: 'Use player aspect' },
};

export interface Track {
  id: string;
  type: TrackType;
  name?: string;
  /** Sort order in the timeline (ascending): lower = higher row in the stack list (top). In the preview, the top row is composited on top when clips overlap — same as Premiere / Resolve / FCP. */
  order: number;
  /** Volume for audio tracks (0–1). Default 1. */
  volume?: number;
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

/** Caption/overlay visual style presets */
export type CaptionStyle =
  | 'default'    // Black bg, white text
  | 'subtitles'  // Dark semi-transparent, white text
  | 'bubble'     // White bg, black text, rounded
  | 'minimal'    // White text, no bg, shadow
  | 'outline'    // White text, black outline
  | 'karaoke'    // Yellow highlight style
  | 'neon'       // Cyan glow on dark
  | 'marker'     // Highlighter marker bar
  | 'gradient'   // Rainbow gradient fill
  | 'glass'      // Frosted glass panel
  | 'sticker'    // Bold border + offset shadow
  | 'comic';     // Pop art / comic bubble

export const CAPTION_STYLE_LABELS: Record<CaptionStyle, string> = {
  default: 'Default',
  subtitles: 'Subtitles',
  bubble: 'Bubble',
  minimal: 'Minimal',
  outline: 'Outline',
  karaoke: 'Karaoke',
  neon: 'Neon',
  marker: 'Highlighter',
  gradient: 'Gradient',
  glass: 'Glass',
  sticker: 'Sticker',
  comic: 'Comic',
};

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
  captionStyle?: CaptionStyle;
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
  captionStyle?: CaptionStyle;
}

/** Word-level timing for word_timed mode */
export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

export interface TextClip {
  id: string;
  trackId: string;
  start: number;
  end: number;
  mode: 'block' | 'word_timed';
  text: string;
  words?: TimedWord[];
  position?: TextPosition;
  align?: TextAlign;
  x?: number;
  y?: number;
  fontSize?: number;
  captionStyle?: CaptionStyle;
  /** Hex or CSS color; overrides preset text color when set */
  textColor?: string;
  /** Hex or CSS color; overrides background / highlight when set */
  highlightColor?: string;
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
  /** When set, this AudioClip is the audio track for the video clip with this id. Video is muted and audio plays from here. */
  linkedClipId?: string;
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
  textClips?: TextClip[];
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

// --- Story Plan (Script-to-Video) ---

export type AgentMode = 'explore' | 'edit';

export type SegmentVisualType =
  | 'stock_footage'
  | 'infographic'
  | 'motion_graphic'
  | 'existing_clip';

export type SegmentClipSource = 'workspace' | 'pexels' | 'none';

export interface SegmentClip {
  source: SegmentClipSource;
  filename: string;
  pexelsId: number | null;
  downloadUrl: string | null;
  durationSeconds: number;
  localPath: string;
}

export interface SegmentOverlay {
  text: string | null;
  position: 'top' | 'bottom' | 'center' | null;
  style: 'stat_card' | 'lower_third' | 'full_screen' | null;
}

export interface StorySegment {
  id: string;
  startTime: string;
  endTime: string;
  topic: string;
  visualType: SegmentVisualType;
  searchQuery: string;
  clip: SegmentClip | null;
  overlay: SegmentOverlay | null;
  notes: string;
  scriptText?: string;
}

export interface StoryPlan {
  title: string;
  description: string;
  script?: string;
  segments: StorySegment[];
  sourcingSummary: {
    totalSegments: number;
    fromWorkspace: number;
    downloadedFromPexels: number;
    needsManualSourcing: number;
  } | null;
  updatedAt: number;
}
