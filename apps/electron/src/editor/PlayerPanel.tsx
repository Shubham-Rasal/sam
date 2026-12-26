import React, { useMemo } from 'react';
import { Player } from '@remotion/player';
import type { PlayerRef } from '@remotion/player';
import { MainComposition, getMainCompositionDuration } from './compositions/MainComposition';
import { DraggableCaptionOverlay } from './DraggableCaptionOverlay';
import { DraggableVideoOverlay } from './DraggableVideoOverlay';
import { IconPlayCircle } from './EditorIcons';
import type { EditSpec, AspectRatioId, Clip } from './types';
import { ASPECT_RATIO_PRESETS } from './types';

const FPS = 30;

interface PlayerPanelProps {
  spec: EditSpec;
  /** Required for custom @font-face in the composition. */
  workspaceFolder?: string | null;
  /** Master mix gain (1 = 100%). Same multiplier as export. */
  outputAudioGain?: number;
  selectedClipId?: string | null;
  onSelectClip?: (clipId: string | null) => void;
  onClipChange?: (clipId: string, updates: Partial<Clip>) => void;
  playerRef?: React.RefObject<PlayerRef | null>;
  /** Preview speed; negative plays backward. */
  playbackRate?: number;
  aspectRatio?: AspectRatioId;
  currentTime?: number;
  onTextClipChange?: (id: string, updates: Partial<import('./types').TextClip>) => void;
  onSelectTextClip?: (id: string | null) => void;
  selectedTextClipId?: string | null;
}

const PlayerPanelInner: React.FC<PlayerPanelProps> = ({
  spec,
  workspaceFolder = null,
  outputAudioGain = 1,
  selectedClipId,
  onSelectClip,
  onClipChange,
  playerRef,
  playbackRate = 1,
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
  const inputProps = useMemo(
    () => ({ spec, workspaceFolder, exportAudioGain: outputAudioGain }),
    [spec, workspaceFolder, outputAudioGain]
  );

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

  const hasTextClips = (spec.textClips?.length ?? 0) > 0;
  const showCaptionOverlay = hasTextClips && onTextClipChange != null;
  const showVideoOverlay = spec.clips.length > 0 && onClipChange != null && onSelectClip != null;

  return (
    <div className="editor-player-panel editor-player-panel-with-overlay">
      <div
        className="editor-player-wrapper"
        style={{
          position: 'relative',
          width: '100%',
          maxHeight: '100%',
          aspectRatio: `${compositionWidth} / ${compositionHeight}`,
          '--shape': compositionWidth / compositionHeight,
        } as React.CSSProperties}
      >
        {/* Pass pointer events through to DraggableVideoOverlay — Remotion's canvas/video layer otherwise steals hits */}
        <div className="editor-player-surface">
          <Player
            ref={playerRef}
            component={
              MainComposition as React.ComponentType<{
                spec: EditSpec;
                workspaceFolder?: string | null;
                exportAudioGain?: number;
              }>
            }
            inputProps={inputProps}
            durationInFrames={durationInFrames}
            compositionWidth={compositionWidth}
            compositionHeight={compositionHeight}
            fps={FPS}
            playbackRate={playbackRate}
            style={{
              width: '100%',
              height: '100%',
              display: 'block',
            }}
          />
        </div>
        {showVideoOverlay && (
          <DraggableVideoOverlay
            spec={spec}
            currentTime={currentTime}
            selectedClipId={selectedClipId ?? null}
            onSelectClip={onSelectClip}
            onClipChange={onClipChange}
            hideSelectionChrome={selectedTextClipId != null}
          />
        )}
        {showCaptionOverlay && (
          <DraggableCaptionOverlay
            spec={spec}
            currentTime={currentTime}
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
