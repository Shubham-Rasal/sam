import React, { useCallback, useEffect, useRef } from 'react';
import { describeWhen, formatClock, type TimedComment } from '../shared/timed-comments';
import { CommentEditor } from './CommentEditor';
import { IconComment, IconPause, IconPlay } from './EditorIcons';
import { playheadState } from './playheadState';
import { ASPECT_RATIO_PRESETS, type AspectRatioId } from './types';
import type { TimedCommentsState } from './useTimedComments';

/** A drag shorter than this means one moment, not a stretch. */
const SHORTEST_STRETCH = 0.2;

interface ReviewBarProps {
  review: TimedCommentsState;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
  aspectRatio: AspectRatioId;
  onAspectRatioChange: (id: AspectRatioId) => void;
  onPlayPause: () => void;
  onSeek: (time: number) => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  onComment: (at?: { start: number; end?: number }) => void;
  onOpenComment: (comment: TimedComment) => void;
  onSaveComment: (text: string) => void;
  onCancelComment: () => void;
}

/** Play, scrub and leave comments: everything needed to look at a cut and say what is wrong with it. */
export function ReviewBar({
  review,
  currentTime,
  duration,
  isPlaying,
  playbackRate,
  aspectRatio,
  onAspectRatioChange,
  onPlayPause,
  onSeek,
  onScrubStart,
  onScrubEnd,
  onComment,
  onOpenComment,
  onSaveComment,
  onCancelComment,
}: ReviewBarProps) {
  const track = useRef<HTMLDivElement>(null);
  const { comments, draft, setRange } = review;
  const share = (t: number) => (duration > 0 ? Math.max(0, Math.min(1, t / duration)) : 0);
  const percent = (t: number) => `${share(t) * 100}%`;

  // React hears about the playhead ten times a second; the line itself moves every frame.
  useEffect(() => {
    const place = (t: number) =>
      track.current?.style.setProperty('--at', String(duration > 0 ? Math.max(0, Math.min(1, t / duration)) : 0));
    if (!isPlaying) return place(currentTime);
    let raf = 0;
    const tick = () => {
      place(playheadState.position);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, currentTime, duration]);

  const timeAt = useCallback(
    (clientX: number) => {
      const box = track.current?.getBoundingClientRect();
      if (!box || box.width <= 0) return 0;
      return Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * duration;
    },
    [duration]
  );

  /** Follows the pointer until it is let go, even outside the bar. */
  const drag = (e: React.PointerEvent, onMove: (t: number) => void, onUp: (t: number) => void) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => onMove(timeAt(ev.clientX));
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      onUp(timeAt(ev.clientX));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const stretch = (a: number, b: number) =>
    Math.abs(b - a) < SHORTEST_STRETCH ? { start: Math.min(a, b) } : { start: Math.min(a, b), end: Math.max(a, b) };

  const onTrackDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || duration <= 0) return;
    const from = timeAt(e.clientX);
    if (e.shiftKey) {
      onComment({ start: from });
      drag(
        e,
        (t) => {
          const { start, end } = stretch(from, t);
          setRange(start, end);
          onSeek(t);
        },
        () => undefined
      );
      return;
    }
    onScrubStart();
    onSeek(from);
    drag(e, onSeek, onScrubEnd);
  };

  const onHandleDown = (e: React.PointerEvent) => {
    if (!draft) return;
    e.stopPropagation();
    const from = draft.start;
    drag(
      e,
      (t) => {
        const { start, end } = stretch(from, Math.max(from, t));
        setRange(start, end);
        onSeek(Math.max(from, t));
      },
      () => undefined
    );
  };

  return (
    <div className="sam-review">
      {draft && (
        <CommentEditor
          key={draft.id ?? 'new'}
          draft={draft}
          hint="Drag the mark to cover more"
          onSave={onSaveComment}
          onCancel={onCancelComment}
          onDelete={draft.id ? () => review.remove(draft.id!) : undefined}
          style={{ '--at': share(draft.start) } as React.CSSProperties}
        />
      )}
      <div
        ref={track}
        className="sam-scrubber"
        role="slider"
        tabIndex={0}
        aria-label="Position in the video"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 10) / 10}
        aria-valuenow={Math.round(currentTime * 10) / 10}
        aria-valuetext={`${formatClock(currentTime, 0)} of ${formatClock(duration, 0)}`}
        onPointerDown={onTrackDown}
      >
        <i className="sam-scrubber-line" aria-hidden />
        <i className="sam-scrubber-done" aria-hidden />
        {comments
          .filter((c) => c.id !== draft?.id)
          .map((c) => (
            <button
              key={c.id}
              type="button"
              className="sam-mark"
              style={{ left: percent(c.start), width: c.end != null ? percent(c.end - c.start) : undefined }}
              title={`${describeWhen(c)}  ${c.text}`}
              aria-label={`Comment at ${describeWhen(c)}: ${c.text}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onOpenComment(c)}
            />
          ))}
        {draft && (
          <span
            className="sam-mark is-draft"
            style={{ left: percent(draft.start), width: draft.end != null ? percent(draft.end - draft.start) : undefined }}
          >
            <i onPointerDown={onHandleDown} title="Drag to cover more" />
          </span>
        )}
        <i className="sam-scrubber-head" aria-hidden />
      </div>
      <div className="sam-review-bar">
        <button
          type="button"
          className="sam-play"
          onClick={onPlayPause}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <IconPause /> : <IconPlay />}
        </button>
        <span className="sam-clock">
          {formatClock(currentTime, 1)} <small>/ {formatClock(duration, 1)}</small>
        </span>
        {isPlaying && playbackRate !== 1 && <span className="sam-clock">{playbackRate}×</span>}
        <ShapePicker aspectRatio={aspectRatio} onAspectRatioChange={onAspectRatioChange} />
        <button
          type="button"
          className="sam-button sam-comment-button"
          title="Say what should change at this moment (M). Shift-drag the bar to mark a stretch."
          aria-pressed={draft != null}
          onClick={() => (draft ? onCancelComment() : onComment())}
        >
          <IconComment />
          Comment
        </button>
      </div>
    </div>
  );
}

export function ShapePicker({ aspectRatio, onAspectRatioChange }: Pick<ReviewBarProps, 'aspectRatio' | 'onAspectRatioChange'>) {
  return (
    <div className="sam-shape" role="radiogroup" aria-label="Shape of the video">
      {(Object.keys(ASPECT_RATIO_PRESETS) as AspectRatioId[]).map((id) => (
        <button key={id} type="button" role="radio" aria-checked={id === aspectRatio} onClick={() => onAspectRatioChange(id)}>
          {id}
        </button>
      ))}
    </div>
  );
}
