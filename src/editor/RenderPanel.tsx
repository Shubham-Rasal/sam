import React from 'react';
import type { EditSpec, RenderProgress } from './types';
import { IconPlay, IconLoader } from './EditorIcons';

interface RenderPanelProps {
  spec: EditSpec;
  progress: RenderProgress;
  onRender: () => void;
  onCancel: () => void;
}

function getFileName(path: string): string {
  const sep = path.includes('\\') ? '\\' : '/';
  const parts = path.split(sep);
  return parts[parts.length - 1] || path;
}

function formatStatus(status: string): string {
  const map: Record<string, string> = {
    queued: 'Queued',
    processing: 'Processing…',
    remotion_rendering: 'Rendering…',
    ffmpeg_processing: 'Encoding…',
    uploading: 'Uploading…',
    completed: 'Done',
    failed: 'Failed',
    cancelled: 'Cancelled',
    idle: 'Idle',
  };
  return map[status] ?? status;
}

export const RenderPanel: React.FC<RenderPanelProps> = ({
  spec,
  progress,
  onRender,
  onCancel,
}) => {
  const isProcessing =
    progress.status === 'queued' ||
    progress.status === 'processing' ||
    progress.status === 'remotion_rendering' ||
    progress.status === 'ffmpeg_processing' ||
    progress.status === 'uploading';

  const hasRenderableContent =
    spec.clips.length > 0 ||
    (spec.audioClips?.length ?? 0) > 0 ||
    (spec.textClips?.length ?? 0) > 0 ||
    spec.captions.length > 0 ||
    spec.overlays.length > 0;
  const canRender = hasRenderableContent && !isProcessing;
  const isCompleted = progress.status === 'completed' && progress.outputPath;

  const handleOpenInFinder = () => {
    if (progress.outputPath && window.electronAPI?.editor?.showItemInFolder) {
      window.electronAPI.editor.showItemInFolder(progress.outputPath);
    }
  };

  return (
    <div className="editor-render-panel">
      <h3 className="editor-panel-title">Render</h3>
      <div className="editor-render-controls">
        <button
          type="button"
          className="editor-render-btn"
          onClick={onRender}
          disabled={!canRender}
        >
          <span className="editor-render-btn-icon">
            {isProcessing ? (
              <IconLoader className="editor-render-spinner" />
            ) : (
              <IconPlay />
            )}
          </span>
          {isProcessing ? 'Rendering…' : 'Render Video'}
        </button>
        {isProcessing && (
          <button
            type="button"
            className="editor-cancel-btn"
            onClick={onCancel}
          >
            Cancel
          </button>
        )}
      </div>
      {progress.status !== 'idle' && (
        <div className="editor-render-status">
          <div className="editor-render-status-header">
            <span className={`editor-status-badge editor-status-${progress.status}`}>
              {formatStatus(progress.status)}
            </span>
            {progress.message && (
              <span className="editor-status-message">{progress.message}</span>
            )}
          </div>
          {isProcessing && (
            <div className="editor-progress-bar">
              <div
                className="editor-progress-fill editor-progress-animated"
                style={{ width: `${Math.max(0, Math.min(100, progress.progress))}%` }}
              />
            </div>
          )}
          {isCompleted && (
            <div className="editor-render-completed">
              <p className="editor-output-path" title={progress.outputPath}>
                <span className="editor-output-label">Saved:</span>{' '}
                <code>{getFileName(progress.outputPath!)}</code>
              </p>
              <button
                type="button"
                className="editor-open-in-finder-btn"
                onClick={handleOpenInFinder}
              >
                Show in Folder
              </button>
            </div>
          )}
          {progress.error && (
            <p className="editor-render-error">{progress.error}</p>
          )}
        </div>
      )}
    </div>
  );
};
