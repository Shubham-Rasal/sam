import React, { useRef, useEffect, useState } from 'react';
import type { StorySegment, SegmentClipSource, SegmentVisualType } from './types';
import { isImageMediaPath } from './media-utils';

const VISUAL_TYPE_LABELS: Record<SegmentVisualType, string> = {
  stock_footage: 'Stock',
  infographic: 'Infographic',
  motion_graphic: 'Motion',
  existing_clip: 'Existing',
};

const SOURCE_LABELS: Record<SegmentClipSource, string> = {
  workspace: 'Workspace',
  pexels: 'Pexels',
  youtube: 'YouTube',
  none: 'Manual',
};

type SegmentStatus = 'ready' | 'downloading' | 'needs' | 'manual';

function getSegmentStatus(segment: StorySegment): SegmentStatus {
  const c = segment.clip;
  if (!c) return 'needs';
  if ((c.source === 'pexels' || c.source === 'youtube') && !c.localPath?.trim()) return 'downloading';
  if (c.source === 'none') return 'manual';
  if (c.source === 'workspace' || c.source === 'pexels' || c.source === 'youtube') return 'ready';
  return 'needs';
}

const STATUS_LABELS: Record<SegmentStatus, string> = {
  ready: 'Ready',
  downloading: 'Downloading…',
  needs: 'Needs footage',
  manual: 'Graphics / manual',
};

interface SegmentCardProps {
  segment: StorySegment;
  /** Used to resolve Pexels/workspace clip paths when `localPath` is missing. */
  workspaceFolder: string | null;
  onUpdate: (updates: Partial<StorySegment>) => void;
  onRemove: () => void;
  onReSource: () => void;
}

/** Absolute path to preview when a clip is sourced (downloaded or workspace file). */
function resolveSegmentClipPreviewPath(
  clip: NonNullable<StorySegment['clip']>,
  workspaceFolder: string | null
): string | null {
  const direct = clip.localPath?.trim();
  if (direct) return direct;
  if (!workspaceFolder || !clip.filename?.trim()) return null;
  const ws = workspaceFolder.replace(/[/\\]+$/, '');
  const fn = clip.filename.trim().replace(/^[/\\]+/, '');
  if (clip.source === 'pexels' || clip.source === 'youtube') {
    return `${ws}/footage/auto/${fn}`;
  }
  if (clip.source === 'workspace') {
    return `${ws}/${fn}`;
  }
  return null;
}

function ClipThumb({ path, label }: { path: string; label?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasError, setHasError] = useState(false);
  const baseName = path.split(/[/\\]/).pop() ?? path;
  const isImage =
    (typeof window !== 'undefined' &&
      typeof window.electronAPI?.isImage === 'function' &&
      window.electronAPI.isImage(baseName)) ||
    isImageMediaPath(path);

  useEffect(() => {
    if (isImage) return;
    const v = videoRef.current;
    if (!v || hasError) return;
    const handleLoaded = () => {
      if (v.duration >= 1) v.currentTime = 1;
    };
    v.addEventListener('loadedmetadata', handleLoaded);
    if (v.readyState >= 1 && v.duration >= 1) v.currentTime = 1;
    return () => v.removeEventListener('loadedmetadata', handleLoaded);
  }, [path, hasError, isImage]);

  const url =
    typeof window !== 'undefined' && window.electronAPI?.getFileUrl
      ? window.electronAPI.getFileUrl(path)
      : path;

  const alt = label ? `Preview: ${label}` : 'Clip preview';

  if (isImage) {
    return (
      <div className="story-segment-thumb story-segment-thumb-image">
        <img src={url} alt={alt} />
      </div>
    );
  }

  return (
    <div className="story-segment-thumb" role="img" aria-label={alt}>
      {!hasError && (
        <video
          ref={videoRef}
          src={url}
          muted
          preload="metadata"
          playsInline
          onError={() => setHasError(true)}
        />
      )}
      {hasError && <span className="story-segment-thumb-fallback">No preview</span>}
    </div>
  );
}

function sourceAccentClass(segment: StorySegment): string {
  const src = segment.clip?.source;
  if (src === 'workspace') return 'story-segment-card--accent-workspace';
  if (src === 'pexels') return 'story-segment-card--accent-pexels';
  if (src === 'youtube') return 'story-segment-card--accent-youtube';
  if (src === 'none') return 'story-segment-card--accent-manual';
  return 'story-segment-card--accent-none';
}

export const SegmentCard: React.FC<SegmentCardProps> = ({
  segment,
  workspaceFolder,
  onUpdate,
  onRemove,
  onReSource,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const status = getSegmentStatus(segment);
  const accent = sourceAccentClass(segment);

  const previewPath =
    segment.clip != null ? resolveSegmentClipPreviewPath(segment.clip, workspaceFolder) : null;

  return (
    <div className={`story-segment-card ${accent}`}>
      <div className="story-segment-card-inner">
        <div className="story-segment-top">
          <div className="story-segment-meta">
            <span className="story-segment-id">{segment.id}</span>
            <span className="story-segment-time">
              {segment.startTime} – {segment.endTime}
            </span>
            <span className={`story-segment-visual-badge story-visual-${segment.visualType}`}>
              {VISUAL_TYPE_LABELS[segment.visualType]}
            </span>
            {segment.clip && (
              <span className="story-segment-source-pill">{SOURCE_LABELS[segment.clip.source]}</span>
            )}
            <span
              className={`story-segment-status story-segment-status--${status}`}
              title="Clip sourcing status"
            >
              {STATUS_LABELS[status]}
            </span>
          </div>
        </div>

        {previewPath && (
          <div className="story-segment-media-hero" aria-label="Clip preview">
            <ClipThumb path={previewPath} label={segment.topic} />
            {segment.clip?.filename && (
              <span className="story-segment-filename" title={previewPath}>
                {segment.clip.filename}
              </span>
            )}
          </div>
        )}

        <div className="story-segment-body-rich">
          <h3 className="story-segment-topic-title">{segment.topic}</h3>

          {segment.scriptText && (
            <blockquote className="story-segment-script-quote">
              <span className="story-segment-script-label">Script</span>
              {segment.scriptText}
            </blockquote>
          )}

          {segment.overlay?.text && (
            <div className="story-segment-overlay-badge">
              <span className="story-segment-overlay-label">On-screen</span>
              <span>&quot;{segment.overlay.text}&quot;</span>
              {segment.overlay.position && (
                <span className="story-segment-overlay-pos"> · {segment.overlay.position}</span>
              )}
            </div>
          )}

          {segment.notes && (
            <div className="story-segment-notes-rich">
              <span className="story-segment-notes-label">Notes</span>
              {segment.notes}
            </div>
          )}

          {isEditing && (
            <div className="story-segment-edit-fields">
              <label>
                Topic
                <input
                  type="text"
                  value={segment.topic}
                  onChange={(e) => onUpdate({ topic: e.target.value })}
                />
              </label>
              <label>
                Search query
                <input
                  type="text"
                  value={segment.searchQuery}
                  onChange={(e) => onUpdate({ searchQuery: e.target.value })}
                />
              </label>
              <label>
                Notes
                <input
                  type="text"
                  value={segment.notes}
                  onChange={(e) => onUpdate({ notes: e.target.value })}
                />
              </label>
            </div>
          )}
        </div>
      </div>

      <div className="story-segment-actions">
        <button type="button" className="story-segment-btn" onClick={() => setIsEditing((e) => !e)}>
          {isEditing ? 'Done' : 'Edit'}
        </button>
        <button type="button" className="story-segment-btn" onClick={onReSource}>
          Find new footage
        </button>
        <button type="button" className="story-segment-btn story-segment-btn-danger" onClick={onRemove}>
          Delete
        </button>
      </div>
    </div>
  );
};
