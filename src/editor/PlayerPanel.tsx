import React, { useEffect, useMemo, useRef } from 'react';
import { Player } from '@remotion/player';
import type { PlayerRef } from '@remotion/player';
import { MainComposition, getMainCompositionDuration } from './compositions/MainComposition';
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
}

const PlayerPanelInner: React.FC<PlayerPanelProps> = ({
  spec,
  selectedClip,
  onClearSelection,
  playerRef,
  aspectRatio = '16:9',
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

  if (spec.clips.length === 0) {
    return (
      <div className="editor-player-panel editor-player-empty">
        <div className="editor-player-empty-icon">
          <IconPlayCircle />
        </div>
        <p>Add video or images from the bin to preview</p>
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

  return (
    <div className="editor-player-panel">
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
          maxHeight: '100%',
          aspectRatio: `${compositionWidth} / ${compositionHeight}`,
        }}
        loop
      />
    </div>
  );
};

export const PlayerPanel = React.memo(PlayerPanelInner);
