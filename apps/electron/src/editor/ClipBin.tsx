import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  IconSearch,
  IconPlay,
  IconPause,
  IconTrash,
  IconMoreVertical,
  IconMusic,
  IconPlus,
  IconFilm,
  IconFileText,
  IconFolder,
} from './EditorIcons';
import { isImageMediaPath, isAudioMediaPath, isVideoMediaPath } from './media-utils';
import type { TextClip } from './types';
import { getCaptionStyleProps } from './caption-styles';
import { BUILTIN_FONT_IDS } from './project-fonts';

const TEXT_TEMPLATE_ANIM_FRAMES = 18;

/** Only one media-library video preview plays at a time (lighter decode + clearer UX). */
let activeLibraryPreviewVideo: HTMLVideoElement | null = null;

export interface TextTemplateDefinition {
  id: string;
  label: string;
  /** Short sample shown in the thumbnail */
  previewText: string;
  /** Timeline duration when inserting (seconds). */
  durationSec?: number;
  /** Default clip text (e.g. bracket karaoke sample). */
  defaultText?: string;
  config: Partial<TextClip>;
}

export interface TextTemplateCategory {
  id: string;
  label: string;
  templates: TextTemplateDefinition[];
}

/** Payload for inserting a template at the playhead. */
export interface TextTemplateInsertPayload {
  config: Partial<TextClip>;
  durationSec?: number;
  defaultText?: string;
}

/** Categorized Reels / motivational presets (see {@link CaptionStyle}). */
export const TEXT_TEMPLATE_CATEGORIES: TextTemplateCategory[] = [
  {
    id: 'motivational',
    label: 'Motivational',
    templates: [
      {
        id: 'gold-pop',
        label: 'Gold pop',
        previewText: 'WIN',
        durationSec: 2,
        config: {
          captionStyle: 'gold-pop',
          fontSize: 80,
          align: 'center',
          previewY: 45,
          animation: { type: 'scale', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'outline-punch',
        label: 'Outline punch',
        previewText: 'NEVER STOP',
        durationSec: 2.5,
        config: {
          captionStyle: 'outline',
          fontSize: 72,
          align: 'center',
          previewY: 40,
          animation: { type: 'slide-up', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'brand-bold',
        label: 'Brand bold',
        previewText: 'HYPE',
        durationSec: 3,
        config: {
          captionStyle: 'brand-bold',
          fontSize: 64,
          align: 'center',
          previewY: 48,
          animation: { type: 'scale', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'comic-boom',
        label: 'Comic boom',
        previewText: 'POW!',
        durationSec: 2,
        config: {
          captionStyle: 'comic',
          fontSize: 72,
          align: 'center',
          previewY: 42,
          animation: { type: 'scale', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
    ],
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    templates: [
      {
        id: 'cinematic-center',
        label: 'Cinematic',
        previewText: 'The story',
        durationSec: 6,
        config: {
          captionStyle: 'cinematic',
          fontSize: 56,
          align: 'center',
          previewY: 48,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'editorial-left',
        label: 'Editorial left',
        previewText: 'Chapter one',
        durationSec: 5,
        config: {
          captionStyle: 'cinematic',
          fontSize: 52,
          align: 'left',
          previewX: 18,
          previewY: 45,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'minimal-lower',
        label: 'Minimal',
        previewText: 'Clean line',
        durationSec: 5,
        config: {
          captionStyle: 'minimal',
          fontSize: 64,
          align: 'center',
          previewY: 88,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'glass-card',
        label: 'Glass card',
        previewText: 'Note',
        durationSec: 5,
        config: {
          captionStyle: 'glass',
          fontSize: 52,
          align: 'center',
          previewY: 50,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'subtitles-bar',
        label: 'Subtitles',
        previewText: 'Supporting line',
        durationSec: 5,
        config: {
          captionStyle: 'subtitles',
          fontSize: 42,
          align: 'center',
          previewY: 92,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'typewriter-story',
        label: 'Typewriter',
        previewText: 'Once…',
        durationSec: 5,
        config: {
          captionStyle: 'minimal',
          fontSize: 48,
          align: 'center',
          previewY: 50,
          animation: { type: 'typewriter', durationFrames: 45 },
        },
      },
    ],
  },
  {
    id: 'social',
    label: 'Social / Reels',
    templates: [
      {
        id: 'bold-drop',
        label: 'Bold drop',
        previewText: 'WOW',
        config: {
          captionStyle: 'sticker',
          fontSize: 72,
          align: 'center',
          previewY: 45,
          animation: { type: 'slide-down', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'neon-pulse',
        label: 'Neon pulse',
        previewText: 'Glow',
        config: {
          captionStyle: 'neon',
          fontSize: 64,
          align: 'center',
          previewY: 50,
          animation: { type: 'scale', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'gradient-pop',
        label: 'Gradient pop',
        previewText: 'Vibe',
        config: {
          captionStyle: 'gradient',
          fontSize: 80,
          align: 'center',
          previewY: 48,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'bubble',
        label: 'Bubble',
        previewText: 'Hey!',
        config: {
          captionStyle: 'bubble',
          fontSize: 48,
          align: 'center',
          previewY: 58,
          animation: { type: 'slide-up', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'highlighter',
        label: 'Highlighter',
        previewText: 'Key point',
        config: {
          captionStyle: 'marker',
          fontSize: 56,
          align: 'center',
          previewY: 55,
          animation: { type: 'slide-up', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
    ],
  },
  {
    id: 'labels',
    label: 'Labels and CTAs',
    templates: [
      {
        id: 'lower-third',
        label: 'Lower third',
        previewText: 'Name · Role',
        durationSec: 5,
        config: {
          captionStyle: 'lower-third',
          fontSize: 40,
          align: 'left',
          previewX: 22,
          previewY: 82,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'cta-pill',
        label: 'CTA pill',
        previewText: 'pika.me',
        durationSec: 4,
        config: {
          captionStyle: 'cta-pill',
          fontSize: 36,
          align: 'center',
          previewY: 88,
          fontFamilyId: BUILTIN_FONT_IDS.serif,
          animation: { type: 'slide-up', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'vintage',
        label: 'Vintage',
        previewText: 'Retro',
        durationSec: 4,
        config: {
          captionStyle: 'vintage',
          fontSize: 56,
          align: 'center',
          previewY: 48,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'keyword-highlight',
        label: 'Keyword highlight',
        previewText: 'This is key',
        defaultText: 'This is [important] copy',
        durationSec: 4,
        config: {
          captionStyle: 'karaoke',
          fontSize: 56,
          align: 'center',
          previewY: 52,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
      {
        id: 'karaoke-line',
        label: 'Karaoke',
        previewText: 'Sing',
        config: {
          captionStyle: 'karaoke',
          fontSize: 56,
          align: 'center',
          previewY: 90,
          animation: { type: 'fade', durationFrames: TEXT_TEMPLATE_ANIM_FRAMES },
        },
      },
    ],
  },
];

/** Flat list of all templates (e.g. for search indexing). */
export const TEXT_TEMPLATES: TextTemplateDefinition[] = TEXT_TEMPLATE_CATEGORIES.flatMap((c) => c.templates);

/** Same CSS path as timeline preview/export for caption presets (scaled for thumbnails). */
function getTemplatePreviewStyle(config: Partial<TextClip>, previewScale = 0.32): CSSProperties {
  const fontSize = config.fontSize ?? 48;
  const styleProps = getCaptionStyleProps(
    config.captionStyle,
    '6px 12px',
    { textColor: config.textColor, highlightColor: config.highlightColor }
  );
  return {
    ...styleProps,
    fontSize: Math.max(11, fontSize * previewScale),
    maxWidth: '100%',
    textAlign: (config.align ?? 'center') as CSSProperties['textAlign'],
    lineHeight: 1.15,
  };
}

export interface VideoAsset {
  path: string;
  name: string;
  size?: number;
  /** AI / library display title when set */
  displayName?: string;
}

export interface AssetTags {
  tags?: string[];
  caption?: string | null;
  status?: string | null;
}

interface ClipBinProps {
  videos: VideoAsset[];
  clipsInTimeline: string[];
  onAddCaption?: () => void;
  onAddTextClip?: () => void;
  /** Insert a text clip at the playhead with preset styling (Reels-style templates). */
  onAddTextTemplate?: (payload: TextTemplateInsertPayload) => void;
  assetTags?: Record<string, AssetTags>;
  workspaceFolder?: string | null;
  onLoadFromWorkspace?: () => Promise<void>;
  isLoadingAssets?: boolean;
  /** Register files into the project DB and refresh the list (when `project` IPC is available). */
  onAddProjectAssets?: () => Promise<void>;
  onIndexProject?: () => Promise<void>;
  projectLibraryActions?: boolean;
  /** Remove a file from the DB-backed project library (main process deletes file + row). */
  onRemoveProjectAsset?: (path: string) => void | Promise<void>;
  /** Paths registered in the project library (not timeline-only extras). */
  projectLibraryAssetPaths?: Set<string>;
}

type ClipBinView = 'all' | 'videos' | 'music' | 'text';

type AssetKind = 'video' | 'image' | 'audio' | 'other';

const ASSET_GROUP_ORDER: Array<{ kind: AssetKind; label: string }> = [
  { kind: 'video', label: 'Videos' },
  { kind: 'image', label: 'Images' },
  { kind: 'audio', label: 'Audios' },
  { kind: 'other', label: 'Other' },
];

function getAssetKind(path: string): AssetKind {
  if (isVideoMediaPath(path)) return 'video';
  if (isImageMediaPath(path)) return 'image';
  if (isAudioMediaPath(path)) return 'audio';
  return 'other';
}

function getDisplayName(name: string): string {
  return name.length > 28 ? name.slice(0, 25) + '…' : name;
}

function formatMediaDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.floor(seconds % 60);
  const totalMin = Math.floor(seconds / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Inline video preview in the library: play/pause, moving playhead, scrubbable timeline. */
const VideoLibraryThumb: React.FC<{ path: string }> = ({ path }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrubbingRef = useRef(false);
  const wasPlayingBeforeScrubRef = useRef(false);
  const [hasError, setHasError] = useState(false);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [previewTime, setPreviewTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const url = useMemo(
    () =>
      typeof window !== 'undefined' && window.electronAPI?.getFileUrl
        ? window.electronAPI.getFileUrl(path)
        : path,
    [path]
  );

  useEffect(() => {
    setHasError(false);
    setDurationSec(null);
    setPreviewTime(0);
    setIsPlaying(false);
    return () => {
      const v = videoRef.current;
      if (v) {
        v.pause();
        if (activeLibraryPreviewVideo === v) activeLibraryPreviewVideo = null;
      }
    };
  }, [path]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || hasError) return;
    const handleLoaded = () => {
      const d = v.duration;
      if (Number.isFinite(d) && d > 0) {
        setDurationSec(d);
      }
      let t = 0;
      if (Number.isFinite(d) && d > 0) {
        t = d >= 1 ? 1 : Math.max(0, d * 0.05);
        if (t >= d) t = 0;
      }
      v.currentTime = t;
      setPreviewTime(t);
    };
    v.addEventListener('loadedmetadata', handleLoaded);
    return () => v.removeEventListener('loadedmetadata', handleLoaded);
  }, [path, hasError]);

  const ratioFromClientX = (clientX: number, el: HTMLElement | null) => {
    if (!el || durationSec == null || durationSec <= 0) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return null;
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width));
  };

  const seekToRatio = (ratio: number) => {
    const v = videoRef.current;
    if (!v || durationSec == null || durationSec <= 0) return;
    const maxT = Math.max(0, durationSec - 1e-4);
    const t = Math.min(Math.max(0, ratio * durationSec), maxT);
    v.currentTime = t;
    setPreviewTime(t);
  };

  const togglePlayback = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const v = videoRef.current;
    if (!v || durationSec == null || durationSec <= 0) return;
    if (v.paused) {
      if (activeLibraryPreviewVideo && activeLibraryPreviewVideo !== v) {
        activeLibraryPreviewVideo.pause();
      }
      void v.play().catch(() => undefined);
    } else {
      v.pause();
    }
  };

  const onVideoPlay = () => {
    const v = videoRef.current;
    if (v) activeLibraryPreviewVideo = v;
    setIsPlaying(true);
  };

  const onVideoPause = () => {
    setIsPlaying(false);
    if (scrubbingRef.current) return;
    const v = videoRef.current;
    if (v && activeLibraryPreviewVideo === v) activeLibraryPreviewVideo = null;
  };

  const onVideoEnded = () => {
    setIsPlaying(false);
    const v = videoRef.current;
    if (v) {
      setPreviewTime(v.currentTime);
      if (activeLibraryPreviewVideo === v) activeLibraryPreviewVideo = null;
    }
  };

  const onTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || scrubbingRef.current) return;
    setPreviewTime(v.currentTime);
  };

  const onScrubPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (durationSec == null || durationSec <= 0) return;
    const v = videoRef.current;
    const region = e.currentTarget;
    scrubbingRef.current = true;
    wasPlayingBeforeScrubRef.current = Boolean(v && !v.paused);
    v?.pause();

    let active = true;
    const ratio = ratioFromClientX(e.clientX, region);
    if (ratio != null) seekToRatio(ratio);

    const onMove = (ev: PointerEvent) => {
      if (!active) return;
      const r = ratioFromClientX(ev.clientX, region);
      if (r != null) seekToRatio(r);
    };
    const onUp = () => {
      active = false;
      scrubbingRef.current = false;
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      const v2 = videoRef.current;
      if (wasPlayingBeforeScrubRef.current && v2) {
        void v2.play().catch(() => undefined);
      }
      wasPlayingBeforeScrubRef.current = false;
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  };

  const pct =
    durationSec != null && durationSec > 0
      ? Math.min(100, Math.max(0, (previewTime / durationSec) * 100))
      : 0;

  const durationLabel =
    durationSec != null && durationSec > 0 ? formatMediaDuration(durationSec) : '';
  const previewLabel = formatMediaDuration(previewTime);

  return (
    <div className="media-preview editor-asset-preview editor-asset-preview-video">
      {!hasError && (
        <video
          ref={videoRef}
          src={url}
          muted
          preload="metadata"
          playsInline
          onError={() => setHasError(true)}
          onPlay={onVideoPlay}
          onPause={onVideoPause}
          onEnded={onVideoEnded}
          onTimeUpdate={onTimeUpdate}
        />
      )}
      {hasError && (
        <span className="editor-clip-thumb-fallback editor-clip-thumb-fallback-visible">
          <IconPlay />
        </span>
      )}
      {!hasError && durationSec != null && durationSec > 0 && (
        <>
          <div
            className="editor-asset-video-scrub-hit"
            role="slider"
            tabIndex={0}
            aria-label="Playback position — click or drag on the video to scrub"
            aria-valuemin={0}
            aria-valuemax={Math.round(durationSec * 1000) / 1000}
            aria-valuenow={Math.round(previewTime * 1000) / 1000}
            aria-valuetext={`${previewLabel} of ${durationLabel}`}
            onPointerDown={onScrubPointerDown}
            onKeyDown={(e) => {
              if (durationSec == null || durationSec <= 0) return;
              const v = videoRef.current;
              const cur = v?.currentTime ?? previewTime;
              const step = Math.max(0.05, durationSec / 200);
              if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                e.preventDefault();
                seekToRatio((cur - step) / durationSec);
              } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                e.preventDefault();
                seekToRatio((cur + step) / durationSec);
              } else if (e.key === 'Home') {
                e.preventDefault();
                seekToRatio(0);
              } else if (e.key === 'End') {
                e.preventDefault();
                seekToRatio(1);
              }
            }}
          />
          <div className="editor-asset-video-playhead-strip" aria-hidden>
            <div className="editor-asset-video-playhead" style={{ left: `${pct}%` }} />
          </div>
        </>
      )}
      {!hasError && durationSec != null && durationSec > 0 && (
        <div className="editor-asset-video-scrub" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="editor-asset-video-play-btn"
            title={isPlaying ? 'Pause preview' : 'Play preview'}
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            onClick={togglePlayback}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {isPlaying ? <IconPause /> : <IconPlay />}
          </button>
          <span className="editor-asset-video-scrub-time" aria-hidden>
            {previewLabel}
          </span>
          <div className="editor-asset-video-scrub-track editor-asset-video-scrub-track--mirror" aria-hidden>
            <div className="editor-asset-video-scrub-track-line">
              <div className="editor-asset-video-scrub-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <span className="editor-asset-video-scrub-time" aria-hidden>
            {durationLabel}
          </span>
        </div>
      )}
      {!hasError && (durationSec == null || durationSec <= 0) && durationLabel ? (
        <span className="editor-asset-duration-badge">{durationLabel}</span>
      ) : null}
    </div>
  );
};

const AssetThumb: React.FC<{ path: string }> = ({ path }) => {
  const audioDurRef = useRef<HTMLAudioElement>(null);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const baseName = path.split(/[/\\]/).pop() ?? path;
  const isImage =
    (typeof window !== 'undefined' &&
      typeof window.electronAPI?.isImage === 'function' &&
      window.electronAPI.isImage(baseName)) ||
    isImageMediaPath(path);
  const isAudio =
    (typeof window !== 'undefined' &&
      typeof window.electronAPI?.isAudio === 'function' &&
      window.electronAPI.isAudio(baseName)) ||
    isAudioMediaPath(path);
  const isVideo =
    (typeof window !== 'undefined' &&
      typeof window.electronAPI?.isVideo === 'function' &&
      window.electronAPI.isVideo(baseName)) ||
    isVideoMediaPath(path);

  useEffect(() => {
    setDurationSec(null);
  }, [path]);

  useEffect(() => {
    if (!isAudio) return;
    const a = audioDurRef.current;
    if (!a) return;
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) setDurationSec(a.duration);
    };
    a.addEventListener('loadedmetadata', onMeta);
    return () => a.removeEventListener('loadedmetadata', onMeta);
  }, [path, isAudio]);

  const url =
    typeof window !== 'undefined' && window.electronAPI?.getFileUrl
      ? window.electronAPI.getFileUrl(path)
      : path;

  const ext = (() => {
    const i = baseName.lastIndexOf('.');
    return i >= 0 ? baseName.slice(i).toUpperCase() : '';
  })();

  const durationLabel =
    durationSec != null && durationSec > 0 ? formatMediaDuration(durationSec) : '';

  if (isImage) {
    return (
      <div className="media-preview editor-asset-preview editor-asset-preview-image">
        <img src={url} alt="" className="editor-asset-image-thumb" />
      </div>
    );
  }

  if (isAudio) {
    return (
      <div className="media-preview editor-asset-preview editor-asset-preview-audio">
        <audio
          ref={audioDurRef}
          src={url}
          preload="metadata"
          className="editor-asset-audio-duration-probe"
          aria-hidden
          tabIndex={-1}
        />
        <span className="editor-asset-audio-icon" aria-hidden>
          <IconMusic />
        </span>
        {durationLabel ? (
          <span className="editor-asset-duration-badge">{durationLabel}</span>
        ) : null}
      </div>
    );
  }

  if (!isVideo) {
    return (
      <div className="media-preview editor-asset-preview editor-asset-preview-file">
        <span className="editor-asset-file-ext">{ext || 'FILE'}</span>
      </div>
    );
  }

  return <VideoLibraryThumb path={path} />;
};

const AssetOverflowMenu: React.FC<{
  name: string;
  inTimeline: boolean;
  canRemove: boolean;
  onRemove?: () => void;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}> = ({ name, inTimeline, canRemove, onRemove, isOpen, onToggle, onClose }) => {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [isOpen, onClose]);

  return (
    <div className="editor-asset-overflow-wrap" ref={wrapRef}>
      <button
        type="button"
        className="editor-asset-overflow-trigger"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        title="Actions"
        aria-label={`Actions for ${name}`}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onToggle();
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <IconMoreVertical />
      </button>
      {isOpen && (
        <div className="editor-asset-overflow-menu" role="menu">
          {inTimeline && (
            <div className="editor-asset-overflow-muted" role="presentation">
              In timeline
            </div>
          )}
          {canRemove && onRemove && (
            <button
              type="button"
              role="menuitem"
              className="editor-asset-overflow-item editor-asset-overflow-item--danger"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
                void onRemove();
              }}
            >
              <IconTrash className="editor-asset-overflow-item-icon" />
              Remove from library
            </button>
          )}
          {!canRemove && !inTimeline && (
            <div className="editor-asset-overflow-muted" role="presentation">
              Drag to timeline to add
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const ClipBinInner: React.FC<ClipBinProps> = ({
  videos,
  clipsInTimeline,
  onAddCaption,
  onAddTextClip,
  onAddTextTemplate,
  assetTags = {},
  workspaceFolder = null,
  onLoadFromWorkspace,
  isLoadingAssets = false,
  onAddProjectAssets,
  onIndexProject,
  projectLibraryActions = false,
  onRemoveProjectAsset,
  projectLibraryAssetPaths,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [templateSearchQuery, setTemplateSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeView, setActiveView] = useState<ClipBinView>('all');
  const [assetMenuPath, setAssetMenuPath] = useState<string | null>(null);
  const clipsInTimelineSet = useMemo(
    () => new Set(clipsInTimeline),
    [clipsInTimeline]
  );

  const searchedVideos = useMemo(() => {
    if (!searchQuery.trim()) return videos;
    const q = searchQuery.toLowerCase();
    return videos.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.path.toLowerCase().includes(q) ||
        (v.displayName?.toLowerCase().includes(q) ?? false) ||
        (assetTags[v.path]?.tags ?? []).some((t) =>
          t.toLowerCase().includes(q)
        )
    );
  }, [videos, searchQuery, assetTags]);

  const assetsByKind = useMemo(() => {
    const map: Record<AssetKind, VideoAsset[]> = {
      video: [],
      image: [],
      audio: [],
      other: [],
    };
    for (const v of searchedVideos) {
      map[getAssetKind(v.path)].push(v);
    }
    return map;
  }, [searchedVideos]);

  const filteredAssets = useMemo(() => {
    if (activeView === 'videos') return searchedVideos.filter((v) => getAssetKind(v.path) === 'video');
    if (activeView === 'music') return searchedVideos.filter((v) => getAssetKind(v.path) === 'audio');
    return searchedVideos;
  }, [activeView, searchedVideos]);

  const filteredTemplateCategories = useMemo(() => {
    const q = templateSearchQuery.trim().toLowerCase();
    if (!q) return TEXT_TEMPLATE_CATEGORIES;
    return TEXT_TEMPLATE_CATEGORIES.map((cat) => ({
      ...cat,
      templates: cat.templates.filter(
        (t) =>
          t.label.toLowerCase().includes(q) ||
          t.id.toLowerCase().includes(q) ||
          t.previewText.toLowerCase().includes(q)
      ),
    })).filter((cat) => cat.templates.length > 0);
  }, [templateSearchQuery]);

  const sidebarItems: Array<{
    id: ClipBinView;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'all', label: 'All media', icon: <IconFolder /> },
    { id: 'videos', label: 'Videos', icon: <IconFilm /> },
    { id: 'music', label: 'Music', icon: <IconMusic /> },
    { id: 'text', label: 'Text', icon: <IconFileText /> },
  ];

  return (
    <div className="editor-asset-panel">
      <div className="editor-asset-panel-layout">
        <aside className="editor-asset-sidebar" role="tablist" aria-label="Media sections">
          {sidebarItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeView === item.id}
              className={`editor-asset-sidebar-btn ${activeView === item.id ? 'active' : ''}`}
              title={item.label}
              aria-label={item.label}
              onClick={() => setActiveView(item.id)}
            >
              {item.icon}
            </button>
          ))}
        </aside>

        <div className="editor-asset-panel-main">
          <div className="editor-asset-panel-header">
            <div className="editor-asset-panel-header-main">
              <h3 className="editor-asset-panel-title">Media library</h3>
              <span className="editor-asset-panel-count" aria-live="polite">
                {activeView === 'text' ? 'Text tools' : `${filteredAssets.length} files`}
              </span>
            </div>
          </div>
          {(activeView === 'all' || activeView === 'videos' || activeView === 'music') && (
            <div className="editor-asset-assets-tab editor-asset-assets-tab--with-sidebar">
              <div className="editor-asset-search-toolbar">
                <div className="editor-asset-panel-search">
                  <IconSearch className="editor-clip-bin-search-icon" />
                  <input
                    type="text"
                    className="editor-clip-bin-search-input"
                    placeholder="Search assets…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                {projectLibraryActions && onAddProjectAssets && (
                  <button
                    type="button"
                    className="editor-asset-add-icon-btn"
                    onClick={() => void onAddProjectAssets()}
                    title="Add files to the project library"
                    aria-label="Add files to the project library"
                  >
                    <IconPlus />
                  </button>
                )}
              </div>

              {projectLibraryActions && onIndexProject && (
                <div className="editor-asset-index-row">
                  <button
                    type="button"
                    className="editor-project-lib-btn editor-project-lib-btn--secondary editor-asset-index-btn"
                    onClick={() => void onIndexProject()}
                    title="Queue analysis for videos not yet indexed"
                  >
                    Index
                  </button>
                </div>
              )}

              <div className="editor-asset-groups-scroll">
                {videos.length === 0 ? (
                  <div className="editor-empty-hint editor-clip-bin-empty">
                    {workspaceFolder && onLoadFromWorkspace ? (
                      <button
                        type="button"
                        className="editor-load-workspace-btn"
                        onClick={async () => {
                          setIsLoading(true);
                          try {
                            await onLoadFromWorkspace();
                          } finally {
                            setIsLoading(false);
                          }
                        }}
                        disabled={isLoadingAssets || isLoading}
                      >
                        {isLoadingAssets || isLoading ? (
                          <>
                            <span className="spinner-small" style={{ display: 'inline-block', marginRight: 8 }} />
                            Loading workspace…
                          </>
                        ) : (
                          'Load from workspace'
                        )}
                      </button>
                    ) : (
                      <p>No assets yet. Load media into this workspace or import new files.</p>
                    )}
                  </div>
                ) : filteredAssets.length === 0 ? (
                  <div className="editor-clip-bin-empty editor-empty-hint">
                    <p>No matching assets.</p>
                  </div>
                ) : (
                  (activeView === 'all'
                    ? ASSET_GROUP_ORDER.map(({ kind, label }) => ({
                        key: kind,
                        label,
                        items: assetsByKind[kind],
                      }))
                    : [
                        {
                          key: activeView,
                          label: activeView === 'videos' ? 'Videos' : 'Music',
                          items: filteredAssets,
                        },
                      ]
                  ).map((groupInfo) => {
                    const group = groupInfo.items;
                    if (group.length === 0) return null;
                    const onTimeline = group.filter((g) => clipsInTimelineSet.has(g.path)).length;
                    return (
                      <section key={groupInfo.key} className="editor-asset-group" aria-label={groupInfo.label}>
                        <header className="editor-asset-group-header">
                          <h4 className="editor-asset-group-title">{groupInfo.label}</h4>
                          <span className="editor-asset-group-count" title="On timeline / in group">
                            {onTimeline}/{group.length}
                          </span>
                        </header>
                        <div className="media-grid editor-asset-grid">
                          {group.map((v) => {
                            const inTimeline = clipsInTimelineSet.has(v.path);
                            const canRemoveFromLibrary =
                              Boolean(onRemoveProjectAsset) &&
                              (projectLibraryAssetPaths?.has(v.path) ?? false);
                            const menuOpen = assetMenuPath === v.path;
                            const nameLabel = v.displayName?.trim() ? v.displayName : v.name;
                            return (
                              <div
                                key={v.path}
                                className={`media-item editor-asset-item editor-asset-item-draggable ${inTimeline ? 'editor-clip-in-timeline' : ''}`}
                                draggable
                                onDragStart={(e) => {
                                  if (
                                    (e.target as HTMLElement).closest(
                                      '.editor-asset-video-scrub, .editor-asset-video-scrub-hit'
                                    )
                                  ) {
                                    e.preventDefault();
                                    return;
                                  }
                                  e.dataTransfer.setData('application/x-sam-video-path', v.path);
                                  e.dataTransfer.setData('text/plain', v.name);
                                  e.dataTransfer.effectAllowed = 'copy';
                                }}
                                title={`${nameLabel} — drag to timeline`}
                              >
                                <div className="editor-asset-thumb editor-asset-thumb-wrap">
                                  <AssetThumb path={v.path} />
                                  <AssetOverflowMenu
                                    name={v.name}
                                    inTimeline={inTimeline}
                                    canRemove={canRemoveFromLibrary}
                                    onRemove={
                                      canRemoveFromLibrary
                                        ? () => onRemoveProjectAsset?.(v.path)
                                        : undefined
                                    }
                                    isOpen={menuOpen}
                                    onToggle={() =>
                                      setAssetMenuPath((p) => (p === v.path ? null : v.path))
                                    }
                                    onClose={() => setAssetMenuPath(null)}
                                  />
                                </div>
                                <div className="editor-asset-card-label">
                                  <span className="editor-asset-name" title={nameLabel}>
                                    {getDisplayName(nameLabel)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {activeView === 'text' && (
            <div className="editor-asset-pane editor-asset-pane-stack editor-asset-pane--with-sidebar">
              <div className="editor-asset-pane-note">Add text at the playhead — quick tools or pick a Reels-style template.</div>
              <div className="editor-text-quick-row" role="group" aria-label="Quick add text">
                {onAddCaption && (
                  <button type="button" className="editor-text-quick-pill" onClick={() => void onAddCaption()}>
                    + Caption
                  </button>
                )}
                {onAddTextClip && (
                  <button type="button" className="editor-text-quick-pill" onClick={() => void onAddTextClip()}>
                    + Text
                  </button>
                )}
              </div>
              {onAddTextTemplate && (
                <>
                  <h4 className="editor-text-templates-heading">Templates</h4>
                  <div className="editor-text-template-search-wrap">
                    <IconSearch className="editor-text-template-search-icon" aria-hidden />
                    <input
                      type="search"
                      className="editor-text-template-search-input"
                      placeholder="Filter templates…"
                      value={templateSearchQuery}
                      onChange={(e) => setTemplateSearchQuery(e.target.value)}
                      aria-label="Filter text templates"
                    />
                  </div>
                  <div className="editor-text-template-categories">
                    {filteredTemplateCategories.map((cat) => (
                      <section key={cat.id} className="editor-text-template-category" aria-label={cat.label}>
                        <h5 className="editor-text-template-category-title">{cat.label}</h5>
                        <ul className="editor-text-template-grid">
                          {cat.templates.map((tmpl) => (
                            <li key={tmpl.id} className="editor-text-template-li">
                              <button
                                type="button"
                                className="editor-text-template-card"
                                onClick={() =>
                                  onAddTextTemplate({
                                    config: tmpl.config,
                                    durationSec: tmpl.durationSec,
                                    defaultText: tmpl.defaultText,
                                  })
                                }
                                title={`Add ${tmpl.label} at playhead`}
                              >
                                <div
                                  className={`editor-text-template-preview${
                                    tmpl.config.align === 'left' ? ' editor-text-template-preview--align-left' : ''
                                  }`}
                                  aria-hidden
                                >
                                  <span
                                    className="editor-text-template-preview-label"
                                    style={getTemplatePreviewStyle(tmpl.config)}
                                  >
                                    {tmpl.previewText}
                                  </span>
                                </div>
                                <span className="editor-text-template-name">{tmpl.label}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                    {filteredTemplateCategories.length === 0 ? (
                      <p className="editor-text-template-empty">No templates match.</p>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

export const ClipBin = React.memo(ClipBinInner);
