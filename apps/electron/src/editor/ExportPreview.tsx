import React, { useMemo, useState } from 'react';
import type { EditSpec, AspectRatioId, ExportFormatId } from './types';
import { ASPECT_RATIO_PRESETS, EXPORT_FORMAT_PRESETS } from './types';
const OUTPUT_FPS = 30;

export type ExportConfirmPayload =
  | { kind: 'video'; width: number; height: number }
  | { kind: 'timeline-xml'; width: number; height: number };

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

/** Preset id: social / custom video renders, or timeline XML for Resolve / FCP. */
export type ExportPresetId = ExportFormatId | 'timeline-xml';

interface ExportPreviewProps {
  spec: EditSpec;
  totalDuration: number;
  inPoint?: number | null;
  outPoint?: number | null;
  aspectRatio?: AspectRatioId;
  outputAudioGain: number;
  onConfirm: (payload: ExportConfirmPayload) => void;
  onCancel: () => void;
}

const PRESET_GRID: { id: ExportPresetId; accent?: boolean }[] = [
  { id: 'youtube' },
  { id: 'instagram-reel' },
  { id: 'instagram-square' },
  { id: 'twitter' },
  { id: 'custom' },
  { id: 'timeline-xml', accent: true },
];

function presetTitle(id: ExportPresetId): string {
  if (id === 'timeline-xml') return 'DaVinci / FCP';
  return EXPORT_FORMAT_PRESETS[id].label;
}

function presetSubtitle(id: ExportPresetId, aspectRatio: AspectRatioId): string {
  if (id === 'timeline-xml') return 'Timeline XML';
  if (id === 'custom') return ASPECT_RATIO_PRESETS[aspectRatio].label;
  const p = EXPORT_FORMAT_PRESETS[id];
  return p.description ?? `${p.width}×${p.height}`;
}

export const ExportPreview: React.FC<ExportPreviewProps> = ({
  spec,
  totalDuration,
  inPoint = null,
  outPoint = null,
  aspectRatio = '16:9',
  outputAudioGain,
  onConfirm,
  onCancel,
}) => {
  const [preset, setPreset] = useState<ExportPresetId>('youtube');

  const formatPreset =
    preset === 'timeline-xml'
      ? ASPECT_RATIO_PRESETS[aspectRatio]
      : preset === 'custom'
        ? ASPECT_RATIO_PRESETS[aspectRatio]
        : EXPORT_FORMAT_PRESETS[preset];

  const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
  const exportDuration = hasRange ? outPoint - inPoint : totalDuration;

  const isXml = preset === 'timeline-xml';

  const videoClipCount = spec.clips?.length ?? 0;
  const audioClipCount = spec.audioClips?.length ?? 0;

  const detailTitle = useMemo(() => {
    if (isXml) return 'FCPXML timeline';
    if (preset === 'custom') return `Custom (${ASPECT_RATIO_PRESETS[aspectRatio].label})`;
    return EXPORT_FORMAT_PRESETS[preset as ExportFormatId].label;
  }, [isXml, preset, aspectRatio]);

  const handleConfirm = () => {
    if (isXml) {
      onConfirm({
        kind: 'timeline-xml',
        width: formatPreset.width,
        height: formatPreset.height,
      });
      return;
    }
    onConfirm({
      kind: 'video',
      width: formatPreset.width,
      height: formatPreset.height,
    });
  };

  return (
    <div className="editor-export-preview-overlay" role="presentation">
      <div
        className="editor-export-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="editor-export-dialog-title"
      >
        <header className="editor-export-preview-header">
          <div>
            <h2 id="editor-export-dialog-title" className="editor-export-preview-headline">
              Quick export
            </h2>
            <p className="editor-export-preview-lede">Choose a destination and review settings</p>
          </div>
        </header>

        <div className="editor-export-preview-body">
          <section className="editor-export-preview-col editor-export-preview-col--presets" aria-label="Render settings">
            <h3 className="editor-export-section-label">Presets</h3>
            <div className="editor-export-preset-grid">
              {PRESET_GRID.map(({ id, accent }) => {
                const selected = preset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`editor-export-preset-tile ${selected ? 'editor-export-preset-tile--selected' : ''} ${accent ? 'editor-export-preset-tile--accent' : ''}`}
                    onClick={() => setPreset(id)}
                    aria-pressed={selected}
                    title={id === 'timeline-xml' ? 'FCPXML for DaVinci Resolve or Final Cut Pro' : EXPORT_FORMAT_PRESETS[id as ExportFormatId]?.description}
                  >
                    <span className="editor-export-preset-tile-title">{presetTitle(id)}</span>
                    <span className="editor-export-preset-tile-sub">{presetSubtitle(id, aspectRatio)}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="editor-export-preview-col editor-export-preview-col--details" aria-label="Export summary">
            <h3 className="editor-export-detail-heading">{detailTitle}</h3>
            <dl className="editor-export-detail-grid">
              {isXml ? (
                <>
                  <dt>Filename</dt>
                  <dd>timeline.xml (on save)</dd>
                  <dt>Format</dt>
                  <dd>FCPXML 1.11</dd>
                  <dt>Sequence</dt>
                  <dd>
                    {formatPreset.width} × {formatPreset.height} @ {OUTPUT_FPS} fps
                  </dd>
                  <dt>Duration</dt>
                  <dd>{formatDuration(exportDuration)}</dd>
                  <dt>Video clips</dt>
                  <dd>{videoClipCount}</dd>
                  <dt>Audio clips</dt>
                  <dd>{audioClipCount}</dd>
                </>
              ) : (
                <>
                  <dt>Filename</dt>
                  <dd className="editor-export-detail-muted">Set when you save</dd>
                  <dt>Resolution</dt>
                  <dd>
                    {formatPreset.width} × {formatPreset.height}
                  </dd>
                  <dt>Frame rate</dt>
                  <dd>{OUTPUT_FPS} fps</dd>
                  <dt>Video / audio</dt>
                  <dd>H.264 · AAC</dd>
                  <dt>Duration</dt>
                  <dd>{formatDuration(exportDuration)}</dd>
                  {hasRange && inPoint != null && outPoint != null && (
                    <>
                      <dt>Range</dt>
                      <dd>
                        {formatDuration(inPoint)} – {formatDuration(outPoint)}
                      </dd>
                    </>
                  )}
                  <dt>Output volume</dt>
                  <dd>{Math.round(Math.min(8, Math.max(0.25, outputAudioGain)) * 100)}%</dd>
                </>
              )}
            </dl>

            {isXml && (
              <p className="editor-export-xml-hint">
                Exports edit decisions and media paths for DaVinci Resolve or Final Cut Pro. Text, effects, and color
                grades are not included—finish those in the NLE.
              </p>
            )}
          </section>
        </div>

        <footer className="editor-export-preview-footer">
          <button type="button" className="editor-export-footer-btn editor-export-footer-btn--secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="editor-export-footer-btn editor-export-footer-btn--primary"
            onClick={handleConfirm}
          >
            {isXml ? 'Save XML…' : 'Export'}
          </button>
        </footer>
      </div>
    </div>
  );
};
