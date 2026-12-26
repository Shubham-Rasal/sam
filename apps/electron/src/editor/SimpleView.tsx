import React, { useCallback, useRef, useState } from 'react';
import { fileName, Thumb, useFileDrop } from '../shell/Footage';
import { ProjectSidebar, SidebarButton, useSidebar } from '../shell/ProjectSidebar';
import type { ProjectsApi } from '../shell/projects';
import { IconExport, IconFilm, IconPlus, IconRedo, IconUndo } from './EditorIcons';
import { Popover } from './Popover';
import { useAgentChat } from './useAgentChat';

const CHAT_KEY = 'sam-chat-width';
const CHAT_MIN = 300;
const CHAT_MAX = 560;
const clampChat = (w: number) => Math.max(CHAT_MIN, Math.min(CHAT_MAX, w));

interface SimpleViewProps {
  title: string;
  projects: ProjectsApi;
  /** Files in the project, whether or not they are in the cut. */
  footage: string[];
  onAddFiles: (paths: string[]) => Promise<unknown>;
  /** Puts a file at the end of the cut. */
  onUseFile: (path: string) => void;
  /** False until the project has been read. */
  loaded: boolean;
  hasCut: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onEditByHand: () => void;
  onExport: () => void;
  exporting: boolean;
  isPlaying: boolean;
  onPlayPause: () => void;
  chat: React.ReactNode;
  player: React.ReactNode;
  review: React.ReactNode;
}

function FootageMenu({
  footage,
  onAddFiles,
  onUseFile,
  onClose,
  anchor,
}: Pick<SimpleViewProps, 'footage' | 'onAddFiles' | 'onUseFile'> & {
  onClose: () => void;
  anchor: React.RefObject<HTMLElement | null>;
}) {
  return (
    <Popover anchor={anchor} onClose={onClose} align="end" width={300} label="Footage">
      <div className="sam-footage">
        {footage.length === 0 && <p>No files in this video yet.</p>}
        {footage.map((path) => (
          <button key={path} type="button" title="Put it at the end of the cut" onClick={() => onUseFile(path)}>
            <Thumb path={path} />
            <span>{fileName(path)}</span>
            <IconPlus />
          </button>
        ))}
        <button
          type="button"
          className="sam-footage-add"
          onClick={async () => {
            onClose();
            const paths = await window.electronAPI.workspace.pickMediaFiles();
            if (paths?.length) void onAddFiles(paths);
          }}
        >
          Add files…
        </button>
      </div>
    </Popover>
  );
}

function EmptyStage({ footage, onAddFiles, onUseFile }: Pick<SimpleViewProps, 'footage' | 'onAddFiles' | 'onUseFile'>) {
  const pick = async () => {
    const paths = await window.electronAPI.workspace.pickMediaFiles();
    if (paths?.length) void onAddFiles(paths);
  };
  if (!footage.length) {
    return (
      <div className="sam-empty">
        <h2>Drop your footage here</h2>
        <p>Videos, pictures and sound. SAM works on copies.</p>
        <button type="button" className="sam-button is-primary" onClick={() => void pick()}>
          Choose files
        </button>
      </div>
    );
  }
  return (
    <div className="sam-empty">
      <h2>Nothing in the cut yet</h2>
      <p>Say in the chat what to make, or click a file to start with it.</p>
      <div className="sam-empty-files">
        {footage.slice(0, 12).map((path) => (
          <button key={path} type="button" title={fileName(path)} onClick={() => onUseFile(path)}>
            <Thumb path={path} />
            <span>{fileName(path)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The app as most people use it: say what you want on the left, watch the result on the right. */
export function SimpleView(props: SimpleViewProps) {
  const { title, projects, footage, onAddFiles, onUseFile, loaded, hasCut, chat, player, review } = props;
  const { running } = useAgentChat();
  const sidebar = useSidebar();
  const footageButton = useRef<HTMLButtonElement>(null);
  const [showFootage, setShowFootage] = useState(false);
  const closeFootage = useCallback(() => setShowFootage(false), []);
  const dropping = useFileDrop((paths) => void onAddFiles(paths));
  const [chatWidth, setChatWidth] = useState(() => clampChat(Number(localStorage.getItem(CHAT_KEY)) || 380));

  /** Opening another video ends the turn, because an agent works on whatever is open. */
  const guarded = <A extends unknown[]>(go: (...args: A) => void) => (...args: A) => {
    if (running && !window.confirm('The agent is still working on this video. Leave and stop it?')) return;
    go(...args);
  };
  const sidebarProjects: ProjectsApi = {
    ...projects,
    open: guarded(projects.open),
    startNew: guarded(projects.startNew),
  };

  const resizeChat = (e: React.PointerEvent) => {
    e.preventDefault();
    const from = e.clientX;
    let width = chatWidth;
    const move = (ev: PointerEvent) => {
      width = clampChat(chatWidth + ev.clientX - from);
      setChatWidth(width);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      localStorage.setItem(CHAT_KEY, String(width));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="sam-shell">
      <ProjectSidebar projects={sidebarProjects} sidebar={sidebar} />
      <main className="sam-main">
        <header className="sam-top">
          {!sidebar.open && <SidebarButton sidebar={sidebar} />}
          <h1 title={title}>{title}</h1>
          <button type="button" className="sam-icon-btn" title="Undo (⌘Z)" aria-label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
            <IconUndo />
          </button>
          <button type="button" className="sam-icon-btn" title="Redo (⇧⌘Z)" aria-label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
            <IconRedo />
          </button>
          <button
            ref={footageButton}
            type="button"
            className="sam-icon-btn"
            title="Footage"
            aria-label="Footage"
            aria-haspopup="dialog"
            aria-expanded={showFootage}
            onClick={() => setShowFootage((s) => !s)}
          >
            <IconFilm />
          </button>
          <button type="button" className="sam-button" title="Open the timeline" disabled={!loaded} onClick={props.onEditByHand}>
            Edit by hand
          </button>
          <button type="button" className="sam-button is-primary" title="Export (⌘E)" disabled={!hasCut || props.exporting} onClick={props.onExport}>
            <IconExport />
            Export
          </button>
        </header>
        {showFootage && (
          <FootageMenu footage={footage} onAddFiles={onAddFiles} onUseFile={onUseFile} onClose={closeFootage} anchor={footageButton} />
        )}
        <div className="sam-panels">
          <section className="sam-panel" style={{ flex: `0 0 min(${chatWidth}px, 46%)` }} aria-label="Chat">
            {chat}
          </section>
          <div className="sam-panel-divider" onPointerDown={resizeChat} />
          <section className="sam-panel sam-watch" aria-label="Video">
            {!loaded ? null : hasCut ? (
              <>
                <div className="sam-stage">
                  {player}
                  <button
                    type="button"
                    className="sam-stage-hit"
                    tabIndex={-1}
                    aria-label={props.isPlaying ? 'Pause' : 'Play'}
                    onClick={props.onPlayPause}
                  />
                </div>
                {review}
              </>
            ) : (
              <EmptyStage footage={footage} onAddFiles={onAddFiles} onUseFile={onUseFile} />
            )}
            {dropping && <div className="sam-drop">Drop to add it to this video</div>}
          </section>
        </div>
      </main>
    </div>
  );
}
