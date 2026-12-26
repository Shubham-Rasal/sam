import React, { useCallback, useMemo, useState } from 'react';
import { EditorTimelineThrottled } from './EditorTimelineThrottled';
import { usePlaygroundProject } from './EditorContext';
import type { TimelineClipTransferPayload } from './timeline-transfer';
import {
  addTrack,
  createDefaultTracks,
  deleteTrackFromSpec,
  normalizeSpec,
} from './spec-utils';
import { getTimelineLength, type SourceDurationLookup } from './timeline-ops';
import type { TrackType } from './types';

const emptyPlaygroundSpec = normalizeSpec({
  tracks: createDefaultTracks(),
  clips: [],
  captions: [],
  overlays: [],
  textClips: [],
  defaultTransition: { type: 'crossfade', durationSeconds: 0.5 },
});

export interface PlaygroundPanelProps {
  /** Playhead seconds — controlled by VideoEditor so the preview player stays in sync. */
  playbackTime: number;
  onSeek: (time: number) => void;
  /** Optional: focus preview on playground (e.g. header click) without scrubbing. */
  onActivatePreview?: () => void;
  onDropTimelineClipTransfer: (
    payload: TimelineClipTransferPayload,
    timelineStart: number,
    trackId: string
  ) => void;
  /** Media library / file drops onto the playground tracks (same MIME as main timeline). */
  onDropClip?: (path: string, timelineStart: number, trackId: string) => void;
  /** When false, playhead needle does not follow live playback (main timeline is driving preview). */
  isPlaying?: boolean;
  selectedIds: Set<string>;
  onSelectionChange: (ids: Set<string>, primaryId: string | null) => void;
  snapping: boolean;
  ripple: boolean;
  sourceDurationOf: SourceDurationLookup;
}

/**
 * Secondary “scratch” timeline (dockable). State is persisted as `playgroundSpec` on save.
 */
export const PlaygroundPanel: React.FC<PlaygroundPanelProps> = ({
  playbackTime,
  onSeek,
  onActivatePreview,
  onDropTimelineClipTransfer,
  onDropClip,
  isPlaying = false,
  selectedIds,
  onSelectionChange,
  snapping,
  ripple,
  sourceDurationOf,
}) => {
  const { spec, commit, undo, redo, canUndo, canRedo } = usePlaygroundProject();
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const totalDuration = useMemo(() => getTimelineLength(spec), [spec]);

  const handleClear = useCallback(() => {
    commit(emptyPlaygroundSpec);
    onSeek(0);
    onSelectionChange(new Set(), null);
    setSelectedTrackId(null);
  }, [commit, onSeek, onSelectionChange]);

  const handleAddTrack = useCallback(
    (type: TrackType) => commit((prev) => addTrack(prev, type).spec),
    [commit]
  );

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      commit((prev) => {
        const r = deleteTrackFromSpec(prev, trackId);
        return r.ok ? r.spec : prev;
      });
      setSelectedTrackId((id) => (id === trackId ? null : id));
    },
    [commit]
  );

  return (
    <div className="editor-playground-panel">
      <div
        className="editor-playground-panel-header"
        onPointerDownCapture={() => onActivatePreview?.()}
      >
        <span className="editor-playground-panel-hint">Try ideas here, then drag them to the timeline</span>
        <div className="editor-playground-panel-actions">
          <button type="button" className="editor-playground-btn" onClick={() => undo()} disabled={!canUndo} title="Undo">
            Undo
          </button>
          <button type="button" className="editor-playground-btn" onClick={() => redo()} disabled={!canRedo} title="Redo">
            Redo
          </button>
          <button type="button" className="editor-playground-btn editor-playground-btn--danger" onClick={handleClear} title="Clear playground">
            Clear
          </button>
        </div>
      </div>
      <div
        className="editor-playground-panel-timeline"
        onPointerDownCapture={() => onActivatePreview?.()}
      >
        <EditorTimelineThrottled
          spec={spec}
          onChange={commit}
          totalDuration={totalDuration}
          selectedIds={selectedIds}
          onSelectionChange={onSelectionChange}
          selectedTrackId={selectedTrackId}
          onSelectTrack={setSelectedTrackId}
          onAddTrack={handleAddTrack}
          onDeleteTrack={handleDeleteTrack}
          playbackTime={playbackTime}
          onSeek={onSeek}
          isPlaying={isPlaying}
          zoom={timelineZoom}
          scrollContainerRef={scrollRef}
          onZoomChange={setTimelineZoom}
          snapping={snapping}
          ripple={ripple}
          sourceDurationOf={sourceDurationOf}
          timelineTransferSource="playground"
          onDropTimelineClipTransfer={onDropTimelineClipTransfer}
          onDropClip={onDropClip}
        />
      </div>
    </div>
  );
};
