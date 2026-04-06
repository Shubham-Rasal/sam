import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IconSearch, IconCheck, IconPlay, IconTrash } from './EditorIcons';
import { isImageMediaPath, isAudioMediaPath, isVideoMediaPath } from './media-utils';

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
  onAddAudio?: () => void;
  onAddImage?: () => void;
  onAddCaption?: () => void;
  onAddTextClip?: () => void;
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

type ClipBinTab = 'assets' | 'text' | 'transitions';
type AssetFilter = 'all' | 'video' | 'image' | 'audio';

const TRANSITION_PRESETS: Array<{ id: string; label: string; description: string }> = [
  { id: 'crossfade', label: 'Crossfade', description: 'A clean dissolve between adjacent clips.' },
  { id: 'fade', label: 'Fade', description: 'A softer opacity-based transition for calmer pacing.' },
  { id: 'slide_left', label: 'Slide', description: 'Directional movement for snappier scene changes.' },
  { id: 'wipe_right', label: 'Wipe', description: 'A more graphic cut for intentional section breaks.' },
  { id: 'zoom', label: 'Zoom', description: 'Push in or out to add energy between beats.' },
  { id: 'rotate', label: 'Rotate', description: 'A stylized transition for more expressive edits.' },
];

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
  onAddProjectAssets,
  onIndexProject,
  projectLibraryActions = false,
  onRemoveProjectAsset,
  projectLibraryAssetPaths,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<ClipBinTab>('assets');
  const [assetFilter, setAssetFilter] = useState<AssetFilter>('all');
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

  const assetCounts = useMemo(
    () => ({
      all: videos.length,
      video: videos.filter((v) => isVideoMediaPath(v.path)).length,
      image: videos.filter((v) => isImageMediaPath(v.path)).length,
      audio: videos.filter((v) => isAudioMediaPath(v.path)).length,
    }),
    [videos]
  );

  const filteredVideos = useMemo(() => {
    if (assetFilter === 'all') return searchedVideos;
    return searchedVideos.filter((v) => {
      if (assetFilter === 'video') return isVideoMediaPath(v.path);
      if (assetFilter === 'image') return isImageMediaPath(v.path);
      return isAudioMediaPath(v.path);
    });
  }, [searchedVideos, assetFilter]);

  const currentAssetCount =
    assetFilter === 'all'
      ? videos.length
      : assetFilter === 'video'
        ? assetCounts.video
        : assetFilter === 'image'
          ? assetCounts.image
          : assetCounts.audio;

  return (
    <div className="editor-asset-panel">
      <div className="editor-asset-panel-header">
        <div className="editor-asset-panel-header-main">
          <h3 className="editor-asset-panel-title">Project</h3>
          <span className="editor-asset-panel-count" aria-live="polite">
            {activeTab === 'assets' ? `${currentAssetCount} files` : activeTab === 'text' ? 'Text tools' : 'Transition presets'}
          </span>
        </div>
        <div className="editor-asset-panel-tabs" role="tablist" aria-label="Asset panel sections">
          {(['assets', 'text', 'transitions'] as ClipBinTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              className={`editor-asset-panel-tab ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab === 'assets' ? 'Assets' : tab === 'text' ? 'Text' : 'Transitions'}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'assets' && (
        <>
          <div className="editor-asset-filter-tabs" role="tablist" aria-label="Asset types">
            {([
              ['all', `All (${assetCounts.all})`],
              ['video', `Video (${assetCounts.video})`],
              ['image', `Image (${assetCounts.image})`],
              ['audio', `Audio (${assetCounts.audio})`],
            ] as Array<[AssetFilter, string]>).map(([filter, label]) => (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={assetFilter === filter}
                className={`editor-asset-filter-tab ${assetFilter === filter ? 'active' : ''}`}
                onClick={() => setAssetFilter(filter)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="editor-asset-panel-search">
            <IconSearch className="editor-clip-bin-search-icon" />
            <input
              type="text"
              className="editor-clip-bin-search-input"
              placeholder={`Search ${assetFilter === 'all' ? 'assets' : assetFilter}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="editor-asset-quick-actions">
            {projectLibraryActions && onAddProjectAssets && onIndexProject && (
              <>
                <button
                  type="button"
                  className="editor-project-lib-btn"
                  onClick={() => void onAddProjectAssets()}
                  title="Add files to the project library"
                >
                  Add files
                </button>
                <button
                  type="button"
                  className="editor-project-lib-btn editor-project-lib-btn--secondary"
                  onClick={() => void onIndexProject()}
                  title="Queue analysis for videos not yet indexed"
                >
                  Index
                </button>
              </>
            )}
            {onAddImage && (
              <button
                type="button"
                className="editor-add-image-btn"
                onClick={() => void onAddImage()}
                title="Add image at playhead"
              >
                + Image
              </button>
            )}
            {onAddAudio && (
              <button
                type="button"
                className="editor-add-audio-btn"
                onClick={() => void onAddAudio()}
                title="Add audio file at playhead"
              >
                + Audio
              </button>
            )}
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
            ) : (
              filteredVideos.map((v) => {
                const inTimeline = clipsInTimelineSet.has(v.path);
                const tags = assetTags[v.path]?.tags ?? [];
                const canRemoveFromLibrary =
                  Boolean(onRemoveProjectAsset) &&
                  (projectLibraryAssetPaths?.has(v.path) ?? false);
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
                    <div className="editor-asset-thumb editor-asset-thumb-wrap">
                      <AssetThumb path={v.path} />
                      {canRemoveFromLibrary && (
                        <button
                          type="button"
                          className="editor-asset-remove-btn"
                          title="Remove from project library"
                          aria-label={`Remove ${v.name} from project library`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            void onRemoveProjectAsset?.(v.path);
                          }}
                        >
                          <IconTrash />
                        </button>
                      )}
                    </div>
                    <div className="media-info editor-asset-info">
                      <div className="media-name editor-asset-name" title={v.name}>
                        {getDisplayName(v.displayName?.trim() ? v.displayName : v.name)}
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
        </>
      )}

      {activeTab === 'text' && (
        <div className="editor-asset-pane editor-asset-pane-stack">
          <div className="editor-asset-pane-note">Add text elements directly at the playhead.</div>
          <div className="editor-text-tool-grid">
            {onAddCaption && (
              <button type="button" className="editor-text-tool-card" onClick={() => void onAddCaption()}>
                <span className="editor-text-tool-card-title">Caption</span>
                <span className="editor-text-tool-card-desc">Timed subtitle-style caption block.</span>
              </button>
            )}
            {onAddTextClip && (
              <button type="button" className="editor-text-tool-card" onClick={() => void onAddTextClip()}>
                <span className="editor-text-tool-card-title">Text</span>
                <span className="editor-text-tool-card-desc">Free-positioned text layer for titles or callouts.</span>
              </button>
            )}
          </div>
        </div>
      )}

      {activeTab === 'transitions' && (
        <div className="editor-asset-pane editor-asset-pane-stack">
          <div className="editor-asset-pane-note">
            Select a clip, then use the Properties panel to apply one of these transition styles.
          </div>
          <div className="editor-transition-list">
            {TRANSITION_PRESETS.map((preset) => (
              <div key={preset.id} className="editor-transition-card">
                <div className="editor-transition-card-title">{preset.label}</div>
                <div className="editor-transition-card-desc">{preset.description}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const ClipBin = React.memo(ClipBinInner);
