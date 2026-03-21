import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  useVideoConfig,
  useCurrentFrame,
  Video,
  Audio,
  Img,
} from 'remotion';
import type { EditSpec, TextClip } from '../types';
import { getVideoTracksCompositionOrder, getClipsForTrack, getTextTracks, getTextClipsForTrack, getAudioTracks } from '../spec-utils';
import { isImageClip } from '../media-utils';
import { getCaptionStyleProps } from '../caption-styles';

const FPS = 30;

function getFileUrl(path: string): string {
  if (typeof window !== 'undefined' && window.electronAPI?.getFileUrl) {
    return window.electronAPI.getFileUrl(path);
  }
  return path;
}

function getTextStyle(tc: TextClip): React.CSSProperties {
  const fontSize = tc.fontSize ?? 48;
  const basePadding = '8px 16px';
  const styleProps = getCaptionStyleProps(tc.captionStyle, basePadding, {
    textColor: tc.textColor,
    highlightColor: tc.highlightColor,
  });

  const base: React.CSSProperties = {
    ...styleProps,
    fontSize,
    maxWidth: '100%',
    textAlign: (tc.align ?? 'center') as React.CSSProperties['textAlign'],
  };
  if (tc.captionStyle == null) {
    base.backgroundColor = 'transparent';
  }
  return base;
}

function getTextClipContainerStyle(tc: TextClip, width: number): React.CSSProperties {
  const position = tc.position ?? 'center';
  const align = tc.align ?? 'center';
  const justifyContent =
    position === 'top' ? 'flex-start' : position === 'center' ? 'center' : 'flex-end';
  const alignItems =
    align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';

  const style: React.CSSProperties = {
    justifyContent,
    alignItems,
    paddingTop: position === 'top' ? 80 : 0,
    paddingBottom: position === 'bottom' ? 80 : 0,
    paddingLeft: 40,
    paddingRight: 40,
    maxWidth: width - 80,
  };

  if (tc.x != null && tc.y != null) {
    return {
      ...style,
      justifyContent: 'center',
      alignItems: 'center',
      paddingTop: 0,
      paddingBottom: 0,
      paddingLeft: 0,
      paddingRight: 0,
      position: 'absolute',
      left: `${tc.x}%`,
      top: `${tc.y}%`,
      transform: 'translate(-50%, -50%)',
    };
  }
  return style;
}

/** Binary search for word at currentTime; words assumed sorted by start */
function findWordAtTime(
  words: Array<{ start: number; end: number; text: string }>,
  currentTime: number
): { start: number; end: number; text: string } | undefined {
  if (words.length === 0) return undefined;
  let lo = 0;
  let hi = words.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = words[mid]!;
    if (currentTime < w.start) hi = mid - 1;
    else if (currentTime >= w.end) lo = mid + 1;
    else return w;
  }
  return undefined;
}

function WordTimedText({ clip, containerStyle, textStyle }: { clip: TextClip; containerStyle: React.CSSProperties; textStyle: React.CSSProperties }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTime = clip.start + frame / fps;
  const words = clip.words ?? [];
  const activeWord = findWordAtTime(words, currentTime);
  const displayText = activeWord?.text ?? (words[0]?.text ?? clip.text);
  return (
    <AbsoluteFill style={containerStyle}>
      <div style={textStyle}>{displayText}</div>
    </AbsoluteFill>
  );
}

interface MainCompositionProps {
  spec: EditSpec;
}

export const MainComposition: React.FC<MainCompositionProps> = ({ spec }) => {
  const { width, height } = useVideoConfig();
  const videoTracks = getVideoTracksCompositionOrder(spec);
  const audioClips = spec.audioClips ?? [];

  const hasLinkedAudio = (clipId: string) =>
    (spec.audioClips ?? []).some((a) => a.linkedClipId === clipId);

  const videoContent = (
    <>
      {videoTracks.map((track) =>
        getClipsForTrack(spec, track.id).map((clip) => {
          const fromFrame = Math.round(clip.timelineStart * FPS);
          const trimBefore = Math.round(clip.start * FPS);
          const trimAfter = Math.round(clip.end * FPS);
          const durationInFrames = Math.max(1, trimAfter - trimBefore);
          const src = getFileUrl(clip.videoPath);
          const muted = !isImageClip(clip) && hasLinkedAudio(clip.id);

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
                  muted={muted}
                  acceptableTimeShiftInSeconds={0.5}
                  style={{ width, height, objectFit: 'contain' }}
                />
              )}
            </Sequence>
          );
        })
      )}
    </>
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {videoContent}

      {(() => {
        const audioTracksOrdered = getAudioTracks(spec);
        const trackPriorityFactor = (trackId: string) => {
          const idx = audioTracksOrdered.findIndex((t) => t.id === trackId);
          if (idx <= 0) return 1;
          return Math.pow(0.35, idx);
        };
        return audioClips.map((audioClip) => {
          const fromFrame = Math.round(audioClip.start * FPS);
          const trimBeforeSec = audioClip.trimBefore ?? 0;
          const clipDurationSec = audioClip.end - audioClip.start;
          const trimAfterSec = audioClip.trimAfter ?? trimBeforeSec + clipDurationSec;
          const trimBefore = Math.round(trimBeforeSec * FPS);
          const trimAfter = Math.round(trimAfterSec * FPS);
          const durationInFramesAudio = Math.max(1, trimAfter - trimBefore);
          const track = spec.tracks?.find((t) => t.id === audioClip.trackId);
          const trackVolume = track?.type === 'audio' ? (track.volume ?? 1) : 1;
          const priorityFactor = trackPriorityFactor(audioClip.trackId);
          const volume = (audioClip.volume ?? 1) * trackVolume * priorityFactor;

          return (
            <Sequence
              key={audioClip.id}
              from={fromFrame}
              durationInFrames={durationInFramesAudio}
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
        });
      })()}

      {getTextTracks(spec).flatMap((track) =>
        getTextClipsForTrack(spec, track.id).map((tc) => {
          const fromFrame = Math.round(tc.start * FPS);
          const endF = Math.round(tc.end * FPS);
          const durationInFrames = Math.max(1, endF - fromFrame);
          const containerStyle = getTextClipContainerStyle(tc, width);

          if (tc.mode === 'word_timed' && tc.words?.length) {
            return (
              <Sequence
                key={`text-${tc.id}`}
                from={fromFrame}
                durationInFrames={durationInFrames}
                name={`TextClip ${tc.id}`}
              >
                <WordTimedText clip={tc} containerStyle={containerStyle} textStyle={getTextStyle(tc)} />
              </Sequence>
            );
          }
          return (
            <Sequence
              key={`text-${tc.id}`}
              from={fromFrame}
              durationInFrames={durationInFrames}
              name={`TextClip ${tc.id}`}
            >
              <AbsoluteFill style={containerStyle}>
                <div style={getTextStyle(tc)}>{tc.text}</div>
              </AbsoluteFill>
            </Sequence>
          );
        })
      )}
    </AbsoluteFill>
  );
};

export const getMainCompositionDuration = (spec: EditSpec): number => {
  let maxEndFrame = 1;
  for (const clip of spec.clips) {
    const from = Math.round(clip.timelineStart * FPS);
    const trimB = Math.round(clip.start * FPS);
    const trimA = Math.round(clip.end * FPS);
    maxEndFrame = Math.max(maxEndFrame, from + Math.max(1, trimA - trimB));
  }
  for (const a of spec.audioClips ?? []) {
    const from = Math.round(a.start * FPS);
    const trimBs = a.trimBefore ?? 0;
    const trimAs = a.trimAfter ?? trimBs + (a.end - a.start);
    const trimB = Math.round(trimBs * FPS);
    const trimA = Math.round(trimAs * FPS);
    maxEndFrame = Math.max(maxEndFrame, from + Math.max(1, trimA - trimB));
  }
  for (const tc of spec.textClips ?? []) {
    const from = Math.round(tc.start * FPS);
    maxEndFrame = Math.max(maxEndFrame, from + Math.max(1, Math.round(tc.end * FPS) - from));
  }
  return Math.max(1, maxEndFrame);
};
