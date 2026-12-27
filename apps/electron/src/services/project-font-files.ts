/** Copies a font file into a project, so the project keeps its look on another computer. */
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ProjectFontEntry } from '../editor/types';

export const FONT_FILE = /\.(ttf|otf|woff2?)$/i;

/** The weights a variable font covers, such as "100 900". Null for a font with one weight, or a packed (WOFF) file. */
export function readWeightRange(font: Buffer): string | null {
  try {
    const tables = font.readUInt16BE(4);
    for (let i = 0; i < tables; i++) {
      const record = 12 + i * 16;
      if (font.toString('latin1', record, record + 4) !== 'fvar') continue;
      const fvar = font.readUInt32BE(record + 8);
      const axes = fvar + font.readUInt16BE(fvar + 4);
      const count = font.readUInt16BE(fvar + 8);
      const size = font.readUInt16BE(fvar + 10);
      for (let a = 0; a < count; a++) {
        const axis = axes + a * size;
        if (font.toString('latin1', axis, axis + 4) !== 'wght') continue;
        const [min, max] = [font.readInt32BE(axis + 4) / 65536, font.readInt32BE(axis + 12) / 65536];
        return min < max ? `${Math.round(min)} ${Math.round(max)}` : null;
      }
      return null;
    }
  } catch {
    // Not laid out like a TrueType or OpenType font.
  }
  return null;
}

export async function addProjectFont(workspaceFolder: string, sourcePath: string): Promise<ProjectFontEntry> {
  if (!FONT_FILE.test(sourcePath)) throw new Error('A font file ends in .ttf, .otf, .woff or .woff2.');
  const data = await fs.readFile(sourcePath);
  const fontsDir = path.join(workspaceFolder, '.sam', 'fonts');
  await fs.mkdir(fontsDir, { recursive: true });
  const ext = path.extname(sourcePath);
  const label = path.basename(sourcePath, ext);
  const id = `font_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  const name = `${label.replace(/[^\w.-]+/g, '_') || 'font'}-${id.slice(-6)}${ext}`;
  await fs.writeFile(path.join(fontsDir, name), data);
  const weights = /\.(ttf|otf)$/i.test(ext) ? readWeightRange(data) : null;
  return { id, label, fontFamilyName: `SamFont_${id}`, relativePath: `.sam/fonts/${name}`, ...(weights ? { weights } : {}) };
}
