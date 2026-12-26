import { describe, expect, it } from 'vitest';
import type { AudioClip, Clip, EditSpec, TextClip } from '../types';
import { getClipTimelineEndSec } from '../media-utils';
import { addTrack, getMainVideoTrack, getVideoTracks } from '../spec-utils';
import {
  applySilenceCuts,
  closeAllGaps,
  copyItems,
  deleteItems,
  duplicateItems,
  findFreeAudioTrack,
  findSnap,
  getEditPoints,
  getItemsToCut,
  getSnapTargets,
  getTimelineItems,
  moveItems,
  pasteItems,
  patchClip,
  placeClip,
  removeRange,
  reorderClip,
  rippleDelete,
  setClipSpeed,
  sliceSpec,
  splitItem,
  splitItemsAt,
  toggleLink,
  trimItemEdge,
  trimToTime,
} from '../timeline-ops';

const V = 'v1';
const V2 = 'v2';
const A = 'a1';
const T = 't1';

/** A video clip showing `len` seconds of source from `src`, plus its linked sound. */
function av(id: string, at: number, len: number, src = 10, extra: Partial<Clip> = {}): [Clip, AudioClip] {
  const speed = extra.speed ?? 1;
  return [
    { id, trackId: V, videoPath: `/${id}.mp4`, mediaType: 'video', start: src, end: src + len * speed, timelineStart: at, ...extra },
    {
      id: `${id}_a`, trackId: A, audioPath: `/${id}.mp4`, start: at, end: at + len,
      trimBefore: src, trimAfter: src + len * speed, linkedClipId: id, ...(extra.speed ? { speed } : {}),
    },
  ];
}

function text(id: string, start: number, end: number, words?: [string, number, number][]): TextClip {
  return {
    id, trackId: T, start, end, text: words ? words.map((w) => w[0]).join(' ') : id,
    mode: words ? 'word_timed' : 'block',
    ...(words ? { words: words.map(([t, s, e]) => ({ text: t, start: s, end: e })) } : {}),
  };
}

function make(pairs: [Clip, AudioClip][], textClips: TextClip[] = [], extraAudio: AudioClip[] = []): EditSpec {
  return {
    tracks: [
      { id: V2, type: 'video', order: 0 },
      { id: V, type: 'video', order: 1 },
      { id: A, type: 'audio', order: 2 },
      { id: T, type: 'text', order: 3 },
    ],
    clips: pairs.map((p) => p[0]),
    audioClips: [...pairs.map((p) => p[1]), ...extraAudio],
    textClips,
    captions: [],
    overlays: [],
  };
}

const clip = (s: EditSpec, id: string) => s.clips.find((c) => c.id === id)!;
const audio = (s: EditSpec, id: string) => (s.audioClips ?? []).find((a) => a.id === id)!;

/** Linked sound must cover the same timeline and source range as its picture. */
function expectInSync(s: EditSpec) {
  for (const a of s.audioClips ?? []) {
    if (!a.linkedClipId) continue;
    const c = clip(s, a.linkedClipId);
    expect(c).toBeDefined();
    expect(a.start).toBeCloseTo(c.timelineStart, 5);
    expect(a.end).toBeCloseTo(getClipTimelineEndSec(c), 5);
    expect(a.trimBefore).toBeCloseTo(c.start, 5);
    expect(a.trimAfter).toBeCloseTo(c.end, 5);
  }
}

function expectNoVideoOverlap(s: EditSpec) {
  const items = getTimelineItems(s).filter((i) => i.kind === 'video');
  for (const a of items) {
    for (const b of items) {
      if (a.id === b.id || a.trackId !== b.trackId) continue;
      expect(a.end <= b.start + 1e-4 || b.end <= a.start + 1e-4).toBe(true);
    }
  }
}

const music: AudioClip = { id: 'music', trackId: A, audioPath: '/m.mp3', start: 0, end: 30 };

describe('trimItemEdge', () => {
  it('moves the left edge and keeps the right edge where it is', () => {
    const s = trimItemEdge(make([av('a', 5, 10)]), 'a', 'left', 7);
    expect(clip(s, 'a')).toMatchObject({ timelineStart: 7, start: 12, end: 20 });
    expect(getClipTimelineEndSec(clip(s, 'a'))).toBeCloseTo(15);
    expectInSync(s);
  });

  it('stops at the start and the end of the media', () => {
    const base = make([av('a', 5, 10, 2)]);
    expect(clip(trimItemEdge(base, 'a', 'left', 0), 'a').start).toBeCloseTo(0);
    const s = trimItemEdge(base, 'a', 'right', 100, { sourceDurationOf: () => 14 });
    expect(clip(s, 'a').end).toBeCloseTo(14);
    expectInSync(s);
  });

  it('stops at the neighbouring clip', () => {
    const s = trimItemEdge(make([av('a', 0, 5), av('b', 8, 5)]), 'a', 'right', 12);
    expect(getClipTimelineEndSec(clip(s, 'a'))).toBeCloseTo(8);
  });

  it('counts source time at the clip speed', () => {
    const s = trimItemEdge(make([av('a', 0, 10, 0, { speed: 2 })]), 'a', 'left', 3);
    expect(clip(s, 'a')).toMatchObject({ timelineStart: 3, start: 6, end: 20 });
    expectInSync(s);
  });

  it('ripples what follows from either edge', () => {
    const base = make([av('a', 0, 5), av('b', 5, 5)], [text('x', 6, 7)]);
    const right = trimItemEdge(base, 'a', 'right', 3, { ripple: true });
    expect(clip(right, 'b').timelineStart).toBeCloseTo(3);
    expect(right.textClips![0].start).toBeCloseTo(4);
    const left = trimItemEdge(base, 'a', 'left', 2, { ripple: true });
    expect(clip(left, 'a')).toMatchObject({ timelineStart: 0, start: 12 });
    expect(clip(left, 'b').timelineStart).toBeCloseTo(3);
    expectInSync(left);
    expectInSync(right);
  });

  it('can trim sound alone for a J or L cut', () => {
    const s = trimItemEdge(make([av('a', 0, 5)]), 'a_a', 'right', 3, { linked: false });
    expect(audio(s, 'a_a').end).toBe(3);
    expect(getClipTimelineEndSec(clip(s, 'a'))).toBe(5);
  });

  it('refuses locked tracks', () => {
    const base = make([av('a', 0, 5)]);
    base.tracks = base.tracks.map((t) => (t.id === A ? { ...t, locked: true } : t));
    expect(trimItemEdge(base, 'a', 'left', 2)).toBe(base);
  });
});

describe('split', () => {
  it('splits picture and sound together and links each half', () => {
    const r = splitItem(make([av('a', 5, 10)]), 'a', 8)!;
    expect(r.spec.clips).toHaveLength(2);
    expect(r.spec.audioClips).toHaveLength(2);
    expect(clip(r.spec, r.rightId)).toMatchObject({ timelineStart: 8, start: 13, end: 20 });
    expectInSync(r.spec);
  });

  it('gives the same result when the sound is the one selected', () => {
    const r = splitItem(make([av('a', 5, 10)]), 'a_a', 8)!;
    expect(r.spec.clips).toHaveLength(2);
    expect(audio(r.spec, r.rightId).start).toBe(8);
    expectInSync(r.spec);
  });

  it('respects speed', () => {
    const r = splitItem(make([av('a', 0, 10, 0, { speed: 2 })]), 'a', 4)!;
    expect(clip(r.spec, 'a').end).toBeCloseTo(8);
    expectInSync(r.spec);
  });

  it('divides caption words and splits everything at once', () => {
    const base = make([av('a', 0, 10)], [text('x', 0, 4, [['one', 0, 1], ['two', 1, 2], ['three', 2, 3], ['four', 3, 4]])]);
    const { spec } = splitItemsAt(base, null, 2);
    expect(spec.clips).toHaveLength(2);
    expect(spec.textClips!.map((t) => t.text)).toEqual(['one two', 'three four']);
  });
});

describe('ripple delete', () => {
  it('closes the space on every track and leaves long music alone', () => {
    const base = make([av('a', 0, 5), av('b', 5, 5), av('c', 10, 5)], [text('x', 6, 7), text('y', 11, 12)], [music]);
    const s = rippleDelete(base, ['b']);
    expect(clip(s, 'c').timelineStart).toBeCloseTo(5);
    expect(s.textClips!.map((t) => [t.id, t.start])).toEqual([['y', 6]]);
    expect(audio(s, 'music')).toMatchObject({ start: 0, end: 30 });
    expectInSync(s);
  });

  it('only closes its own track when another layer covers the time', () => {
    const base = make([av('a', 0, 5), av('b', 5, 5)]);
    base.clips.push({ ...clip(base, 'a'), id: 'top', trackId: V2, timelineStart: 2, start: 0, end: 2 });
    base.clips.push({ ...clip(base, 'a'), id: 'top2', trackId: V2, timelineStart: 4, start: 0, end: 2 });
    const s = rippleDelete(base, ['top']);
    expect(clip(s, 'top2').timelineStart).toBeCloseTo(2);
    expect(clip(s, 'b').timelineStart).toBe(5);
  });

  it('cuts a caption that runs across the removed clip', () => {
    const base = make([av('a', 0, 2), av('b', 2, 2), av('c', 4, 2)], [
      text('x', 1, 5, [['keep', 1, 2], ['gone', 2, 4], ['stay', 4, 5]]),
    ]);
    const s = rippleDelete(base, ['b']);
    expect(s.textClips![0]).toMatchObject({ start: 1, end: 3, text: 'keep stay' });
    expect(s.textClips![0].words![1]).toMatchObject({ start: 2, end: 3 });
  });

  it('plain delete removes linked sound and leaves the gap', () => {
    const s = deleteItems(make([av('a', 0, 5), av('b', 5, 5)]), ['a']);
    expect(s.audioClips!.map((a) => a.id)).toEqual(['b_a']);
    expect(clip(s, 'b').timelineStart).toBe(5);
    expect(clip(closeAllGaps(s, V), 'b').timelineStart).toBe(0);
  });
});

describe('moving', () => {
  it('overwrites what it lands on, sound included', () => {
    const s = moveItems(make([av('a', 0, 4), av('b', 4, 6)]), ['a'], 5);
    expect(s.clips).toHaveLength(3);
    expectNoVideoOverlap(s);
    expectInSync(s);
  });

  it('keeps linked sound on its own row when the picture changes row', () => {
    const s = moveItems(make([av('a', 0, 4)]), ['a'], 1, { trackDelta: -1, trackKind: 'video' });
    expect(clip(s, 'a')).toMatchObject({ trackId: V2, timelineStart: 1 });
    expect(audio(s, 'a_a')).toMatchObject({ trackId: A, start: 1 });
  });

  it('moves a mixed group together, caption words included, and stops at zero', () => {
    const base = make([av('a', 3, 4)], [text('x', 2, 3, [['hi', 2, 3]])]);
    const s = moveItems(base, ['a', 'x'], -10);
    expect(clip(s, 'a').timelineStart).toBe(1);
    expect(s.textClips![0]).toMatchObject({ start: 0, end: 1 });
    expect(s.textClips![0].words![0]).toMatchObject({ start: 0, end: 1 });
  });

  it('reorders clips with their captions', () => {
    const base = make([av('a', 0, 2), av('b', 2, 3), av('c', 5, 4)], [text('x', 0.5, 1.5)]);
    const { spec: s } = reorderClip(base, 'a', 9);
    expect(['b', 'c', 'a'].map((i) => clip(s, i).timelineStart)).toEqual([0, 3, 7]);
    expect(s.textClips![0].start).toBeCloseTo(7.5);
    const back = reorderClip(s, 'a', 0).spec;
    expect(['a', 'b', 'c'].map((i) => clip(back, i).timelineStart)).toEqual([0, 2, 5]);
    expectInSync(s);
    expectInSync(back);
  });
});

describe('ranges', () => {
  it('trims to the playhead and keeps the clip id', () => {
    const base = make([av('a', 0, 6), av('b', 6, 4)]);
    const head = trimToTime(base, ['a'], 2, 'left');
    expect(clip(head, 'a')).toMatchObject({ timelineStart: 0, start: 12 });
    expect(clip(head, 'b').timelineStart).toBeCloseTo(4);
    const tail = trimToTime(base, ['a'], 2, 'right');
    expect(getClipTimelineEndSec(clip(tail, 'a'))).toBeCloseTo(2);
    expect(clip(tail, 'b').timelineStart).toBeCloseTo(2);
    expectInSync(head);
    expectInSync(tail);
  });

  it('cuts a range out of every track', () => {
    const s = removeRange(make([av('a', 0, 10)], [], [music]), 2, 5);
    expect(s.clips.map((c) => [c.timelineStart, c.start, c.end])).toEqual([[0, 10, 12], [2, 15, 20]]);
    expect(Math.max(...getTimelineItems(s).map((i) => i.end))).toBeCloseTo(27);
    expectInSync(s);
  });

  it('slices a range to start at zero, even on locked tracks', () => {
    const base = make([av('a', 0, 10)], [], [music]);
    base.tracks = base.tracks.map((t) => ({ ...t, locked: true }));
    const s = sliceSpec(base, 2, 5);
    expect(clip(s, s.clips[0].id)).toMatchObject({ timelineStart: 0, start: 12, end: 15 });
    expect(Math.max(...getTimelineItems(s).map((i) => i.end))).toBeCloseTo(3);
    expect(s.tracks.every((t) => t.locked)).toBe(true);
    expectInSync(s);
  });

  it('removes silence, keeps every piece linked, and moves captions', () => {
    const base = make([av('a', 0, 10, 0), av('b', 10, 2)], [text('x', 8, 9)]);
    const s = applySilenceCuts(base, clip(base, 'a'), [{ start: 2, end: 4, duration: 2 }, { start: 5, end: 7, duration: 2 }], 0);
    expect(s.clips).toHaveLength(4);
    expect(s.audioClips!.every((a) => a.linkedClipId)).toBe(true);
    expect(clip(s, 'b').timelineStart).toBeCloseTo(6);
    expect(s.textClips![0].start).toBeCloseTo(4);
    expectInSync(s);
  });
});

describe('placing, copying and speed', () => {
  it('inserts by splitting and pushing, or overwrites', () => {
    const base = make([av('a', 0, 6)]);
    const [c, sound] = av('n', 2, 3, 0);
    const ins = placeClip(base, c, sound, 'insert');
    expect(ins.clips.map((x) => x.timelineStart).sort()).toEqual([0, 2, 5]);
    expectInSync(ins);
    const over = placeClip(base, c, sound, 'overwrite');
    expect(Math.max(...over.clips.map(getClipTimelineEndSec))).toBe(6);
    expectNoVideoOverlap(over);
    expectInSync(over);
  });

  it('puts new sound on a free row instead of on top of other sound', () => {
    const base = make([av('a', 0, 6)]);
    const busy = findFreeAudioTrack(base, 1, 3);
    expect(busy.trackId).not.toBe(A);
    expect(busy.tracks).toHaveLength(base.tracks.length + 1);
    expect(findFreeAudioTrack(base, 6, 9).trackId).toBe(A);
  });

  it('copies linked groups and relinks the paste', () => {
    const base = make([av('a', 2, 4)], [text('x', 3, 4)]);
    const { spec: s, ids } = pasteItems(base, copyItems(base, ['a', 'x'])!, 10);
    expect(ids).toHaveLength(3);
    expect(s.clips[1].timelineStart).toBe(10);
    expect(s.textClips![1].start).toBe(11);
    expectInSync(s);
  });

  it('duplicates after the original and pushes the rest', () => {
    const { spec: s } = duplicateItems(make([av('a', 0, 4), av('b', 4, 2)]), ['a']);
    expect(clip(s, 'b').timelineStart).toBe(8);
    expectNoVideoOverlap(s);
    expectInSync(s);
  });

  it('speed changes length, sound, captions and what follows', () => {
    const base = make([av('a', 0, 8), av('b', 8, 2)], [text('x', 4, 6)]);
    const s = setClipSpeed(base, 'a', 2);
    expect(getClipTimelineEndSec(clip(s, 'a'))).toBeCloseTo(4);
    expect(clip(s, 'b').timelineStart).toBeCloseTo(4);
    expect(s.textClips![0]).toMatchObject({ start: 2, end: 3 });
    expect(audio(s, 'a_a').speed).toBe(2);
    expectInSync(s);
    expectInSync(setClipSpeed(s, 'a', 1));
    expect(clip(setClipSpeed(s, 'a', 1), 'b').timelineStart).toBeCloseTo(8);
  });

  it('patches timing with the linked sound', () => {
    const s = patchClip(make([av('a', 0, 8)]), 'a', { start: 11, end: 14, timelineStart: 3 });
    expectInSync(s);
  });
});

describe('snapping', () => {
  it('picks the nearest edge across tracks', () => {
    const base = make([av('a', 0, 5)], [text('x', 5.2, 6)]);
    const targets = getSnapTargets(base, new Set(), [9]);
    expect(findSnap([5.15, 7], targets, 0.3)!.at).toBe(5.2);
    expect(findSnap([8.9], targets, 0.3)!.at).toBe(9);
    expect(findSnap([7.5], targets, 0.3)).toBeNull();
    expect(getEditPoints(base)).toEqual([0, 5, 5.2, 6]);
  });
});

describe('choosing what to cut', () => {
  const base = make([av('a', 0, 4), av('b', 4, 4)], [text('t', 1, 6)], [
    { id: 'm', trackId: 'a2', audioPath: '/m.wav', start: 0, end: 20 },
  ]);
  it('prefers the selection, then the chosen track, then the top clip', () => {
    expect(getItemsToCut(base, 2, ['t'], V)).toEqual(['t']);
    expect(getItemsToCut(base, 2, ['b'], 'a2')).toEqual(['m']);
    expect(getItemsToCut(base, 2, [], null)).toEqual(['a']);
  });
  it('does not fall through to the music when the playhead sits on a cut', () => {
    expect(getItemsToCut(base, 4, [], V)).toEqual([]);
    expect(getItemsToCut(base, 12, [], null)).toEqual(['m']);
  });
});

describe('tracks and links', () => {
  it('puts a new video track in front, but keeps adding clips to the main one', () => {
    const { spec, trackId } = addTrack(make([av('a', 0, 4)]), 'video');
    expect(getVideoTracks(spec)[0]!.id).toBe(trackId);
    expect(getMainVideoTrack(spec)!.id).toBe(V);
  });
  it('gives sound a free row when its picture moves over other sound', () => {
    const s = moveItems(make([av('a', 0, 4), av('b', 4, 4)]), ['b'], -3, { trackDelta: -1, trackKind: 'video' });
    const sound = s.audioClips!.find((x) => x.linkedClipId === 'b')!;
    expect(sound.start).toBeCloseTo(1);
    expect(sound.trackId).not.toBe(A);
    expect(s.tracks.some((t) => t.id === sound.trackId)).toBe(true);
  });
  it('unlinks and links again', () => {
    const off = toggleLink(make([av('a', 0, 4)]), ['a']);
    expect(off.audioClips![0]!.linkedClipId).toBeUndefined();
    expect(toggleLink(off, ['a', 'a_a']).audioClips![0]!.linkedClipId).toBe('a');
  });
});
