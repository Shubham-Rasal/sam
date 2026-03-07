import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { PlayerRef } from '@remotion/player';
import { ClipBin, type VideoAsset } from './ClipBin';
import { PromptChat } from './PromptChat';
import { PlayerPanel } from './PlayerPanel';
import { Timeline } from './Timeline';
import { StoryboardView } from './StoryboardView';
import { SpecPanel } from './SpecPanel';
import { RenderPanel } from './RenderPanel';
import { ExportPreview } from './ExportPreview';
import type { EditSpec, RenderProgress } from './types';

const FPS = 30;

function generateId(): string {
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function formatTimeDisplay(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

interface VideoEditorProps {
  videoAssets: VideoAsset[];
  assetTags?: Record<string, { tags?: string[]; caption?: string | null; status?: string | null }>;
}

const initialSpec: EditSpec = {
  clips: [],
  captions: [],
  overlays: [],
};

const MAX_HISTORY = 50;

export const VideoEditor: React.FC<VideoEditorProps> = ({ videoAssets, assetTags = {} }) => {
  const [spec, setSpecState] = useState<EditSpec>(initialSpec);
  const historyRef = useRef<EditSpec[]>([initialSpec]);
  const historyIndexRef = useRef(0);

  const commitSpec = useCallback((updater: EditSpec | ((prev: EditSpec) => EditSpec)) => {
    setSpecState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const hist = historyRef.current;
      const idx = historyIndexRef.current;
      const newHist = [...hist.slice(0, idx + 1), next].slice(-MAX_HISTORY);
      historyRef.current = newHist;
      historyIndexRef.current = newHist.length - 1;
      return next;
    });
  }, []);

  const setSpecDirect = useCallback((s: EditSpec) => setSpecState(s), []);

  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const updateHistoryButtons = useCallback(() => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
  }, []);

  const setSpec = commitSpec;

  React.useEffect(() => {
    updateHistoryButtons();
  }, [spec, updateHistoryButtons]);

  const handleUndo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current--;
    setSpecDirect(historyRef.current[historyIndexRef.current]);
  }, []);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current++;
    setSpecDirect(historyRef.current[historyIndexRef.current]);
  }, []);

  const [progress, setProgress] = useState<RenderProgress>({
    status: 'idle',
    progress: 0,
  });
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [showSpecPanel, setShowSpecPanel] = useState(false);
  const [showExportPreview, setShowExportPreview] = useState(false);
  const [activeTab, setActiveTab] = useState<'timeline' | 'storyboard'>('timeline');
  const playerRef = useRef<PlayerRef>(null);

  const handleFrameUpdate = useCallback((frame: number) => {
    setCurrentTime(frame / FPS);
  }, []);

  const handleSelectClip = useCallback((clipId: string | null, shiftKey?: boolean) => {
    if (!clipId) {
      setSelectedClipId(null);
      setSelectedClipIds(new Set());
      return;
    }
    setSelectedClipId(clipId);
    if (shiftKey) {
      setSelectedClipIds((prev) => {
        const next = new Set(prev);
        if (next.has(clipId)) next.delete(clipId);
        else next.add(clipId);
        return next;
      });
    } else {
      setSelectedClipIds(new Set([clipId]));
    }
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
    playerRef.current?.seekTo(Math.round(currentTime * FPS));
  }, [currentTime]);

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedClipIds.size > 0 ? selectedClipIds : (selectedClipId ? new Set([selectedClipId]) : new Set());
    if (ids.size === 0) return;
    setSpec((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => !ids.has(c.id)),
    }));
    setSelectedClipId(null);
    setSelectedClipIds(new Set());
  }, [selectedClipIds, selectedClipId]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }
      if (e.metaKey || e.ctrlKey) {
        if (e.key === 'z') {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        } else if (e.key === 'y') {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDeleteSelected, handleUndo, handleRedo]);

  const totalDuration = useMemo(
    () =>
      spec.clips.reduce((acc, clip) => acc + (clip.end - clip.start), 0),
    [spec.clips]
  );

  const clipsInTimeline = useMemo(
    () => spec.clips.map((c) => c.videoPath),
    [spec.clips]
  );

  const handleSeek = useCallback((time: number) => {
    const frame = Math.round(Math.max(0, Math.min(time, totalDuration)) * FPS);
    playerRef.current?.seekTo(frame);
    setCurrentTime(frame / FPS);
  }, [totalDuration]);

  const handlePlayPause = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (isPlaying) {
      p.pause();
    } else {
      p.play();
    }
    setIsPlaying((prev) => !prev);
  }, [isPlaying]);

  const handlePrevFrame = useCallback(() => {
    const frame = Math.max(0, Math.round(currentTime * FPS) - 1);
    playerRef.current?.seekTo(frame);
    setCurrentTime(frame / FPS);
  }, [currentTime]);

  const handleNextFrame = useCallback(() => {
    const frame = Math.min(
      Math.round(totalDuration * FPS),
      Math.round(currentTime * FPS) + 1
    );
    playerRef.current?.seekTo(frame);
    setCurrentTime(frame / FPS);
  }, [currentTime, totalDuration]);

  const wasPlayingBeforePlayheadDrag = useRef(false);

  const handlePlayheadDragStart = useCallback(() => {
    wasPlayingBeforePlayheadDrag.current = isPlaying;
    if (isPlaying) {
      playerRef.current?.pause();
      setIsPlaying(false);
    }
  }, [isPlaying]);

  const handlePlayheadDragEnd = useCallback(() => {
    if (wasPlayingBeforePlayheadDrag.current) {
      playerRef.current?.play();
      setIsPlaying(true);
    }
  }, []);

  const handleSplitClip = useCallback((clipId?: string) => {
    const id = clipId ?? selectedClipId;
    if (!id) return;
    const clip = spec.clips.find((c) => c.id === id);
    if (!clip) return;
    const clipIdx = spec.clips.findIndex((c) => c.id === id);
    const timelineStart = spec.clips
      .slice(0, clipIdx)
      .reduce((acc, c) => acc + (c.end - c.start), 0);
    const timelineEnd = timelineStart + (clip.end - clip.start);
    if (currentTime <= timelineStart || currentTime >= timelineEnd) return;
    const splitPoint = clip.start + (currentTime - timelineStart);
    const first: typeof clip = {
      id: generateId(),
      videoPath: clip.videoPath,
      start: clip.start,
      end: splitPoint,
    };
    const second: typeof clip = {
      id: generateId(),
      videoPath: clip.videoPath,
      start: splitPoint,
      end: clip.end,
    };
    setSpec((prev) => ({
      ...prev,
      clips: [
        ...prev.clips.slice(0, clipIdx),
        first,
        second,
        ...prev.clips.slice(clipIdx + 1),
      ],
    }));
    setSelectedClipId(second.id);
  }, [spec.clips, selectedClipId, currentTime]);

  const canSplit = useMemo(() => {
    if (!selectedClipId) return false;
    const clip = spec.clips.find((c) => c.id === selectedClipId);
    if (!clip) return false;
    const clipIdx = spec.clips.findIndex((c) => c.id === selectedClipId);
    const timelineStart = spec.clips
      .slice(0, clipIdx)
      .reduce((acc, c) => acc + (c.end - c.start), 0);
    const timelineEnd = timelineStart + (clip.end - clip.start);
    return currentTime > timelineStart && currentTime < timelineEnd;
  }, [spec.clips, selectedClipId, currentTime]);

  const canSplitClip = useCallback(
    (clipId: string) => {
      const clip = spec.clips.find((c) => c.id === clipId);
      if (!clip) return false;
      const clipIdx = spec.clips.findIndex((c) => c.id === clipId);
      const timelineStart = spec.clips
        .slice(0, clipIdx)
        .reduce((acc, c) => acc + (c.end - c.start), 0);
      const timelineEnd = timelineStart + (clip.end - clip.start);
      return currentTime > timelineStart && currentTime < timelineEnd;
    },
    [spec.clips, currentTime]
  );

  const handleDuplicateClip = useCallback((clipId?: string) => {
    const id = clipId ?? selectedClipId;
    if (!id) return;
    const clip = spec.clips.find((c) => c.id === id);
    if (!clip) return;
    const clipIdx = spec.clips.findIndex((c) => c.id === id);
    const duplicate: typeof clip = {
      id: generateId(),
      videoPath: clip.videoPath,
      start: clip.start,
      end: clip.end,
    };
    setSpec((prev) => ({
      ...prev,
      clips: [
        ...prev.clips.slice(0, clipIdx + 1),
        duplicate,
        ...prev.clips.slice(clipIdx + 1),
      ],
    }));
    setSelectedClipId(duplicate.id);
  }, [spec.clips, selectedClipId]);

  const handleAddClip = useCallback((path: string) => {
    setSpec((prev) => ({
      ...prev,
      clips: [
        ...prev.clips,
        {
          id: generateId(),
          videoPath: path,
          start: 0,
          end: 10,
        },
      ],
    }));
  }, []);

  const handleExportClick = useCallback(() => {
    if (spec.clips.length === 0) return;
    setShowExportPreview(true);
  }, [spec.clips.length]);

  const handleExportConfirm = useCallback(async () => {
    if (!window.electronAPI?.editor?.render) return;
    setShowExportPreview(false);
    setProgress({ status: 'queued', progress: 0 });
    try {
      const outputPath = await window.electronAPI.editor.selectOutputPath();
      if (!outputPath) {
        setProgress({ status: 'idle', progress: 0 });
        return;
      }
      await window.electronAPI.editor.render(spec, outputPath);
    } catch (err) {
      setProgress({
        status: 'failed',
        progress: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, [spec]);

  const handleExportCancel = useCallback(() => {
    setShowExportPreview(false);
  }, []);

  const handleCancelRender = useCallback(() => {
    window.electronAPI?.editor?.cancelRender?.();
  }, []);

  React.useEffect(() => {
    const unsub =
      window.electronAPI?.editor?.onProgress?.((data: RenderProgress) => {
        setProgress(data);
      });
    return () => unsub?.();
  }, []);

  React.useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    p.addEventListener('play', onPlay);
    p.addEventListener('pause', onPause);
    return () => {
      p.removeEventListener('play', onPlay);
      p.removeEventListener('pause', onPause);
    };
  }, [spec.clips.length]);

  return (
    <div className="editor-layout">
      <div className="editor-top-bar">
        <span className="editor-project-title">Golden River 15 Feb</span>
        <div className="editor-mode-tabs">
          <button
            type="button"
            className={`editor-mode-tab ${activeTab === 'timeline' ? 'active' : ''}`}
            onClick={() => setActiveTab('timeline')}
          >
            Timeline
          </button>
          <button
            type="button"
            className={`editor-mode-tab ${activeTab === 'storyboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('storyboard')}
          >
            Storyboard
          </button>
        </div>
        <button
          type="button"
          className="editor-export-btn"
          onClick={handleExportClick}
          disabled={
            spec.clips.length === 0 ||
            (progress.status !== 'idle' &&
              progress.status !== 'completed' &&
              progress.status !== 'failed' &&
              progress.status !== 'cancelled')
          }
        >
          Export
        </button>
      </div>
      {activeTab === 'timeline' ? (
        <>
          <div className="editor-top-row">
            <div className="editor-left-panel">
              <ClipBin
                videos={videoAssets}
                clipsInTimeline={clipsInTimeline}
                onAddClip={handleAddClip}
                assetTags={assetTags}
              />
            </div>
            <div className="editor-center-panel">
              <PlayerPanel
                spec={spec}
                selectedClip={spec.clips.find((c) => c.id === selectedClipId) ?? undefined}
                onClearSelection={handleClearSelection}
                playerRef={playerRef}
                onFrameUpdate={handleFrameUpdate}
              />
            </div>
            <div className="editor-right-panel">
              <PromptChat onAddClip={handleAddClip} />
            </div>
          </div>
          <div className="editor-bottom-area">
            <div className="editor-toolbar">
              <button
                type="button"
                className="editor-toolbar-btn"
                title="Undo (Ctrl+Z)"
                disabled={!canUndo}
                onClick={handleUndo}
              >
                <span className="editor-toolbar-icon">↶</span>
              </button>
              <button
                type="button"
                className="editor-toolbar-btn"
                title="Redo (Ctrl+Shift+Z)"
                disabled={!canRedo}
                onClick={handleRedo}
              >
                <span className="editor-toolbar-icon">↷</span>
              </button>
              <button type="button" className="editor-toolbar-btn" title="Composition">
                <span className="editor-toolbar-icon">⊞</span>
              </button>
              <button type="button" className="editor-toolbar-btn" title="Save">
                <span className="editor-toolbar-icon">♥</span>
              </button>
              <button type="button" className="editor-toolbar-btn" title="Home">
                <span className="editor-toolbar-icon">⌂</span>
              </button>
              <button
                type="button"
                className="editor-toolbar-btn"
                title="Settings"
                onClick={() => setShowSpecPanel((s) => !s)}
              >
                <span className="editor-toolbar-icon">⚙</span>
              </button>
            </div>
            <div className="editor-transport">
              <div className="editor-time-display">
                {formatTimeDisplay(currentTime)}
              </div>
              <div className="editor-playback-controls">
                <button
                  type="button"
                  className="editor-transport-btn"
                  onClick={handlePrevFrame}
                  title="Previous frame"
                >
                  |&lt;
                </button>
                <button
                  type="button"
                  className="editor-transport-btn editor-transport-play"
                  onClick={handlePlayPause}
                  title={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? '‖' : '▶'}
                </button>
                <button
                  type="button"
                  className="editor-transport-btn"
                  onClick={handleNextFrame}
                  title="Next frame"
                >
                  &gt;|
                </button>
                <button
                  type="button"
                  className="editor-transport-btn"
                  onClick={handleSplitClip}
                  disabled={!canSplit}
                  title="Split clip at playhead"
                >
                  ✂
                </button>
                <button
                  type="button"
                  className="editor-transport-btn"
                  onClick={handleDuplicateClip}
                  disabled={!selectedClipId}
                  title="Duplicate selected clip"
                >
                  ⧉
                </button>
              </div>
              <div className="editor-zoom-controls">
                <button
                  type="button"
                  className="editor-zoom-btn"
                  onClick={() => setTimelineZoom((z) => Math.max(0.25, z - 0.25))}
                >
                  −
                </button>
                <input
                  type="range"
                  className="editor-zoom-slider"
                  min={0.25}
                  max={2}
                  step={0.1}
                  value={timelineZoom}
                  onChange={(e) => setTimelineZoom(parseFloat(e.target.value))}
                />
                <button
                  type="button"
                  className="editor-zoom-btn"
                  onClick={() => setTimelineZoom((z) => Math.min(2, z + 0.25))}
                >
                  +
                </button>
              </div>
            </div>
            <Timeline
              spec={spec}
              onChange={setSpec}
              totalDuration={totalDuration}
              selectedClipId={selectedClipId}
              selectedClipIds={selectedClipIds.size > 0 ? selectedClipIds : undefined}
              onSelectClip={handleSelectClip}
              currentTime={currentTime}
              onSeek={handleSeek}
              onPlayheadDragStart={handlePlayheadDragStart}
              onPlayheadDragEnd={handlePlayheadDragEnd}
              onSplitClip={handleSplitClip}
              onDuplicateClip={handleDuplicateClip}
              canSplitClip={canSplitClip}
              pixelsPerSecond={80 * timelineZoom}
            />
          </div>
        </>
      ) : (
        <div className="editor-storyboard-full">
          <StoryboardView />
        </div>
      )}
      {showExportPreview && spec.clips.length > 0 && (
        <ExportPreview
          spec={spec}
          totalDuration={totalDuration}
          onConfirm={handleExportConfirm}
          onCancel={handleExportCancel}
        />
      )}
      {showSpecPanel && (
        <div className="editor-spec-overlay">
          <div className="editor-spec-overlay-content">
            <SpecPanel spec={spec} onChange={setSpec} />
            <RenderPanel
              spec={spec}
              progress={progress}
              onRender={handleExportClick}
              onCancel={handleCancelRender}
            />
            <button
              type="button"
              className="editor-spec-overlay-close"
              onClick={() => setShowSpecPanel(false)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
