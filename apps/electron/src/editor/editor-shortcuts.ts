/** Keyboard map for the editor. One table drives both the key handling and the help panel. */

export type EditorCommand =
  | 'play-pause'
  | 'shuttle-back'
  | 'shuttle-stop'
  | 'shuttle-forward'
  | 'go-start'
  | 'go-end'
  | 'frame-back'
  | 'frame-forward'
  | 'second-back'
  | 'second-forward'
  | 'prev-edit'
  | 'next-edit'
  | 'mark-in'
  | 'mark-out'
  | 'clear-in-out'
  | 'split'
  | 'split-all'
  | 'trim-start'
  | 'trim-end'
  | 'delete'
  | 'ripple-delete'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'paste-insert'
  | 'duplicate'
  | 'select-all'
  | 'deselect'
  | 'nudge-left'
  | 'nudge-right'
  | 'nudge-left-far'
  | 'nudge-right-far'
  | 'row-up'
  | 'row-down'
  | 'toggle-snap'
  | 'toggle-ripple'
  | 'toggle-link'
  | 'add-text'
  | 'comment'
  | 'undo'
  | 'redo'
  | 'save'
  | 'export'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-fit'
  | 'settings'
  | 'help';

interface Binding {
  command: EditorCommand;
  /** Lower-case key, matched without regard to Shift or Option. */
  key: string;
  mod?: boolean;
  shift?: boolean;
  alt?: boolean;
}

/** Order matters only for display. Modifiers must match exactly. */
const BINDINGS: Binding[] = [
  { command: 'play-pause', key: ' ' },
  { command: 'shuttle-back', key: 'j' },
  { command: 'shuttle-stop', key: 'k' },
  { command: 'shuttle-forward', key: 'l' },
  { command: 'go-start', key: 'home' },
  { command: 'go-end', key: 'end' },
  { command: 'frame-back', key: 'arrowleft' },
  { command: 'frame-forward', key: 'arrowright' },
  { command: 'second-back', key: 'arrowleft', shift: true },
  { command: 'second-forward', key: 'arrowright', shift: true },
  { command: 'prev-edit', key: 'arrowup' },
  { command: 'next-edit', key: 'arrowdown' },
  { command: 'mark-in', key: 'i' },
  { command: 'mark-out', key: 'o' },
  { command: 'clear-in-out', key: 'i', shift: true },
  { command: 'clear-in-out', key: 'o', shift: true },
  { command: 'split', key: 's' },
  { command: 'split', key: 'c' },
  { command: 'split', key: 'k', mod: true },
  { command: 'split-all', key: 's', alt: true },
  { command: 'split-all', key: 'c', alt: true },
  { command: 'split-all', key: 'k', mod: true, shift: true },
  { command: 'trim-start', key: 'q' },
  { command: 'trim-end', key: 'w' },
  { command: 'delete', key: 'backspace' },
  { command: 'delete', key: 'delete' },
  { command: 'ripple-delete', key: 'backspace', shift: true },
  { command: 'ripple-delete', key: 'delete', shift: true },
  { command: 'copy', key: 'c', mod: true },
  { command: 'cut', key: 'x', mod: true },
  { command: 'paste', key: 'v', mod: true },
  { command: 'paste-insert', key: 'v', mod: true, shift: true },
  { command: 'duplicate', key: 'd', mod: true },
  { command: 'select-all', key: 'a', mod: true },
  { command: 'deselect', key: 'escape' },
  { command: 'nudge-left', key: 'arrowleft', alt: true },
  { command: 'nudge-right', key: 'arrowright', alt: true },
  { command: 'nudge-left-far', key: 'arrowleft', alt: true, shift: true },
  { command: 'nudge-right-far', key: 'arrowright', alt: true, shift: true },
  { command: 'row-up', key: 'arrowup', alt: true },
  { command: 'row-down', key: 'arrowdown', alt: true },
  { command: 'toggle-snap', key: 'n' },
  { command: 'toggle-ripple', key: 'r' },
  { command: 'toggle-link', key: 'l', mod: true },
  { command: 'add-text', key: 't' },
  { command: 'comment', key: 'm' },
  { command: 'undo', key: 'z', mod: true },
  { command: 'redo', key: 'z', mod: true, shift: true },
  { command: 'redo', key: 'y', mod: true },
  { command: 'save', key: 's', mod: true },
  { command: 'export', key: 'e', mod: true },
  { command: 'zoom-in', key: '=', mod: true },
  { command: 'zoom-out', key: '-', mod: true },
  { command: 'zoom-fit', key: '0', mod: true },
  { command: 'zoom-fit', key: 'z', shift: true },
  { command: 'settings', key: ',', mod: true },
];

export interface KeyInput {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

/** Option on a Mac types symbols (⌥S is "ß"), so with Option held the physical key decides. */
function normalizedKey(e: KeyInput): string {
  if (e.altKey && e.code) {
    const m = /^(?:Key([A-Z])|Digit(\d))$/.exec(e.code);
    if (m) return (m[1] ?? m[2])!.toLowerCase();
  }
  if (e.key === '+') return '=';
  if (e.key === '_') return '-';
  return e.key.toLowerCase();
}

export function matchShortcut(e: KeyInput): EditorCommand | null {
  const mod = Boolean(e.metaKey || e.ctrlKey);
  if (e.key === '?' && !mod) return 'help';
  const key = normalizedKey(e);
  // "+" needs Shift on most layouts; it still means zoom in.
  const shift = Boolean(e.shiftKey) && e.key !== '+' && e.key !== '_';
  const hit = BINDINGS.find(
    (b) =>
      b.key === key &&
      Boolean(b.mod) === mod &&
      Boolean(b.shift) === shift &&
      Boolean(b.alt) === Boolean(e.altKey)
  );
  return hit?.command ?? null;
}

/** True when the key press belongs to a text field rather than the editor. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  if (target.tagName !== 'INPUT') return false;
  return !['range', 'checkbox', 'radio', 'button'].includes((target as HTMLInputElement).type);
}

/** What works while only the video and the chat are on screen. Nothing here can change a clip unseen. */
export const REVIEW_COMMANDS: ReadonlySet<EditorCommand> = new Set<EditorCommand>([
  'play-pause', 'shuttle-back', 'shuttle-stop', 'shuttle-forward', 'go-start', 'go-end', 'frame-back', 'frame-forward',
  'second-back', 'second-forward', 'prev-edit', 'next-edit', 'comment', 'undo', 'redo', 'save', 'export', 'settings', 'help',
]);

export const REVIEW_SHORTCUT_HELP: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Watch',
    rows: [
      ['Space', 'Play or pause'],
      ['J  K  L', 'Play backward, stop, play forward (press again for 2× and 4×)'],
      ['←  →', 'One frame'],
      ['⇧←  ⇧→', 'One second'],
      ['↑  ↓', 'Previous or next cut'],
      ['Home  End', 'Start or end'],
    ],
  },
  {
    title: 'Change',
    rows: [
      ['M', 'Comment on this moment'],
      ['⇧ drag the bar', 'Comment on a stretch'],
      ['⌘Z  ⇧⌘Z', 'Undo, redo'],
      ['⌘E', 'Export'],
      ['⌘,', 'Settings'],
    ],
  },
];

export const SHORTCUT_HELP: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Playback',
    rows: [
      ['Space', 'Play or pause'],
      ['J  K  L', 'Play backward, stop, play forward (press again for 2× and 4×)'],
      ['←  →', 'One frame'],
      ['⇧←  ⇧→', 'One second'],
      ['↑  ↓', 'Previous or next edit'],
      ['Home  End', 'Start or end'],
      ['I  O', 'Mark in, mark out (⇧I clears)'],
      ['M', 'Comment for the agent at the playhead (or on the in/out range)'],
    ],
  },
  {
    title: 'Cut and trim',
    rows: [
      ['S or ⌘K', 'Split at playhead'],
      ['⌥S or ⇧⌘K', 'Split every track'],
      ['Q  W', 'Trim start or end to playhead and close the gap'],
      ['Delete', 'Delete and leave a gap'],
      ['⇧Delete', 'Delete and close the gap (or cut out the in/out range)'],
      ['R', 'Ripple on or off: trims push later clips, drags reorder'],
      ['N', 'Snapping on or off'],
      ['⌥ drag an edge', 'Trim picture or sound alone'],
    ],
  },
  {
    title: 'Arrange',
    rows: [
      ['⇧ click or drag a box', 'Select several items'],
      ['⌘A  Esc', 'Select all, select none'],
      ['⌥ drag', 'Copy while moving'],
      ['⌥←  ⌥→', 'Nudge one frame (add ⇧ for ten)'],
      ['⌥↑  ⌥↓', 'Move to the row above or below'],
      ['⌘C  ⌘X  ⌘V', 'Copy, cut, paste at playhead'],
      ['⇧⌘V', 'Paste and push later clips along'],
      ['⌘D', 'Duplicate'],
      ['⌘L', 'Link or unlink picture and sound'],
      ['T', 'Add text at playhead'],
    ],
  },
  {
    title: 'Project',
    rows: [
      ['⌘Z  ⇧⌘Z', 'Undo, redo'],
      ['⌘S', 'Save now (edits also save on their own)'],
      ['⌘E', 'Export'],
      ['⌘+  ⌘−  ⌘0', 'Zoom in, zoom out, fit (or pinch)'],
      ['?', 'Show or hide this list'],
    ],
  },
];
