import React, { useEffect, useRef, useState } from 'react';
import type { PlayerRef } from '@remotion/player';
import { playheadState } from './playheadState';

const FPS = 30;

/**
 * How often to trigger a React re-render downstream. The playhead needle itself
 * reads `playheadState.position` directly at 60fps via its own RAF loop — no
 * React state involved. Everything else (PlayerPanel, overlays, TransportBar)
 * only needs ~10fps updates since they respond to clip-boundary changes, not
 * per-frame motion.
 */
const REACT_UPDATE_INTERVAL_MS = 100;

export interface PlaybackSyncProps {
  playerRef: React.RefObject<PlayerRef | null>;
  hasPlayer: boolean;
  isPlaying: boolean;
  /** Timeline / seek position when not playing (or when there is no player). */
  scrubTime: number;
  /** Called every animation frame while playing so parents can update refs without re-rendering. */
  onPlaybackTime: (t: number) => void;
  children: (playbackTime: number) => React.ReactNode;
}

/**
 * Keeps playback UI time in sync with the Remotion {@link Player} while playing.
 *
 * - Writes `playheadState.position` on every RAF frame (60fps) so the Timeline
 *   needle can update via direct DOM manipulation without triggering React.
 * - Calls `onPlaybackTime` every frame so VideoEditor can track the ref for
 *   in/out-point enforcement — also without a re-render.
 * - Calls `setPlaybackTime` (React state) at most every 100ms so downstream
 *   memo'd components (PlayerPanel, overlays, TransportBar) reconcile at ~10fps
 *   instead of 60fps during playback.
 */
export const PlaybackSync: React.FC<PlaybackSyncProps> = ({
  playerRef,
  hasPlayer,
  isPlaying,
  scrubTime,
  onPlaybackTime,
  children,
}) => {
  const [playbackTime, setPlaybackTime] = useState(scrubTime);
  const lastReactUpdateRef = useRef(0);

  // When not playing, stay in sync with scrubTime
  useEffect(() => {
    if (isPlaying && hasPlayer) return;
    playheadState.position = scrubTime;
    playheadState.isPlaying = false;
    setPlaybackTime(scrubTime);
  }, [isPlaying, hasPlayer, scrubTime]);

  // RAF loop while playing
  useEffect(() => {
    if (!isPlaying || !hasPlayer) return;
    playheadState.isPlaying = true;
    let raf = 0;
    const tick = () => {
      const fr = playerRef.current?.getCurrentFrame() ?? 0;
      const t = fr / FPS;

      // Write to module-level state every frame — NO React re-render
      playheadState.position = t;

      // Also call the parent's ref-update callback every frame
      onPlaybackTime(t);

      // Only trigger React tree re-render at REACT_UPDATE_INTERVAL_MS
      const now = performance.now();
      if (now - lastReactUpdateRef.current >= REACT_UPDATE_INTERVAL_MS) {
        lastReactUpdateRef.current = now;
        setPlaybackTime(t);
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      playheadState.isPlaying = false;
      cancelAnimationFrame(raf);
    };
  }, [isPlaying, hasPlayer, playerRef, onPlaybackTime]);

  return <>{children(playbackTime)}</>;
};
