/** Plain words for what an agent is doing, and what there is to show for it. */
import { isPicture, type ChatItem } from '../shared/agent-chat';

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
  propose_plan: ['Writing a plan', 'Wrote a plan'],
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
  preview_frame: (i) => {
    const times = Array.isArray(i.times) ? i.times : [];
    const when = times.length > 1 ? `${times.length} moments` : at(times[0]);
    return [add('Checking the video', 'at', when), add('Checked the video', 'at', when)];
  },
  list_fonts: ['Looking at the fonts', 'Looked at the fonts'],
  add_font: (i) => [`Adding the font ${file(i.path)}`.trim(), `Added the font ${file(i.path)}`.trim()],
  extract_frame: (i) => {
    const what = [at(i.timeSeconds), file(i.path)].filter(Boolean).join(' of ') || 'a picture';
    return [`Looking at ${what}`, `Looked at ${what}`];
  },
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
  read: (i) => {
    const name = file(i.file_path ?? i.filePath);
    return isPicture(name) ? [`Looking at ${name}`, `Looked at ${name}`] : [`Reading ${name || 'a file'}`, `Read ${name || 'a file'}`];
  },
  view_image: (i) => [`Looking at ${file(i.path) || 'a picture'}`, `Looked at ${file(i.path) || 'a picture'}`],
  generate_image: ['Making a picture', 'Made a picture'],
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

export type StepItem = Extract<ChatItem, { kind: 'tool' }>;

/** For several steps of one sort. Tools with the same words are counted together. */
const MANY: Record<string, string> = {
  get_clip_details: 'Looked at # clips',
  get_media_info: 'Checked # files',
  add_clip: 'Added # clips',
  add_audio_clip: 'Added # sounds',
  delete_clip: 'Deleted # clips',
  trim_clip: 'Trimmed # clips',
  move_clip: 'Moved # clips',
  split_at_time: 'Split # times',
  replace_clip: 'Replaced # clips',
  update_clip: 'Changed # clips',
  update_audio_clip: 'Changed # sounds',
  add_text_clip: 'Added # texts',
  update_text_clip: 'Changed # texts',
  delete_text_clip: 'Deleted # texts',
  add_font: 'Added # fonts',
  add_caption: 'Added # captions',
  add_overlay: 'Added # overlays',
  set_clip_speed: 'Changed # speeds',
  set_audio_fade: 'Faded # sounds',
  trim_audio_clip: 'Trimmed # sounds',
  extract_frame: 'Looked at # pictures',
  view_image: 'Looked at # pictures',
  generate_image: 'Made # pictures',
  extract_video_clip: 'Cut out # pieces of video',
  apply_color_grade: 'Adjusted the color of # clips',
  set_transition: 'Set # transitions',
  add_track: 'Added # tracks',
  delete_track: 'Deleted # tracks',
  update_track: 'Changed # tracks',
  undo: 'Undid # changes',
  shell: 'Ran # commands',
  bash: 'Ran # commands',
  read: 'Read # files',
  edit: 'Edited # files',
  write: 'Wrote # files',
  fetch_url: 'Downloaded # files',
  webfetch: 'Read # web pages',
};

/** "Looked at 6 pictures, ran a command, moved 6 clips" */
export function summarizeSteps(steps: StepItem[]): string {
  const groups = new Map<string, { count: number; one: string }>();
  for (const { name, input } of steps) {
    const tool = name.toLowerCase() === 'read' && isPicture(input?.file_path) ? 'view_image' : name.toLowerCase();
    const one = describeStep(tool, undefined, true);
    const key = MANY[tool] ?? one;
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { count: 1, one });
  }
  return [...groups]
    .map(([many, { count, one }]) => (count > 1 ? many.replace('#', String(count)) : one))
    .map((text, i) => (i ? text.charAt(0).toLowerCase() + text.slice(1) : text))
    .join(', ');
}

export interface StepMedia {
  path: string;
  kind: 'image' | 'video' | 'audio';
  /** The step it belongs to. A file that was made again under the same name must not show the old picture. */
  step: string;
}

const isFullPath = (path: string) => /^(\/|[A-Za-z]:[\\/])/.test(path);
const mediaKind = (path: string): StepMedia['kind'] | null =>
  isPicture(path) ? 'image' : /\.(mp4|webm|mov|m4v)$/i.test(path) ? 'video' : /\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(path) ? 'audio' : null;

function parseObject(text: string | undefined): Input | null {
  if (!text?.trimStart().startsWith('{')) return null;
  try {
    return JSON.parse(text) as Input;
  } catch {
    return null;
  }
}

/** Tools that only examine a file. The path in their answer is the file they were given, not something they made. */
const EXAMINES = /^(get|find|search|transcribe|list|read)(_|$)/;

/** Pictures the agent looked at, and pictures, video and sound its tools made. */
export function stepMedia({ id, name, status, input, output, images }: StepItem): StepMedia[] {
  if (status !== 'completed') return [];
  const tool = name.toLowerCase();
  const seen = tool === 'read' ? input?.file_path : tool === 'view_image' ? input?.path : undefined;
  const paths = [...(images ?? []), ...(isPicture(seen) ? [seen] : []), EXAMINES.test(tool) ? undefined : parseObject(output)?.path];
  return [...new Set(paths)].flatMap((path) => {
    const kind = typeof path === 'string' && isFullPath(path) ? mediaKind(path) : null;
    return kind ? [{ path: path as string, kind, step: id }] : [];
  });
}

/** The picture a step put into the video. It is shown with the details only: it is in the video too. */
export function stepInputPicture({ id, input }: StepItem): StepMedia[] {
  const path = input?.path ?? input?.videoPath;
  return isPicture(path) && isFullPath(path) ? [{ path, kind: 'image', step: id }] : [];
}

export interface StepField {
  label: string;
  value: string;
  /** The full path behind a file name. */
  title?: string;
}

/** Bookkeeping that means nothing to a person. */
const HIDDEN = new Set(['ok', 'success', 'specHash']);

/** An object as rows to read. Null when there is nothing in it to show. */
export function readFields(value: Input | undefined): StepField[] | null {
  const fields = Object.entries(value ?? {}).flatMap(([key, v]): StepField[] => {
    if (v === null || v === undefined || v === '' || HIDDEN.has(key)) return [];
    const words = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
    const label = words.charAt(0).toUpperCase() + words.slice(1);
    if (typeof v === 'string' && isFullPath(v) && !v.includes('\n')) return [{ label, value: file(v) || v, title: v }];
    return [{ label, value: typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v) }];
  });
  return fields.length ? fields : null;
}

/** What a tool answered: rows when it is an object, otherwise its text. */
export function readOutput(output: string | undefined): { fields: StepField[] | null; text: string } {
  const object = parseObject(output);
  return object ? { fields: readFields(object), text: '' } : { fields: null, text: output?.trim() ?? '' };
}

export type StepEntry = { item: Extract<ChatItem, { kind: 'tool' | 'reasoning' }>; index: number };
export type ChatBlock = { steps: StepEntry[] } | { item: ChatItem; index: number };

export const isPlan = (item: ChatItem) =>
  item.kind === 'tool' && item.name === 'propose_plan' && item.status !== 'error' && Array.isArray(item.input?.steps);

/** Puts tool calls and thoughts that follow each other together. */
export function groupSteps(items: ChatItem[]): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  items.forEach((item, index) => {
    if ((item.kind !== 'tool' && item.kind !== 'reasoning') || isPlan(item)) {
      blocks.push({ item, index });
      return;
    }
    const last = blocks[blocks.length - 1];
    if (last && 'steps' in last) last.steps.push({ item, index });
    else blocks.push({ steps: [{ item, index }] });
  });
  return blocks;
}
