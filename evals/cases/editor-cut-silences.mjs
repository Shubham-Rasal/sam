import { check, readFileSync, writeFileSync } from '../lib.mjs';
import { noisyPauses } from '../fixtures.mjs';

const clip = (id, videoPath, start, end, at) => ({ id, trackId: 'track-video-1', videoPath, start, end, timelineStart: at });
export const read = (dir) => JSON.parse(readFileSync(`${dir}/spec.json`, 'utf8'));
export const edits = (t) => t.calls.filter((c) => /mcp__sam_editor__/.test(c.name) && !/get_|find_|search_|seek|extract_frame|transcribe/.test(c.name));
export const spanOf = (s) => Math.max(...s.clips.map((c) => c.timelineStart + (c.end - c.start) / (c.speed ?? 1)));
export const holes = (s) => {
  const cs = [...s.clips].sort((a, b) => a.timelineStart - b.timelineStart);
  return cs.slice(1).map((c, i) => +(c.timelineStart - (cs[i].timelineStart + (cs[i].end - cs[i].start) / (cs[i].speed ?? 1))).toFixed(3)).filter((g) => Math.abs(g) > 0.05);
};
export const spec = (dir, clips) => writeFileSync(`${dir}/spec.json`, JSON.stringify({ clips, captions: [], overlays: [], textClips: [], audioClips: [],
  tracks: [{ id: 'track-video-1', type: 'video', name: 'Video 1', order: 0 }, { id: 'track-audio-1', type: 'audio', name: 'Audio 1', order: 0 }, { id: 'track-text-1', type: 'text', name: 'Text 1', order: 0 }] }));
export { clip };

export default {
  title: 'the editor agent cuts the silences out, in a few steps',
  surface: 'editor',
  history: 'remove_silence said there was no silence, then about 40 hand edits followed',
  prompt: 'Cut out the silences.',
  timeoutS: 600,
  setup: ({ dir }) => spec(dir, [clip('c1', noisyPauses(), 0, 9, 0)]),
  check({ dir, t }) {
    const s = read(dir), len = spanOf(s);
    return [
      check('the two pauses are gone', len > 5.2 && len < 6.6, `${len.toFixed(2)} s left of 9; 5.5-6.3 expected`),
      check('no holes left behind', holes(s).length === 0, `holes: ${holes(s).join(', ')}`),
      check('takes at most 3 edits', edits(t).length > 0 && edits(t).length <= 3, `${edits(t).length} edits: ${edits(t).map((c) => c.name.slice(17)).join(', ')}`),
      check('no tool claims there is no silence', !t.calls.some((c) => /No silence detected/.test(c.result)), 'remove_silence answered "No silence detected"'),
    ];
  },
};
