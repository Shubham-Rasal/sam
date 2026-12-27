/** Loudness samples stored per second of audio. */
export const PEAKS_PER_SECOND = 100;
/** Audio is read in parts of this length, so the start of a very long file does not wait for its end. */
export const WAVEFORM_CHUNK_SECONDS = 120;
export const PEAKS_PER_CHUNK = PEAKS_PER_SECOND * WAVEFORM_CHUNK_SECONDS;
