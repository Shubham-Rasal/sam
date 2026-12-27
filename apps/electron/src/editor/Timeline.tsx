import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AudioClip, Clip, EditSpec, TextClip, Track, TrackType } from './types';
import type { CommitOptions } from './edit-store';
import {
  TIMELINE_CLIP_TRANSFER_MIME,
  parseTimelineClipTransfer,
  type TimelineClipTransferPayload,
  type TimelineTransferSource,
} from './timeline-transfer';
import { playheadState } from './playheadState';
import { editorClipboard } from './editor-clipboard';
import { IconFileText, IconFilm, IconMusic, IconPlus } from './EditorIcons';
import {
  canDeleteTrack,
  getAudioClipsForTrack,
  getAudioTracks,
  getClipsForTrack,
  getTextClipsForTrack,
  getTextTracks,
  getVideoTracks,
  isTrackLocked,
} from './spec-utils';
import { getClipTimelineEndSec, isImageClip } from './media-utils';
import {
  closeAllGaps,
  closeGapAt,
  copyItems,
  deleteItems,
  duplicateItems,
  findGapAt,
  findItem,
  findSnap,
  getLinkedIds,
  getNextTouchingClip,
  getSnapTargets,
  getTimelineItems,
  moveItems,
  patchClip,
  pasteItems,
  reorderClip,
  rippleDelete,
  setClipSpeed,
  snapToFrame,
  splitItemsAt,
  toggleLink,
  trimItemEdge,
  trimToTime,
  withLinked,
  type Edge,
  type ItemKind,
  type SourceDurationLookup,
} from './timeline-ops';
import {
  clampPixelsPerSecond,
  clampZoom,
  fitPixelsPerSecond,
  formatDelta,
  formatLength,
  formatRulerTime,
  rulerSteps,
} from './timeline-view';
import { AudioItem, TextItem, VideoItem, type ItemHandle } from './TimelineItems';
import { TimelineTrackLabel } from './TimelineTrackLabel';
import { TimelineMenu, type MenuEntry } from './TimelineMenu';

const CLIP_HEIGHT_PX = 48;
const SNAP_PX = 8;
const DRAG_THRESHOLD_PX = 3;
/** Rendering follows the scroll position in steps, so scrolling does not re-render every pixel. */
const SCROLL_CHUNK_PX = 512;
const AUTOSCROLL_ZONE_PX = 36;
const SPEED_CHOICES = [0.5, 1, 1.5, 2, 4];
const EMPTY_SET: Set<string> = new Set();
const ASSET_MIME = 'application/x-sam-video-path';

const TRACK_TYPES: { type: TrackType; label: string; icon: React.ReactNode }[] = [
  { type: 'video', label: 'Video', icon: <IconFilm /> },
  { type: 'audio', label: 'Audio', icon: <IconMusic /> },
  { type: 'text', label: 'Text', icon: <IconFileText /> },
];

/** Library drags use a custom type; files from Finder expose their path through Electron. */
function resolveDroppedAssetPath(e: React.DragEvent): string | null {
  const custom = e.dataTransfer.getData(ASSET_MIME);
  if (custom) return custom;
  const file = e.dataTransfer.files?.[0];
  if (!file) return null;
  const api = (window as unknown as { electronAPI?: { getPathForFile?: (file: File) => string } }).electronAPI;
  return api?.getPathForFile?.(file) || (file as File & { path?: string }).path || null;
}

export interface TimelineProps {
  spec: EditSpec;
  onChange: (spec: EditSpec, options?: CommitOptions) => void;
  totalDuration: number;
  selectedIds?: Set<string>;
  onSelectionChange?: (ids: Set<string>, primaryId: string | null) => void;
  selectedTrackId?: string | null;
  onSelectTrack?: (trackId: string | null) => void;
  onAddTrack?: (type: TrackType) => void;
  /** Remove a track and everything on it (one track of each type always remains). */
  onDeleteTrack?: (trackId: string) => void;
  currentTime?: number;
  onSeek?: (time: number) => void;
  onPlayheadDragStart?: () => void;
  onPlayheadDragEnd?: () => void;
  /** Fixed scale. When left out, `zoom` multiplies the scale that fits the whole edit. */
  pixelsPerSecond?: number;
  zoom?: number;
  onZoomChange?: (zoom: number) => void;
  /** Change this number to fit the whole edit in view again. */
  fitSeq?: number;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  inPoint?: number | null;
  outPoint?: number | null;
  isPlaying?: boolean;
  snapping?: boolean;
  /** Trims push later clips, and dragging a clip changes its place in the order. */
  ripple?: boolean;
  sourceDurationOf?: SourceDurationLookup;
  /** An item from the library or Finder was dropped on a track. */
  onDropClip?: (path: string, timelineStart: number, trackId: string) => void;
  /** When set, items show a handle to drag them to the other timeline. */
  timelineTransferSource?: TimelineTransferSource;
  onDropTimelineClipTransfer?: (
    payload: TimelineClipTransferPayload,
    timelineStart: number,
    trackId: string
  ) => void;
}

interface DragState {
  mode: 'scrub' | 'marquee' | 'move' | 'trim' | 'fade';
  /** False until the pointer has moved far enough to be a drag rather than a click. */
  active: boolean;
  dirty: boolean;
  startClientX: number;
  startClientY: number;
  startContentX: number;
  startRowsY: number;
  clientX: number;
  clientY: number;
  alt: boolean;
  shift: boolean;
  id: string;
  edge: Edge;
  /** Items being moved, or the selection a marquee adds to. */
  ids: Set<string>;
  onClick?: () => void;
  result: EditSpec | null;
  resultIds?: string[];
  frame: number;
}

interface Preview {
  spec: EditSpec | null;
  dragging: Set<string>;
  floatSec: number;
  snapAt: number | null;
  readout: string | null;
  ghosts: { trackId: string; start: number; end: number }[];
  marquee: { left: number; top: number; width: number; height: number } | null;
  dropTrackId: string | null;
}

const NO_PREVIEW: Preview = {
  spec: null,
  dragging: EMPTY_SET,
  floatSec: 0,
  snapAt: null,
  readout: null,
  ghosts: [],
  marquee: null,
  dropTrackId: null,
};

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

function tracksOf(spec: EditSpec, type: TrackType): Track[] {
  return type === 'video' ? getVideoTracks(spec) : type === 'audio' ? getAudioTracks(spec) : getTextTracks(spec);
}

const TimelineInner: React.FC<TimelineProps> = (props) => {
  const {
    spec,
    onChange,
    totalDuration,
    selectedIds = EMPTY_SET,
    selectedTrackId = null,
    onSelectTrack,
    onAddTrack,
    onDeleteTrack,
    currentTime = 0,
    pixelsPerSecond: fixedPps,
    zoom = 1,
    fitSeq = 0,
    scrollContainerRef,
    inPoint = null,
    outPoint = null,
    isPlaying = false,
    timelineTransferSource,
  } = props;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollEl, setScrollEl] = useState<HTMLDivElement | null>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const tracksRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const rowEls = useRef(new Map<string, HTMLDivElement>());
  const dragRef = useRef<DragState | null>(null);

  const [viewWidth, setViewWidth] = useState(0);
  const [scrollChunk, setScrollChunk] = useState(0);
  const [preview, setPreview] = useState<Preview>(NO_PREVIEW);
  const [scrubbing, setScrubbing] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; entries: MenuEntry[] } | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const [trackDrag, setTrackDrag] = useState<{ from: string; over: string | null } | null>(null);

  // --- Scale -------------------------------------------------------------

  // The scale stays put while editing. It only refits when asked to, or when the edit outgrows a
  // fitted view; otherwise every trim would rescale the timeline under the pointer.
  const fitted = useRef({ duration: 0, seq: fitSeq });
  if (
    fitted.current.seq !== fitSeq ||
    fitted.current.duration <= 0 ||
    totalDuration <= 0 ||
    (zoom <= 1 &&
      totalDuration * fitPixelsPerSecond(viewWidth, fitted.current.duration) * zoom > Math.max(200, viewWidth || 800) - 20)
  ) {
    fitted.current = { duration: totalDuration, seq: fitSeq };
  }
  const basePps = fitPixelsPerSecond(viewWidth, fitted.current.duration);
  const pps = fixedPps ?? clampPixelsPerSecond(basePps * zoom);

  const view = preview.spec ?? spec;
  const extent = useMemo(
    () =>
      preview.spec || preview.floatSec
        ? Math.max(totalDuration, ...getTimelineItems(view).map((i) => i.end + preview.floatSec))
        : totalDuration,
    [preview.spec, preview.floatSec, view, totalDuration]
  );
  const contentWidth = Math.max(viewWidth, extent * pps + (zoom > 1 ? Math.max(80, viewWidth * 0.4) : 80));

  /** Everything handlers need, always current, so the handlers themselves never change. */
  const live = useRef({ ...props, selectedIds, pps, basePps, zoom, currentTime });
  live.current = { ...props, selectedIds, pps, basePps, zoom, currentTime };

  useEffect(() => {
    if (!scrollEl) return;
    const measure = () => setViewWidth(scrollEl.clientWidth);
    const ro = new ResizeObserver(measure);
    ro.observe(scrollEl);
    measure();
    return () => ro.disconnect();
  }, [scrollEl]);

  const setScrollNode = useCallback(
    (el: HTMLDivElement | null) => {
      scrollRef.current = el;
      if (scrollContainerRef) (scrollContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
      setScrollEl(el);
    },
    [scrollContainerRef]
  );

  const visibleFromPx = Math.max(0, (scrollChunk - 1) * SCROLL_CHUNK_PX);
  const visibleToPx = (scrollChunk + 2) * SCROLL_CHUNK_PX + (viewWidth || 1200);
  const visibleFromSec = visibleFromPx / pps;
  const visibleToSec = visibleToPx / pps;

  const handleScroll = useCallback(() => {
    const s = scrollRef.current;
    if (!s) return;
    setScrollChunk(Math.floor(s.scrollLeft / SCROLL_CHUNK_PX));
    if (labelsRef.current && labelsRef.current.scrollTop !== s.scrollTop) labelsRef.current.scrollTop = s.scrollTop;
  }, []);
  const handleLabelsScroll = useCallback(() => {
    const s = scrollRef.current;
    const l = labelsRef.current;
    if (s && l && s.scrollTop !== l.scrollTop) s.scrollTop = l.scrollTop;
  }, []);

  // Zooming keeps one moment still on screen: the one under the pointer, else the playhead, else
  // the middle of the view.
  const zoomAnchor = useRef<{ time: number; viewX: number } | null>(null);
  const lastPps = useRef(pps);
  const lastFitSeq = useRef(fitSeq);
  useLayoutEffect(() => {
    const s = scrollRef.current;
    const from = lastPps.current;
    const refit = lastFitSeq.current !== fitSeq;
    lastPps.current = pps;
    lastFitSeq.current = fitSeq;
    const pointer = zoomAnchor.current;
    zoomAnchor.current = null;
    if (!s) return;
    if (refit) s.scrollLeft = 0;
    else if (from !== pps) {
      const playheadX = live.current.currentTime * from - s.scrollLeft;
      const anchor =
        pointer ??
        (playheadX >= 0 && playheadX <= s.clientWidth
          ? { time: live.current.currentTime, viewX: playheadX }
          : { time: (s.scrollLeft + s.clientWidth / 2) / from, viewX: s.clientWidth / 2 });
      s.scrollLeft = Math.max(0, anchor.time * pps - anchor.viewX);
    }
    handleScroll();
  }, [pps, fitSeq, handleScroll]);

  useEffect(() => {
    if (!scrollEl) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        const p = live.current;
        if (!p.onZoomChange) return;
        e.preventDefault();
        const step = Math.max(-40, Math.min(40, e.deltaY));
        const next = clampZoom(p.zoom * Math.exp(-step * 0.01));
        const viewX = e.clientX - scrollEl.getBoundingClientRect().left;
        zoomAnchor.current = { time: (scrollEl.scrollLeft + viewX) / p.pps, viewX };
        p.onZoomChange(next);
        return;
      }
      // A plain mouse wheel only scrolls vertically; use it to travel along the edit when the rows fit.
      if (e.deltaX === 0 && e.deltaY !== 0 && scrollEl.scrollHeight <= scrollEl.clientHeight + 1) {
        e.preventDefault();
        scrollEl.scrollLeft += e.deltaY;
      }
    };
    scrollEl.addEventListener('wheel', onWheel, { passive: false });
    return () => scrollEl.removeEventListener('wheel', onWheel);
  }, [scrollEl]);

  // --- Playhead ----------------------------------------------------------

  const placePlayhead = useCallback((time: number) => {
    const el = playheadRef.current;
    if (el) el.style.transform = `translateX(${Math.max(0, time) * live.current.pps}px)`;
  }, []);

  useLayoutEffect(() => {
    if (!isPlaying && !scrubbing) placePlayhead(currentTime);
  }, [isPlaying, scrubbing, currentTime, pps, placePlayhead]);

  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    const tick = () => {
      placePlayhead(playheadState.position);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, placePlayhead]);

  // Keep the playhead in view while playing and when a key press jumps it off screen.
  useEffect(() => {
    const s = scrollRef.current;
    if (!s || dragRef.current || s.clientWidth === 0) return;
    const x = currentTime * live.current.pps;
    const margin = isPlaying ? s.clientWidth * 0.15 : 16;
    if (x < s.scrollLeft) s.scrollLeft = Math.max(0, x - margin);
    else if (x > s.scrollLeft + s.clientWidth - margin) {
      s.scrollLeft = isPlaying ? x - margin : x - s.clientWidth + margin * 4;
    }
  }, [currentTime, isPlaying]);

  // --- Dragging ----------------------------------------------------------

  const contentX = (clientX: number) => {
    const s = scrollRef.current;
    return s ? clientX - s.getBoundingClientRect().left + s.scrollLeft : 0;
  };
  const rowsY = (clientY: number) => clientY - (tracksRef.current?.getBoundingClientRect().top ?? 0);

  /** Index of the row of this type nearest to the pointer. */
  const rowAt = (clientY: number, type: TrackType): number => {
    const rows = tracksOf(live.current.spec, type);
    let best = 0;
    let bestDistance = Infinity;
    rows.forEach((t, i) => {
      const r = rowEls.current.get(t.id)?.getBoundingClientRect();
      if (!r) return;
      const d = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
      if (d < bestDistance) {
        best = i;
        bestDistance = d;
      }
    });
    return best;
  };

  const seekTo = (time: number, snap: boolean) => {
    const p = live.current;
    if (!p.onSeek || p.totalDuration <= 0) return;
    let t = time;
    if (snap) t = findSnap([t], getSnapTargets(p.spec, EMPTY_SET, [p.inPoint, p.outPoint]), SNAP_PX / p.pps)?.at ?? t;
    t = Math.max(0, Math.min(p.totalDuration, snapToFrame(t)));
    playheadState.position = t;
    placePlayhead(t);
    p.onSeek(t);
  };

  const computeMove = (d: DragState): Preview => {
    const p = live.current;
    const s = p.spec;
    const grabbed = findItem(s, d.id);
    if (!grabbed) return NO_PREVIEW;
    const ids = withLinked(s, d.ids);
    const items = getTimelineItems(s).filter((i) => ids.has(i.id));
    const earliest = Math.min(...items.map((i) => i.start));
    const pointer = contentX(d.clientX);
    let delta = Math.max(-earliest, (pointer - d.startContentX) / p.pps);
    const rows = tracksOf(s, grabbed.kind);
    const fromRow = rows.findIndex((t) => t.id === grabbed.trackId);
    const toRow = rowAt(d.clientY, grabbed.kind);
    const trackDelta = rows[toRow]?.locked ? 0 : toRow - fromRow;
    const dropTrackId = rows[fromRow + trackDelta]?.id ?? null;

    const pictures = items.filter((i) => i.kind === 'video');
    if (p.ripple && !d.alt && trackDelta === 0 && grabbed.kind === 'video' && pictures.length === 1) {
      const moved = reorderClip(s, d.id, pointer / p.pps);
      d.result = moved.spec;
      return {
        ...NO_PREVIEW,
        dragging: ids,
        floatSec: delta,
        snapAt: moved.spec === s ? null : moved.at,
        readout: moved.spec === s ? 'Drag to a cut' : `Insert at ${formatRulerTime(moved.at)}`,
        dropTrackId,
      };
    }

    let snapAt: number | null = null;
    if (p.snapping !== false) {
      const targets = getSnapTargets(s, d.alt ? EMPTY_SET : ids, [p.currentTime, p.inPoint, p.outPoint]);
      const edges = items.flatMap((i) => [i.start + delta, i.end + delta]);
      const snap = findSnap(edges, targets, SNAP_PX / p.pps);
      if (snap && delta + snap.delta >= -earliest - 1e-6) {
        delta += snap.delta;
        snapAt = snap.at;
      }
    }
    delta = snapToFrame(grabbed.start + delta) - grabbed.start;

    if (d.alt) {
      const board = copyItems(s, d.ids);
      if (!board) return NO_PREVIEW;
      const retarget = <T extends { trackId: string }>(x: T): T => {
        const at = rows.findIndex((t) => t.id === x.trackId);
        const to = at < 0 ? undefined : rows[at + trackDelta];
        return to ? { ...x, trackId: to.id } : x;
      };
      const key = grabbed.kind === 'video' ? 'clips' : grabbed.kind === 'audio' ? 'audioClips' : 'textClips';
      const placed = { ...board, [key]: (board[key] as { trackId: string }[]).map(retarget) };
      const pasted = pasteItems(s, placed, earliest + delta);
      d.result = pasted.spec;
      d.resultIds = pasted.ids;
      const added = new Set(pasted.ids);
      return {
        ...NO_PREVIEW,
        ghosts: getTimelineItems(pasted.spec).filter((i) => added.has(i.id)),
        snapAt,
        readout: `Copy ${formatDelta(delta)}`,
        dropTrackId,
      };
    }

    d.resultIds = undefined;
    d.result = moveItems(s, d.ids, delta, { trackDelta, trackKind: grabbed.kind });
    return { ...NO_PREVIEW, spec: d.result, dragging: ids, snapAt, readout: formatDelta(delta), dropTrackId };
  };

  const computeTrim = (d: DragState): Preview => {
    const p = live.current;
    const item = findItem(p.spec, d.id);
    if (!item) return NO_PREVIEW;
    const from = d.edge === 'left' ? item.start : item.end;
    const to = from + (contentX(d.clientX) - d.startContentX) / p.pps;
    const targets = getSnapTargets(p.spec, withLinked(p.spec, [d.id]), [p.currentTime, p.inPoint, p.outPoint]);
    const snap = p.snapping !== false ? findSnap([to], targets, SNAP_PX / p.pps) : null;
    d.result = trimItemEdge(p.spec, d.id, d.edge, snap?.at ?? to, {
      linked: !d.alt,
      ripple: p.ripple,
      sourceDurationOf: p.sourceDurationOf,
    });
    const after = findItem(d.result, d.id) ?? item;
    const length = after.end - after.start;
    const change = length - (item.end - item.start);
    const edgeNow = d.edge === 'left' ? after.start : after.end;
    return {
      ...NO_PREVIEW,
      spec: d.result,
      // The edge may have stopped earlier, at the end of the media.
      snapAt: snap && Math.abs(edgeNow - snap.at) < 0.02 ? snap.at : null,
      readout: `${formatDelta(change)}  (${formatLength(length)})`,
    };
  };

  const computeFade = (d: DragState): Preview => {
    const p = live.current;
    const clip = (p.spec.audioClips ?? []).find((a) => a.id === d.id);
    if (!clip) return NO_PREVIEW;
    const at = contentX(d.clientX) / p.pps;
    const left = d.edge === 'left';
    const other = (left ? clip.fadeOutDuration : clip.fadeInDuration) ?? 0;
    const max = Math.max(0, clip.end - clip.start - other);
    const value = snapToFrame(Math.max(0, Math.min(max, left ? at - clip.start : clip.end - at)));
    const field = left ? 'fadeInDuration' : 'fadeOutDuration';
    d.result = {
      ...p.spec,
      audioClips: (p.spec.audioClips ?? []).map((a) => (a.id === d.id ? { ...a, [field]: value || undefined } : a)),
    };
    return { ...NO_PREVIEW, spec: d.result, readout: `Fade ${left ? 'in' : 'out'} ${formatLength(value)}` };
  };

  const computeMarquee = (d: DragState): Preview => {
    const p = live.current;
    const x = contentX(d.clientX);
    const y = rowsY(d.clientY);
    const box = {
      left: Math.max(0, Math.min(x, d.startContentX)),
      top: Math.max(0, Math.min(y, d.startRowsY)),
      width: Math.abs(x - d.startContentX),
      height: Math.abs(y - d.startRowsY),
    };
    const from = box.left / p.pps;
    const to = (box.left + box.width) / p.pps;
    const base = tracksRef.current?.getBoundingClientRect().top ?? 0;
    const rows = new Set(
      p.spec.tracks
        .filter((t) => {
          const r = rowEls.current.get(t.id)?.getBoundingClientRect();
          return r && !t.locked && r.top - base < box.top + box.height && r.bottom - base > box.top;
        })
        .map((t) => t.id)
    );
    const hit = getTimelineItems(p.spec).filter((i) => rows.has(i.trackId) && i.start < to && i.end > from);
    const next = new Set([...d.ids, ...hit.map((i) => i.id)]);
    if (!sameSet(next, p.selectedIds)) p.onSelectionChange?.(next, hit[hit.length - 1]?.id ?? null);
    return { ...NO_PREVIEW, marquee: box };
  };

  const updateDrag = (d: DragState) => {
    d.dirty = false;
    if (d.mode === 'scrub') {
      seekTo(contentX(d.clientX) / live.current.pps, d.shift);
      return;
    }
    if (!d.active) {
      const far = Math.max(Math.abs(d.clientX - d.startClientX), Math.abs(d.clientY - d.startClientY));
      if (far < DRAG_THRESHOLD_PX) return;
      d.active = true;
    }
    const compute = { move: computeMove, trim: computeTrim, fade: computeFade, marquee: computeMarquee }[d.mode];
    setPreview(compute(d));
    const box = readoutRef.current;
    if (box) box.style.transform = `translate(${d.clientX + 14}px, ${d.clientY - 34}px)`;
  };
  const updateDragRef = useRef(updateDrag);
  updateDragRef.current = updateDrag;

  const stopDragRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDragRef.current?.(), []);

  const beginDrag = useCallback((e: React.MouseEvent, init: Partial<DragState> & { mode: DragState['mode'] }) => {
    // Keep focus and text selection out of it, and let a focused input commit first.
    e.preventDefault();
    e.stopPropagation();
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    stopDragRef.current?.();
    const s = scrollRef.current;
    const left = s?.getBoundingClientRect().left ?? 0;
    const d: DragState = {
      active: false,
      dirty: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startContentX: e.clientX - left + (s?.scrollLeft ?? 0),
      startRowsY: e.clientY - (tracksRef.current?.getBoundingClientRect().top ?? 0),
      clientX: e.clientX,
      clientY: e.clientY,
      alt: e.altKey,
      shift: e.shiftKey,
      id: '',
      edge: 'left',
      ids: EMPTY_SET,
      result: null,
      frame: 0,
      ...init,
    };
    dragRef.current = d;

    const read = (ev: MouseEvent) => {
      d.clientX = ev.clientX;
      d.clientY = ev.clientY;
      d.alt = ev.altKey;
      d.shift = ev.shiftKey;
      d.dirty = true;
    };
    const loop = () => {
      d.frame = requestAnimationFrame(loop);
      const el = scrollRef.current;
      if (el && (d.active || d.mode === 'scrub')) {
        const r = el.getBoundingClientRect();
        const past =
          d.clientX < r.left + AUTOSCROLL_ZONE_PX
            ? d.clientX - (r.left + AUTOSCROLL_ZONE_PX)
            : d.clientX > r.right - AUTOSCROLL_ZONE_PX
              ? d.clientX - (r.right - AUTOSCROLL_ZONE_PX)
              : 0;
        if (past !== 0) {
          const before = el.scrollLeft;
          el.scrollLeft += Math.max(-24, Math.min(24, past * 0.4));
          if (el.scrollLeft !== before) d.dirty = true;
        }
      }
      if (d.dirty) updateDragRef.current(d);
    };
    const stop = () => {
      cancelAnimationFrame(d.frame);
      window.removeEventListener('mousemove', read);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('keydown', key, true);
      dragRef.current = null;
      stopDragRef.current = null;
      setPreview(NO_PREVIEW);
      if (d.mode === 'scrub') {
        setScrubbing(false);
        live.current.onPlayheadDragEnd?.();
      }
    };
    const up = (ev: MouseEvent) => {
      read(ev);
      updateDragRef.current(d);
      const p = live.current;
      stop();
      if (!d.active) {
        d.onClick?.();
        return;
      }
      if (d.result && d.result !== p.spec) p.onChange(d.result);
      if (d.resultIds?.length) p.onSelectionChange?.(new Set(d.resultIds), d.resultIds[0] ?? null);
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        stop();
      } else if (ev.key === 'Alt') {
        d.alt = true;
        d.dirty = true;
      }
    };
    window.addEventListener('mousemove', read);
    window.addEventListener('mouseup', up);
    window.addEventListener('keydown', key, true);
    stopDragRef.current = stop;
    if (d.mode === 'scrub') {
      setScrubbing(true);
      live.current.onPlayheadDragStart?.();
      updateDragRef.current(d);
    }
    d.frame = requestAnimationFrame(loop);
  }, []);

  const handleItemMouseDown = useCallback(
    (e: React.MouseEvent, id: string, handle: ItemHandle) => {
      if (e.button !== 0 || e.ctrlKey) return;
      const p = live.current;
      const item = findItem(p.spec, id);
      if (!item || isTrackLocked(p.spec, item.trackId)) return;
      const select = (ids: Set<string>) => p.onSelectionChange?.(ids, ids.has(id) ? id : [...ids][0] ?? null);

      if (handle !== 'body') {
        if (!p.selectedIds.has(id)) select(new Set([id]));
        const [mode, edge] = handle.split('-') as ['trim' | 'fade', Edge];
        beginDrag(e, { mode, edge, id });
        return;
      }
      const toggle = e.shiftKey || e.metaKey;
      let ids = p.selectedIds;
      let onClick: (() => void) | undefined;
      if (toggle) {
        if (ids.has(id)) {
          onClick = () => {
            const next = new Set(live.current.selectedIds);
            next.delete(id);
            select(next);
          };
        } else {
          ids = new Set([...ids, id]);
          select(ids);
        }
      } else if (ids.has(id)) {
        // Pressing on one of several selected items may start a group drag; collapse only on release.
        if (ids.size > 1) onClick = () => select(new Set([id]));
      } else {
        ids = new Set([id]);
        select(ids);
      }
      beginDrag(e, { mode: 'move', id, ids, onClick });
    },
    [beginDrag]
  );

  const handleItemSelect = useCallback((id: string) => live.current.onSelectionChange?.(new Set([id]), id), []);

  const handleRowMouseDown = (e: React.MouseEvent, trackId: string | null) => {
    if (e.button !== 0 || e.ctrlKey) return;
    const additive = e.shiftKey || e.metaKey;
    const at = contentX(e.clientX) / live.current.pps;
    beginDrag(e, {
      mode: 'marquee',
      ids: additive ? new Set(live.current.selectedIds) : EMPTY_SET,
      onClick: () => {
        const p = live.current;
        if (additive) return;
        if (p.selectedIds.size > 0) p.onSelectionChange?.(new Set(), null);
        if (trackId) p.onSelectTrack?.(trackId);
        seekTo(at, false);
      },
    });
  };

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    beginDrag(e, { mode: 'scrub' });
  };

  // --- Right-click menus --------------------------------------------------

  const edit = (fn: (s: EditSpec) => EditSpec) => () => {
    const p = live.current;
    const next = fn(p.spec);
    if (next !== p.spec) p.onChange(next);
  };

  const handleItemContextMenu = useCallback((e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    const p = live.current;
    const s = p.spec;
    const item = findItem(s, id);
    if (!item || isTrackLocked(s, item.trackId)) return;
    let ids = p.selectedIds;
    if (!ids.has(id)) {
      ids = new Set([id]);
      p.onSelectionChange?.(ids, id);
    }
    const t = p.currentTime;
    const under = getTimelineItems(s).some((i) => ids.has(i.id) && t > i.start + 0.01 && t < i.end - 0.01);
    const clip = s.clips.find((c) => c.id === id);
    const audio = (s.audioClips ?? []).find((a) => a.id === id);
    const clearSelection = () => p.onSelectionChange?.(new Set(), null);
    const remove = (fn: (x: EditSpec) => EditSpec) => () => {
      edit(fn)();
      clearSelection();
    };

    const entries: MenuEntry[] = [
      { type: 'item', label: 'Split at playhead', keys: 'S', disabled: !under, run: edit((x) => splitItemsAt(x, ids, t).spec) },
      { type: 'item', label: 'Trim start to playhead', keys: 'Q', disabled: !under, run: edit((x) => trimToTime(x, ids, t, 'left')) },
      { type: 'item', label: 'Trim end to playhead', keys: 'W', disabled: !under, run: edit((x) => trimToTime(x, ids, t, 'right')) },
      { type: 'separator' },
      {
        type: 'item',
        label: 'Copy',
        keys: '⌘C',
        run: () => {
          editorClipboard.current = copyItems(live.current.spec, ids);
        },
      },
      {
        type: 'item',
        label: 'Cut',
        keys: '⌘X',
        run: () => {
          editorClipboard.current = copyItems(live.current.spec, ids);
          remove((x) => deleteItems(x, ids))();
        },
      },
      {
        type: 'item',
        label: 'Duplicate',
        keys: '⌘D',
        run: () => {
          const r = duplicateItems(live.current.spec, ids);
          live.current.onChange(r.spec);
          live.current.onSelectionChange?.(new Set(r.ids), r.ids[0] ?? null);
        },
      },
      { type: 'separator' },
      { type: 'item', label: 'Delete', keys: '⌫', danger: true, run: remove((x) => deleteItems(x, ids)) },
      { type: 'item', label: 'Delete and close gap', keys: '⇧⌫', danger: true, run: remove((x) => rippleDelete(x, ids)) },
    ];

    const extra: MenuEntry[] = [];
    if (audio || (clip && !isImageClip(clip))) {
      const speed = (clip ?? audio)!.speed ?? 1;
      extra.push({
        type: 'choices',
        label: 'Speed',
        choices: SPEED_CHOICES.map((v) => ({
          label: `${v}×`,
          active: Math.abs(speed - v) < 0.001,
          run: edit((x) => [...ids].reduce((acc, i) => setClipSpeed(acc, i, v), x)),
        })),
      });
    }
    if (clip && (getNextTouchingClip(s, id) || (clip.outTransition && clip.outTransition.type !== 'none'))) {
      const on = clip.outTransition && clip.outTransition.type !== 'none';
      extra.push({
        type: 'item',
        label: on ? 'Remove transition' : 'Crossfade into next clip',
        run: edit((x) =>
          patchClip(x, id, { outTransition: on ? undefined : { type: 'crossfade', durationSeconds: 0.5 } })
        ),
      });
    }
    if (toggleLink(s, ids) !== s) {
      const linking = ![...ids].some((i) => getLinkedIds(s, i).length > 0);
      extra.push({
        type: 'item',
        label: linking ? 'Link picture and sound' : 'Unlink picture and sound',
        keys: '⌘L',
        run: edit((x) => toggleLink(x, ids)),
      });
    }
    if (extra.length > 0) entries.push({ type: 'separator' }, ...extra);
    setMenu({ x: e.clientX, y: e.clientY, entries });
  }, []);

  const handleRowContextMenu = (e: React.MouseEvent, trackId: string) => {
    e.preventDefault();
    const p = live.current;
    const s = p.spec;
    const at = Math.max(0, snapToFrame(contentX(e.clientX) / p.pps));
    const locked = isTrackLocked(s, trackId);
    const isVideo = s.tracks.find((t) => t.id === trackId)?.type === 'video';
    const later = getTimelineItems(s).filter((i) => i.start >= at - 1e-6 && !isTrackLocked(s, i.trackId));
    const board = editorClipboard.current;
    const paste = (mode: 'overwrite' | 'insert') => () => {
      if (!board) return;
      const r = pasteItems(live.current.spec, board, at, mode);
      live.current.onChange(r.spec);
      live.current.onSelectionChange?.(new Set(r.ids), r.ids[0] ?? null);
    };
    const entries: MenuEntry[] = [
      { type: 'item', label: 'Close gap', disabled: locked || !findGapAt(s, trackId, at), run: edit((x) => closeGapAt(x, trackId, at)) },
    ];
    if (isVideo) {
      entries.push({
        type: 'item',
        label: 'Close every gap on this track',
        disabled: locked || closeAllGaps(s, trackId) === s,
        run: edit((x) => closeAllGaps(x, trackId)),
      });
    }
    entries.push(
      { type: 'separator' },
      { type: 'item', label: 'Paste here', disabled: !board, run: paste('overwrite') },
      { type: 'item', label: 'Paste and push later clips', disabled: !board || board.clips.length === 0, run: paste('insert') },
      { type: 'separator' },
      {
        type: 'item',
        label: 'Select everything after this',
        disabled: later.length === 0,
        run: () => live.current.onSelectionChange?.(new Set(later.map((i) => i.id)), later[0]?.id ?? null),
      }
    );
    setMenu({ x: e.clientX, y: e.clientY, entries });
  };

  const closeMenu = useCallback(() => setMenu(null), []);

  // --- Drops from the library, Finder and the other timeline ----------------

  const dropKind = (e: React.DragEvent): 'transfer' | 'asset' | null => {
    const types = e.dataTransfer.types;
    if (types.includes(TIMELINE_CLIP_TRANSFER_MIME)) {
      return props.onDropTimelineClipTransfer && timelineTransferSource ? 'transfer' : null;
    }
    return props.onDropClip && (types.includes(ASSET_MIME) || types.includes('Files')) ? 'asset' : null;
  };

  const dropTarget = (e: React.DragEvent): { track: Track | null; time: number } => {
    const p = live.current;
    const track =
      p.spec.tracks.find((t) => {
        const r = rowEls.current.get(t.id)?.getBoundingClientRect();
        return r && e.clientY >= r.top && e.clientY < r.bottom;
      }) ??
      getVideoTracks(p.spec)[0] ??
      null;
    let time = Math.max(0, contentX(e.clientX) / p.pps);
    if (p.snapping !== false) {
      time = findSnap([time], getSnapTargets(p.spec, EMPTY_SET, [p.currentTime]), (SNAP_PX * 1.5) / p.pps)?.at ?? time;
    }
    return { track, time: snapToFrame(time) };
  };

  const handleDragOver = (e: React.DragEvent) => {
    const kind = dropKind(e);
    if (!kind) return;
    const { track, time } = dropTarget(e);
    if (!track || track.locked) {
      setPreview(NO_PREVIEW);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = kind === 'transfer' ? 'move' : 'copy';
    setPreview((prev) =>
      prev.dropTrackId === track.id && prev.snapAt === time ? prev : { ...NO_PREVIEW, dropTrackId: track.id, snapAt: time }
    );
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setPreview(NO_PREVIEW);
  };

  const handleDrop = (e: React.DragEvent) => {
    const kind = dropKind(e);
    if (!kind) return;
    e.preventDefault();
    setPreview(NO_PREVIEW);
    const { track, time } = dropTarget(e);
    if (!track || track.locked) return;
    if (kind === 'transfer') {
      const payload = parseTimelineClipTransfer(e.dataTransfer.getData(TIMELINE_CLIP_TRANSFER_MIME));
      if (!payload || payload.source === timelineTransferSource || payload.kind !== track.type) return;
      props.onDropTimelineClipTransfer?.(payload, time, track.id);
      return;
    }
    const path = resolveDroppedAssetPath(e);
    if (path) props.onDropClip?.(path, time, track.id);
  };

  // --- Rows ----------------------------------------------------------------

  useEffect(() => {
    if (!addMenuOpen) return;
    const close = (e: MouseEvent) => {
      if (!addMenuRef.current?.contains(e.target as Node)) setAddMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [addMenuOpen]);

  const patchTrack = (trackId: string, patch: Partial<Track>, coalesceKey?: string) =>
    onChange(
      { ...spec, tracks: spec.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)) },
      coalesceKey ? { coalesceKey } : undefined
    );

  const finishTrackDrag = () => {
    const drag = trackDrag;
    setTrackDrag(null);
    const from = spec.tracks.find((t) => t.id === drag?.from);
    const to = spec.tracks.find((t) => t.id === drag?.over);
    if (!from || !to || from === to || from.type !== to.type) return;
    const rows = tracksOf(spec, from.type);
    const order = rows.map((t) => t.order).sort((a, b) => a - b);
    const next = rows.filter((t) => t !== from);
    next.splice(rows.indexOf(to), 0, from);
    const orderOf = new Map(next.map((t, i) => [t.id, order[i]! + i * 1e-6]));
    onChange({ ...spec, tracks: spec.tracks.map((t) => (orderOf.has(t.id) ? { ...t, order: orderOf.get(t.id)! } : t)) });
  };

  const partners = useMemo(() => withLinked(view, selectedIds), [view, selectedIds]);

  const rows = (['video', 'audio', 'text'] as const).flatMap((type) =>
    tracksOf(view, type)
  );

  const transferPayload = useCallback((kind: ItemKind, id: string): TimelineClipTransferPayload | null => {
    const { spec: s, timelineTransferSource: source } = live.current;
    if (!source) return null;
    if (kind === 'video') {
      const clip = s.clips.find((c) => c.id === id);
      return clip ? { source, kind, clip, linkedAudio: (s.audioClips ?? []).find((a) => a.linkedClipId === id) } : null;
    }
    if (kind === 'audio') {
      const clip = (s.audioClips ?? []).find((a) => a.id === id);
      return clip ? { source, kind, clip } : null;
    }
    const clip = (s.textClips ?? []).find((t) => t.id === id);
    return clip ? { source, kind, clip } : null;
  }, []);

  /** What is on each track. The playhead moves many times a second; this must not follow it. */
  const { dragging, floatSec } = preview;
  const canTransfer = timelineTransferSource != null;
  const trackItems = useMemo(() => {
    const isShown = (id: string, start: number, end: number) =>
      dragging.has(id) || (end >= visibleFromSec && start <= visibleToSec);
    const itemProps = (id: string) => ({
      pps,
      clipHeightPx: CLIP_HEIGHT_PX,
      selected: selectedIds.has(id),
      partner: partners.has(id),
      dragging: dragging.has(id),
      floatSec: dragging.has(id) ? floatSec : 0,
      onItemMouseDown: handleItemMouseDown,
      onItemContextMenu: handleItemContextMenu,
      onItemFocusSelect: handleItemSelect,
      transferPayload: canTransfer ? transferPayload : null,
    });
    const renderVideo = (clip: Clip) => {
      const end = getClipTimelineEndSec(clip);
      if (!isShown(clip.id, clip.timelineStart, end)) return null;
      // Limited to the clip itself, so scrolling only redraws the clips at the edges of the view.
      const width = (end - clip.timelineStart) * pps;
      const inClip = (sec: number) => Math.max(0, Math.min(width, (sec - clip.timelineStart) * pps));
      return (
        <VideoItem
          key={clip.id}
          clip={clip}
          visibleFromPx={inClip(visibleFromSec)}
          visibleToPx={inClip(visibleToSec)}
          {...itemProps(clip.id)}
        />
      );
    };
    const renderAudio = (clip: AudioClip) => {
      if (!isShown(clip.id, clip.start, clip.end)) return null;
      const common = itemProps(clip.id);
      return (
        <AudioItem
          key={clip.id}
          clip={clip}
          scrollRootElement={scrollEl}
          {...common}
          transferPayload={clip.linkedClipId ? null : common.transferPayload}
        />
      );
    };
    const renderText = (clip: TextClip) =>
      isShown(clip.id, clip.start, clip.end) ? <TextItem key={clip.id} clip={clip} {...itemProps(clip.id)} /> : null;

    return new Map<string, React.ReactNode[]>(
      (view.tracks ?? []).map((track) => [
        track.id,
        track.type === 'video'
          ? getClipsForTrack(view, track.id).map(renderVideo)
          : track.type === 'audio'
            ? getAudioClipsForTrack(view, track.id).map(renderAudio)
            : getTextClipsForTrack(view, track.id).map(renderText),
      ])
    );
  }, [
    view,
    pps,
    visibleFromSec,
    visibleToSec,
    selectedIds,
    partners,
    dragging,
    floatSec,
    scrollEl,
    canTransfer,
    transferPayload,
    handleItemMouseDown,
    handleItemContextMenu,
    handleItemSelect,
  ]);

  const rulerMarks = useMemo(() => {
    const { major, minor } = rulerSteps(pps);
    const from = Math.floor(visibleFromPx / pps / minor);
    const to = Math.ceil(Math.min(visibleToPx, contentWidth) / pps / minor);
    const every = Math.round(major / minor);
    const marks: React.ReactNode[] = [];
    for (let k = from; k <= to; k++) {
      const t = k * minor;
      const isMajor = k % every === 0;
      marks.push(
        <div
          key={k}
          className={`editor-timeline-mark ${isMajor ? 'editor-timeline-mark-major' : 'editor-timeline-mark-minor'}`}
          style={{ left: t * pps }}
        >
          {isMajor ? formatRulerTime(t) : null}
        </div>
      );
    }
    return marks;
  }, [pps, visibleFromPx, visibleToPx, contentWidth]);

  const isEmpty = spec.clips.length === 0 && !spec.audioClips?.length && !spec.textClips?.length;
  const hasRange = inPoint != null && outPoint != null && inPoint < outPoint;
  const showLine = preview.snapAt != null;

  return (
    <div className={`editor-timeline ${props.ripple ? 'editor-timeline--ripple' : ''}`}>
      {menu && <TimelineMenu {...menu} onClose={closeMenu} />}
      <div ref={readoutRef} className="editor-timeline-readout" hidden={!preview.readout}>
        {preview.readout}
      </div>
      <div className="editor-timeline-container">
        <div className="editor-timeline-labels">
          <div className="editor-timeline-ruler-spacer">
            {onAddTrack && (
              <div className="editor-track-add-wrap" ref={addMenuRef}>
                <button
                  type="button"
                  className="editor-track-add-btn"
                  onClick={() => setAddMenuOpen((o) => !o)}
                  title="Add track"
                  aria-expanded={addMenuOpen}
                >
                  <IconPlus /> Track
                </button>
                {addMenuOpen && (
                  <div className="editor-track-type-menu">
                    {TRACK_TYPES.map((t) => (
                      <button
                        key={t.type}
                        type="button"
                        className="editor-track-type-item"
                        onClick={() => {
                          onAddTrack(t.type);
                          setAddMenuOpen(false);
                        }}
                      >
                        {t.icon} {t.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="editor-timeline-labels-scroll" ref={labelsRef} onScroll={handleLabelsScroll}>
            {rows.map((track) => (
              <TimelineTrackLabel
                key={track.id}
                track={track}
                selected={selectedTrackId === track.id}
                deletable={canDeleteTrack(spec, track.id)}
                dragOver={trackDrag?.over === track.id && trackDrag.from !== track.id}
                onSelect={() => onSelectTrack?.(selectedTrackId === track.id ? null : track.id)}
                onPatch={(patch, key) => patchTrack(track.id, patch, key)}
                onDelete={onDeleteTrack ? () => onDeleteTrack(track.id) : undefined}
                onDragStart={() => setTrackDrag({ from: track.id, over: null })}
                onDragEnter={() => setTrackDrag((d) => (d ? { ...d, over: track.id } : d))}
                onDragEnd={finishTrackDrag}
              />
            ))}
          </div>
        </div>
        <div ref={setScrollNode} className="editor-timeline-scroll" onScroll={handleScroll}>
          <div className="editor-timeline-scroll-inner" style={{ width: contentWidth }}>
            <div
              className="editor-timeline-ruler"
              onMouseDown={handleRulerMouseDown}
              role="slider"
              aria-label="Timeline ruler: drag to move the playhead, hold Shift to snap to cuts"
              aria-valuemin={0}
              aria-valuemax={totalDuration}
              aria-valuenow={currentTime}
            >
              {rulerMarks}
              {hasRange && (
                <div className="editor-timeline-io-range" style={{ left: inPoint * pps, width: (outPoint - inPoint) * pps }} />
              )}
              {inPoint != null && (
                <div className="editor-timeline-io-marker editor-timeline-io-in" style={{ left: inPoint * pps }} />
              )}
              {outPoint != null && (
                <div className="editor-timeline-io-marker editor-timeline-io-out" style={{ left: outPoint * pps }} />
              )}
            </div>
            <div ref={playheadRef} className="editor-timeline-playhead">
              <span className="editor-timeline-playhead-head" onMouseDown={handleRulerMouseDown} />
            </div>
            {showLine && <div className="editor-timeline-snap-line" style={{ left: preview.snapAt! * pps }} />}
            {hasRange && (
              <div
                className="editor-timeline-io-range-overlay"
                style={{ left: inPoint * pps, width: (outPoint - inPoint) * pps }}
              />
            )}
            <div
              ref={tracksRef}
              className="editor-timeline-tracks"
              onMouseDown={(e) => handleRowMouseDown(e, null)}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {rows.map((track) => (
                <div
                  key={track.id}
                  ref={(el) => {
                    if (el) rowEls.current.set(track.id, el);
                    else rowEls.current.delete(track.id);
                  }}
                  className={[
                    'editor-timeline-track-content',
                    `editor-timeline-track-content--${track.type}`,
                    selectedTrackId === track.id ? 'editor-timeline-track-content--selected' : '',
                    preview.dropTrackId === track.id ? 'editor-timeline-track-dropzone--active' : '',
                    track.locked ? 'editor-timeline-track-content--locked' : '',
                    track.hidden || track.muted ? 'editor-timeline-track-content--off' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  data-track-id={track.id}
                  data-track-type={track.type}
                  onMouseDown={(e) => handleRowMouseDown(e, track.id)}
                  onContextMenu={(e) => handleRowContextMenu(e, track.id)}
                >
                  {trackItems.get(track.id)}
                  {preview.ghosts
                    .filter((g) => g.trackId === track.id)
                    .map((g, i) => (
                      <div
                        key={i}
                        className="editor-timeline-copy-ghost"
                        style={{ left: g.start * pps, width: (g.end - g.start) * pps }}
                      />
                    ))}
                </div>
              ))}
              {preview.marquee && <div className="editor-timeline-marquee" style={preview.marquee} />}
            </div>
            {isEmpty && (
              <p className="editor-timeline-empty" style={{ width: viewWidth || undefined }}>
                Drag clips here from the library or Finder
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const Timeline = React.memo(TimelineInner);
