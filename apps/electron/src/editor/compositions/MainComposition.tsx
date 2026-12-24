import React, { useMemo } from 'react';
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
import { buildProjectFontFaceRules } from '../project-fonts';
import {
  getVideoTracksCompositionOrder,
  getClipsForTrack,
  getTextTracks,
  getTextClipsForTrack,
  getAudioTracks,
  getEditSpecDurationFrames,
} from '../spec-utils';
import { isImageClip } from '../media-utils';
import { parseBracketKaraokeText } from '../bracket-karaoke';
import { BracketKaraokeWordRow, KaraokeWordRow } from '../KaraokeWordRow';
import { getTextClipInnerLayoutStyle, getTextClipTypographyStyle } from '../text-clip-layout';
import { PreviewFrame } from '../preview-frame';

const FPS = 30;
const ADJ_EPS = 1 / (FPS * 2); // half a frame — tolerates float drift without joining clips with real gaps

const MediaBaseUrlContext = React.createContext<string | null>(null);

function getFileUrl(filePath: string, mediaBaseUrl?: string | null): string {
  if (typeof window !== 'undefined' && window.electronAPI?.getFileUrl) {
    return window.electronAPI.getFileUrl(filePath);
  }
  // During Remotion headless export, window.electronAPI is unavailable.
  // Rewrite absolute paths to go through the local media HTTP server.
  if (mediaBaseUrl && (filePath.startsWith('/') || /^[A-Za-z]:[\\/]/.test(filePath))) {
    return `${mediaBaseUrl.replace(/\/$/, '')}/media?path=${encodeURIComponent(filePath)}`;
  }
  return filePath;
}

function useFileUrl(filePath: string): string {
  const mediaBaseUrl = React.useContext(MediaBaseUrlContext);
  return getFileUrl(filePath, mediaBaseUrl);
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

/** Same layout as DraggableVideoOverlay: center %, scale, crop insets. */
function ClipPreviewFrame({ clip, children }: { clip: Clip; children: React.ReactNode }) {
  return (
    <PreviewFrame
      previewX={clip.previewX}
      previewY={clip.previewY}
      previewScale={clip.previewScale}
      crop={clip.crop}
    >
      {children}
    </PreviewFrame>
  );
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
  const src = useFileUrl(clip.videoPath);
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
    return <ClipPreviewFrame clip={clip}>{media}</ClipPreviewFrame>;
  }
  return (
    <ClipPreviewFrame clip={clip}>
      <AbsoluteFill style={{ filter }}>{media}</AbsoluteFill>
    </ClipPreviewFrame>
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

function WordTimedText({
  clip,
  textStyle,
  durationInFrames,
}: {
  clip: TextClip;
  textStyle: React.CSSProperties;
  durationInFrames: number;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTime = clip.start + frame / fps;
  const words = clip.words ?? [];
  if (!words.length) {
    return <div style={textStyle}>{clip.text}</div>;
  }

  const anim = clip.animation;
  const fullLine = words.map((w) => w.text).join(' ');
  const enter =
    anim?.type === 'typewriter' && anim.durationFrames > 0
      ? Math.min(anim.durationFrames, durationInFrames)
      : 0;

  if (enter > 0 && frame < enter) {
    const t = interpolate(frame, [0, Math.max(1, enter) - 1], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const len = Math.max(0, Math.floor(t * fullLine.length));
    return <div style={textStyle}>{fullLine.slice(0, len)}</div>;
  }

  return (
    <KaraokeWordRow
      words={words}
      textStyle={textStyle}
      align={clip.align ?? 'center'}
      absoluteCurrentTime={currentTime}
    />
  );
}

function AnimatedTextContent({
  clip,
  durationInFrames,
  innerStyle,
  children,
}: {
  clip: TextClip;
  durationInFrames: number;
  innerStyle: React.CSSProperties;
  children: React.ReactNode;
}) {
  const frame = useCurrentFrame();
  const anim = clip.animation;
  if (!anim || anim.durationFrames <= 0) {
    return <AbsoluteFill style={innerStyle}>{children}</AbsoluteFill>;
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
    <AbsoluteFill style={{ ...innerStyle, opacity, transform }}>
      {children}
    </AbsoluteFill>
  );
}

function TypewriterBlockText({
  clip,
  textStyle,
  durationInFrames,
}: {
  clip: TextClip;
  textStyle: React.CSSProperties;
  durationInFrames: number;
}) {
  const frame = useCurrentFrame();
  const anim = clip.animation;
  const enter = anim ? Math.min(anim.durationFrames, durationInFrames) : 0;
  const full = clip.text ?? '';
  if (!anim || anim.type !== 'typewriter' || enter <= 0) {
    return <div style={textStyle}>{full}</div>;
  }
  const t = interpolate(frame, [0, Math.max(1, enter) - 1], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const len = Math.max(0, Math.floor(t * full.length));
  const shown = full.slice(0, len);
  return <div style={textStyle}>{shown}</div>;
}

function ProjectFontFaces({
  workspaceFolder,
  spec,
}: {
  workspaceFolder?: string | null;
  spec: EditSpec;
}) {
  const css = useMemo(
    () => buildProjectFontFaceRules(workspaceFolder ?? undefined, spec.projectFonts),
    [workspaceFolder, spec.projectFonts]
  );
  if (!css) return null;
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}

function TextClipLayer({
  tc,
  durationInFrames,
  spec,
}: {
  tc: TextClip;
  durationInFrames: number;
  spec: EditSpec;
}) {
  const innerStyle = getTextClipInnerLayoutStyle(tc);
  const textStyle = getTextClipTypographyStyle(tc, spec);
  const anim = tc.animation;

  const wrapFrame = (node: React.ReactNode) => (
    <PreviewFrame
      previewX={tc.previewX}
      previewY={tc.previewY}
      previewScale={tc.previewScale}
      crop={tc.crop}
    >
      {node}
    </PreviewFrame>
  );

  if (tc.mode === 'word_timed' && tc.words?.length) {
    return wrapFrame(
      <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} innerStyle={innerStyle}>
        <WordTimedText
          clip={tc}
          textStyle={textStyle}
          durationInFrames={durationInFrames}
        />
      </AnimatedTextContent>
    );
  }

  if (anim?.type === 'typewriter') {
    return wrapFrame(
      <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} innerStyle={innerStyle}>
        <TypewriterBlockText clip={tc} textStyle={textStyle} durationInFrames={durationInFrames} />
      </AnimatedTextContent>
    );
  }

  const bracketParsed = tc.mode === 'block' ? parseBracketKaraokeText(tc.text) : null;
  if (bracketParsed) {
    const row = (
      <BracketKaraokeWordRow
        words={bracketParsed.words}
        highlightStart={bracketParsed.highlightStart}
        highlightEnd={bracketParsed.highlightEnd}
        textStyle={textStyle}
        align={tc.align ?? 'center'}
      />
    );
    if (!anim) {
      return wrapFrame(<AbsoluteFill style={innerStyle}>{row}</AbsoluteFill>);
    }
    return wrapFrame(
      <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} innerStyle={innerStyle}>
        {row}
      </AnimatedTextContent>
    );
  }

  const plain = (
    <AbsoluteFill style={innerStyle}>
      <div style={textStyle}>{tc.text}</div>
    </AbsoluteFill>
  );

  if (!anim) {
    return wrapFrame(plain);
  }

  return wrapFrame(
    <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} innerStyle={innerStyle}>
      <div style={textStyle}>{tc.text}</div>
    </AnimatedTextContent>
  );
}

interface AudioClipSequenceProps {
  audioClip: NonNullable<EditSpec['audioClips']>[number];
  spec: EditSpec;
  exportAudioGain: number;
}

const AudioClipSequence: React.FC<AudioClipSequenceProps> = ({ audioClip, spec, exportAudioGain }) => {
  const src = useFileUrl(audioClip.audioPath);
  const fromFrame = Math.round(audioClip.start * FPS);
  const trimBeforeSec = audioClip.trimBefore ?? 0;
  const clipDurationSec = audioClip.end - audioClip.start;
  const trimAfterSec = audioClip.trimAfter ?? trimBeforeSec + clipDurationSec;
  const trimBefore = Math.round(trimBeforeSec * FPS);
  const trimAfter = Math.round(trimAfterSec * FPS);
  const durationInFramesAudio = Math.max(1, trimAfter - trimBefore);
  const track = spec.tracks?.find((t) => t.id === audioClip.trackId);
  const trackVolume = track?.type === 'audio' ? (track.volume ?? 1) : 1;
  const volume = track?.muted ? 0 : (audioClip.volume ?? 1) * trackVolume * exportAudioGain;
  return (
    <Sequence from={fromFrame} durationInFrames={durationInFramesAudio} name={`Audio ${audioClip.id}`}>
      <Audio src={src} trimBefore={trimBefore} trimAfter={trimAfter} volume={volume} />
    </Sequence>
  );
};

interface MainCompositionProps {
  spec: EditSpec;
  /** Workspace root for loading `.sam/fonts` in preview. */
  workspaceFolder?: string | null;
  /** Master output gain (1 = 100%). Applied to all audio clips. */
  exportAudioGain?: number;
  /** Local HTTP server base URL (main process) so headless Chrome can load absolute file paths. */
  mediaBaseUrl?: string | null;
}

export const MainComposition: React.FC<MainCompositionProps> = ({ spec, workspaceFolder, exportAudioGain = 1, mediaBaseUrl }) => {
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
    <MediaBaseUrlContext.Provider value={mediaBaseUrl ?? null}>
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <ProjectFontFaces workspaceFolder={workspaceFolder} spec={spec} />
      {videoContent}

      {audioClips.map((audioClip) => (
        <AudioClipSequence key={audioClip.id} audioClip={audioClip} spec={spec} exportAudioGain={exportAudioGain} />
      ))}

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
              <TextClipLayer tc={tc} durationInFrames={durationInFrames} spec={spec} />
            </Sequence>
          );
        })
      )}
    </AbsoluteFill>
    </MediaBaseUrlContext.Provider>
  );
};

export const getMainCompositionDuration = (spec: EditSpec): number => getEditSpecDurationFrames(spec);
