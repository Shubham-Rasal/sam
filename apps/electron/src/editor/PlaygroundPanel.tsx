import React, { useCallback, useMemo, useState } from 'react';
import { EditorTimelineThrottled } from './EditorTimelineThrottled';
import { usePlaygroundProject } from './EditorContext';
import type { TimelineClipTransferPayload } from './timeline-transfer';
import {
  createDefaultTracks,
  deleteTrackFromSpec,
  getAudioTracks,
  getEditSpecDurationSeconds,
  getTextTracks,
  getVideoTracks,
  normalizeSpec,
} from './spec-utils';
import type { Track, TrackType } from './types';

const TIMELINE_ZOOM_MIN = 0.05;
const TIMELINE_ZOOM_MAX = 50;
const TIMELINE_ZOOM_FACTOR = 1.12;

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
}) => {
  const { spec, commit, undo, redo, canUndo, canRedo } = usePlaygroundProject();
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedAudioClipId, setSelectedAudioClipId] = useState<string | null>(null);
  const [selectedTextClipId, setSelectedTextClipId] = useState<string | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  const totalDuration = useMemo(() => getEditSpecDurationSeconds(spec), [spec]);

  const handleClear = useCallback(() => {
    commit(emptyPlaygroundSpec);
    onSeek(0);
    setSelectedClipId(null);
    setSelectedAudioClipId(null);
    setSelectedTextClipId(null);
    setSelectedTrackId(null);
  }, [commit, onSeek]);

  const handleAddTrack = useCallback(
    (type: TrackType) => {
      commit((prev) => {
        const tracks = prev.tracks?.length ? prev.tracks : createDefaultTracks();
        const specLike = { ...prev, tracks };
        let newTrack: Track;
        if (type === 'audio') {
          const audioTracks = getAudioTracks(specLike);
          const maxOrder = Math.max(-1, ...audioTracks.map((t) => t.order));
          newTrack = {
            id: `track_audio_${Date.now()}`,
            type: 'audio',
            name: `Audio ${audioTracks.length + 1}`,
            order: maxOrder + 1,
          };
        } else if (type === 'text') {
          const textTracks = getTextTracks(specLike);
          const maxOrder = Math.max(-1, ...textTracks.map((t) => t.order));
          newTrack = {
            id: `track_text_${Date.now()}`,
            type: 'text',
            name: `Text ${textTracks.length + 1}`,
            order: maxOrder + 1,
          };
        } else {
          const videoTracks = getVideoTracks(specLike);
          const maxOrder = Math.max(-1, ...videoTracks.map((t) => t.order));
          newTrack = {
            id: `track_video_${Date.now()}`,
            type: 'video',
            name: `Video ${videoTracks.length + 1}`,
            order: maxOrder + 1,
          };
        }
        return {
          ...prev,
          tracks: [...(prev.tracks ?? createDefaultTracks()), newTrack],
        };
      });
    },
    [commit]
  );

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      commit((prev) => {
        const r = deleteTrackFromSpec(prev, trackId);
        return r.ok ? r.spec : prev;
      });
      setSelectedTrackId((id) => (id === trackId ? null : id));
      setSelectedClipId(null);
      setSelectedAudioClipId(null);
      setSelectedTextClipId(null);
    },
    [commit]
  );

  return (
    <div className="editor-playground-panel">
      <div
        className="editor-playground-panel-header"
        onPointerDownCapture={() => onActivatePreview?.()}
      >
        <span className="editor-playground-panel-title">Playground</span>
        <span className="editor-playground-panel-hint">Rough notes — drag clips here or to Main</span>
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
          selectedClipId={selectedClipId}
          onSelectClip={(id) => setSelectedClipId(id)}
          selectedAudioClipId={selectedAudioClipId}
          onSelectAudioClip={setSelectedAudioClipId}
          selectedTextClipId={selectedTextClipId}
          selectedTrackId={selectedTrackId}
          onSelectTextClip={setSelectedTextClipId}
          onSelectTrack={setSelectedTrackId}
          onAddTrack={handleAddTrack}
          onDeleteTrack={handleDeleteTrack}
          playbackTime={playbackTime}
          onSeek={onSeek}
          isPlaying={isPlaying}
          zoom={timelineZoom}
          scrollContainerRef={scrollRef}
          onWheelToZoom={(delta, mouseContentX) => {
            setTimelineZoom((z) => {
              const factor = delta > 0 ? TIMELINE_ZOOM_FACTOR : 1 / TIMELINE_ZOOM_FACTOR;
              const nextZ = Math.max(TIMELINE_ZOOM_MIN, Math.min(TIMELINE_ZOOM_MAX, z * factor));
              const scroll = scrollRef.current;
              if (scroll && nextZ !== z && totalDuration > 0) {
                const fitPPS = (scroll.clientWidth - 8) / totalDuration;
                const curPPS = Math.max(1, fitPPS) * z;
                const nextPPS = Math.max(1, fitPPS) * nextZ;
                const timeAtCursor = mouseContentX / curPPS;
                const newScrollLeft = timeAtCursor * nextPPS - (mouseContentX - scroll.scrollLeft);
                requestAnimationFrame(() => {
                  if (scroll) scroll.scrollLeft = Math.max(0, newScrollLeft);
                });
              }
              return nextZ;
            });
          }}
          timelineTransferSource="playground"
          onDropTimelineClipTransfer={onDropTimelineClipTransfer}
          onDropClip={onDropClip}
        />
      </div>
    </div>
  );
};
