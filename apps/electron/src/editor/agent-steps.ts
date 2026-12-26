/** Plain words for what an agent is doing. */
type Input = Record<string, unknown>;

const at = (value: unknown) => {
  const n = Number(value);
  if (value === undefined || value === null || !Number.isFinite(n)) return '';
  const s = Math.round((n % 60) * 10) / 10;
  return `${Math.floor(n / 60)}:${s < 10 ? '0' : ''}${s}`;
};
const file = (value: unknown) => (typeof value === 'string' ? (value.split(/[/\\]/).pop() ?? '') : '');
const quote = (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? `“${text.slice(0, 48)}${text.length > 48 ? '…' : ''}”` : '';
};
/** Adds the detail only when there is one: "Split at 0:03", or just "Split". */
const add = (words: string, link: string, detail: string) => (detail ? [words, link, detail].filter(Boolean).join(' ') : words);

type Label = [running: string, done: string];

const LABELS: Record<string, Label | ((i: Input) => Label)> = {
  get_timeline: ['Looking at the timeline', 'Looked at the timeline'],
  get_editor_context: ['Checking what is selected', 'Checked what is selected'],
  get_clip_details: ['Looking at a clip', 'Looked at a clip'],
  get_clips_in_range: ['Looking at the timeline', 'Looked at the timeline'],
  get_audio_clips: ['Looking at the sound', 'Looked at the sound'],
  search_local_assets: (i) => [add('Searching your media', 'for', quote(i.query)), add('Searched your media', 'for', quote(i.query))],
  get_transcript: ['Reading the transcript', 'Read the transcript'],
  get_clip_transcript: ['Reading the transcript', 'Read the transcript'],
  search_transcript: (i) => [add('Searching speech', 'for', quote(i.query)), add('Searched speech', 'for', quote(i.query))],
  get_media_info: (i) => [`Checking ${file(i.path) || 'a file'}`, `Checked ${file(i.path) || 'a file'}`],
  find_silent_sections: ['Listening for silence', 'Listened for silence'],
  fetch_url: ['Downloading a file', 'Downloaded a file'],
  search_web: (i) => [add('Searching the web', 'for', quote(i.query)), add('Searched the web', 'for', quote(i.query))],
  add_clip: (i) => [`Adding ${file(i.path ?? i.videoPath) || 'a clip'}`, `Added ${file(i.path ?? i.videoPath) || 'a clip'}`],
  add_audio_clip: (i) => [`Adding ${file(i.path ?? i.audioPath) || 'sound'}`, `Added ${file(i.path ?? i.audioPath) || 'sound'}`],
  delete_clip: ['Deleting a clip', 'Deleted a clip'],
  remove_range: ['Cutting a stretch', 'Cut a stretch'],
  trim_clip: ['Trimming a clip', 'Trimmed a clip'],
  move_clip: (i) => [add('Moving a clip', 'to', at(i.timelineStart)), add('Moved a clip', 'to', at(i.timelineStart))],
  split_at_time: (i) => [add('Splitting', 'at', at(i.time)), add('Split', 'at', at(i.time))],
  replace_clip: ['Replacing a clip', 'Replaced a clip'],
  update_clip: ['Changing a clip', 'Changed a clip'],
  update_audio_clip: ['Changing the sound', 'Changed the sound'],
  add_text_clip: (i) => [add('Adding text', '', quote(i.text)), add('Added text', '', quote(i.text))],
  update_text_clip: ['Changing the text', 'Changed the text'],
  delete_text_clip: ['Deleting text', 'Deleted text'],
  add_caption: (i) => [add('Adding a caption', '', quote(i.text)), add('Added a caption', '', quote(i.text))],
  add_overlay: ['Adding an overlay', 'Added an overlay'],
  set_volume: ['Setting the volume', 'Set the volume'],
  set_track_muted: (i) => (i.muted === false ? ['Unmuting a track', 'Unmuted a track'] : ['Muting a track', 'Muted a track']),
  set_clip_speed: (i) => [
    add('Changing the speed', 'to', i.speed ? `${i.speed}×` : ''),
    add('Changed the speed', 'to', i.speed ? `${i.speed}×` : ''),
  ],
  set_audio_fade: ['Fading the sound', 'Faded the sound'],
  trim_audio_clip: ['Trimming the sound', 'Trimmed the sound'],
  remove_silence: ['Removing silences', 'Removed silences'],
  transcribe_clip: ['Transcribing speech', 'Transcribed speech'],
  extract_frame: (i) => [add('Looking at the picture', 'at', at(i.time)), add('Looked at the picture', 'at', at(i.time))],
  extract_video_clip: ['Cutting out a piece of video', 'Cut out a piece of video'],
  apply_color_grade: ['Adjusting the color', 'Adjusted the color'],
  set_transition: ['Setting a transition', 'Set a transition'],
  add_track: ['Adding a track', 'Added a track'],
  delete_track: ['Deleting a track', 'Deleted a track'],
  update_track: ['Changing a track', 'Changed a track'],
  reorder_track: ['Reordering tracks', 'Reordered tracks'],
  seek_to: (i) => [add('Moving the playhead', 'to', at(i.time)), add('Moved the playhead', 'to', at(i.time))],
  set_in_point: (i) => [add('Setting the in point', 'at', at(i.time)), add('Set the in point', 'at', at(i.time))],
  set_out_point: (i) => [add('Setting the out point', 'at', at(i.time)), add('Set the out point', 'at', at(i.time))],
  set_aspect_ratio: (i) => [add('Changing the shape', 'to', String(i.aspectRatio ?? '')), add('Changed the shape', 'to', String(i.aspectRatio ?? ''))],
  undo: ['Undoing a change', 'Undid a change'],
  batch_edit: (i) => {
    const n = Array.isArray(i.operations) ? i.operations.length : 0;
    const what = n === 1 ? '1 change' : n ? `${n} changes` : 'changes';
    return [`Making ${what}`, `Made ${what}`];
  },
  // The agents' own tools, in lower case
  shell: ['Running a command', 'Ran a command'],
  bash: ['Running a command', 'Ran a command'],
  read: (i) => [`Reading ${file(i.file_path ?? i.filePath) || 'a file'}`, `Read ${file(i.file_path ?? i.filePath) || 'a file'}`],
  edit: ['Editing a file', 'Edited a file'],
  write: ['Writing a file', 'Wrote a file'],
  edit_files: ['Editing files', 'Edited files'],
  glob: ['Looking for files', 'Looked for files'],
  grep: ['Searching files', 'Searched files'],
  websearch: (i) => [add('Searching the web', 'for', quote(i.query)), add('Searched the web', 'for', quote(i.query))],
  web_search: (i) => [add('Searching the web', 'for', quote(i.query)), add('Searched the web', 'for', quote(i.query))],
  webfetch: ['Reading a web page', 'Read a web page'],
  task: ['Working with a helper', 'Worked with a helper'],
  agent: ['Working with a helper', 'Worked with a helper'],
};

export function describeStep(name: string, input: Input | undefined, done: boolean): string {
  const label = LABELS[name.toLowerCase()];
  if (label) return (typeof label === 'function' ? label(input ?? {}) : label)[done ? 1 : 0];
  const words = name.replace(/^mcp__/, '').replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
