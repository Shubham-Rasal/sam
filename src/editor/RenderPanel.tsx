import React from 'react';
import type { EditSpec, RenderProgress } from './types';
import { IconPlay, IconLoader } from './EditorIcons';

interface RenderPanelProps {
  spec: EditSpec;
  progress: RenderProgress;
  onRender: () => void;
  onCancel: () => void;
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

  const canRender = spec.clips.length > 0 && !isProcessing;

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
          <span className={`editor-status-badge editor-status-${progress.status}`}>
            {progress.status}
          </span>
          {progress.message && (
            <span className="editor-status-message">{progress.message}</span>
          )}
          {isProcessing && (
            <div className="editor-progress-bar">
              <div
                className={`editor-progress-fill ${isProcessing ? 'editor-progress-animated' : ''}`}
                style={{ width: `${progress.progress}%` }}
              />
            </div>
          )}
          {progress.outputPath && progress.status === 'completed' && (
            <p className="editor-output-path">
              Saved to: <code>{progress.outputPath}</code>
            </p>
          )}
          {progress.error && (
            <p className="editor-render-error">{progress.error}</p>
          )}
        </div>
      )}
    </div>
  );
};
