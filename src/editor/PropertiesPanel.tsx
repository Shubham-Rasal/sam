import React, { useState } from 'react';
import type { EditSpec, TextClip, Clip } from './types';
import { CaptionOverlayInspector } from './CaptionOverlayInspector';

interface PropertiesPanelProps {
  spec: EditSpec;
  selectedClipId: string | null;
  selectedTextClipId: string | null;
  onTextClipChange: (updates: Partial<TextClip>) => void;
  onTextClipChangeById?: (id: string, updates: Partial<TextClip>) => void;
  onImportSubtitles?: (videoPath: string) => Promise<void>;
}

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  spec,
  selectedClipId,
  selectedTextClipId,
  onTextClipChange,
  onTextClipChangeById,
  onImportSubtitles,
}) => {
  const [importingSubtitles, setImportingSubtitles] = useState(false);
  const selectedClip = selectedClipId ? spec.clips.find((c) => c.id === selectedClipId) : undefined;
  const selectedTextClip = selectedTextClipId
    ? (spec.textClips ?? []).find((tc) => tc.id === selectedTextClipId)
    : undefined;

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
        />
      </div>
    );
  }

  if (selectedClip) {
    const clip = selectedClip as Clip;
    const name = clip.videoPath.split(/[/\\]/).pop() ?? clip.videoPath;
    const isVideo = clip.mediaType !== 'image';
    return (
      <div className="editor-properties-panel">
        <h4 className="editor-inspector-title">Clip Properties</h4>
        <div className="editor-inspector-field">
          <label>Name</label>
          <div className="editor-inspector-readonly">{name}</div>
        </div>
        <div className="editor-inspector-field">
          <label>Trim</label>
          <div className="editor-inspector-readonly">
            {clip.start.toFixed(1)}s – {clip.end.toFixed(1)}s
          </div>
        </div>
        {isVideo && onImportSubtitles && (
          <div className="editor-inspector-field">
            <button
              type="button"
              className="editor-add-caption-btn"
              disabled={importingSubtitles}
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
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="editor-properties-panel editor-properties-empty">
      <p className="editor-properties-empty-hint">
        Select a clip or text on the timeline to see its properties.
      </p>
    </div>
  );
};
