import type { Clip, EditSpec } from '../editor/types';

export type SpecMetrics = {
  clipCount: number;
  approxDurationSec: number;
  specHash: string;
};

/** Deterministic short hash for agent verification (renderer + tests). */
export function computeSpecHash(spec: EditSpec): string {
  const payload = JSON.stringify({
    clips: spec.clips.map((c) => ({
      id: c.id,
      trackId: c.trackId,
      timelineStart: c.timelineStart,
      start: c.start,
      end: c.end,
      videoPath: c.videoPath,
      outTransition: c.outTransition,
      speed: c.speed,
      colorGrade: c.colorGrade,
    })),
    audioClips: spec.audioClips ?? [],
    textClips: spec.textClips ?? [],
    defaultTransition: spec.defaultTransition,
  });
  let h = 5381;
  for (let i = 0; i < payload.length; i++) {
    h = (h * 33) ^ payload.charCodeAt(i);
  }
  return (h >>> 0).toString(16);
}

function clipTimelineDurationSec(c: Clip): number {
  const src = Math.max(0, c.end - c.start);
  const speed = c.speed != null && c.speed > 0 ? c.speed : 1;
  return src / speed;
}

export function computeSpecMetrics(spec: EditSpec): SpecMetrics {
  let approxDurationSec = 0;
  for (const c of spec.clips) {
    const len = clipTimelineDurationSec(c);
    approxDurationSec = Math.max(approxDurationSec, c.timelineStart + len);
  }
  for (const a of spec.audioClips ?? []) {
    approxDurationSec = Math.max(approxDurationSec, a.end);
  }
  for (const cap of spec.captions) {
    approxDurationSec = Math.max(approxDurationSec, cap.end);
  }
  for (const o of spec.overlays) {
    approxDurationSec = Math.max(approxDurationSec, o.end);
  }
  for (const tc of spec.textClips ?? []) {
    approxDurationSec = Math.max(approxDurationSec, tc.end);
  }
  return {
    clipCount: spec.clips.length,
    approxDurationSec,
    specHash: computeSpecHash(spec),
  };
}
