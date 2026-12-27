import React, { useEffect, useRef, useState } from 'react';
import { IconFileText, IconMusic } from '../editor/EditorIcons';
import { useMediaUrl } from '../editor/media-url';

export const fileName = (path: string) => path.split(/[/\\]/).pop() ?? path;

/** A small still of a video or picture; an icon for anything else. */
export function Thumb({ path }: { path: string }) {
  const [failed, setFailed] = useState(false);
  const api = window.electronAPI;
  const name = fileName(path);
  const url = useMediaUrl(path);
  if (!failed && api.isImage(name)) {
    return <img className="sam-thumb" src={url} alt="" draggable={false} onError={() => setFailed(true)} />;
  }
  if (!failed && api.isVideo(name)) {
    // Half a second in: the very first frame is often black.
    return (
      <video className="sam-thumb" src={`${url}#t=0.5`} muted playsInline preload="metadata" tabIndex={-1} onError={() => setFailed(true)} />
    );
  }
  return <span className="sam-thumb">{api.isAudio(name) ? <IconMusic /> : <IconFileText />}</span>;
}

/** The dropped files SAM can work with. */
export function droppedFiles(e: React.DragEvent | DragEvent): string[] {
  return Array.from(e.dataTransfer?.files ?? [], (f) => window.electronAPI.getPathForFile(f)).filter(
    (path) => path && window.electronAPI.isMedia(fileName(path))
  );
}

/** Lets files be dropped anywhere on the window, and says so while they are held over it. */
export function useFileDrop(onFiles: (paths: string[]) => void) {
  const [over, setOver] = useState(false);
  const latest = useRef(onFiles);
  latest.current = onFiles;
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const onLeave = (e: DragEvent) => {
      // Only when it leaves the window, not each element on the way.
      if (!e.relatedTarget) setOver(false);
    };
    const onDrop = (e: DragEvent) => {
      setOver(false);
      if (!hasFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      const files = droppedFiles(e);
      if (files.length) latest.current(files);
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
  return over;
}
