import { app, BrowserWindow, ipcMain, nativeTheme } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { isTheme, type Theme } from '../shared/theme';

const file = () => path.join(app.getPath('userData'), 'theme.json');

function readTheme(): Theme {
  try {
    const { theme } = JSON.parse(fs.readFileSync(file(), 'utf-8')) as { theme?: unknown };
    return isTheme(theme) ? theme : 'system';
  } catch {
    return 'system';
  }
}

/** Shown before the page has drawn, and while the window is being resized. */
export const windowBackground = () => (nativeTheme.shouldUseDarkColors ? '#0e0e10' : '#ecebe9');

/**
 * Call before the first window opens. `themeSource` also sets `prefers-color-scheme` in the page, so
 * the CSS, the window's own buttons and the system dialogs all follow this one value.
 */
export function startTheme(): void {
  nativeTheme.themeSource = readTheme();
  nativeTheme.on('updated', () => {
    for (const window of BrowserWindow.getAllWindows()) window.setBackgroundColor(windowBackground());
  });
  ipcMain.handle('theme:get', () => nativeTheme.themeSource);
  ipcMain.handle('theme:set', (_event, theme: unknown) => {
    if (!isTheme(theme)) return;
    nativeTheme.themeSource = theme;
    fs.writeFileSync(file(), JSON.stringify({ theme }), 'utf-8');
  });
}
