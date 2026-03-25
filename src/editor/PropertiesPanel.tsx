import React, { useEffect, useState } from 'react';
import type { EditSpec, TextClip, Clip, AudioClip, TransitionType, AspectRatioId } from './types';
import { CaptionOverlayInspector } from './CaptionOverlayInspector';

interface PropertiesPanelProps {
  spec: EditSpec;
  /** Composition aspect; text preview matches the player. */
  aspectRatio?: AspectRatioId;
  selectedClipId: string | null;
  selectedAudioClipId?: string | null;
  selectedTextClipId: string | null;
  onTextClipChange: (updates: Partial<TextClip>) => void;
  onTextClipChangeById?: (id: string, updates: Partial<TextClip>) => void;
  onClipChange?: (clipId: string, updates: Partial<Clip>) => void;
  onAudioClipChangeById?: (id: string, updates: Partial<AudioClip>) => void;
  onImportSubtitles?: (videoPath: string) => Promise<void>;
  /** Local Whisper: transcribe the selected clip’s audio and add text clips on a new track. */
  onTranscribeClip?: (clip: Clip) => Promise<void>;
}

const TRANSITION_OPTIONS: TransitionType[] = [
  'none',
  'crossfade',
  'fade',
  'dissolve',
  'slide_left',
  'slide_right',
  'slide_up',
  'slide_down',
  'wipe_left',
  'wipe_right',
  'wipe_up',
  'wipe_down',
  'zoom',
  'rotate',
  'flip',
];

const PREVIEW_FRAME_WIDTH = 1920;
const PREVIEW_FRAME_HEIGHT = 1080;

type ClipInspectorTab = 'picture' | 'effect' | 'transition';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const toPixels = (percent: number, size: number) => Math.round((percent / 100) * size);
const toPercent = (pixels: number, size: number) => clamp((pixels / size) * 100, 0, 100);
const toCropPercent = (value: number) => clamp(value, 0, 45);

interface InspectorShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

const InspectorShell: React.FC<InspectorShellProps> = ({ title, subtitle, children }) => (
  <div className="editor-inspector-shell">
    <div className="editor-inspector-shell-header">
      <h4 className="editor-inspector-shell-title">{title}</h4>
      {subtitle ? <p className="editor-inspector-shell-subtitle">{subtitle}</p> : null}
    </div>
    {children}
  </div>
);

interface InspectorSectionProps {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}

const InspectorSection: React.FC<InspectorSectionProps> = ({ title, action, children }) => (
  <section className="editor-inspector-group">
    <div className="editor-inspector-group-header">
      <h5 className="editor-inspector-group-title">{title}</h5>
      {action}
    </div>
    <div className="editor-inspector-group-body">{children}</div>
  </section>
);

interface ClipPropertyRowProps {
  label: string;
  value: number | string;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  decimals?: number;
  disabled?: boolean;
  onChange?: (next: number) => void;
}

const ClipPropertyRow: React.FC<ClipPropertyRowProps> = ({
  label,
  value,
  unit,
  step = 1,
  min,
  max,
  decimals = 0,
  disabled = false,
  onChange,
}) => {
  const numeric = typeof value === 'number';
  const displayValue =
    typeof value === 'number' ? value.toFixed(decimals) : value;

  return (
    <div className={`editor-property-row ${disabled ? 'is-disabled' : ''}`}>
      <div className="editor-property-row-label">{label}</div>
      <div className="editor-property-row-control">
        <div className="editor-property-input-shell">
          <input
            type={numeric ? 'number' : 'text'}
            className="editor-property-input"
            value={displayValue}
            min={min}
            max={max}
            step={step}
            disabled={disabled || !onChange || !numeric}
            onChange={(e) => {
              if (!numeric || !onChange) return;
              const next = parseFloat(e.target.value);
              if (!Number.isNaN(next)) onChange(next);
            }}
          />
          {unit ? <span className="editor-property-unit">{unit}</span> : null}
        </div>
        <div className="editor-property-actions" aria-hidden="true">
          <button type="button" className="editor-property-action-btn" disabled>
            ‹
          </button>
          <button type="button" className="editor-property-action-btn editor-property-action-btn-diamond" disabled>
            <span className="editor-property-diamond" />
          </button>
          <button type="button" className="editor-property-action-btn" disabled>
            ›
          </button>
        </div>
      </div>
    </div>
  );
};

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  spec,
  aspectRatio,
  selectedClipId,
  selectedAudioClipId = null,
  selectedTextClipId,
  onTextClipChange,
  onTextClipChangeById,
  onClipChange,
  onAudioClipChangeById,
  onImportSubtitles,
  onTranscribeClip,
}) => {
  const [importingSubtitles, setImportingSubtitles] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [clipTab, setClipTab] = useState<ClipInspectorTab>('picture');
  const selectedClip = selectedClipId ? spec.clips.find((c) => c.id === selectedClipId) : undefined;
  const selectedAudioClip = selectedAudioClipId
    ? (spec.audioClips ?? []).find((a) => a.id === selectedAudioClipId)
    : undefined;
  const selectedTextClip = selectedTextClipId
    ? (spec.textClips ?? []).find((tc) => tc.id === selectedTextClipId)
    : undefined;

  useEffect(() => {
    setClipTab('picture');
  }, [selectedClipId]);

  if (selectedTextClip) {
    const onChange = onTextClipChangeById
      ? (updates: Partial<TextClip>) => onTextClipChangeById(selectedTextClip.id, updates)
      : onTextClipChange;
    return (
      <div className="editor-properties-panel">
        <CaptionOverlayInspector
          item={selectedTextClip}
          type="textClip"
          onChange={onChange}
          spec={spec}
          aspectRatio={aspectRatio}
        />
      </div>
    );
  }

  if (selectedClip) {
    const clip = selectedClip as Clip;
    const name = clip.videoPath.split(/[/\\]/).pop() ?? clip.videoPath;
    const isVideo = clip.mediaType !== 'image';
    const patch = (updates: Partial<Clip>) => onClipChange?.(clip.id, updates);
    const previewX = clip.previewX ?? 50;
    const previewY = clip.previewY ?? 50;
    const previewScale = clip.previewScale ?? 1;
    const positionXPx = toPixels(previewX, PREVIEW_FRAME_WIDTH);
    const positionYPx = toPixels(previewY, PREVIEW_FRAME_HEIGHT);
    const scalePercent = Math.round(previewScale * 100);
    const crop = {
      left: clip.crop?.left ?? 0,
      right: clip.crop?.right ?? 0,
      top: clip.crop?.top ?? 0,
      bottom: clip.crop?.bottom ?? 0,
    };
    const hasCrop = crop.left > 0 || crop.right > 0 || crop.top > 0 || crop.bottom > 0;
    const brightness = clip.colorGrade?.brightness ?? 0;
    const contrast = clip.colorGrade?.contrast ?? 1;
    const saturation = clip.colorGrade?.saturation ?? 1;
    const transitionDuration = clip.outTransition?.durationSeconds ?? 0.5;
    return (
      <div className="editor-properties-panel">
        <InspectorShell
          title="Properties"
          subtitle={`${name} · ${clip.start.toFixed(1)}s - ${clip.end.toFixed(1)}s`}
        >
          <div className="editor-inspector-tabs" role="tablist" aria-label="Clip properties sections">
            {(['picture', 'effect', 'transition'] as ClipInspectorTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={clipTab === tab}
                className={`editor-inspector-tab ${clipTab === tab ? 'active' : ''}`}
                onClick={() => setClipTab(tab)}
              >
                {tab === 'picture' ? 'Picture' : tab === 'effect' ? 'Effect' : 'Transition'}
              </button>
            ))}
          </div>

          {clipTab === 'picture' && (
            <div className="editor-inspector-tab-panel">
              <InspectorSection title="Position">
                <ClipPropertyRow
                  label="X"
                  value={positionXPx}
                  unit="px"
                  min={0}
                  max={PREVIEW_FRAME_WIDTH}
                  onChange={(next) => patch({ previewX: toPercent(next, PREVIEW_FRAME_WIDTH) })}
                />
                <ClipPropertyRow
                  label="Y"
                  value={positionYPx}
                  unit="px"
                  min={0}
                  max={PREVIEW_FRAME_HEIGHT}
                  onChange={(next) => patch({ previewY: toPercent(next, PREVIEW_FRAME_HEIGHT) })}
                />
              </InspectorSection>

              <InspectorSection title="Scale">
                <ClipPropertyRow
                  label="X"
                  value={scalePercent}
                  unit="%"
                  min={15}
                  max={400}
                  onChange={(next) => patch({ previewScale: clamp(next, 15, 400) / 100 })}
                />
                <ClipPropertyRow
                  label="Y"
                  value={scalePercent}
                  unit="%"
                  min={15}
                  max={400}
                  onChange={(next) => patch({ previewScale: clamp(next, 15, 400) / 100 })}
                />
              </InspectorSection>

              <InspectorSection
                title="Crop"
                action={
                  hasCrop ? (
                    <button
                      type="button"
                      className="editor-inspector-reset-btn"
                      onClick={() => patch({ crop: { left: 0, right: 0, top: 0, bottom: 0 } })}
                    >
                      Reset
                    </button>
                  ) : null
                }
              >
                <ClipPropertyRow
                  label="Left"
                  value={crop.left}
                  unit="%"
                  decimals={1}
                  step={0.5}
                  min={0}
                  max={45}
                  onChange={(next) =>
                    patch({
                      crop: {
                        ...crop,
                        left: toCropPercent(next),
                      },
                    })
                  }
                />
                <ClipPropertyRow
                  label="Right"
                  value={crop.right}
                  unit="%"
                  decimals={1}
                  step={0.5}
                  min={0}
                  max={45}
                  onChange={(next) =>
                    patch({
                      crop: {
                        ...crop,
                        right: toCropPercent(next),
                      },
                    })
                  }
                />
                <ClipPropertyRow
                  label="Top"
                  value={crop.top}
                  unit="%"
                  decimals={1}
                  step={0.5}
                  min={0}
                  max={45}
                  onChange={(next) =>
                    patch({
                      crop: {
                        ...crop,
                        top: toCropPercent(next),
                      },
                    })
                  }
                />
                <ClipPropertyRow
                  label="Bottom"
                  value={crop.bottom}
                  unit="%"
                  decimals={1}
                  step={0.5}
                  min={0}
                  max={45}
                  onChange={(next) =>
                    patch({
                      crop: {
                        ...crop,
                        bottom: toCropPercent(next),
                      },
                    })
                  }
                />
              </InspectorSection>

              <InspectorSection title="Rotation">
                <ClipPropertyRow label="Angle" value={0} unit="°" decimals={1} disabled />
              </InspectorSection>

              <InspectorSection title="Opacity">
                <ClipPropertyRow label="Opacity" value={100} unit="%" disabled />
              </InspectorSection>
            </div>
          )}

          {clipTab === 'effect' && (
            <div className="editor-inspector-tab-panel">
              <InspectorSection title="Color">
                <ClipPropertyRow
                  label="Brightness"
                  value={brightness}
                  decimals={2}
                  step={0.02}
                  min={-1}
                  max={1}
                  onChange={(next) =>
                    patch({
                      colorGrade: {
                        ...(clip.colorGrade ?? {}),
                        brightness: clamp(next, -1, 1),
                      },
                    })
                  }
                />
                <ClipPropertyRow
                  label="Contrast"
                  value={contrast}
                  decimals={2}
                  step={0.02}
                  min={0}
                  max={2}
                  onChange={(next) =>
                    patch({
                      colorGrade: {
                        ...(clip.colorGrade ?? {}),
                        contrast: clamp(next, 0, 2),
                      },
                    })
                  }
                />
                <ClipPropertyRow
                  label="Saturation"
                  value={saturation}
                  decimals={2}
                  step={0.02}
                  min={0}
                  max={2}
                  onChange={(next) =>
                    patch({
                      colorGrade: {
                        ...(clip.colorGrade ?? {}),
                        saturation: clamp(next, 0, 2),
                      },
                    })
                  }
                />
              </InspectorSection>

              {isVideo && (
                <InspectorSection title="Playback">
                  <ClipPropertyRow
                    label="Speed"
                    value={clip.speed ?? 1}
                    unit="×"
                    decimals={2}
                    step={0.05}
                    min={0.25}
                    max={3}
                    onChange={(next) => patch({ speed: clamp(next, 0.25, 3) })}
                  />
                </InspectorSection>
              )}
            </div>
          )}

          {clipTab === 'transition' && (
            <div className="editor-inspector-tab-panel">
              <InspectorSection title="Transition out">
                <div className="editor-inspector-select-row">
                  <label className="editor-inspector-select-label" htmlFor="clip-transition-type">
                    Type
                  </label>
                  <select
                    id="clip-transition-type"
                    className="editor-inspector-select-modern"
                    value={clip.outTransition?.type ?? 'crossfade'}
                    onChange={(e) =>
                      patch({
                        outTransition: {
                          type: e.target.value as TransitionType,
                          durationSeconds: transitionDuration,
                        },
                      })
                    }
                  >
                    {TRANSITION_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <ClipPropertyRow
                  label="Duration"
                  value={transitionDuration}
                  unit="s"
                  decimals={2}
                  step={0.05}
                  min={0.05}
                  max={2}
                  onChange={(next) =>
                    patch({
                      outTransition: {
                        type: clip.outTransition?.type ?? 'crossfade',
                        durationSeconds: clamp(next, 0.05, 2),
                      },
                    })
                  }
                />
              </InspectorSection>

              {isVideo && (onImportSubtitles || onTranscribeClip) && (
                <InspectorSection title="Captions">
                  {onImportSubtitles && (
                    <button
                      type="button"
                      className="editor-add-caption-btn editor-add-caption-btn-modern"
                      disabled={importingSubtitles || transcribing}
                      onClick={async () => {
                        setImportingSubtitles(true);
                        try {
                          await onImportSubtitles(clip.videoPath);
                        } finally {
                          setImportingSubtitles(false);
                        }
                      }}
                    >
                      {importingSubtitles ? 'Importing…' : 'Import Subtitles'}
                    </button>
                  )}
                  {onTranscribeClip && (
                    <button
                      type="button"
                      className="editor-add-caption-btn editor-add-caption-btn-modern"
                      disabled={transcribing || importingSubtitles}
                      title="Transcribe this clip with local Whisper (Metal on Apple Silicon)"
                      onClick={async () => {
                        setTranscribing(true);
                        try {
                          await onTranscribeClip(clip);
                        } finally {
                          setTranscribing(false);
                        }
                      }}
                    >
                      {transcribing ? 'Transcribing…' : 'Transcribe (Whisper)'}
                    </button>
                  )}
                </InspectorSection>
              )}
            </div>
          )}
        </InspectorShell>
      </div>
    );
  }

  if (selectedAudioClip && onAudioClipChangeById) {
    const audio = selectedAudioClip;
    const name = audio.audioPath.split(/[/\\]/).pop() ?? audio.audioPath;
    const patchAudio = (updates: Partial<AudioClip>) => onAudioClipChangeById(audio.id, updates);
    return (
      <div className="editor-properties-panel">
        <InspectorShell
          title="Properties"
          subtitle={`${name} · ${audio.start.toFixed(2)}s - ${audio.end.toFixed(2)}s`}
        >
          <InspectorSection title="Audio">
            <ClipPropertyRow
              label="Gain"
              value={Math.round((audio.volume ?? 1) * 100)}
              unit="%"
              min={0}
              max={200}
              onChange={(next) => patchAudio({ volume: clamp(next, 0, 200) / 100 })}
            />
            <ClipPropertyRow
              label="Fade in"
              value={audio.fadeInDuration ?? 0}
              unit="s"
              decimals={2}
              step={0.05}
              min={0}
              max={5}
              onChange={(next) => patchAudio({ fadeInDuration: clamp(next, 0, 5) })}
            />
            <ClipPropertyRow
              label="Fade out"
              value={audio.fadeOutDuration ?? 0}
              unit="s"
              decimals={2}
              step={0.05}
              min={0}
              max={5}
              onChange={(next) => patchAudio({ fadeOutDuration: clamp(next, 0, 5) })}
            />
          </InspectorSection>
        </InspectorShell>
      </div>
    );
  }

  return (
    <div className="editor-properties-panel editor-properties-empty">
      <InspectorShell title="Properties" subtitle="Select an item on the timeline to edit its settings.">
        <p className="editor-properties-empty-hint">
          Select a clip, audio clip, or text on the timeline to see its properties.
        </p>
      </InspectorShell>
    </div>
  );
};
