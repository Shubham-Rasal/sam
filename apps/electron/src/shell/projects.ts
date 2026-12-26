/** The videos on this Mac, and what can be done with them from anywhere in the app. */
export interface ProjectSummary {
  id: number;
  name: string;
  folder: string;
  /** When it was last opened, as the database wrote it. */
  openedAt: string;
  previewVideo: string | null;
}

export interface NewProject {
  /** What the person asked for. May be empty. */
  message: string;
  /** Files to copy into the project. */
  files: string[];
}

export interface ProjectsApi {
  list: ProjectSummary[];
  currentId: number | null;
  open: (id: number) => void;
  /** Shows the start page. */
  startNew: () => void;
  /** Makes the project, copies the files and opens it. Rejects with a sentence for the person. */
  create: (project: NewProject) => Promise<void>;
  openFolder: () => void;
  rename: (id: number, name: string) => Promise<void>;
  remove: (id: number) => Promise<void>;
  openSettings: () => void;
}

/** What a project made on the start page begins with. */
export interface FirstRun {
  files: string[];
  message: string;
}

const LONGEST_NAME = 48;

/** A name for a new project: the request if there is one, otherwise the first file. */
export function nameFor({ message, files }: NewProject): string {
  const said = message.replace(/\s+/g, ' ').trim().replace(/[.!?,;:]+$/, '');
  const file = files[0]?.split(/[/\\]/).pop()?.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const name = said || file || 'New video';
  const short =
    name.length <= LONGEST_NAME ? name : name.slice(0, LONGEST_NAME + 1).replace(/\s+\S*$/, '').slice(0, LONGEST_NAME);
  // A name that starts with a dot would make a hidden folder.
  const clean = short.replace(/^\.+/, '').trim() || 'New video';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

const DAY = 86_400_000;

/** The database writes "2026-01-31 09:30:00" and means UTC, which `Date.parse` would take as local time. */
const parseTime = (value: string) => Date.parse(/^\d{4}-\d\d-\d\d \d/.test(value) ? `${value.replace(' ', 'T')}Z` : value);

export function describeAge(when: string, now = Date.now()): string {
  const t = parseTime(when);
  if (!Number.isFinite(t)) return '';
  const minutes = Math.floor((now - t) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`;
  if (now - t < 7 * DAY) return new Date(t).toLocaleDateString(undefined, { weekday: 'long' });
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
