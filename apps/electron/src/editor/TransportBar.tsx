import React from 'react';
import {
  IconPlay,
  IconPause,
  IconStepBack,
  IconStepForward,
  IconScissors,
  IconComment,
  IconCopy,
  IconZoomIn,
  IconZoomOut,
  IconMaximize2,
  IconVolume2,
  IconKeyboard,
  IconMagnet,
  IconRipple,
  IconTrash,
  IconTrimEnd,
  IconTrimStart,
} from './EditorIcons';

interface TransportBarProps {
  currentTime: number;
  formatTimeDisplay: (seconds: number) => string;
  isEditingTimecode: boolean;
  timecodeInput: string;
  onTimecodeChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onTimecodeKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onTimecodeBlur: () => void;
  onTimecodeClick: () => void;
  isPlaying: boolean;
  onPlayPause: () => void;
  onPrevFrame: () => void;
  onNextFrame: () => void;
  onSplitAtPlayhead: () => void;
  onDuplicateClip: () => void;
  canSplitAtPlayhead: boolean;
  selectedClipId: string | null;
  totalDuration: number;
  timelineZoom: number;
  onTimelineZoom: (z: number | ((prev: number) => number)) => void;
  onFitTimeline: () => void;
  timelineZoomMin: number;
  timelineZoomMax: number;
  /** Master output volume (0.25–8×); preview and export use the same value. */
  outputAudioGain: number;
  onOutputAudioGainChange: (gain: number) => void;
  /** Preview speed; shown while it is not normal speed. */
  playbackRate?: number;
  onTrimToPlayhead?: (side: 'left' | 'right') => void;
  onDelete?: (closeGap: boolean) => void;
  canDelete?: boolean;
  snapping?: boolean;
  onToggleSnapping?: () => void;
  ripple?: boolean;
  onToggleRipple?: () => void;
  onShowShortcuts?: () => void;
  /** Writes a comment for the agent at the playhead. */
  onComment?: () => void;
}

export const TransportBar = React.memo(function TransportBar({
  currentTime,
  formatTimeDisplay,
  isEditingTimecode,
  timecodeInput,
  onTimecodeChange,
  onTimecodeKeyDown,
  onTimecodeBlur,
  onTimecodeClick,
  isPlaying,
  onPlayPause,
  onPrevFrame,
  onNextFrame,
  onSplitAtPlayhead,
  onDuplicateClip,
  canSplitAtPlayhead,
  selectedClipId,
  totalDuration,
  timelineZoom,
  onTimelineZoom,
  onFitTimeline,
  timelineZoomMin,
  timelineZoomMax,
  outputAudioGain,
  onOutputAudioGainChange,
  playbackRate = 1,
  onTrimToPlayhead,
  onDelete,
  canDelete = false,
  snapping = true,
  onToggleSnapping,
  ripple = false,
  onToggleRipple,
  onShowShortcuts,
  onComment,
}: TransportBarProps) {
  return (
  <div className="editor-transport">
    <div className="editor-transport-zone-left">
      <div className="editor-time-display">
        {isEditingTimecode ? (
          <input
            type="text"
            className="editor-timecode-input"
            value={timecodeInput}
            onChange={onTimecodeChange}
            onKeyDown={onTimecodeKeyDown}
            onBlur={onTimecodeBlur}
            autoFocus
            spellCheck={false}
          />
        ) : (
          <button
            type="button"
            className="editor-timecode-btn"
            onClick={onTimecodeClick}
            title="Click to enter timecode"
          >
            <span className="editor-time-current">{formatTimeDisplay(currentTime)}</span>
            <span className="editor-time-sep"> / </span>
            <span className="editor-time-total">{formatTimeDisplay(totalDuration)}</span>
          </button>
        )}
      </div>
      <div className="editor-edit-tools">
        <button
          type="button"
          className="editor-transport-btn"
          onClick={onSplitAtPlayhead}
          disabled={!canSplitAtPlayhead}
          title="Split at playhead (S)"
        >
          <IconScissors />
        </button>
        {onTrimToPlayhead && (
          <>
            <button
              type="button"
              className="editor-transport-btn"
              onClick={() => onTrimToPlayhead('left')}
              disabled={!canSplitAtPlayhead}
              title="Remove everything before the playhead in this clip (Q)"
            >
              <IconTrimStart />
            </button>
            <button
              type="button"
              className="editor-transport-btn"
              onClick={() => onTrimToPlayhead('right')}
              disabled={!canSplitAtPlayhead}
              title="Remove everything after the playhead in this clip (W)"
            >
              <IconTrimEnd />
            </button>
          </>
        )}
        {onDelete && (
          <button
            type="button"
            className="editor-transport-btn"
            onClick={(e) => onDelete(e.shiftKey)}
            disabled={!canDelete}
            title="Delete (⌫). Shift-click to close the gap too (⇧⌫)."
          >
            <IconTrash />
          </button>
        )}
        <button
          type="button"
          className="editor-transport-btn"
          onClick={onDuplicateClip}
          disabled={!selectedClipId}
          title="Duplicate (⌘D)"
        >
          <IconCopy />
        </button>
      </div>
    </div>
    <div className="editor-transport-zone-center">
      <div className="editor-playback-controls">
        <button type="button" className="editor-transport-btn" onClick={onPrevFrame} title="Previous frame (←)">
          <IconStepBack />
        </button>
        <button
          type="button"
          className="editor-transport-btn editor-transport-play"
          onClick={onPlayPause}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
        >
          {isPlaying ? <IconPause /> : <IconPlay />}
        </button>
        <button type="button" className="editor-transport-btn" onClick={onNextFrame} title="Next frame (→)">
          <IconStepForward />
        </button>
        {onComment && (
          <button
            type="button"
            className="editor-transport-btn"
            onClick={onComment}
            title="Comment for the agent at the playhead, or on the in/out range (M)"
            aria-label="Comment"
          >
            <IconComment />
          </button>
        )}
        {isPlaying && playbackRate !== 1 && (
          <span className="editor-playback-rate">
            {playbackRate < 0 ? '◀ ' : ''}
            {Math.abs(playbackRate)}×
          </span>
        )}
      </div>
    </div>
    <div className="editor-transport-zone-right">
      <div
        className="editor-transport-output-volume"
        title="Master output volume — applies to preview and exported file (clip and track levels are multiplied separately)"
      >
        <IconVolume2 className="editor-transport-output-volume-icon" aria-hidden />
        <input
          type="range"
          className="editor-transport-output-volume-slider"
          min={25}
          max={800}
          step={5}
          value={Math.round(Math.min(8, Math.max(0.25, outputAudioGain)) * 100)}
          onChange={(e) => onOutputAudioGainChange(Number(e.target.value) / 100)}
          aria-label="Master output volume"
        />
        <span className="editor-transport-output-volume-value">
          {Math.round(Math.min(8, Math.max(0.25, outputAudioGain)) * 100)}%
        </span>
      </div>
      {onToggleSnapping && (
        <button
          type="button"
          className={`editor-transport-btn${snapping ? ' is-on' : ''}`}
          aria-pressed={snapping}
          onClick={onToggleSnapping}
          title={`Snapping is ${snapping ? 'on' : 'off'} (N). Hold ⌘ while dragging to switch it for one move.`}
        >
          <IconMagnet />
        </button>
      )}
      {onToggleRipple && (
        <button
          type="button"
          className={`editor-transport-btn${ripple ? ' is-on' : ''}`}
          aria-pressed={ripple}
          onClick={onToggleRipple}
          title={`Ripple is ${ripple ? 'on: trims move everything after them' : 'off: trims leave a gap'} (R)`}
        >
          <IconRipple />
        </button>
      )}
      <div className="editor-zoom-controls">
        <button
          type="button"
          className="editor-zoom-btn"
          onClick={onFitTimeline}
          disabled={totalDuration <= 0}
          title="Fit the whole edit (⇧Z). Pinch or ⌘-scroll to zoom."
        >
          <IconMaximize2 />
        </button>
        <button
          type="button"
          className="editor-zoom-btn"
          onClick={() => onTimelineZoom((z) => Math.max(timelineZoomMin, z / 1.4))}
          title="Zoom out (⌘−)"
        >
          <IconZoomOut />
        </button>
        <input
          type="range"
          className="editor-zoom-slider"
          aria-label="Timeline zoom"
          min={Math.log(timelineZoomMin)}
          max={Math.log(timelineZoomMax)}
          step={0.01}
          value={Math.log(timelineZoom)}
          onChange={(e) => onTimelineZoom(Math.exp(parseFloat(e.target.value)))}
        />
        <button
          type="button"
          className="editor-zoom-btn"
          onClick={() => onTimelineZoom((z) => Math.min(timelineZoomMax, z * 1.4))}
          title="Zoom in (⌘+)"
        >
          <IconZoomIn />
        </button>
      </div>
      {onShowShortcuts && (
        <button type="button" className="editor-transport-btn" onClick={onShowShortcuts} title="Keyboard shortcuts (?)">
          <IconKeyboard />
        </button>
      )}
    </div>
  </div>
  );
});
