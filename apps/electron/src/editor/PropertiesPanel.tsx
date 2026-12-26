import React, { useState } from 'react';
import type { EditSpec, ProjectFontEntry, TextClip, Clip, AudioClip, TransitionType, AspectRatioId } from './types';
import { CaptionOverlayInspector } from './CaptionOverlayInspector';
import {
  clamp,
  toPixels,
  toPercent,
  ClipPropertyRow,
  InspectorSection,
} from './inspector-fields';
import { MAX_SPEED, MIN_SPEED, getTimelineItems } from './timeline-ops';
import { getClipTimelineDurationSec } from './media-utils';
import { PREVIEW_FRAME_HEIGHT, PREVIEW_FRAME_WIDTH } from './preview-constants';

interface PropertiesPanelProps {
  spec: EditSpec;
  /** Composition aspect; text preview matches the player. */
  aspectRatio?: AspectRatioId;
  /** Everything selected, including the sound that follows a clip. */
  selectedIds?: Set<string>;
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
  /** Open the silence removal dialog for the selected clip. */
  onRemoveSilence?: (clip: Clip) => void;
  workspaceFolder?: string | null;
  onProjectFontImported?: (entry: ProjectFontEntry) => void;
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

type ClipInspectorTab = 'picture' | 'sound' | 'color' | 'transition';
const CLIP_TABS: [ClipInspectorTab, string][] = [
  ['picture', 'Picture'],
  ['sound', 'Sound'],
  ['color', 'Color'],
  ['transition', 'Transition'],
];

const SPEED_PRESETS = [0.5, 1, 1.5, 2, 4];

const SpeedSection: React.FC<{ speed: number; onChange: (speed: number) => void }> = ({ speed, onChange }) => (
  <InspectorSection title="Speed">
    <ClipPropertyRow
      label="Speed"
      value={speed}
      unit="×"
      decimals={2}
      step={0.05}
      min={MIN_SPEED}
      max={MAX_SPEED}
      onChange={onChange}
    />
    <div className="editor-speed-presets">
      {SPEED_PRESETS.map((s) => (
        <button key={s} type="button" className={s === speed ? 'active' : ''} onClick={() => onChange(s)}>
          {s}×
        </button>
      ))}
    </div>
  </InspectorSection>
);

const SoundSection: React.FC<{ audio: AudioClip; onChange: (updates: Partial<AudioClip>) => void }> = ({
  audio,
  onChange,
}) => {
  const longestFade = Math.max(0, audio.end - audio.start);
  return (
    <InspectorSection title="Volume and fades">
      <ClipPropertyRow
        label="Volume"
        value={Math.round((audio.volume ?? 1) * 100)}
        unit="%"
        min={0}
        max={200}
        onChange={(next) => onChange({ volume: next / 100 })}
      />
      <ClipPropertyRow
        label="Fade in"
        value={audio.fadeInDuration ?? 0}
        unit="s"
        decimals={2}
        step={0.05}
        min={0}
        max={longestFade}
        onChange={(next) => onChange({ fadeInDuration: next })}
      />
      <ClipPropertyRow
        label="Fade out"
        value={audio.fadeOutDuration ?? 0}
        unit="s"
        decimals={2}
        step={0.05}
        min={0}
        max={longestFade}
        onChange={(next) => onChange({ fadeOutDuration: next })}
      />
    </InspectorSection>
  );
};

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

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  spec,
  aspectRatio,
  selectedIds,
  selectedClipId,
  selectedAudioClipId = null,
  selectedTextClipId,
  onTextClipChange,
  onTextClipChangeById,
  onClipChange,
  onAudioClipChangeById,
  onImportSubtitles,
  onTranscribeClip,
  onRemoveSilence,
  workspaceFolder = null,
  onProjectFontImported,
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

  /** Separate things selected; a clip and its own sound count as one. */
  const selectedCount = getTimelineItems(spec).filter(
    (i) =>
      selectedIds?.has(i.id) &&
      !(spec.audioClips ?? []).some((a) => a.id === i.id && a.linkedClipId && selectedIds.has(a.linkedClipId))
  ).length;
  if (selectedCount > 1) {
    return (
      <div className="editor-properties-panel editor-properties-empty">
        <InspectorShell title={`${selectedCount} items selected`}>
          <p className="editor-properties-empty-hint">
            Drag any of them to move them together. ⌘D duplicates, ⌫ deletes, ⇧⌫ deletes and closes the gap. Select one
            item to see its settings.
          </p>
        </InspectorShell>
      </div>
    );
  }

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
          workspaceFolder={workspaceFolder}
          onProjectFontImported={onProjectFontImported}
        />
      </div>
    );
  }

  if (selectedClip) {
    const clip = selectedClip as Clip;
    const name = clip.videoPath.split(/[/\\]/).pop() ?? clip.videoPath;
    const isVideo = clip.mediaType !== 'image';
    const linkedAudio = (spec.audioClips ?? []).find((a) => a.linkedClipId === clip.id);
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
          subtitle={`${name} · ${getClipTimelineDurationSec(clip).toFixed(2)}s`}
        >
          <div className="editor-inspector-tabs" role="tablist" aria-label="Clip properties sections">
            {CLIP_TABS.filter(([tab]) => tab !== 'sound' || isVideo).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={clipTab === tab}
                className={`editor-inspector-tab ${clipTab === tab ? 'active' : ''}`}
                onClick={() => setClipTab(tab)}
              >
                {label}
              </button>
            ))}
          </div>

          {clipTab === 'picture' && (
            <div className="editor-inspector-tab-panel">
              {isVideo && <SpeedSection speed={clip.speed ?? 1} onChange={(speed) => patch({ speed })} />}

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

              <InspectorSection title="Size and rotation">
                <ClipPropertyRow
                  label="Size"
                  value={scalePercent}
                  unit="%"
                  min={15}
                  max={400}
                  onChange={(next) => patch({ previewScale: next / 100 })}
                />
                <ClipPropertyRow
                  label="Angle"
                  value={clip.rotation ?? 0}
                  unit="°"
                  decimals={1}
                  min={-360}
                  max={360}
                  onChange={(next) => patch({ rotation: next })}
                />
                <ClipPropertyRow
                  label="Opacity"
                  value={Math.round((clip.opacity ?? 1) * 100)}
                  unit="%"
                  min={0}
                  max={100}
                  onChange={(next) => patch({ opacity: next / 100 })}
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
            </div>
          )}

          {clipTab === 'sound' && (
            <div className="editor-inspector-tab-panel">
              {linkedAudio && onAudioClipChangeById ? (
                <SoundSection audio={linkedAudio} onChange={(u) => onAudioClipChangeById(linkedAudio.id, u)} />
              ) : (
                <p className="editor-properties-empty-hint">This clip has no sound linked to it.</p>
              )}
              {isVideo && onRemoveSilence && (
                <InspectorSection title="Silence">
                  <button
                    type="button"
                    className="editor-add-caption-btn editor-add-caption-btn-modern"
                    title="Detect and remove silence from this clip"
                    onClick={() => onRemoveSilence(clip)}
                  >
                    Remove silence…
                  </button>
                </InspectorSection>
              )}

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

          {clipTab === 'color' && (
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
                    value={clip.outTransition?.type ?? 'none'}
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
                        type: clip.outTransition?.type ?? 'none',
                        durationSeconds: clamp(next, 0.05, 2),
                      },
                    })
                  }
                />
              </InspectorSection>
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
          subtitle={`${name} · ${(audio.end - audio.start).toFixed(2)}s`}
        >
          <SpeedSection speed={audio.speed ?? 1} onChange={(speed) => patchAudio({ speed })} />
          <SoundSection audio={audio} onChange={patchAudio} />
        </InspectorShell>
      </div>
    );
  }

  return (
    <div className="editor-properties-panel editor-properties-empty">
      <p className="editor-properties-empty-hint">Select something on the timeline to change it here.</p>
    </div>
  );
};
