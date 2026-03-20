import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  useVideoConfig,
  Video,
  Audio,
  Img,
} from 'remotion';
import type { EditSpec, Caption, Overlay } from '../types';
import { getVideoTracksCompositionOrder, getClipsForTrack } from '../spec-utils';
import { isImageClip } from '../media-utils';

const FPS = 30;

function getFileUrl(path: string): string {
  if (typeof window !== 'undefined' && window.electronAPI?.getFileUrl) {
    return window.electronAPI.getFileUrl(path);
  }
  return path;
}

function getCaptionContainerStyle(
  caption: Caption | Overlay,
  width: number,
  isOverlay?: boolean
): React.CSSProperties {
  const isOverlayType = isOverlay && (caption as Overlay).type === 'lower-third';
  const position =
    caption.position ??
    (isOverlayType ? 'bottom' : isOverlay ? 'center' : 'bottom');
  const align = caption.align ?? 'center';
  const defaultPadding = isOverlayType ? 120 : isOverlay ? 0 : 60;

  const justifyContent =
    position === 'top'
      ? 'flex-start'
      : position === 'center'
        ? 'center'
        : 'flex-end';
  const alignItems =
    align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';

  const paddingTop = position === 'top' ? defaultPadding : 0;
  const paddingBottom = position === 'bottom' ? defaultPadding : 0;
  const paddingLeft = align === 'left' ? 40 : 40;
  const paddingRight = align === 'right' ? 40 : 40;

  const style: React.CSSProperties = {
    justifyContent,
    alignItems,
    paddingTop,
    paddingBottom,
    paddingLeft,
    paddingRight,
    maxWidth: width - 80,
  };

  if (caption.x != null && caption.y != null) {
    return {
      ...style,
      justifyContent: 'center',
      alignItems: 'center',
      paddingTop: 0,
      paddingBottom: 0,
      paddingLeft: 0,
      paddingRight: 0,
      position: 'absolute',
      left: `${caption.x}%`,
      top: `${caption.y}%`,
      transform: 'translate(-50%, -50%)',
    };
  }

  return style;
}

function getTextStyle(caption: Caption | Overlay, isOverlay: boolean): React.CSSProperties {
  const isLowerThird = isOverlay && (caption as Overlay).type === 'lower-third';
  const defaultFontSize = isOverlay ? (isLowerThird ? 20 : 36) : 24;
  const fontSize = caption.fontSize ?? defaultFontSize;
  const padding = isOverlay && isLowerThird ? '6px 12px' : '8px 16px';

  return {
    backgroundColor: 'rgba(0,0,0,0.8)',
    color: 'white',
    padding,
    borderRadius: 4,
    fontSize,
    fontFamily: 'sans-serif',
    maxWidth: '100%',
    textAlign: (caption.align ?? 'center') as React.CSSProperties['textAlign'],
  };
}

interface MainCompositionProps {
  spec: EditSpec;
}

export const MainComposition: React.FC<MainCompositionProps> = ({ spec }) => {
  const { width, height } = useVideoConfig();
  const videoTracks = getVideoTracksCompositionOrder(spec);
  const audioClips = spec.audioClips ?? [];

  const videoContent = (
    <>
      {videoTracks.map((track) =>
        getClipsForTrack(spec, track.id).map((clip) => {
          const clipDuration = clip.end - clip.start;
          const fromFrame = Math.round(clip.timelineStart * FPS);
          const durationInFrames = Math.ceil(clipDuration * FPS);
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
              {isImageClip(clip) ? (
                <Img
                  src={src}
                  style={{ width, height, objectFit: 'contain' }}
                />
              ) : (
                <Video
                  src={src}
                  trimBefore={trimBefore}
                  trimAfter={trimAfter}
                  style={{ width, height, objectFit: 'contain' }}
                />
              )}
            </Sequence>
          );
        })
      )}
    </>
  );

  const orderedCaptionOverlays: Array<{ type: 'caption'; item: typeof spec.captions[0] } | { type: 'overlay'; item: typeof spec.overlays[0] }> = [
    ...spec.captions.map((c) => ({ type: 'caption' as const, item: c })),
    ...spec.overlays.map((o) => ({ type: 'overlay' as const, item: o })),
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {videoContent}

      {audioClips.map((audioClip) => {
        const fromFrame = Math.round(audioClip.start * FPS);
        const durationInFrames = Math.ceil((audioClip.end - audioClip.start) * FPS);
        const trimBeforeSec = audioClip.trimBefore ?? 0;
        const clipDurationSec = audioClip.end - audioClip.start;
        const trimAfterSec = audioClip.trimAfter ?? trimBeforeSec + clipDurationSec;
        const trimBefore = Math.round(trimBeforeSec * FPS);
        const trimAfter = Math.round(trimAfterSec * FPS);
        const volume = audioClip.volume ?? 1;

        return (
          <Sequence
            key={audioClip.id}
            from={fromFrame}
            durationInFrames={durationInFrames}
            name={`Audio ${audioClip.id}`}
          >
            <Audio
              src={getFileUrl(audioClip.audioPath)}
              trimBefore={trimBefore}
              trimAfter={trimAfter}
              volume={volume}
            />
          </Sequence>
        );
      })}

      {orderedCaptionOverlays.map(({ type, item }) => {
        const fromFrame = Math.round(item.start * FPS);
        const durationInFrames = Math.ceil((item.end - item.start) * FPS);
        const isOverlay = type === 'overlay';
        const containerStyle = getCaptionContainerStyle(item, width, isOverlay);
        const textStyle = getTextStyle(item, isOverlay);

        return (
          <Sequence
            key={`${type}-${item.id}`}
            from={fromFrame}
            durationInFrames={durationInFrames}
            name={`${type === 'caption' ? 'Caption' : 'Overlay'} ${item.id}`}
          >
            <AbsoluteFill style={containerStyle}>
              <div style={textStyle}>{item.text}</div>
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

export const getMainCompositionDuration = (spec: EditSpec): number => {
  let maxEnd = 0;
  for (const clip of spec.clips) {
    maxEnd = Math.max(maxEnd, clip.timelineStart + (clip.end - clip.start));
  }
  const audioClips = spec.audioClips ?? [];
  for (const a of audioClips) {
    maxEnd = Math.max(maxEnd, a.end);
  }
  return Math.max(1, Math.ceil(maxEnd * FPS));
};
