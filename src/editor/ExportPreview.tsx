import React from 'react';
import type { EditSpec, AspectRatioId } from './types';
import { ASPECT_RATIO_PRESETS } from './types';

const OUTPUT_FPS = 30;

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

function getFileName(path: string): string {
  const sep = path.includes('\\') ? '\\' : '/';
  const parts = path.split(sep);
  return parts[parts.length - 1] || path;
}

interface ExportPreviewProps {
  spec: EditSpec;
  totalDuration: number;
  inPoint?: number | null;
  outPoint?: number | null;
  aspectRatio?: AspectRatioId;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ExportPreview: React.FC<ExportPreviewProps> = ({
  spec,
  totalDuration,
  inPoint = null,
  outPoint = null,
  aspectRatio = '16:9',
  onConfirm,
  onCancel,
}) => {
  const preset = ASPECT_RATIO_PRESETS[aspectRatio];
  const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
  const exportDuration = hasRange ? outPoint - inPoint : totalDuration;

  return (
    <div className="editor-export-preview-overlay">
      <div className="editor-export-preview">
        <h3 className="editor-export-preview-title">Export Preview</h3>
        <p className="editor-export-preview-subtitle">
          Review what will be rendered before exporting
        </p>

        <div className="editor-export-preview-summary">
          {hasRange && (
            <div className="editor-export-preview-row editor-export-preview-range">
              <span className="editor-export-preview-label">Export range</span>
              <span className="editor-export-preview-value">
                {formatDuration(inPoint)} – {formatDuration(outPoint)}
              </span>
            </div>
          )}
          <div className="editor-export-preview-row">
            <span className="editor-export-preview-label">
              {hasRange ? 'Export duration' : 'Total duration'}
            </span>
            <span className="editor-export-preview-value">
              {formatDuration(exportDuration)}
            </span>
          </div>
          <div className="editor-export-preview-row">
            <span className="editor-export-preview-label">Frame rate</span>
            <span className="editor-export-preview-value">{OUTPUT_FPS} fps</span>
          </div>
          <div className="editor-export-preview-row">
            <span className="editor-export-preview-label">Resolution</span>
            <span className="editor-export-preview-value">
              {preset.width} × {preset.height} ({preset.label})
            </span>
          </div>
          <div className="editor-export-preview-row">
            <span className="editor-export-preview-label">Clips</span>
            <span className="editor-export-preview-value">{spec.clips.length}</span>
          </div>
          {(spec.captions?.length > 0 || spec.overlays?.length > 0) && (
            <div className="editor-export-preview-row">
              <span className="editor-export-preview-label">Captions / overlays</span>
              <span className="editor-export-preview-value">
                {(spec.captions?.length || 0) + (spec.overlays?.length || 0)}
              </span>
            </div>
          )}
        </div>

        <div className="editor-export-preview-clips">
          <h4 className="editor-export-preview-clips-title">Clip sequence</h4>
          <div className="editor-export-preview-clips-list">
            {spec.clips.map((clip, i) => {
              const duration = clip.end - clip.start;
              return (
                <div key={clip.id} className="editor-export-preview-clip">
                  <span className="editor-export-preview-clip-index">{i + 1}.</span>
                  <span className="editor-export-preview-clip-name" title={clip.videoPath}>
                    {getFileName(clip.videoPath)}
                  </span>
                  <span className="editor-export-preview-clip-duration">
                    {formatDuration(duration)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="editor-export-preview-actions">
          <button
            type="button"
            className="editor-export-preview-btn editor-export-preview-cancel"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="editor-export-preview-btn editor-export-preview-confirm"
            onClick={onConfirm}
          >
            Export
          </button>
        </div>
      </div>
    </div>
  );
};
