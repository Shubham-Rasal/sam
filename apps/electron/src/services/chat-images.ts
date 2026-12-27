/** Pictures that arrive as data, pasted by the person or returned by a tool, kept as files. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** They stay with the project, so a chat opened again still shows them. */
export function saveChatImage(data: Uint8Array, type: string, workspaceFolder: string | null): string {
  const extension = EXTENSIONS[type];
  if (!extension) throw new Error('Agents can look at PNG, JPEG, WebP and GIF pictures.');
  // Claude takes 10 MB of base64, which is a third larger than the file.
  if (data.byteLength > 7 * 1024 * 1024) throw new Error('This picture is too large. Up to 7 MB works.');
  const folder = workspaceFolder ? path.join(workspaceFolder, '.sam', 'chat-images') : path.join(os.tmpdir(), 'sam-chat-images');
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${extension}`);
  fs.writeFileSync(file, data);
  return file;
}

/** Turns a picture from a tool's result into a file. Undefined when it cannot be kept. */
export type KeepImage = (base64: string, type: string) => string | undefined;

export const imageKeeper =
  (workspaceFolder: string | null): KeepImage =>
  (base64, type) => {
    try {
      return saveChatImage(Buffer.from(base64, 'base64'), type, workspaceFolder);
    } catch (err) {
      console.error('[Agent] Could not keep a picture from a tool:', err);
      return undefined;
    }
  };
