import React, { useEffect, useState } from 'react';
import type { PlayerRef } from '@remotion/player';

const FPS = 30;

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
 * Keeps playback UI time in sync with the Remotion {@link Player} while playing, without
 * lifting high-frequency updates into {@link VideoEditor} state.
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

  useEffect(() => {
    if (isPlaying && hasPlayer) return;
    setPlaybackTime(scrubTime);
  }, [isPlaying, hasPlayer, scrubTime]);

  useEffect(() => {
    if (!isPlaying || !hasPlayer) return;
    let raf = 0;
    const tick = () => {
      const fr = playerRef.current?.getCurrentFrame() ?? 0;
      const t = fr / FPS;
      setPlaybackTime(t);
      onPlaybackTime(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, hasPlayer, playerRef, onPlaybackTime]);

  return <>{children(playbackTime)}</>;
};
