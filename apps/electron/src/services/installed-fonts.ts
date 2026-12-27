/** The font families installed on this computer, which text in a video can use by name. */
import { execFile } from 'node:child_process';

const MAC_SCRIPT =
  'ObjC.import("AppKit"); ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies).join("\\n")';
const WINDOWS_SCRIPT =
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families.Name';

const COMMANDS: Partial<Record<NodeJS.Platform, [string, string[]]>> = {
  darwin: ['/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC_SCRIPT]],
  win32: ['powershell.exe', ['-NoProfile', '-Command', WINDOWS_SCRIPT]],
  linux: ['fc-list', ['--format', '%{family[0]}\n']],
};

/** Someone may install a font while SAM is open, so the answer is only kept for a moment. */
const KEEP_MS = 30_000;
let known: { at: number; families: Promise<string[]> } | null = null;

export function listInstalledFonts(): Promise<string[]> {
  if (known && Date.now() - known.at < KEEP_MS) return known.families;
  const families = new Promise<string[]>((resolve) => {
    const [command, args] = COMMANDS[process.platform] ?? COMMANDS.linux!;
    execFile(command, args, { timeout: 15_000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
      if (error) {
        console.error('[fonts] Could not list the installed fonts:', error);
        known = null;
      }
      const names = (error ? '' : stdout).split(/\r?\n/).map((name) => name.trim());
      // Families that start with a dot are private to the system.
      resolve([...new Set(names)].filter((name) => name && !name.startsWith('.')).sort((a, b) => a.localeCompare(b)));
    });
  });
  known = { at: Date.now(), families };
  return families;
}
