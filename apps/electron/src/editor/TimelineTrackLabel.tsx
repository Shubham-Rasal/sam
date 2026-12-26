import React from 'react';
import type { Track } from './types';
import { IconEye, IconEyeOff, IconLock, IconTrash, IconVolume2, IconVolumeX } from './EditorIcons';

function IconGrip() {
  return (
    <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden>
      <circle cx="3" cy="2.5" r="1.2" />
      <circle cx="7" cy="2.5" r="1.2" />
      <circle cx="3" cy="7" r="1.2" />
      <circle cx="7" cy="7" r="1.2" />
      <circle cx="3" cy="11.5" r="1.2" />
      <circle cx="7" cy="11.5" r="1.2" />
    </svg>
  );
}

const KIND_LABEL = { video: 'Video', audio: 'Audio', text: 'Text' } as const;

interface TimelineTrackLabelProps {
  track: Track;
  selected: boolean;
  deletable: boolean;
  dragOver: boolean;
  onSelect: () => void;
  onPatch: (patch: Partial<Track>, coalesceKey?: string) => void;
  onDelete?: () => void;
  onDragStart: () => void;
  onDragEnter: () => void;
  onDragEnd: () => void;
}

export function TimelineTrackLabel({
  track,
  selected,
  deletable,
  dragOver,
  onSelect,
  onPatch,
  onDelete,
  onDragStart,
  onDragEnter,
  onDragEnd,
}: TimelineTrackLabelProps) {
  const { type, locked, hidden, muted } = track;
  const isAudio = type === 'audio';
  const off = isAudio ? muted : hidden;
  const offTitle = isAudio ? (muted ? 'Unmute track' : 'Mute track') : hidden ? 'Show track' : 'Hide track';
  const deleteTitle = locked
    ? 'Unlock the track to delete it'
    : deletable
      ? 'Delete track'
      : 'Cannot delete the last track of this type';
  const volume = track.volume ?? 1;

  return (
    <div
      className={`editor-track-label editor-track-label-${type} ${selected ? 'editor-track-label-selected' : ''} ${dragOver ? 'editor-track-label-drag-over' : ''}`}
      role="button"
      tabIndex={0}
      title={track.name ?? KIND_LABEL[type]}
      draggable
      onClick={onSelect}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        onDragEnter();
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragEnd={onDragEnd}
    >
      <span className="editor-track-drag-handle" title="Drag to reorder">
        <IconGrip />
      </span>
      <div className="editor-track-label-main">
        <span className="editor-track-label-name">
          {track.name ?? KIND_LABEL[type]}
        </span>
        {isAudio && selected && (
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            draggable
            onDragStart={(e) => {
              // Moving the slider must not start a row drag.
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onPatch({ volume: Number(e.target.value) }, `track-volume:${track.id}`)}
            className="editor-timeline-audio-volume-slider"
            title={`Track volume ${Math.round(volume * 100)}%`}
            aria-label={`Volume for ${track.name ?? track.id}`}
          />
        )}
      </div>
      <div className="editor-track-label-controls" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`editor-track-label-control-btn ${off ? 'editor-track-label-control-btn--active' : ''}`}
          title={offTitle}
          onClick={() => onPatch(isAudio ? { muted: !muted } : { hidden: !hidden })}
        >
          {isAudio ? muted ? <IconVolumeX /> : <IconVolume2 /> : hidden ? <IconEyeOff /> : <IconEye />}
        </button>
        <button
          type="button"
          className={`editor-track-label-control-btn ${locked ? 'editor-track-label-control-btn--active' : ''}`}
          title={locked ? 'Unlock track' : 'Lock track'}
          onClick={() => onPatch({ locked: !locked })}
        >
          <IconLock />
        </button>
        {onDelete && (
          <button
            type="button"
            className="editor-track-label-control-btn editor-track-label-control-btn--danger"
            disabled={locked || !deletable}
            title={deleteTitle}
            onClick={onDelete}
            aria-label="Delete track"
          >
            <IconTrash />
          </button>
        )}
      </div>
    </div>
  );
}
