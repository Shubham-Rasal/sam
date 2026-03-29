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
  /** Video/text: hide layer in preview and export when true. */
  hidden?: boolean;
  /** Audio: silence this track in the mix when true (independent of volume slider). */
  muted?: boolean;
  /** Prevent timeline edits to clips on this track when true. */
  locked?: boolean;
}

/** Basic color grade for preview/export (Remotion / FFmpeg). */
export interface ColorGrade {
  brightness?: number; // -1..1, default 0
  contrast?: number; // 0..2, default 1
  saturation?: number; // 0..2, default 1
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

/** Font file registered on the project (stored under `.sam/fonts/`). */
export interface ProjectFontEntry {
  id: string;
  /** UI label (usually the original file name without extension). */
  label: string;
  /** Stable CSS font-family name used in @font-face and styles. */
  fontFamilyName: string;
  /** Path relative to workspace root (forward slashes). */
  relativePath: string;
}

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
  /** Built-in stack id, or id of a {@link ProjectFontEntry}. Omit for style preset default. */
  fontFamilyId?: string;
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
  fontFamilyId?: string;
}

/** Word-level timing for word_timed mode */
export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

/** Remotion preview entrance/exit for text clips (agent + UI). */
export type TextAnimationType = 'fade' | 'slide-up' | 'slide-down' | 'scale' | 'typewriter';

export interface TextClipAnimation {
  type: TextAnimationType;
  /** Entrance animation length in composition frames. */
  durationFrames: number;
  /** Exit animation length in composition frames (from clip end). */
  exitDurationFrames?: number;
}

export const TEXT_ANIMATION_LABELS: Record<TextAnimationType, string> = {
  fade: 'Fade',
  'slide-up': 'Slide up',
  'slide-down': 'Slide down',
  scale: 'Scale',
  typewriter: 'Typewriter',
};

/** Stable order for inspector / menus. */
export const TEXT_ANIMATION_ORDER: TextAnimationType[] = [
  'fade',
  'slide-up',
  'slide-down',
  'scale',
  'typewriter',
];

/** Crop insets as percentages (shared by video clips and text layers). */
export interface ClipCrop {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
}

export interface TextClip {
  id: string;
  trackId: string;
  start: number;
  end: number;
  mode: 'block' | 'word_timed';
  text: string;
  words?: TimedWord[];
  /** Horizontal alignment of text inside the layer (left / center / right). */
  align?: TextAlign;
  fontSize?: number;
  captionStyle?: CaptionStyle;
  /** Hex or CSS color; overrides preset text color when set */
  textColor?: string;
  /** Hex or CSS color; overrides background / highlight when set */
  highlightColor?: string;
  /** Same as video clip: center of the text layer in the frame (0–100). */
  previewX?: number;
  /** Same as video clip: center of the text layer in the frame (0–100). */
  previewY?: number;
  /** Uniform scale around center (1 = default). Same as video `previewScale`. */
  previewScale?: number;
  /** Crop insets as % of the layer box; same semantics as video clips. */
  crop?: ClipCrop;
  /** Optional Remotion-style entrance/exit in preview. */
  animation?: TextClipAnimation;
  /** Built-in stack id, or id of a {@link ProjectFontEntry}. Omit for style preset default. */
  fontFamilyId?: string;
  // --- Legacy layout (migrated to previewX/Y in normalizeSpec) ---
  /** @deprecated Use previewX / previewY */
  position?: TextPosition;
  /** @deprecated Use previewX / previewY */
  x?: number;
  /** @deprecated Use previewX / previewY */
  y?: number;
}

export interface AudioClip {
  id: string;
  trackId: string;
  audioPath: string;
  start: number; // timeline start (seconds)
  end: number; // timeline end (seconds)
  volume?: number;
  /** Fade-in duration in seconds from clip start. */
  fadeInDuration?: number;
  /** Fade-out duration in seconds before clip end. */
  fadeOutDuration?: number;
  trimBefore?: number;
  trimAfter?: number;
  /** When set, this AudioClip is the audio track for the video clip with this id. Video is muted and audio plays from here. */
  linkedClipId?: string;
}

export type TransitionType =
  | 'none'
  | 'crossfade'
  | 'fade'
  | 'dissolve'
  | 'slide_left'
  | 'slide_right'
  | 'slide_up'
  | 'slide_down'
  | 'wipe_left'
  | 'wipe_right'
  | 'wipe_up'
  | 'wipe_down'
  | 'zoom'
  | 'rotate'
  | 'flip';

/** Visual transition from this clip to the next clip on the same track (when adjacent). */
export interface ClipTransition {
  type: TransitionType;
  durationSeconds?: number;
}

export interface DefaultTransition {
  type: TransitionType;
  durationSeconds?: number;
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
  /** Transition into the next clip on this track (boundary at this clip’s end). */
  outTransition?: ClipTransition;
  /** Playback speed multiplier (1 = normal). Preview + export. */
  speed?: number;
  colorGrade?: ColorGrade;
  /** Preview/export: horizontal center of the clip in the frame (0–100). Default 50. */
  previewX?: number;
  /** Preview/export: vertical center of the clip in the frame (0–100). Default 50. */
  previewY?: number;
  /** Uniform scale of the clip in the frame (1 = full layout box). */
  previewScale?: number;
  /** Crop insets as percentages of the clip frame. */
  crop?: ClipCrop;
}

export interface EditSpec {
  tracks: Track[];
  clips: Clip[];
  captions: Caption[];
  overlays: Overlay[];
  textClips?: TextClip[];
  audioClips?: AudioClip[];
  defaultTransition?: DefaultTransition;
  /** Imported font files available to text clips (preview + FFmpeg export). */
  projectFonts?: ProjectFontEntry[];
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

export type AgentMode = 'explore' | 'edit' | 'studio';

export type SegmentVisualType =
  | 'stock_footage'
  | 'infographic'
  | 'motion_graphic'
  | 'existing_clip';

export type SegmentClipSource = 'workspace' | 'pexels' | 'youtube' | 'none';

export interface SegmentClip {
  source: SegmentClipSource;
  filename: string;
  pexelsId: number | null;
  /** YouTube watch URL when source is youtube */
  youtubeUrl?: string | null;
  youtubeVideoId?: string | null;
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
    downloadedFromYouTube: number;
    needsManualSourcing: number;
  } | null;
  updatedAt: number;
}
