import React, { useEffect, useMemo, useRef } from 'react';
import { Player } from '@remotion/player';
import type { PlayerRef } from '@remotion/player';
import { MainComposition, getMainCompositionDuration } from './compositions/MainComposition';
import type { EditSpec, Clip } from './types';

const FPS = 30;

interface PlayerPanelProps {
  spec: EditSpec;
  selectedClip?: Clip;
  onClearSelection?: () => void;
  playerRef?: React.RefObject<PlayerRef | null>;
  onFrameUpdate?: (frame: number) => void;
}

const COMPOSITION_WIDTH = 1280;
const COMPOSITION_HEIGHT = 720;

export const PlayerPanel: React.FC<PlayerPanelProps> = ({
  spec,
  selectedClip,
  onClearSelection,
  playerRef,
  onFrameUpdate,
}) => {
  const durationInFrames = useMemo(
    () => getMainCompositionDuration(spec),
    [spec]
  );
  const inputProps = useMemo(() => ({ spec }), [spec]);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !selectedClip) return;
    v.currentTime = selectedClip.start;
  }, [selectedClip?.id, selectedClip?.start]);

  useEffect(() => {
    const p = playerRef?.current;
    if (!p || !onFrameUpdate) return;
    const handler = () => onFrameUpdate(p.getCurrentFrame());
    p.addEventListener('frameupdate', handler);
    return () => p.removeEventListener('frameupdate', handler);
  }, [playerRef, onFrameUpdate]);

  if (spec.clips.length === 0) {
    return (
      <div className="editor-player-panel editor-player-empty">
        <div className="editor-player-empty-icon">▶</div>
        <p>Add clips from the bin or search above to preview</p>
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
          <video
            ref={videoRef}
            src={url}
            style={{
              width: '100%',
              maxHeight: '100%',
              aspectRatio: `${COMPOSITION_WIDTH} / ${COMPOSITION_HEIGHT}`,
              objectFit: 'contain',
            }}
            onLoadedMetadata={() => {
              if (videoRef.current) {
                videoRef.current.currentTime = selectedClip.start;
              }
            }}
          />
          <button
            type="button"
            className="editor-player-back-btn"
            onClick={onClearSelection}
            title="Back to composition"
          >
            ← Back to composition
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="editor-player-panel">
      <Player
        ref={playerRef}
        component={MainComposition}
        inputProps={inputProps}
        durationInFrames={durationInFrames}
        compositionWidth={COMPOSITION_WIDTH}
        compositionHeight={COMPOSITION_HEIGHT}
        fps={FPS}
        style={{
          width: '100%',
          maxHeight: '100%',
          aspectRatio: `${COMPOSITION_WIDTH} / ${COMPOSITION_HEIGHT}`,
        }}
        loop
      />
    </div>
  );
};
