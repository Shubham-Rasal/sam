import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IconSearch, IconCheck, IconPlay } from './EditorIcons';
import { isImageMediaPath } from './media-utils';

export interface VideoAsset {
  path: string;
  name: string;
  size?: number;
}

export interface AssetTags {
  tags?: string[];
  caption?: string | null;
  status?: string | null;
}

interface ClipBinProps {
  videos: VideoAsset[];
  clipsInTimeline: string[];
  onAddAudio?: () => void;
  assetTags?: Record<string, AssetTags>;
  workspaceFolder?: string | null;
  onLoadFromWorkspace?: () => Promise<void>;
  isLoadingAssets?: boolean;
}

function formatSize(bytes?: number): string {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getDisplayName(name: string): string {
  return name.length > 28 ? name.slice(0, 25) + '…' : name;
}

const AssetThumb: React.FC<{ path: string }> = ({ path }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hasError, setHasError] = useState(false);
  const baseName = path.split(/[/\\]/).pop() ?? path;
  const isImage =
    (typeof window !== 'undefined' &&
      typeof window.electronAPI?.isImage === 'function' &&
      window.electronAPI.isImage(baseName)) ||
    isImageMediaPath(path);

  useEffect(() => {
    setHasError(false);
  }, [path]);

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

  if (isImage) {
    return (
      <div className="media-preview editor-asset-preview editor-asset-preview-image">
        <img src={url} alt="" className="editor-asset-image-thumb" />
      </div>
    );
  }

  return (
    <div className="media-preview editor-asset-preview">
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
      <div className="play-overlay">
        <IconPlay />
      </div>
      {hasError && (
        <span className="editor-clip-thumb-fallback editor-clip-thumb-fallback-visible">
          <IconPlay />
        </span>
      )}
    </div>
  );
};

const ClipBinInner: React.FC<ClipBinProps> = ({
  videos,
  clipsInTimeline,
  onAddAudio,
  assetTags = {},
  workspaceFolder = null,
  onLoadFromWorkspace,
  isLoadingAssets = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const clipsInTimelineSet = useMemo(
    () => new Set(clipsInTimeline),
    [clipsInTimeline]
  );

  const filteredVideos = useMemo(() => {
    if (!searchQuery.trim()) return videos;
    const q = searchQuery.toLowerCase();
    return videos.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.path.toLowerCase().includes(q) ||
        (assetTags[v.path]?.tags ?? []).some((t) =>
          t.toLowerCase().includes(q)
        )
    );
  }, [videos, searchQuery, assetTags]);

  return (
    <div className="editor-asset-panel">
      <div className="editor-asset-panel-header">
        <h3 className="editor-asset-panel-title">Assets</h3>
        <div className="editor-asset-panel-header-actions">
          {onAddAudio && (
            <button
              type="button"
              className="editor-add-audio-btn"
              onClick={onAddAudio}
              title="Add audio file at playhead"
            >
              + Audio
            </button>
          )}
          <span className="editor-asset-panel-count">{videos.length} media</span>
        </div>
      </div>
      <div className="editor-asset-panel-search">
        <IconSearch className="editor-clip-bin-search-icon" />
        <input
          type="text"
          className="editor-clip-bin-search-input"
          placeholder="Search assets..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>
      <div className="media-grid editor-asset-grid">
        {filteredVideos.length === 0 ? (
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
                    Loading…
                  </>
                ) : (
                  'Load from workspace'
                )}
              </button>
            ) : (
              <p>Add clips via the agent or load from workspace</p>
            )}
          </div>
        ) : (
          filteredVideos.map((v) => {
            const inTimeline = clipsInTimelineSet.has(v.path);
            const tags = assetTags[v.path]?.tags ?? [];
            return (
              <div
                key={v.path}
                className={`media-item editor-asset-item editor-asset-item-draggable ${inTimeline ? 'editor-clip-in-timeline' : ''}`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-sam-video-path', v.path);
                  e.dataTransfer.setData('text/plain', v.name);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                title="Drag to timeline to add"
              >
                <div className="editor-asset-thumb">
                  <AssetThumb path={v.path} />
                </div>
                <div className="media-info editor-asset-info">
                  <div className="media-name editor-asset-name" title={v.name}>
                    {getDisplayName(v.name)}
                  </div>
                  <div className="media-meta editor-asset-meta">
                    {v.size != null && <span>{formatSize(v.size)}</span>}
                    {inTimeline && (
                    <span className="editor-asset-in-timeline">
                      <IconCheck className="editor-asset-in-timeline-icon" />
                      In timeline
                    </span>
                  )}
                  </div>
                  {tags.length > 0 && (
                    <div className="media-tags editor-asset-tags">
                      {tags.slice(0, 2).map((tag) => (
                        <span key={tag} className="tag">
                          {tag}
                        </span>
                      ))}
                      {tags.length > 2 && (
                        <span className="tag-more">+{tags.length - 2}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export const ClipBin = React.memo(ClipBinInner);
