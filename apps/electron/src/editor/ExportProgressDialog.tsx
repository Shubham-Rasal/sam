import React from 'react';
import type { RenderProgress } from './types';
import { IconLoader } from './EditorIcons';

function getFileName(path: string): string {
  const sep = path.includes('\\') ? '\\' : '/';
  const parts = path.split(sep);
  return parts[parts.length - 1] || path;
}

function formatStatus(status: string): string {
  const map: Record<string, string> = {
    queued: 'Preparing…',
    processing: 'Processing…',
    remotion_rendering: 'Rendering…',
    ffmpeg_processing: 'Encoding…',
    uploading: 'Uploading…',
    completed: 'Export complete',
    failed: 'Export failed',
    cancelled: 'Cancelled',
    idle: '',
  };
  return map[status] ?? status;
}

function isActiveExport(status: string): boolean {
  return (
    status === 'queued' ||
    status === 'processing' ||
    status === 'remotion_rendering' ||
    status === 'ffmpeg_processing' ||
    status === 'uploading'
  );
}

interface ExportProgressDialogProps {
  progress: RenderProgress;
  onDismiss: () => void;
  onCancelRender: () => void;
}

export const ExportProgressDialog: React.FC<ExportProgressDialogProps> = ({
  progress,
  onDismiss,
  onCancelRender,
}) => {
  if (progress.status === 'idle') return null;

  const active = isActiveExport(progress.status);
  const pct = Math.max(0, Math.min(100, progress.progress));
  const isDone = progress.status === 'completed' && progress.outputPath;
  const isFailed = progress.status === 'failed';
  const isCancelled = progress.status === 'cancelled';

  const handleShowInFolder = () => {
    if (progress.outputPath && window.electronAPI?.editor?.showItemInFolder) {
      window.electronAPI.editor.showItemInFolder(progress.outputPath);
    }
  };

  return (
    <div
      className="editor-export-progress-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="export-progress-title"
      aria-busy={active}
    >
      <div className="editor-export-progress-card">
        <h3 id="export-progress-title" className="editor-export-progress-title">
          {isDone ? 'Video exported' : isFailed ? 'Could not export' : isCancelled ? 'Export stopped' : 'Exporting video'}
        </h3>
        <p className="editor-export-progress-subtitle" aria-live="polite">
          {active ? (
            <>
              <span className="editor-export-progress-status">{formatStatus(progress.status)}</span>
              {progress.message ? (
                <span className="editor-export-progress-message"> — {progress.message}</span>
              ) : null}
            </>
          ) : isFailed ? (
            <span className="editor-export-progress-error">
              {progress.error ?? 'Something went wrong during export.'}
            </span>
          ) : isCancelled ? (
            <span>Export was cancelled.</span>
          ) : isDone ? (
            <span>Saved to your chosen location.</span>
          ) : null}
        </p>

        {active && (
          <div className="editor-export-progress-bar-wrap">
            <div className="editor-progress-bar editor-export-progress-bar" aria-hidden="true">
              <div
                className="editor-progress-fill editor-progress-animated"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="editor-export-progress-meta">
              <span className="editor-export-progress-percent">{Math.round(pct)}%</span>
              <IconLoader className="editor-render-spinner editor-export-progress-spinner" aria-hidden="true" />
            </div>
          </div>
        )}

        {isDone && progress.outputPath && (
          <p className="editor-export-progress-path" title={progress.outputPath}>
            <code>{getFileName(progress.outputPath)}</code>
          </p>
        )}

        <div className="editor-export-progress-actions">
          {active ? (
            <button
              type="button"
              className="editor-export-progress-btn editor-export-progress-btn-secondary"
              onClick={() => {
                onCancelRender();
              }}
            >
              Cancel export
            </button>
          ) : (
            <>
              {isDone && (
                <button
                  type="button"
                  className="editor-export-progress-btn editor-export-progress-btn-secondary"
                  onClick={handleShowInFolder}
                >
                  Show in folder
                </button>
              )}
              <button
                type="button"
                className="editor-export-progress-btn editor-export-progress-btn-primary"
                onClick={onDismiss}
              >
                {isFailed || isCancelled ? 'Close' : 'Done'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
