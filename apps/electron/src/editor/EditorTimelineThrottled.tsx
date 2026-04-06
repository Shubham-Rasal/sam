import React from 'react';
import { Timeline, type TimelineProps } from './Timeline';
import { useThrottledValue } from './useThrottledValue';

type Props = Omit<TimelineProps, 'currentTime'> & {
  /** Live playback time from Remotion (updates every frame while playing). */
  playbackTime: number;
};

/**
 * Throttles timeline prop updates so clip rows do not reconcile every frame during playback.
 * Playhead position is updated separately via {@link playheadState} + a direct RAF DOM loop
 * in Timeline — no React re-render needed for the needle.
 */
export const EditorTimelineThrottled = React.memo(function EditorTimelineThrottled({
  playbackTime,
  ...rest
}: Props) {
  const throttled = useThrottledValue(playbackTime, 50);
  return <Timeline {...rest} currentTime={throttled} />;
});
