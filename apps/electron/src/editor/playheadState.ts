/**
 * Module-level playhead position — updated every RAF frame by PlaybackSync.
 * Read directly by Timeline's needle RAF loop to avoid triggering React re-renders
 * at 60fps. React state is only updated at ~100ms (10fps) for UI components.
 */
export const playheadState: {
  position: number;
  isPlaying: boolean;
} = {
  position: 0,
  isPlaying: false,
};
