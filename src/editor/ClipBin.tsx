import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IconSearch, IconCheck, IconPlay } from './EditorIcons';
import { isImageMediaPath, isAudioMediaPath, isVideoMediaPath } from './media-utils';

const BRIDGE_URL = 'http://127.0.0.1:7824';

interface PexelsVideoResult {
  id: number;
  url: string;
  image: string;
  duration: number;
  user: { name: string; url: string };
}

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
  onAddImage?: () => void;
  onAddCaption?: () => void;
  onAddTextClip?: () => void;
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
    setHasError(false);
  }, [path]);

  useEffect(() => {
    if (isImage || isAudio) return;
    const v = videoRef.current;
    if (!v || hasError) return;
    const handleLoaded = () => {
      if (v.duration >= 1) v.currentTime = 1;
    };
    v.addEventListener('loadedmetadata', handleLoaded);
    if (v.readyState >= 1 && v.duration >= 1) v.currentTime = 1;
    return () => v.removeEventListener('loadedmetadata', handleLoaded);
  }, [path, hasError, isImage, isAudio]);

  const url =
    typeof window !== 'undefined' && window.electronAPI?.getFileUrl
      ? window.electronAPI.getFileUrl(path)
      : path;

  const ext = (() => {
    const i = baseName.lastIndexOf('.');
    return i >= 0 ? baseName.slice(i).toUpperCase() : '';
  })();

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
        <span className="editor-asset-audio-icon" aria-hidden>
          <IconPlay />
        </span>
        <span className="editor-asset-audio-label">Audio</span>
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
  onAddImage,
  onAddCaption,
  onAddTextClip,
  assetTags = {},
  workspaceFolder = null,
  onLoadFromWorkspace,
  isLoadingAssets = false,
}) => {
  const [tab, setTab] = useState<'local' | 'pexels'>('local');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [pexelsQuery, setPexelsQuery] = useState('');
  const [pexelsResults, setPexelsResults] = useState<PexelsVideoResult[]>([]);
  const [pexelsLoading, setPexelsLoading] = useState(false);
  const [pexelsError, setPexelsError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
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

  const searchPexels = async () => {
    const q = pexelsQuery.trim();
    if (!q) return;
    setPexelsLoading(true);
    setPexelsError(null);
    try {
      const res = await fetch(
        `${BRIDGE_URL}/api/search-pexels?query=${encodeURIComponent(q)}&per_page=12`
      );
      if (!res.ok) {
        const err = await res.text();
        throw new Error(err || `Search failed: ${res.status}`);
      }
      const data = await res.json();
      setPexelsResults(data.videos ?? []);
    } catch (e) {
      setPexelsError(e instanceof Error ? e.message : String(e));
      setPexelsResults([]);
    } finally {
      setPexelsLoading(false);
    }
  };

  const downloadPexelsVideo = async (videoId: number) => {
    setDownloadingId(videoId);
    try {
      const res = await fetch(`${BRIDGE_URL}/api/download-video`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'pexels', videoId }),
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(err || `Download failed: ${res.status}`);
      }
      const { path: destPath } = await res.json();
      if (destPath && onLoadFromWorkspace) {
        await onLoadFromWorkspace();
      }
    } catch (e) {
      setPexelsError(e instanceof Error ? e.message : String(e));
    } finally {
      setDownloadingId(null);
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="editor-asset-panel">
      <div className="editor-asset-panel-header">
        <h3 className="editor-asset-panel-title">Assets</h3>
        <div className="editor-asset-panel-header-actions">
          <div className="editor-asset-tabs">
            <button
              type="button"
              className={`editor-asset-tab ${tab === 'local' ? 'editor-asset-tab-active' : ''}`}
              onClick={() => setTab('local')}
            >
              Local
            </button>
            <button
              type="button"
              className={`editor-asset-tab ${tab === 'pexels' ? 'editor-asset-tab-active' : ''}`}
              onClick={() => setTab('pexels')}
            >
              Pexels
            </button>
          </div>
          {tab === 'local' && (
            <>
              {onAddCaption && (
                <button
                  type="button"
                  className="editor-add-caption-btn"
                  onClick={onAddCaption}
                  title="Add caption at playhead"
                >
                  + Caption
                </button>
              )}
              {onAddTextClip && (
                <button
                  type="button"
                  className="editor-add-text-btn"
                  onClick={onAddTextClip}
                  title="Add text block at playhead"
                >
                  + Text
                </button>
              )}
              {onAddImage && (
                <button
                  type="button"
                  className="editor-add-image-btn"
                  onClick={onAddImage}
                  title="Add image at playhead"
                >
                  + Image
                </button>
              )}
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
              <span className="editor-asset-panel-count">{videos.length} files</span>
            </>
          )}
        </div>
      </div>

      {tab === 'local' && (
        <>
          <div className="editor-asset-panel-search">
            <IconSearch className="editor-clip-bin-search-icon" />
            <input
              type="text"
              className="editor-clip-bin-search-input"
              placeholder="Search clips..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </>
      )}

      {tab === 'pexels' && (
        <div className="editor-pexels-search">
          <div className="editor-pexels-search-row">
            <IconSearch className="editor-clip-bin-search-icon" />
            <input
              type="text"
              className="editor-clip-bin-search-input"
              placeholder="Search stock footage (e.g. city timelapse, ocean waves)"
              value={pexelsQuery}
              onChange={(e) => {
                setPexelsQuery(e.target.value);
                setPexelsError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && searchPexels()}
            />
            <button
              type="button"
              className="editor-pexels-search-btn"
              onClick={searchPexels}
              disabled={pexelsLoading || !pexelsQuery.trim()}
            >
              {pexelsLoading ? (
                <span className="spinner-small" style={{ display: 'inline-block', width: 14, height: 14 }} />
              ) : (
                'Search'
              )}
            </button>
          </div>
          {pexelsError && (
            <div className="editor-pexels-error">
              {pexelsError.startsWith('Search') || pexelsError.startsWith('Download')
                ? pexelsError
                : `Something went wrong: ${pexelsError}`}
            </div>
          )}
        </div>
      )}

      {tab === 'local' && (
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
                    Loading workspace…
                  </>
                ) : (
                  'Load from workspace'
                )}
              </button>
            ) : (
              <p>No clips yet. Ask SAM to add clips, or open a project to load from your workspace.</p>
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
                title="Drag to timeline to add clip"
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
      )}

      {tab === 'pexels' && (
        <div className="media-grid editor-asset-grid editor-pexels-grid">
          {pexelsResults.length === 0 && !pexelsLoading ? (
            <div className="editor-empty-hint editor-clip-bin-empty">
              <p>
                {pexelsQuery.trim()
                  ? 'No videos found. Try different keywords (e.g. sunset, office, nature).'
                  : 'Search free stock footage (e.g. city timelapse, ocean waves)'}
              </p>
            </div>
          ) : (
            pexelsResults.map((v) => (
              <div
                key={v.id}
                className="media-item editor-asset-item editor-pexels-item"
              >
                <div className="editor-asset-thumb">
                  <div className="media-preview editor-asset-preview editor-asset-preview-image">
                    <img
                      src={v.image}
                      alt=""
                      className="editor-asset-image-thumb"
                    />
                  </div>
                  <span className="editor-pexels-duration">
                    {formatDuration(v.duration)}
                  </span>
                </div>
                <div className="media-info editor-asset-info">
                  <div className="media-name editor-asset-name" title={v.user?.name}>
                    Pexels #{v.id}
                  </div>
                  <button
                    type="button"
                    className="editor-pexels-download-btn"
                    onClick={() => downloadPexelsVideo(v.id)}
                    disabled={downloadingId === v.id}
                  >
                    {downloadingId === v.id ? (
                      <span className="spinner-small" style={{ display: 'inline-block', width: 12, height: 12 }} />
                    ) : (
                      'Download'
                    )}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export const ClipBin = React.memo(ClipBinInner);
