import React from 'react';
import { fileName } from '../shell/Footage';
import type { RenderProgress } from './types';

const ACTIVE: Record<string, string> = {
  queued: 'Getting ready…',
  processing: 'Working…',
  remotion_rendering: 'Drawing the frames…',
  ffmpeg_processing: 'Putting it together…',
  uploading: 'Uploading…',
};

interface ExportProgressDialogProps {
  progress: RenderProgress;
  onDismiss: () => void;
  onCancelRender: () => void;
}

export function ExportProgressDialog({ progress, onDismiss, onCancelRender }: ExportProgressDialogProps) {
  if (progress.status === 'idle') return null;
  const step = ACTIVE[progress.status];
  const percent = Math.round(Math.max(0, Math.min(100, progress.progress)));
  const path = progress.status === 'completed' ? progress.outputPath : undefined;
  const failed = progress.status === 'failed';

  return (
    <div className="sam-overlay">
      <div className="sam-dialog" role="alertdialog" aria-modal="true" aria-labelledby="sam-progress-title" aria-busy={Boolean(step)}>
        <h2 id="sam-progress-title">
          {step ? 'Exporting' : failed ? 'The export failed' : progress.status === 'cancelled' ? 'Export stopped' : 'Your video is ready'}
        </h2>
        <p aria-live="polite">
          {step ?? (failed ? (progress.error ?? 'Something went wrong. Nothing was saved.') : path ? fileName(path) : 'Nothing was saved.')}
        </p>
        {step && (
          <div className="sam-progress" role="progressbar" aria-label="Export" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${percent}%` }} />
          </div>
        )}
        <footer>
          {step ? (
            <button type="button" className="sam-button" onClick={onCancelRender}>
              Stop
            </button>
          ) : (
            <>
              {path && (
                <button type="button" className="sam-button" onClick={() => void window.electronAPI.editor?.showItemInFolder?.(path)}>
                  Show in Finder
                </button>
              )}
              <button type="button" className="sam-button is-primary" onClick={onDismiss}>
                Done
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
