import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconSearch,
  IconPlay,
  IconTrash,
  IconMoreVertical,
  IconMusic,
  IconPlus,
} from './EditorIcons';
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

const TRANSITION_PRESETS: Array<{ id: string; label: string; description: string }> = [
  { id: 'crossfade', label: 'Crossfade', description: 'A clean dissolve between adjacent clips.' },
  { id: 'fade', label: 'Fade', description: 'A softer opacity-based transition for calmer pacing.' },
  { id: 'slide_left', label: 'Slide', description: 'Directional movement for snappier scene changes.' },
  { id: 'wipe_right', label: 'Wipe', description: 'A more graphic cut for intentional section breaks.' },
  { id: 'zoom', label: 'Zoom', description: 'Push in or out to add energy between beats.' },
  { id: 'rotate', label: 'Rotate', description: 'A stylized transition for more expressive edits.' },
];

function formatMediaDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.floor(seconds % 60);
  const totalMin = Math.floor(seconds / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const AssetThumb: React.FC<{ path: string }> = ({ path }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioDurRef = useRef<HTMLAudioElement>(null);
  const [hasError, setHasError] = useState(false);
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
    setHasError(false);
    setDurationSec(null);
  }, [path]);

  useEffect(() => {
    if (isImage || isAudio) return;
    const v = videoRef.current;
    if (!v || hasError) return;
    const handleLoaded = () => {
      if (Number.isFinite(v.duration) && v.duration > 0) {
        setDurationSec(v.duration);
      }
      if (v.duration >= 1) v.currentTime = 1;
    };
    v.addEventListener('loadedmetadata', handleLoaded);
    if (v.readyState >= 1 && v.duration >= 1) v.currentTime = 1;
    return () => v.removeEventListener('loadedmetadata', handleLoaded);
  }, [path, hasError, isImage, isAudio]);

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
      {hasError && (
        <span className="editor-clip-thumb-fallback editor-clip-thumb-fallback-visible">
          <IconPlay />
        </span>
      )}
      {durationLabel ? (
        <span className="editor-asset-duration-badge">{durationLabel}</span>
      ) : null}
    </div>
  );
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

  return (
    <div className="editor-asset-panel">
      <div className="editor-asset-panel-header">
        <div className="editor-asset-panel-header-main">
          <h3 className="editor-asset-panel-title">Project</h3>
          <span className="editor-asset-panel-count" aria-live="polite">
            {activeTab === 'assets' ? `${videos.length} files` : activeTab === 'text' ? 'Text tools' : 'Transition presets'}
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
        <div className="editor-asset-assets-tab">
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

          {(onAddImage || onAddAudio) && (
            <div className="editor-asset-quick-actions">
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
            ) : searchedVideos.length === 0 ? (
              <div className="editor-clip-bin-empty editor-empty-hint">
                <p>No matching assets.</p>
              </div>
            ) : (
              ASSET_GROUP_ORDER.map(({ kind, label }) => {
                const group = assetsByKind[kind];
                if (group.length === 0) return null;
                const onTimeline = group.filter((g) => clipsInTimelineSet.has(g.path)).length;
                return (
                  <section key={kind} className="editor-asset-group" aria-label={label}>
                    <header className="editor-asset-group-header">
                      <h4 className="editor-asset-group-title">{label}</h4>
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
