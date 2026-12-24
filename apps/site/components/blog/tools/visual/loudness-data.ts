/** Loudness targets in LUFS integrated. Checked December 2026. */
export type LoudnessTarget = "youtube" | "spotify" | "apple" | "ebu";

export const LOUDNESS: Record<LoudnessTarget, {
  name: string;
  lufs: number;
  /** Whether playback also raises quiet uploads. */
  raises: boolean;
  basis: string;
  source: { label: string; url: string };
}> = {
  youtube: {
    name: "YouTube",
    lufs: -14,
    raises: false,
    basis: "Commonly measured, not published by YouTube. Loud uploads are turned down. Quiet ones are left alone.",
    source: { label: "Production Advice on YouTube normalisation", url: "https://productionadvice.co.uk/stats-for-nerds/" },
  },
  spotify: {
    name: "Spotify",
    lufs: -14,
    raises: true,
    basis: "Published by Spotify. Quiet masters are turned up as far as their peaks allow, leaving 1 dB spare.",
    source: { label: "Spotify loudness normalisation", url: "https://support.spotify.com/us/artists/article/loudness-normalization/" },
  },
  apple: {
    name: "Apple Podcasts",
    lufs: -16,
    raises: true,
    basis: "Published by Apple as the level to deliver, within 1 dB, with true peak at or below -1 dB.",
    source: { label: "Apple Podcasts audio requirements", url: "https://podcasters.apple.com/support/893-audio-requirements" },
  },
  ebu: {
    name: "EU broadcast",
    lufs: -23,
    raises: true,
    basis: "EBU R 128, the European broadcast recommendation. You deliver at this level.",
    source: { label: "EBU R 128", url: "https://tech.ebu.ch/publications/r128" },
  },
};
