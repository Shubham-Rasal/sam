import React from 'react';
import {
  AbsoluteFill,
  Sequence,
  useVideoConfig,
  useCurrentFrame,
  Video,
  Audio,
  Img,
  interpolate,
} from 'remotion';
import { TransitionSeries, linearTiming, type TransitionPresentation } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';
import { wipe } from '@remotion/transitions/wipe';
import { flip } from '@remotion/transitions/flip';
// eslint-disable-next-line import/no-unresolved -- subpath export in @remotion/transitions/package.json
import { iris } from '@remotion/transitions/iris';
import { clockWipe } from '@remotion/transitions/clock-wipe';
import type { Clip, ClipTransition, ColorGrade, EditSpec, TextClip, TransitionType } from '../types';
import {
  getVideoTracksCompositionOrder,
  getClipsForTrack,
  getTextTracks,
  getTextClipsForTrack,
  getAudioTracks,
  getEditSpecDurationFrames,
} from '../spec-utils';
import { isImageClip } from '../media-utils';
import { getTextClipContainerStyle, getTextClipTypographyStyle } from '../text-clip-layout';

const FPS = 30;
const ADJ_EPS = 1e-3;

function getFileUrl(path: string): string {
  if (typeof window !== 'undefined' && window.electronAPI?.getFileUrl) {
    return window.electronAPI.getFileUrl(path);
  }
  return path;
}

function clipTimelineDurationSec(clip: Clip): number {
  return Math.max(0, clip.end - clip.start);
}

function clipTimelineDurationFrames(clip: Clip): number {
  return Math.max(1, Math.round(clipTimelineDurationSec(clip) * FPS));
}

function clipTimelineEndSec(clip: Clip): number {
  return clip.timelineStart + clipTimelineDurationSec(clip);
}

function adjacentOnTimeline(a: Clip, b: Clip): boolean {
  return Math.abs(b.timelineStart - clipTimelineEndSec(a)) < ADJ_EPS;
}

function getTransitionFrames(trans: ClipTransition | undefined, d1: number, d2: number): number {
  if (!trans || trans.type === 'none') return 0;
  const sec = trans.durationSeconds ?? 0.5;
  const requested = Math.round(sec * FPS);
  return Math.max(0, Math.min(requested, d1, d2));
}

/** CSS filter for preview; matches PropertiesPanel semantics (brightness offset -1..1). */
function colorGradeToFilter(cg: ColorGrade | undefined): string | undefined {
  if (!cg) return undefined;
  const brightness = cg.brightness ?? 0;
  const contrast = cg.contrast ?? 1;
  const saturation = cg.saturation ?? 1;
  const b = Math.max(0, 1 + brightness);
  return `brightness(${b}) contrast(${contrast}) saturate(${saturation})`;
}

function transitionPresentationForType(
  type: TransitionType,
  width: number,
  height: number
): TransitionPresentation<Record<string, unknown>> {
  switch (type) {
    case 'none':
    case 'crossfade':
    case 'fade':
    case 'dissolve':
      return fade() as TransitionPresentation<Record<string, unknown>>;
    case 'slide_left':
      return slide({ direction: 'from-right' }) as TransitionPresentation<Record<string, unknown>>;
    case 'slide_right':
      return slide({ direction: 'from-left' }) as TransitionPresentation<Record<string, unknown>>;
    case 'slide_up':
      return slide({ direction: 'from-bottom' }) as TransitionPresentation<Record<string, unknown>>;
    case 'slide_down':
      return slide({ direction: 'from-top' }) as TransitionPresentation<Record<string, unknown>>;
    case 'wipe_left':
      return wipe({ direction: 'from-right' }) as TransitionPresentation<Record<string, unknown>>;
    case 'wipe_right':
      return wipe({ direction: 'from-left' }) as TransitionPresentation<Record<string, unknown>>;
    case 'wipe_up':
      return wipe({ direction: 'from-bottom' }) as TransitionPresentation<Record<string, unknown>>;
    case 'wipe_down':
      return wipe({ direction: 'from-top' }) as TransitionPresentation<Record<string, unknown>>;
    case 'zoom':
      return iris({ width, height }) as TransitionPresentation<Record<string, unknown>>;
    case 'rotate':
      return clockWipe({ width, height }) as TransitionPresentation<Record<string, unknown>>;
    case 'flip':
      return flip() as TransitionPresentation<Record<string, unknown>>;
    default:
      return fade() as TransitionPresentation<Record<string, unknown>>;
  }
}

interface ClipVideoInnerProps {
  clip: Clip;
  width: number;
  height: number;
  muted: boolean;
  trimBefore: number;
  trimAfter: number;
}

const ClipVideoInner: React.FC<ClipVideoInnerProps> = ({ clip, width, height, muted, trimBefore, trimAfter }) => {
  const src = getFileUrl(clip.videoPath);
  const filter = colorGradeToFilter(clip.colorGrade);
  const media = isImageClip(clip) ? (
    <Img src={src} style={{ width, height, objectFit: 'contain' }} />
  ) : (
    <Video
      src={src}
      trimBefore={trimBefore}
      trimAfter={trimAfter}
      muted={muted}
      acceptableTimeShiftInSeconds={0.5}
      style={{ width, height, objectFit: 'contain' }}
    />
  );
  if (!filter) {
    return <>{media}</>;
  }
  return (
    <AbsoluteFill style={{ filter }}>
      {media}
    </AbsoluteFill>
  );
};

function computeChainTotalFrames(clips: Clip[]): number {
  let sumD = 0;
  let sumT = 0;
  for (let i = 0; i < clips.length; i++) {
    sumD += clipTimelineDurationFrames(clips[i]!);
    if (i < clips.length - 1) {
      const c = clips[i]!;
      const n = clips[i + 1]!;
      const d1 = clipTimelineDurationFrames(c);
      const d2 = clipTimelineDurationFrames(n);
      sumT += getTransitionFrames(c.outTransition, d1, d2);
    }
  }
  return Math.max(1, sumD - sumT);
}

interface VideoClipChainProps {
  clips: Clip[];
  width: number;
  height: number;
}

const VideoClipChain: React.FC<VideoClipChainProps> = ({ clips, width, height }) => {
  const fromFrame = Math.round(clips[0]!.timelineStart * FPS);
  const totalFrames = computeChainTotalFrames(clips);

  const children: React.ReactNode[] = [];
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i]!;
    const trimBefore = Math.round(clip.start * FPS);
    const trimAfter = Math.round(clip.end * FPS);
    const dur = clipTimelineDurationFrames(clip);
    /** Never play audio from `<Video>` — all sound comes from `audioClips` so deleting/muting audio tracks works. */
    const muted = !isImageClip(clip);

    children.push(
      <TransitionSeries.Sequence
        key={clip.id}
        durationInFrames={dur}
        name={`Clip ${clip.id}`}
      >
        <ClipVideoInner
          clip={clip}
          width={width}
          height={height}
          muted={muted}
          trimBefore={trimBefore}
          trimAfter={trimAfter}
        />
      </TransitionSeries.Sequence>
    );

    if (i < clips.length - 1) {
      const next = clips[i + 1]!;
      const d1 = dur;
      const d2 = clipTimelineDurationFrames(next);
      const tFrames = getTransitionFrames(clip.outTransition, d1, d2);
      if (tFrames > 0 && clip.outTransition) {
        const pres = transitionPresentationForType(clip.outTransition.type, width, height);
        children.push(
          <TransitionSeries.Transition
            key={`t-${clip.id}-${next.id}`}
            timing={linearTiming({ durationInFrames: tFrames })}
            presentation={pres}
          />
        );
      }
    }
  }

  return (
    <Sequence from={fromFrame} durationInFrames={totalFrames}>
      <TransitionSeries>{children}</TransitionSeries>
    </Sequence>
  );
};

interface SingleVideoClipSequenceProps {
  clip: Clip;
  width: number;
  height: number;
}

const SingleVideoClipSequence: React.FC<SingleVideoClipSequenceProps> = ({
  clip,
  width,
  height,
}) => {
  const fromFrame = Math.round(clip.timelineStart * FPS);
  const trimBefore = Math.round(clip.start * FPS);
  const trimAfter = Math.round(clip.end * FPS);
  const durationInFrames = clipTimelineDurationFrames(clip);
  const muted = !isImageClip(clip);

  return (
    <Sequence from={fromFrame} durationInFrames={durationInFrames} name={`Clip ${clip.id}`}>
      <ClipVideoInner
        clip={clip}
        width={width}
        height={height}
        muted={muted}
        trimBefore={trimBefore}
        trimAfter={trimAfter}
      />
    </Sequence>
  );
};

/** Renders one video track: chains TransitionSeries where adjacent clips have transitions. */
function renderVideoTrackClips(
  clips: Clip[],
  width: number,
  height: number
): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < clips.length) {
    const chain: Clip[] = [clips[i]!];
    let j = i;
    while (j < clips.length - 1) {
      const c = clips[j]!;
      const n = clips[j + 1]!;
      if (!adjacentOnTimeline(c, n)) break;
      if (!c.outTransition || c.outTransition.type === 'none') break;
      const d1 = clipTimelineDurationFrames(c);
      const d2 = clipTimelineDurationFrames(n);
      if (getTransitionFrames(c.outTransition, d1, d2) <= 0) break;
      chain.push(n);
      j++;
    }

    if (chain.length === 1) {
      const c = chain[0]!;
      out.push(<SingleVideoClipSequence key={c.id} clip={c} width={width} height={height} />);
      i += 1;
    } else {
      out.push(
        <VideoClipChain
          key={`chain-${chain[0]!.id}`}
          clips={chain}
          width={width}
          height={height}
        />
      );
      i = j + 1;
    }
  }
  return out;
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

function AnimatedTextContent({
  clip,
  durationInFrames,
  containerStyle,
  children,
}: {
  clip: TextClip;
  durationInFrames: number;
  containerStyle: React.CSSProperties;
  children: React.ReactNode;
}) {
  const frame = useCurrentFrame();
  const anim = clip.animation;
  if (!anim || anim.durationFrames <= 0) {
    return <AbsoluteFill style={containerStyle}>{children}</AbsoluteFill>;
  }

  const enter = Math.min(anim.durationFrames, durationInFrames);
  const exit = Math.min(anim.exitDurationFrames ?? 0, Math.max(0, durationInFrames - enter));
  const exitStart = durationInFrames - exit;

  let opacity = 1;
  let transform = 'translateY(0px) scale(1)';

  if (frame < enter) {
    const t = interpolate(frame, [0, Math.max(1, enter) - 1], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    switch (anim.type) {
      case 'fade':
        opacity = t;
        break;
      case 'slide-up':
        opacity = 1;
        transform = `translateY(${(1 - t) * 48}px) scale(1)`;
        break;
      case 'slide-down':
        opacity = 1;
        transform = `translateY(${(t - 1) * 48}px) scale(1)`;
        break;
      case 'scale':
        opacity = t;
        transform = `translateY(0px) scale(${0.75 + 0.25 * t})`;
        break;
      case 'typewriter':
        opacity = 1;
        break;
      default:
        opacity = t;
    }
  } else if (exit > 0 && frame >= exitStart) {
    const ef = frame - exitStart;
    const denom = Math.max(1, exit - 1);
    const t = interpolate(ef, [0, denom], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    switch (anim.type) {
      case 'fade':
        opacity = 1 - t;
        break;
      case 'slide-up':
        opacity = 1;
        transform = `translateY(${-t * 40}px) scale(1)`;
        break;
      case 'slide-down':
        opacity = 1;
        transform = `translateY(${t * 40}px) scale(1)`;
        break;
      case 'scale':
        opacity = 1 - t;
        transform = `translateY(0px) scale(${1 - 0.2 * t})`;
        break;
      case 'typewriter':
        opacity = 1 - t;
        break;
      default:
        opacity = 1 - t;
    }
  }

  return (
    <AbsoluteFill style={{ ...containerStyle, opacity, transform }}>
      {children}
    </AbsoluteFill>
  );
}

function TypewriterBlockText({
  clip,
  containerStyle,
  textStyle,
  durationInFrames,
}: {
  clip: TextClip;
  containerStyle: React.CSSProperties;
  textStyle: React.CSSProperties;
  durationInFrames: number;
}) {
  const frame = useCurrentFrame();
  const anim = clip.animation;
  const enter = anim ? Math.min(anim.durationFrames, durationInFrames) : 0;
  const full = clip.text ?? '';
  if (!anim || anim.type !== 'typewriter' || enter <= 0) {
    return (
      <AbsoluteFill style={containerStyle}>
        <div style={textStyle}>{full}</div>
      </AbsoluteFill>
    );
  }
  const t = interpolate(frame, [0, Math.max(1, enter) - 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const len = Math.max(0, Math.floor(t * full.length));
  const shown = full.slice(0, len);
  return (
    <AbsoluteFill style={containerStyle}>
      <div style={textStyle}>{shown}</div>
    </AbsoluteFill>
  );
}

function TextClipLayer({
  tc,
  width,
  durationInFrames,
}: {
  tc: TextClip;
  width: number;
  durationInFrames: number;
}) {
  const containerStyle = getTextClipContainerStyle(tc, width);
  const textStyle = getTextClipTypographyStyle(tc);
  const anim = tc.animation;

  if (tc.mode === 'word_timed' && tc.words?.length) {
    return (
      <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} containerStyle={containerStyle}>
        <WordTimedText clip={tc} containerStyle={{}} textStyle={textStyle} />
      </AnimatedTextContent>
    );
  }

  if (anim?.type === 'typewriter') {
    return (
      <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} containerStyle={containerStyle}>
        <TypewriterBlockText
          clip={tc}
          containerStyle={{}}
          textStyle={textStyle}
          durationInFrames={durationInFrames}
        />
      </AnimatedTextContent>
    );
  }

  const block = (
    <AbsoluteFill style={containerStyle}>
      <div style={textStyle}>{tc.text}</div>
    </AbsoluteFill>
  );

  if (!anim) {
    return block;
  }

  return (
    <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} containerStyle={containerStyle}>
      {block}
    </AnimatedTextContent>
  );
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
      {videoTracks.flatMap((track) => {
        const clips = getClipsForTrack(spec, track.id);
        return renderVideoTrackClips(clips, width, height);
      })}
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

          return (
            <Sequence
              key={`text-${tc.id}`}
              from={fromFrame}
              durationInFrames={durationInFrames}
              name={`TextClip ${tc.id}`}
            >
              <TextClipLayer tc={tc} width={width} durationInFrames={durationInFrames} />
            </Sequence>
          );
        })
      )}
    </AbsoluteFill>
  );
};

export const getMainCompositionDuration = (spec: EditSpec): number => getEditSpecDurationFrames(spec);
