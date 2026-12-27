/** Notices when a file used in the editor is replaced or written again under the same name. */
import fs from 'node:fs';
import path from 'node:path';

/** ffmpeg writes a file bit by bit. Reading it halfway would show a broken picture. */
const SETTLE_MS = 400;

export type MediaStamps = Record<string, string>;

async function stampOf(file: string): Promise<string | null> {
  try {
    const { mtimeMs, size } = await fs.promises.stat(file);
    return `${Math.round(mtimeMs)}-${size}`;
  } catch {
    return null;
  }
}

export class MediaWatcher {
  private folders = new Map<string, { watcher: fs.FSWatcher; files: Map<string, string> }>();
  private timers = new Map<string, NodeJS.Timeout>();

  constructor(private onChange: (stamps: MediaStamps) => void) {}

  /** Replaces the list of files to look after, and says what each of them is like now. */
  async watch(files: string[]): Promise<MediaStamps> {
    const wanted = new Map<string, Map<string, string>>();
    for (const file of files) {
      const folder = path.dirname(file);
      if (!wanted.has(folder)) wanted.set(folder, new Map());
      wanted.get(folder)!.set(path.basename(file).normalize(), file);
    }
    for (const [folder, { watcher }] of this.folders) {
      if (wanted.has(folder)) continue;
      watcher.close();
      this.folders.delete(folder);
    }
    for (const [folder, names] of wanted) {
      const open = this.folders.get(folder);
      if (open) open.files = names;
      else this.open(folder, names);
    }
    const stamps = await Promise.all(files.map(async (file) => [file, await stampOf(file)] as const));
    return Object.fromEntries(stamps.filter((s): s is [string, string] => s[1] !== null));
  }

  close(): void {
    this.folders.forEach(({ watcher }) => watcher.close());
    this.folders.clear();
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
  }

  /** The folder is watched, not the file: many programs save by putting a new file in place of the old one. */
  private open(folder: string, files: Map<string, string>): void {
    try {
      const watcher = fs.watch(folder, (_event, name) => {
        const file = name ? this.folders.get(folder)?.files.get(String(name).normalize()) : undefined;
        if (file) void this.settle(file, null);
      });
      watcher.on('error', () => {
        watcher.close();
        this.folders.delete(folder);
      });
      this.folders.set(folder, { watcher, files });
    } catch {
      // The folder is gone or on a disk that cannot be watched. The files still work.
    }
  }

  private async settle(file: string, before: string | null): Promise<void> {
    clearTimeout(this.timers.get(file));
    this.timers.set(
      file,
      setTimeout(async () => {
        this.timers.delete(file);
        const now = await stampOf(file);
        if (!now) return;
        if (now === before) this.onChange({ [file]: now });
        else void this.settle(file, now);
      }, SETTLE_MS)
    );
  }
}
