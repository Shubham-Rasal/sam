import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  useVideoConfig,
  Video,
} from 'remotion';
import type { EditSpec } from '../types';

const FPS = 30;

function getFileUrl(path: string): string {
  if (typeof window !== 'undefined' && window.electronAPI?.getFileUrl) {
    return window.electronAPI.getFileUrl(path);
  }
  return path;
}

interface MainCompositionProps {
  spec: EditSpec;
}

export const MainComposition: React.FC<MainCompositionProps> = ({ spec }) => {
  const { width, height } = useVideoConfig();

  const totalDurationSeconds = spec.clips.reduce(
    (acc, clip) => acc + (clip.end - clip.start),
    0
  );
  const totalDurationFrames = Math.ceil(totalDurationSeconds * FPS);

  let currentTime = 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {spec.clips.map((clip) => {
        const clipDuration = clip.end - clip.start;
        const fromFrame = Math.round(currentTime * FPS);
        const durationInFrames = Math.ceil(clipDuration * FPS);
        currentTime += clipDuration;

        const src = getFileUrl(clip.videoPath);
        const trimBefore = Math.round(clip.start * FPS);
        const trimAfter = Math.round(clip.end * FPS);

        return (
          <Sequence
            key={clip.id}
            from={fromFrame}
            durationInFrames={durationInFrames}
            name={`Clip ${clip.id}`}
          >
            <Video
              src={src}
              trimBefore={trimBefore}
              trimAfter={trimAfter}
              style={{ width, height, objectFit: 'contain' }}
            />
          </Sequence>
        );
      })}

      {spec.captions.map((caption) => {
        const fromFrame = Math.round(caption.start * FPS);
        const durationInFrames = Math.ceil((caption.end - caption.start) * FPS);

        return (
          <Sequence
            key={caption.id}
            from={fromFrame}
            durationInFrames={durationInFrames}
            name={`Caption ${caption.id}`}
          >
            <AbsoluteFill
              style={{
                justifyContent: 'flex-end',
                alignItems: 'center',
                paddingBottom: 60,
              }}
            >
              <div
                style={{
                  backgroundColor: 'rgba(0,0,0,0.7)',
                  color: 'white',
                  padding: '8px 16px',
                  borderRadius: 4,
                  fontSize: 24,
                  fontFamily: 'sans-serif',
                  maxWidth: width - 80,
                  textAlign: 'center',
                }}
              >
                {caption.text}
              </div>
            </AbsoluteFill>
          </Sequence>
        );
      })}

      {spec.overlays.map((overlay) => {
        const fromFrame = Math.round(overlay.start * FPS);
        const durationInFrames = Math.ceil((overlay.end - overlay.start) * FPS);
        const isLowerThird = overlay.type === 'lower-third';

        return (
          <Sequence
            key={overlay.id}
            from={fromFrame}
            durationInFrames={durationInFrames}
            name={`Overlay ${overlay.id}`}
          >
            <AbsoluteFill
              style={{
                justifyContent: isLowerThird ? 'flex-end' : 'center',
                alignItems: 'center',
                paddingBottom: isLowerThird ? 120 : 0,
              }}
            >
              <div
                style={{
                  backgroundColor: 'rgba(0,0,0,0.8)',
                  color: 'white',
                  padding: isLowerThird ? '6px 12px' : '12px 24px',
                  borderRadius: 4,
                  fontSize: isLowerThird ? 20 : 36,
                  fontFamily: 'sans-serif',
                  maxWidth: width - 80,
                  textAlign: 'center',
                }}
              >
                {overlay.text}
              </div>
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

export const getMainCompositionDuration = (spec: EditSpec): number => {
  const totalSeconds = spec.clips.reduce(
    (acc, clip) => acc + (clip.end - clip.start),
    0
  );
  return Math.max(1, Math.ceil(totalSeconds * FPS));
};
