/**
 * The parts of an export only a browser can draw (text, and pictures with everything done to them), and when they
 * change. A caption changes a few times a second, so the export draws each look once instead of drawing every frame.
 */
import type { EditSpec, TextClip } from './types';
import { TIMELINE_FPS } from './media-utils';
import { getTextClipsForTrack, getTextTracks, toFrameRange } from './spec-utils';

/** One page of the `stills` composition. */
export type Still = { kind: 'text'; frame: number } | { kind: 'image'; clipId: string } | { kind: 'blank' };

/**
 * Names what a text clip looks like `local` frames after it starts. Two frames with the same name must look the same;
 * this follows TextClipLayer in MainComposition.
 */
export function textLook(tc: TextClip, local: number, duration: number): string {
  const anim = tc.animation;
  if (anim && anim.durationFrames > 0) {
    const enter = Math.min(anim.durationFrames, duration);
    const exit = Math.min(anim.exitDurationFrames ?? 0, Math.max(0, duration - enter));
    if (local < enter || (exit > 0 && local >= duration - exit)) return `${tc.id}@${local}`;
  }
  if (tc.mode !== 'word_timed' || !tc.words?.length) return tc.id;
  const now = tc.start + local / TIMELINE_FPS;
  return `${tc.id}#${tc.words.findIndex((w) => now >= w.start && now < w.end)}`;
}

export interface TextState {
  /** First frame of the timeline with this look. It lasts until the next state. */
  from: number;
  /** '' when no text is on screen. */
  look: string;
}

/** Every change of the text on screen, in order, starting at frame 0. */
export function textStates(spec: EditSpec, totalFrames: number): TextState[] {
  const clips = getTextTracks(spec)
    .filter((t) => !t.hidden)
    .flatMap((t) => getTextClipsForTrack(spec, t.id))
    .map((tc, order) => ({ tc, order, ...toFrameRange(tc.start, tc.end) }));
  const waiting = [...clips].sort((a, b) => a.from - b.from);
  let active: typeof clips = [];
  const states: TextState[] = [];
  let next = 0;
  for (let f = 0; f < totalFrames; f++) {
    active = active.filter((c) => f < c.from + c.duration);
    for (; next < waiting.length && waiting[next]!.from <= f; next++) active.push(waiting[next]!);
    const look = active
      .sort((a, b) => a.order - b.order)
      .map((c) => textLook(c.tc, f - c.from, c.duration))
      .join('|');
    if (states.length === 0 || states[states.length - 1]!.look !== look) states.push({ from: f, look });
  }
  return states;
}
