import React from 'react';
import {
  IconPlay,
  IconPause,
  IconStepBack,
  IconStepForward,
  IconScissors,
  IconCopy,
  IconZoomIn,
  IconZoomOut,
  IconMaximize2,
  IconVolume2,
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
      <button
        type="button"
        className="editor-transport-btn"
        onClick={onSplitAtPlayhead}
        disabled={!canSplitAtPlayhead}
        title="Split clip at playhead (S or C)"
      >
        <IconScissors />
      </button>
      <button
        type="button"
        className="editor-transport-btn"
        onClick={onDuplicateClip}
        disabled={!selectedClipId}
        title="Duplicate selected clip (Ctrl+D)"
      >
        <IconCopy />
      </button>
      <div className="editor-zoom-controls">
        <button
          type="button"
          className="editor-zoom-btn"
          onClick={onFitTimeline}
          disabled={totalDuration <= 0}
          title="Fit timeline to view (Ctrl+0). Ctrl+scroll or pinch to zoom."
        >
          <IconMaximize2 />
        </button>
        <button
          type="button"
          className="editor-zoom-btn"
          onClick={() => onTimelineZoom((z) => Math.max(timelineZoomMin, z - 0.25))}
          title="Zoom out (Ctrl+-)"
        >
          <IconZoomOut />
        </button>
        <input
          type="range"
          className="editor-zoom-slider"
          min={timelineZoomMin}
          max={timelineZoomMax}
          step={0.1}
          value={timelineZoom}
          onChange={(e) => onTimelineZoom(parseFloat(e.target.value))}
        />
        <button
          type="button"
          className="editor-zoom-btn"
          onClick={() => onTimelineZoom((z) => Math.min(timelineZoomMax, z + 0.25))}
          title="Zoom in (Ctrl++)"
        >
          <IconZoomIn />
        </button>
      </div>
    </div>
  </div>
  );
});
