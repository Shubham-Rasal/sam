import React, { useRef, useState } from 'react';
import type { Clip } from './types';
import type { SilenceRegion } from '../services/silence-detection';
import { AudioWaveform } from './AudioWaveform';

interface SilenceRemovalDialogProps {
  clip: Clip;
  onApply: (regions: SilenceRegion[], padding: number) => void;
  onClose: () => void;
}

export const SilenceRemovalDialog: React.FC<SilenceRemovalDialogProps> = ({
  clip,
  onApply,
  onClose,
}) => {
  const [noiseThresholdDb, setNoiseThresholdDb] = useState(-30);
  const [minSilenceDuration, setMinSilenceDuration] = useState(0.5);
  const [padding, setPadding] = useState(0.1);
  const [regions, setRegions] = useState<SilenceRegion[] | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waveformRef = useRef<HTMLDivElement>(null);

  const clipStart = clip.start;
  const clipEnd = clip.end;
  const clipDuration = clipEnd - clipStart;

  const handleDetect = async () => {
    setDetecting(true);
    setError(null);
    setRegions(null);
    try {
      const result = await window.electronAPI?.detectSilence?.({
        filePath: clip.videoPath,
        noiseThresholdDb,
        minSilenceDuration,
        clipStart,
        clipEnd,
      });
      setRegions(result ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Detection failed');
    } finally {
      setDetecting(false);
    }
  };

  const totalRemoved = regions
    ? regions.reduce((acc, r) => {
        const cs = r.start + padding;
        const ce = r.end - padding;
        return acc + Math.max(0, ce - cs);
      }, 0)
    : 0;

  const effectiveRegionCount = regions
    ? regions.filter((r) => r.end - padding - (r.start + padding) >= 0.01).length
    : 0;

  return (
    <div
      className="editor-export-progress-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="silence-removal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="editor-export-progress-card" style={{ minWidth: 460, maxWidth: 600 }}>
        <h3 id="silence-removal-title" className="editor-export-progress-title">
          Remove Silence
        </h3>
        <p className="editor-export-progress-subtitle" style={{ marginBottom: 16 }}>
          Detect and remove silent sections from this clip using FFmpeg.
        </p>

        {/* Config controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
            <span style={{ width: 160, flexShrink: 0 }}>Noise threshold (dB)</span>
            <input
              type="number"
              value={noiseThresholdDb}
              onChange={(e) => setNoiseThresholdDb(Number(e.target.value))}
              step={1}
              max={0}
              style={{ width: 80 }}
              disabled={detecting}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
            <span style={{ width: 160, flexShrink: 0 }}>Min silence (seconds)</span>
            <input
              type="number"
              value={minSilenceDuration}
              onChange={(e) => setMinSilenceDuration(Number(e.target.value))}
              step={0.1}
              min={0.1}
              style={{ width: 80 }}
              disabled={detecting}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
            <span style={{ width: 160, flexShrink: 0 }}>Keep padding (seconds)</span>
            <input
              type="number"
              value={padding}
              onChange={(e) => setPadding(Number(e.target.value))}
              step={0.05}
              min={0}
              style={{ width: 80 }}
              disabled={detecting}
            />
          </label>
        </div>

        {/* Waveform + region overlay */}
        <div
          ref={waveformRef}
          style={{ position: 'relative', height: 60, borderRadius: 6, overflow: 'hidden', background: 'rgba(255,255,255,0.05)', marginBottom: 12 }}
        >
          <AudioWaveform
            src={clip.videoPath}
            filePath={clip.videoPath}
            trimStartSec={clipStart}
            trimEndSecExclusive={clipEnd}
            className="silence-dialog-waveform"
          />
          {/* Silence region overlays */}
          {regions && clipDuration > 0 &&
            regions.map((r, i) => {
              const xPct = ((r.start - clipStart) / clipDuration) * 100;
              const wPct = (r.duration / clipDuration) * 100;
              return (
                <div
                  key={i}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: `${xPct}%`,
                    width: `${wPct}%`,
                    height: '100%',
                    background: 'rgba(239,68,68,0.35)',
                    borderLeft: '1px solid rgba(239,68,68,0.7)',
                    borderRight: '1px solid rgba(239,68,68,0.7)',
                    pointerEvents: 'none',
                  }}
                />
              );
            })}
        </div>

        {/* Summary */}
        {regions !== null && (
          <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginBottom: 12 }}>
            {effectiveRegionCount === 0
              ? 'No silence regions detected.'
              : `${effectiveRegionCount} region${effectiveRegionCount !== 1 ? 's' : ''} · ${totalRemoved.toFixed(2)}s total removed`}
          </p>
        )}

        {error && (
          <p className="editor-export-progress-error" style={{ marginBottom: 12 }}>
            {error}
          </p>
        )}

        <div className="editor-export-progress-actions">
          <button
            type="button"
            className="editor-export-progress-btn editor-export-progress-btn-secondary"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="editor-export-progress-btn editor-export-progress-btn-secondary"
            onClick={() => void handleDetect()}
            disabled={detecting}
          >
            {detecting ? 'Detecting…' : 'Detect Silence'}
          </button>
          <button
            type="button"
            className="editor-export-progress-btn editor-export-progress-btn-primary"
            disabled={!regions || effectiveRegionCount === 0 || detecting}
            onClick={() => {
              if (regions) onApply(regions, padding);
            }}
          >
            Apply Cuts
          </button>
        </div>
      </div>
    </div>
  );
};
