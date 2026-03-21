import React, { useEffect, useMemo, useRef } from 'react';
import { Player } from '@remotion/player';
import type { PlayerRef } from '@remotion/player';
import { MainComposition, getMainCompositionDuration } from './compositions/MainComposition';
import { DraggableCaptionOverlay } from './DraggableCaptionOverlay';
import { IconPlayCircle, IconArrowLeft } from './EditorIcons';
import type { EditSpec, Clip, AspectRatioId } from './types';
import { ASPECT_RATIO_PRESETS } from './types';
import { isImageClip } from './media-utils';

const FPS = 30;

interface PlayerPanelProps {
  spec: EditSpec;
  selectedClip?: Clip;
  onClearSelection?: () => void;
  playerRef?: React.RefObject<PlayerRef | null>;
  aspectRatio?: AspectRatioId;
  currentTime?: number;
  onTextClipChange?: (id: string, updates: Partial<import('./types').TextClip>) => void;
  onSelectTextClip?: (id: string | null) => void;
  selectedTextClipId?: string | null;
}

const PlayerPanelInner: React.FC<PlayerPanelProps> = ({
  spec,
  selectedClip,
  onClearSelection,
  playerRef,
  aspectRatio = '16:9',
  currentTime = 0,
  onTextClipChange,
  onSelectTextClip,
  selectedTextClipId,
}) => {
  const preset = ASPECT_RATIO_PRESETS[aspectRatio];
  const compositionWidth = preset.width;
  const compositionHeight = preset.height;

  const durationInFrames = useMemo(
    () => getMainCompositionDuration(spec),
    [spec]
  );
  const inputProps = useMemo(() => ({ spec }), [spec]);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !selectedClip || isImageClip(selectedClip)) return;
    v.currentTime = selectedClip.start;
  }, [selectedClip?.id, selectedClip?.start]);

  const hasRenderableContent =
    spec.clips.length > 0 ||
    (spec.audioClips?.length ?? 0) > 0 ||
    (spec.textClips?.length ?? 0) > 0;

  if (!hasRenderableContent) {
    return (
      <div className="editor-player-panel editor-player-empty">
        <div className="editor-player-empty-icon">
          <IconPlayCircle />
        </div>
        <p>Add clips from the left panel to preview your video</p>
      </div>
    );
  }

  if (selectedClip) {
    const url =
      typeof window !== 'undefined' && window.electronAPI?.getFileUrl
        ? window.electronAPI.getFileUrl(selectedClip.videoPath)
        : selectedClip.videoPath;
    return (
      <div className="editor-player-panel">
        <div className="editor-player-clip-preview">
          {isImageClip(selectedClip) ? (
            <img
              src={url}
              alt=""
              style={{
                width: '100%',
                maxHeight: '100%',
                aspectRatio: `${compositionWidth} / ${compositionHeight}`,
                objectFit: 'contain',
              }}
            />
          ) : (
            <video
              ref={videoRef}
              src={url}
              style={{
                width: '100%',
                maxHeight: '100%',
                aspectRatio: `${compositionWidth} / ${compositionHeight}`,
                objectFit: 'contain',
              }}
              onLoadedMetadata={() => {
                if (videoRef.current) {
                  videoRef.current.currentTime = selectedClip.start;
                }
              }}
            />
          )}
          <button
            type="button"
            className="editor-player-back-btn"
            onClick={onClearSelection}
            title="Back to composition"
          >
            <IconArrowLeft className="editor-player-back-btn-icon" />
            Back to composition
          </button>
        </div>
      </div>
    );
  }

  const hasTextClips = (spec.textClips?.length ?? 0) > 0;
  const showDraggableOverlay = hasTextClips && onTextClipChange != null;

  return (
    <div className="editor-player-panel editor-player-panel-with-overlay">
      <div
        className="editor-player-wrapper"
        style={{
          position: 'relative',
          width: '100%',
          maxHeight: '100%',
          aspectRatio: `${compositionWidth} / ${compositionHeight}`,
        }}
      >
        <Player
          ref={playerRef}
          component={MainComposition as React.ComponentType<{ spec: EditSpec }>}
          inputProps={inputProps}
          durationInFrames={durationInFrames}
          compositionWidth={compositionWidth}
          compositionHeight={compositionHeight}
          fps={FPS}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
          }}
        />
        {showDraggableOverlay && (
          <DraggableCaptionOverlay
            spec={spec}
            currentTime={currentTime}
            width={compositionWidth}
            height={compositionHeight}
            onTextClipChange={onTextClipChange ?? (() => {})}
            onSelectTextClip={onSelectTextClip}
            selectedTextClipId={selectedTextClipId}
          />
        )}
      </div>
    </div>
  );
};

export const PlayerPanel = React.memo(PlayerPanelInner);
