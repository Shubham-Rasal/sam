/** Pictures, video and sound in the chat, and the viewer that shows them in full. */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import type { StepMedia } from './agent-steps';
import { IconChevronRight, IconClose, IconPlay } from './EditorIcons';

export const fileName = (path: string) => path.split(/[/\\]/).pop() ?? path;

const mediaUrl = ({ path, step }: StepMedia) =>
  path.startsWith('data:') ? path : `${window.electronAPI.getFileUrl(path)}${step ? `?v=${encodeURIComponent(step)}` : ''}`;

type Open = (list: StepMedia[], at: number) => void;
const OpenMedia = createContext<Open>(() => undefined);
export const useOpenMedia = () => useContext(OpenMedia);

/** Holds the viewer above the messages, so it stays open while the chat goes on underneath. */
export function MediaViewerProvider({ children }: { children: React.ReactNode }) {
  const [shown, setShown] = useState<{ list: StepMedia[]; at: number } | null>(null);
  const open = useCallback<Open>((list, at) => setShown({ list, at }), []);
  return (
    <OpenMedia.Provider value={open}>
      {children}
      {shown && <Viewer {...shown} onMove={(at) => setShown({ ...shown, at })} onClose={() => setShown(null)} />}
    </OpenMedia.Provider>
  );
}

function Viewer({ list, at, onMove, onClose }: { list: StepMedia[]; at: number; onMove: (at: number) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const media = list[at]!;
  const name = media.path.startsWith('data:') ? 'Picture' : fileName(media.path);
  const move = (by: number) => {
    if (list[at + by]) onMove(at + by);
  };
  return (
    <dialog
      ref={dialog}
      className="sam-viewer"
      aria-label={name}
      onKeyDown={(e) => {
        // The editor has shortcuts on the same keys.
        e.stopPropagation();
        if (e.target instanceof HTMLVideoElement) return;
        if (e.key === 'ArrowLeft') move(-1);
        if (e.key === 'ArrowRight') move(1);
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (!(e.target as Element).closest('img, video, button')) onClose();
      }}
    >
      <header>
        <span title={media.path.startsWith('data:') ? undefined : media.path}>{name}</span>
        {list.length > 1 && (
          <small>
            {at + 1} of {list.length}
          </small>
        )}
        <button type="button" aria-label="Close" title="Close (Esc)" onClick={onClose}>
          <IconClose />
        </button>
      </header>
      <div className="sam-viewer-stage">
        {media.kind === 'video' ? (
          <video key={mediaUrl(media)} src={mediaUrl(media)} controls autoPlay />
        ) : (
          <img key={mediaUrl(media)} src={mediaUrl(media)} alt={name} />
        )}
      </div>
      {list.length > 1 && (
        <>
          <button type="button" className="sam-viewer-previous" aria-label="Previous" disabled={at === 0} onClick={() => move(-1)}>
            <IconChevronRight />
          </button>
          <button type="button" className="sam-viewer-next" aria-label="Next" disabled={at === list.length - 1} onClick={() => move(1)}>
            <IconChevronRight />
          </button>
        </>
      )}
    </dialog>
  );
}

const MAX_TILES = 12;

function Tile({ media, more, onOpen }: { media: StepMedia; more: number; onOpen: () => void }) {
  const [gone, setGone] = useState(false);
  // The file may have been moved or deleted since.
  if (gone) return null;
  const name = fileName(media.path);
  return (
    <li>
      <button type="button" title={name} aria-label={more ? `Open ${name} and ${more} more` : `Open ${name}`} onClick={onOpen}>
        {media.kind === 'video' ? (
          <video src={`${mediaUrl(media)}#t=0.1`} preload="metadata" muted onError={() => setGone(true)} />
        ) : (
          <img src={mediaUrl(media)} alt="" loading="lazy" onError={() => setGone(true)} />
        )}
        {more > 0 ? <span>+{more}</span> : media.kind === 'video' && <IconPlay />}
      </button>
    </li>
  );
}

/** One picture is shown large; several become small tiles. A click opens them in full. */
export function MediaTiles({ media }: { media: StepMedia[] }) {
  const open = useOpenMedia();
  const visual = media.filter((m) => m.kind !== 'audio');
  const sounds = media.filter((m) => m.kind === 'audio');
  const hidden = visual.length > MAX_TILES ? visual.length - MAX_TILES : 0;
  return (
    <>
      {visual.length > 0 && (
        <ul className={`sam-tiles${visual.length === 1 ? ' is-single' : ''}`}>
          {visual.slice(0, MAX_TILES).map((m, i) => (
            <Tile key={m.step + m.path} media={m} more={i === MAX_TILES - 1 ? hidden : 0} onOpen={() => open(visual, i)} />
          ))}
        </ul>
      )}
      {sounds.map((m) => (
        <audio key={m.step + m.path} className="sam-sound" src={mediaUrl(m)} title={fileName(m.path)} controls preload="metadata" />
      ))}
    </>
  );
}
