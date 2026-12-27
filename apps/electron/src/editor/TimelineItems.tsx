import React from 'react';
import type { AudioClip, Clip, TextClip } from './types';
import type { Edge, ItemKind } from './timeline-ops';
import {
  TIMELINE_CLIP_TRANSFER_MIME,
  serializeTimelineClipTransfer,
  type TimelineClipTransferPayload,
} from './timeline-transfer';
import { getAudioClipWaveformTrimSeconds, getClipTimelineDurationSec, isImageClip } from './media-utils';
import { AudioWaveform } from './AudioWaveform';
import { ClipFilmstrip } from './ClipFilmstrip';
import { formatLength } from './timeline-view';

export type ItemHandle = 'body' | 'trim-left' | 'trim-right' | 'fade-left' | 'fade-right';

export function getFileUrl(path: string): string {
  const api = (window as unknown as { electronAPI?: { getFileUrl?: (p: string) => string } }).electronAPI;
  return api?.getFileUrl ? api.getFileUrl(path) : path;
}

const fileName = (path: string) => path.split(/[/\\]/).pop() ?? path;

/** Below this width there is no room to grab anything but the body. */
const MIN_HANDLE_WIDTH_PX = 18;

interface CommonProps {
  pps: number;
  clipHeightPx: number;
  selected: boolean;
  /** The picture or sound tied to a selected item. */
  partner: boolean;
  dragging: boolean;
  /** Sideways offset while the item floats under the pointer. */
  floatSec: number;
  onItemMouseDown: (e: React.MouseEvent, id: string, handle: ItemHandle) => void;
  onItemContextMenu: (e: React.MouseEvent, id: string) => void;
  onItemFocusSelect: (id: string) => void;
  /** Never changes between renders, so items are only drawn again when they themselves change. */
  transferPayload: ((kind: ItemKind, id: string) => TimelineClipTransferPayload | null) | null;
}

function itemFrame(
  p: CommonProps,
  kind: ItemKind,
  item: { id: string; start: number; end: number },
  className: string,
  title: string
) {
  const width = Math.max(4, (item.end - item.start) * p.pps - 1);
  return {
    width,
    props: {
      className: [
        className,
        p.selected ? `${className}-selected` : '',
        p.partner && !p.selected ? 'editor-timeline-item-partner' : '',
        p.dragging ? 'editor-timeline-item-dragging' : '',
      ]
        .filter(Boolean)
        .join(' '),
      style: { left: (item.start + p.floatSec) * p.pps, width },
      title: p.dragging ? undefined : title,
      role: 'button',
      tabIndex: -1,
      'aria-pressed': p.selected,
      'data-item-id': item.id,
      'data-item-kind': kind,
      onMouseDown: (e: React.MouseEvent) => p.onItemMouseDown(e, item.id, 'body'),
      onContextMenu: (e: React.MouseEvent) => p.onItemContextMenu(e, item.id),
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') p.onItemFocusSelect(item.id);
      },
    },
  };
}

function TrimHandles({ id, width, onItemMouseDown }: { id: string; width: number } & Pick<CommonProps, 'onItemMouseDown'>) {
  if (width < MIN_HANDLE_WIDTH_PX) return null;
  return (
    <>
      <div
        className="editor-timeline-clip-handle editor-handle-left"
        onMouseDown={(e) => onItemMouseDown(e, id, 'trim-left')}
      />
      <div
        className="editor-timeline-clip-handle editor-handle-right"
        onMouseDown={(e) => onItemMouseDown(e, id, 'trim-right')}
      />
    </>
  );
}

function TransferHandle({
  payload,
  kind,
  id,
  width,
}: {
  payload: CommonProps['transferPayload'];
  kind: ItemKind;
  id: string;
  width: number;
}) {
  if (!payload || width < 64) return null;
  return (
    <button
      type="button"
      className="editor-timeline-clip-transfer-handle"
      draggable
      tabIndex={-1}
      title="Drag to the other timeline"
      aria-label="Drag to the other timeline"
      onMouseDown={(e) => e.stopPropagation()}
      onDragStart={(e) => {
        e.stopPropagation();
        const data = payload(kind, id);
        if (!data) return;
        e.dataTransfer.setData(TIMELINE_CLIP_TRANSFER_MIME, serializeTimelineClipTransfer(data));
        e.dataTransfer.effectAllowed = 'copyMove';
      }}
    >
      <span aria-hidden>↔</span>
    </button>
  );
}

const speedLabel = (speed: number | undefined) =>
  speed != null && speed !== 1 ? <span className="editor-timeline-speed-badge">{Number(speed.toFixed(2))}×</span> : null;

export const VideoItem = React.memo(function VideoItem(
  props: CommonProps & { clip: Clip; visibleFromPx: number; visibleToPx: number }
) {
  const { clip, pps, clipHeightPx } = props;
  const length = getClipTimelineDurationSec(clip);
  const name = fileName(clip.videoPath);
  const image = isImageClip(clip);
  const { width, props: frame } = itemFrame(
    props,
    'video',
    { id: clip.id, start: clip.timelineStart, end: clip.timelineStart + length },
    'editor-timeline-clip',
    `${name}\n${formatLength(length)}${image ? '' : ` from ${formatLength(clip.start)}`}`
  );
  const transition = clip.outTransition && clip.outTransition.type !== 'none' ? clip.outTransition : null;
  const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;

  return (
    <div {...frame}>
      {image ? (
        <div
          className="editor-timeline-clip-stills"
          style={{ backgroundImage: `url(${JSON.stringify(getFileUrl(clip.videoPath))})` }}
        />
      ) : (
        width >= 16 && (
          <ClipFilmstrip
            src={getFileUrl(clip.videoPath)}
            sourceStartSec={clip.start}
            pixelsPerSourceSecond={pps / speed}
            widthPx={width}
            heightPx={clipHeightPx}
            visibleFromPx={props.visibleFromPx}
            visibleToPx={props.visibleToPx}
          />
        )
      )}
      {width >= 36 && (
        <span className="editor-timeline-clip-label">
          {speedLabel(clip.speed)}
          {name}
        </span>
      )}
      {transition && (
        <span
          className="editor-timeline-transition-badge"
          style={{ width: Math.min(width, Math.max(8, (transition.durationSeconds ?? 0.5) * pps)) }}
          title={`${transition.type.replace(/_/g, ' ')} into the next clip, ${transition.durationSeconds ?? 0.5}s`}
        />
      )}
      <TransferHandle payload={props.transferPayload} kind="video" id={clip.id} width={width} />
      <TrimHandles id={clip.id} width={width} onItemMouseDown={props.onItemMouseDown} />
    </div>
  );
});

export const AudioItem = React.memo(function AudioItem(
  props: CommonProps & { clip: AudioClip; scrollRootElement: HTMLElement | null }
) {
  const { clip, pps } = props;
  const name = fileName(clip.audioPath);
  const length = clip.end - clip.start;
  const { width, props: frame } = itemFrame(
    props,
    'audio',
    clip,
    'editor-timeline-audio',
    `${name}\n${formatLength(length)}${clip.linkedClipId ? '\nLinked to picture' : ''}`
  );
  const { trimStartSec, trimEndSecExclusive } = getAudioClipWaveformTrimSeconds(clip);
  const fadeIn = Math.min(length, clip.fadeInDuration ?? 0) * pps;
  const fadeOut = Math.min(length, clip.fadeOutDuration ?? 0) * pps;
  const volume = Math.min(1, clip.volume ?? 1);

  return (
    <div {...frame}>
      {width >= 16 && (
        <AudioWaveform
          src={getFileUrl(clip.audioPath)}
          filePath={clip.audioPath}
          trimStartSec={trimStartSec}
          trimEndSecExclusive={trimEndSecExclusive}
          className="editor-timeline-audio-waveform"
          scrollRootElement={props.scrollRootElement}
          layoutWidthPx={width}
        />
      )}
      {(fadeIn > 0 || fadeOut > 0) && (
        <svg className="editor-timeline-fade-shape" viewBox={`0 0 ${width} 100`} preserveAspectRatio="none" aria-hidden>
          <path
            d={`M0,0 L${fadeIn},0 L0,100 Z M${width},0 L${width - fadeOut},0 L${width},100 Z`}
          />
        </svg>
      )}
      {volume < 1 && <div className="editor-timeline-volume-line" style={{ bottom: `${volume * 100}%` }} />}
      {width >= 36 && (
        <span className="editor-timeline-audio-label">
          {speedLabel(clip.speed)}
          {name}
        </span>
      )}
      <TransferHandle payload={props.transferPayload} kind="audio" id={clip.id} width={width} />
      <TrimHandles id={clip.id} width={width} onItemMouseDown={props.onItemMouseDown} />
      {width >= 48 &&
        (['left', 'right'] as Edge[]).map((edge) => (
          <div
            key={edge}
            className="editor-timeline-fade-handle"
            style={edge === 'left' ? { left: fadeIn } : { right: fadeOut }}
            title={edge === 'left' ? 'Drag to fade in' : 'Drag to fade out'}
            onMouseDown={(e) => props.onItemMouseDown(e, clip.id, `fade-${edge}`)}
          />
        ))}
    </div>
  );
});

export const TextItem = React.memo(function TextItem(props: CommonProps & { clip: TextClip }) {
  const { clip } = props;
  const label =
    clip.mode === 'word_timed' && clip.words?.length ? clip.words.map((w) => w.text).join(' ') : clip.text;
  const { width, props: frame } = itemFrame(
    props,
    'text',
    clip,
    'editor-timeline-text-clip',
    `${label}\n${formatLength(clip.end - clip.start)}`
  );
  return (
    <div {...frame}>
      {width >= 24 && <span className="editor-timeline-text-clip-label">{label}</span>}
      <TransferHandle payload={props.transferPayload} kind="text" id={clip.id} width={width} />
      <TrimHandles id={clip.id} width={width} onItemMouseDown={props.onItemMouseDown} />
    </div>
  );
});
