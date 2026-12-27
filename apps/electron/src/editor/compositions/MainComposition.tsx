import React, { useEffect, useMemo, useState } from 'react';
import {
  AbsoluteFill,
  Sequence,
  useVideoConfig,
  useCurrentFrame,
  Video,
  Audio,
  Img,
  Freeze,
  OffthreadVideo,
  getRemotionEnvironment,
  interpolate,
  continueRender,
  delayRender,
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
  getEditSpecDurationFrames,
  toFrameRange,
} from '../spec-utils';
import { getClipTimelineEndSec, isImageClip } from '../media-utils';
import { parseBracketKaraokeText } from '../bracket-karaoke';
import { BracketKaraokeWordRow, KaraokeWordRow } from '../KaraokeWordRow';
import { getTextClipInnerLayoutStyle, getTextClipTypographyStyle, getTextScale } from '../text-clip-layout';
import { PreviewFrame } from '../preview-frame';
import type { Still } from '../export-stills';
import { useMediaUrl } from '../media-url';

const FPS = 30;
const ADJ_EPS = 1 / (FPS * 2); // half a frame — tolerates float drift without joining clips with real gaps

/** Load the next clip a second early so cuts do not flash black in the preview. */
const PREMOUNT_FRAMES = FPS;

const MediaBaseUrlContext = React.createContext<string | null>(null);

function useFileUrl(filePath: string): string {
  const mediaBaseUrl = React.useContext(MediaBaseUrlContext);
  const url = useMediaUrl(filePath);
  // During Remotion headless export, window.electronAPI is unavailable.
  // Rewrite absolute paths to go through the local media HTTP server.
  if (mediaBaseUrl && (filePath.startsWith('/') || /^[A-Za-z]:[\\/]/.test(filePath))) {
    return `${mediaBaseUrl.replace(/\/$/, '')}/media?path=${encodeURIComponent(filePath)}`;
  }
  return url;
}

function clipFrameRange(clip: Clip): { from: number; duration: number } {
  return toFrameRange(clip.timelineStart, getClipTimelineEndSec(clip));
}

function adjacentOnTimeline(a: Clip, b: Clip): boolean {
  return Math.abs(b.timelineStart - getClipTimelineEndSec(a)) < ADJ_EPS;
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
      rotation={clip.rotation}
      opacity={clip.opacity}
    >
      {children}
    </PreviewFrame>
  );
}

/** With no clip after it to blend into, a clip that ends in a fade goes to black. */
export function getEndFadeFrames(clip: Clip): number {
  const t = clip.outTransition;
  if (t?.type !== 'fade') return 0;
  return Math.min(Math.round((t.durationSeconds ?? 0.5) * FPS), clipFrameRange(clip).duration);
}

function presentationForType(type: TransitionType, width: number, height: number) {
  switch (type) {
    case 'slide_left':
      return slide({ direction: 'from-right' });
    case 'slide_right':
      return slide({ direction: 'from-left' });
    case 'slide_up':
      return slide({ direction: 'from-bottom' });
    case 'slide_down':
      return slide({ direction: 'from-top' });
    case 'wipe_left':
      return wipe({ direction: 'from-right' });
    case 'wipe_right':
      return wipe({ direction: 'from-left' });
    case 'wipe_up':
      return wipe({ direction: 'from-bottom' });
    case 'wipe_down':
      return wipe({ direction: 'from-top' });
    case 'zoom':
      return iris({ width, height });
    case 'rotate':
      return clockWipe({ width, height });
    case 'flip':
      return flip();
    default: // none, crossfade, fade, dissolve
      return fade();
  }
}

const transitionPresentationForType = (type: TransitionType, width: number, height: number) =>
  presentationForType(type, width, height) as TransitionPresentation<Record<string, unknown>>;

/** Kinds of video file that can have see-through parts. */
const MAY_BE_SEE_THROUGH = /\.(webm|mov|mkv)$/i;

/**
 * The export takes each frame straight from the file, which is exact and much faster than waiting for
 * a player in the page to seek. The preview plays the file.
 */
const ClipVideo: React.FC<{
  src: string;
  /** Keeps the see-through parts in the export. Drawing such frames is slower, so only where a file can have them. */
  transparent: boolean;
  trimBefore: number;
  playbackRate: number;
  muted: boolean;
  style: React.CSSProperties;
}> = ({ transparent, ...props }) =>
  getRemotionEnvironment().isRendering ? (
    <OffthreadVideo {...props} transparent={transparent} />
  ) : (
    <Video {...props} acceptableTimeShiftInSeconds={0.5} />
  );

interface ClipVideoInnerProps {
  clip: Clip;
  width: number;
  height: number;
}

const ClipVideoInner: React.FC<ClipVideoInnerProps> = ({ clip, width, height }) => {
  const src = useFileUrl(clip.videoPath);
  const filter = colorGradeToFilter(clip.colorGrade);
  const media = isImageClip(clip) ? (
    <Img src={src} style={{ width, height, objectFit: 'contain' }} />
  ) : (
    // Never plays sound: all audio comes from `audioClips`, so muting or deleting it works.
    // The surrounding Sequence ends the clip; `trimAfter` counts source frames before speed is
    // applied and would cut a sped-up or slowed-down clip at the wrong place.
    <ClipVideo
      src={src}
      transparent={MAY_BE_SEE_THROUGH.test(clip.videoPath)}
      trimBefore={Math.round(clip.start * FPS)}
      playbackRate={clip.speed != null && clip.speed > 0 ? clip.speed : 1}
      muted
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

/** Takes the picture to black over the last `frames` of a clip that lasts `duration` frames. */
const EndFade: React.FC<{ frames: number; duration: number; children: React.ReactNode }> = ({ frames, duration, children }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [duration - frames, duration - 1], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
};

interface VideoClipChainProps {
  clips: Clip[];
  width: number;
  height: number;
  /** Frames over which the last clip goes to black. */
  endFade: number;
}

/**
 * Clips joined by transitions. A transition overlaps two clips, so the outgoing clip keeps running
 * past its cut for the length of the transition. That way the next clip still starts exactly where
 * the timeline says, and picture stays in sync with sound.
 */
const VideoClipChain: React.FC<VideoClipChainProps> = ({ clips, width, height, endFade }) => {
  const ranges = clips.map(clipFrameRange);
  const first = ranges[0]!;
  const last = ranges[ranges.length - 1]!;

  const children: React.ReactNode[] = [];
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i]!;
    const next = clips[i + 1];
    const nextRange = ranges[i + 1];
    const visible = nextRange ? nextRange.from - ranges[i]!.from : ranges[i]!.duration;
    const tFrames = nextRange ? getTransitionFrames(clip.outTransition, visible, nextRange.duration) : 0;

    children.push(
      <TransitionSeries.Sequence
        key={clip.id}
        durationInFrames={visible + tFrames}
        premountFor={PREMOUNT_FRAMES}
        name={`Clip ${clip.id}`}
      >
        {!next && endFade > 1 ? (
          <EndFade frames={endFade} duration={visible}>
            <ClipVideoInner clip={clip} width={width} height={height} />
          </EndFade>
        ) : (
          <ClipVideoInner clip={clip} width={width} height={height} />
        )}
      </TransitionSeries.Sequence>
    );

    if (next && tFrames > 0 && clip.outTransition) {
      children.push(
        <TransitionSeries.Transition
          key={`t-${clip.id}-${next.id}`}
          timing={linearTiming({ durationInFrames: tFrames })}
          presentation={transitionPresentationForType(clip.outTransition.type, width, height)}
        />
      );
    }
  }

  return (
    <Sequence from={first.from} durationInFrames={last.from + last.duration - first.from}>
      <TransitionSeries>{children}</TransitionSeries>
    </Sequence>
  );
};

interface SingleVideoClipSequenceProps {
  clip: Clip;
  width: number;
  height: number;
  /** Frames over which the clip goes to black. */
  endFade: number;
}

const SingleVideoClipSequence: React.FC<SingleVideoClipSequenceProps> = ({
  clip,
  width,
  height,
  endFade,
}) => {
  const { from, duration } = clipFrameRange(clip);
  return (
    <Sequence
      from={from}
      durationInFrames={duration}
      premountFor={PREMOUNT_FRAMES}
      name={`Clip ${clip.id}`}
    >
      {endFade > 1 ? (
        <EndFade frames={endFade} duration={duration}>
          <ClipVideoInner clip={clip} width={width} height={height} />
        </EndFade>
      ) : (
        <ClipVideoInner clip={clip} width={width} height={height} />
      )}
    </Sequence>
  );
};

/** Renders one video track: chains TransitionSeries where adjacent clips have transitions. */
function renderVideoTrackClips(
  clips: Clip[],
  width: number,
  height: number
): TimedNode[] {
  const out: TimedNode[] = [];
  let i = 0;
  while (i < clips.length) {
    const chain: Clip[] = [clips[i]!];
    let j = i;
    while (j < clips.length - 1) {
      const c = clips[j]!;
      const n = clips[j + 1]!;
      if (!adjacentOnTimeline(c, n)) break;
      if (!c.outTransition || c.outTransition.type === 'none') break;
      const d1 = clipFrameRange(c).duration;
      const d2 = clipFrameRange(n).duration;
      if (getTransitionFrames(c.outTransition, d1, d2) <= 0) break;
      chain.push(n);
      j++;
    }

    const last = chain[chain.length - 1]!;
    const after = clips[i + chain.length];
    const endFade = after && adjacentOnTimeline(last, after) ? 0 : getEndFadeFrames(last);

    if (chain.length === 1) {
      const c = chain[0]!;
      out.push({
        ...clipFrameRange(c),
        node: <SingleVideoClipSequence key={c.id} clip={c} width={width} height={height} endFade={endFade} />,
      });
      i += 1;
    } else {
      const { from } = clipFrameRange(chain[0]!);
      const end = clipFrameRange(last);
      out.push({
        from,
        duration: end.from + end.duration - from,
        node: (
          <VideoClipChain
            key={`chain-${chain[0]!.id}`}
            clips={chain}
            width={width}
            height={height}
            endFade={endFade}
          />
        ),
      });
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
  const mediaBaseUrl = React.useContext(MediaBaseUrlContext);
  const fonts = spec.projectFonts;
  const css = useMemo(
    () => buildProjectFontFaceRules(workspaceFolder ?? undefined, fonts, mediaBaseUrl),
    [workspaceFolder, fonts, mediaBaseUrl]
  );
  // A frame drawn before its font has loaded would be exported in another font.
  const [handle] = useState(() =>
    css && getRemotionEnvironment().isRendering ? delayRender('Loading the fonts of the project') : null
  );
  useEffect(() => {
    if (handle === null) return;
    void Promise.allSettled((fonts ?? []).map((f) => document.fonts.load(`16px "${f.fontFamilyName}"`))).then((results) => {
      for (const r of results) if (r.status === 'rejected') console.error('A font could not be loaded', r.reason);
      continueRender(handle);
    });
  }, [handle, fonts]);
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
    return wrapFrame(
      <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} innerStyle={innerStyle}>
        {row}
      </AnimatedTextContent>
    );
  }

  return wrapFrame(
    <AnimatedTextContent clip={tc} durationInFrames={durationInFrames} innerStyle={innerStyle}>
      <div style={textStyle}>{tc.text}</div>
    </AnimatedTextContent>
  );
}

/** Gain (0–1) of a clip's fades at a frame counted from the start of the clip. */
export function audioFadeGain(
  frame: number,
  duration: number,
  fadeIn: number,
  fadeOut: number
): number {
  const up = fadeIn > 0 ? Math.min(1, Math.max(0, frame / fadeIn)) : 1;
  const down = fadeOut > 0 ? Math.min(1, Math.max(0, (duration - frame) / fadeOut)) : 1;
  return Math.min(up, down);
}

interface AudioClipSequenceProps {
  audioClip: NonNullable<EditSpec['audioClips']>[number];
  spec: EditSpec;
  exportAudioGain: number;
}

const AudioClipSequence: React.FC<AudioClipSequenceProps> = ({ audioClip, spec, exportAudioGain }) => {
  const src = useFileUrl(audioClip.audioPath);
  const { from, duration } = toFrameRange(audioClip.start, audioClip.end);
  const track = spec.tracks?.find((t) => t.id === audioClip.trackId);
  const trackVolume = track?.type === 'audio' ? (track.volume ?? 1) : 1;
  const volume = track?.muted ? 0 : (audioClip.volume ?? 1) * trackVolume * exportAudioGain;
  const fadeIn = Math.min(duration, Math.round((audioClip.fadeInDuration ?? 0) * FPS));
  const fadeOut = Math.min(duration, Math.round((audioClip.fadeOutDuration ?? 0) * FPS));
  const hasFade = fadeIn > 0 || fadeOut > 0;
  return (
    <Sequence from={from} durationInFrames={duration} name={`Audio ${audioClip.id}`}>
      <Audio
        src={src}
        trimBefore={Math.round((audioClip.trimBefore ?? 0) * FPS)}
        playbackRate={audioClip.speed != null && audioClip.speed > 0 ? audioClip.speed : 1}
        volume={
          hasFade ? (f: number) => volume * audioFadeGain(f, duration, fadeIn, fadeOut) : volume
        }
      />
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

/**
 * Only what plays near the current frame is mounted, a few seconds at a time. A long edit has more
 * than a thousand clips and captions, and evaluating all of them on every frame made the export of a
 * 15-minute video several times slower than the picture itself needs.
 */
const WINDOW_FRAMES = FPS * 3;

/** Does [from, from + duration) play, or load ahead, during window number `index`? */
export function isInFrameWindow(from: number, duration: number, index: number): boolean {
  return from + duration > index * WINDOW_FRAMES && from - PREMOUNT_FRAMES < (index + 1) * WINDOW_FRAMES;
}

interface TimedNode {
  from: number;
  duration: number;
  node: React.ReactNode;
}

const WindowedNodes = React.memo(function WindowedNodes({ items }: { items: TimedNode[] }) {
  const index = Math.floor(useCurrentFrame() / WINDOW_FRAMES);
  const visible = useMemo(
    () => items.filter((it) => isInFrameWindow(it.from, it.duration, index)).map((it) => it.node),
    [items, index]
  );
  return <>{visible}</>;
});

function useTextItems(spec: EditSpec): TimedNode[] {
  return useMemo(
    () =>
      getTextTracks(spec)
        .filter((t) => !t.hidden)
        .flatMap((track) =>
          getTextClipsForTrack(spec, track.id).map((tc): TimedNode => {
            const { from, duration } = toFrameRange(tc.start, tc.end);
            return {
              from,
              duration,
              node: (
                <Sequence key={`text-${tc.id}`} from={from} durationInFrames={duration} name={`TextClip ${tc.id}`}>
                  <TextClipLayer tc={tc} durationInFrames={duration} spec={spec} />
                </Sequence>
              ),
            };
          })
        ),
    [spec]
  );
}

export const MainComposition: React.FC<MainCompositionProps> = ({ spec, workspaceFolder, exportAudioGain = 1, mediaBaseUrl }) => {
  const { width, height } = useVideoConfig();
  const textScale = getTextScale(width, height);

  const videoItems = useMemo(
    () =>
      getVideoTracksCompositionOrder(spec)
        .filter((t) => !t.hidden)
        .flatMap((track) => renderVideoTrackClips(getClipsForTrack(spec, track.id), width, height)),
    [spec, width, height]
  );

  const audioItems = useMemo(
    () =>
      (spec.audioClips ?? []).map((audioClip): TimedNode => ({
        ...toFrameRange(audioClip.start, audioClip.end),
        node: (
          <AudioClipSequence key={audioClip.id} audioClip={audioClip} spec={spec} exportAudioGain={exportAudioGain} />
        ),
      })),
    [spec, exportAudioGain]
  );

  const textItems = useTextItems(spec);

  return (
    <MediaBaseUrlContext.Provider value={mediaBaseUrl ?? null}>
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <ProjectFontFaces workspaceFolder={workspaceFolder} spec={spec} />
      <WindowedNodes items={videoItems} />
      <WindowedNodes items={audioItems} />
      <AbsoluteFill
        style={
          textScale === 1
            ? undefined
            : { width: width / textScale, height: height / textScale, transform: `scale(${textScale})`, transformOrigin: '0 0' }
        }
      >
        <WindowedNodes items={textItems} />
      </AbsoluteFill>
    </AbsoluteFill>
    </MediaBaseUrlContext.Provider>
  );
};

/**
 * One still per frame, on a transparent page: the text as it looks at a frame of the timeline, or a picture clip with
 * its position, crop and grade. The fast export lays these over the video (services/fast-export.ts).
 */
export const StillsComposition: React.FC<MainCompositionProps & { stills: Still[] }> = ({ spec, workspaceFolder, mediaBaseUrl, stills }) => {
  const { width, height } = useVideoConfig();
  const still = stills[useCurrentFrame()];
  const textItems = useTextItems(spec);
  const image = still?.kind === 'image' ? spec.clips.find((c) => c.id === still.clipId) : undefined;
  return (
    <MediaBaseUrlContext.Provider value={mediaBaseUrl ?? null}>
      <AbsoluteFill>
        <ProjectFontFaces workspaceFolder={workspaceFolder} spec={spec} />
        {still?.kind === 'text' && (
          <Freeze frame={still.frame}>
            <WindowedNodes items={textItems} />
          </Freeze>
        )}
        {image && <ClipVideoInner key={image.id} clip={image} width={width} height={height} />}
      </AbsoluteFill>
    </MediaBaseUrlContext.Provider>
  );
};

export const getMainCompositionDuration = (spec: EditSpec): number => getEditSpecDurationFrames(spec);
