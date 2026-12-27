import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { fileName, Thumb, useFileDrop } from '../shell/Footage';
import { CHAT_WIDTH_MAX, CHAT_WIDTH_MIN } from '../settings/types';
import { ProjectSidebar, SidebarButton, useSidebar } from '../shell/ProjectSidebar';
import type { ProjectsApi } from '../shell/projects';
import { IconArrowLeft, IconExport, IconFilm, IconPlus, IconRedo, IconUndo } from './EditorIcons';
import { Popover } from './Popover';
import { useAgentChat } from './useAgentChat';

const clampChat = (w: number) => Math.max(CHAT_WIDTH_MIN, Math.min(CHAT_WIDTH_MAX, w));

interface EditorShellProps {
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
  /** Left out while Edit by hand is turned off in Settings. */
  onToggleMode?: () => void;
  manualEditor?: React.ReactNode;
  manualTools?: React.ReactNode;
  showChat: boolean;
  chatWidth: number;
  /** Called when the person lets go of the divider. */
  onChatWidthChange: (width: number) => void;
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
}: Pick<EditorShellProps, 'footage' | 'onAddFiles' | 'onUseFile'> & {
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

export function EmptyStage({ footage, onAddFiles, onUseFile }: Pick<EditorShellProps, 'footage' | 'onAddFiles' | 'onUseFile'>) {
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

export function EditorShell(props: EditorShellProps) {
  const { title, projects, footage, onAddFiles, onUseFile, loaded, hasCut, chat, player, review } = props;
  const manual = props.manualEditor != null;
  const queueSlot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const queue = document.querySelector('.analysis-queue-anchor');
    const parent = queue?.parentElement;
    if (!manual || !queueSlot.current || !queue || !parent) return;
    queueSlot.current.appendChild(queue);
    return () => { parent.appendChild(queue); };
  }, [manual]);

  const { running } = useAgentChat();
  const sidebar = useSidebar();
  const footageButton = useRef<HTMLButtonElement>(null);
  const [showFootage, setShowFootage] = useState(false);
  const closeFootage = useCallback(() => setShowFootage(false), []);
  const dropping = useFileDrop((paths) => void onAddFiles(paths));
  /** Set while the divider is dragged, so only this part of the window is redrawn. */
  const [draggedWidth, setDraggedWidth] = useState<number | null>(null);
  const chatWidth = draggedWidth ?? props.chatWidth;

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
    if (e.button !== 0) return;
    e.preventDefault();
    const from = e.clientX;
    let width = chatWidth;
    const move = (ev: PointerEvent) => {
      width = clampChat(chatWidth + ev.clientX - from);
      setDraggedWidth(width);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDraggedWidth(null);
      props.onChatWidthChange(width);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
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
          {manual && <div className="sam-hand-queue" ref={queueSlot} />}
          {manual && props.manualTools}
          {props.onToggleMode && (
            <button
              type="button"
              className="sam-button"
              title={manual ? 'Back to agent' : 'Open the timeline'}
              disabled={!manual && !loaded}
              onClick={props.onToggleMode}
            >
              {manual && <IconArrowLeft aria-hidden="true" />}
              {manual ? 'Back to agent' : 'Edit by hand'}
            </button>
          )}
          <button type="button" className="sam-button is-primary" title="Export (⌘E)" disabled={!hasCut || props.exporting} onClick={props.onExport}>
            <IconExport />
            Export
          </button>
        </header>
        {showFootage && (
          <FootageMenu footage={footage} onAddFiles={onAddFiles} onUseFile={onUseFile} onClose={closeFootage} anchor={footageButton} />
        )}
        <div className="sam-panels">
          <section className="sam-panel sam-chat-panel" hidden={!props.showChat} style={{ flexBasis: `min(${chatWidth}px, ${manual ? 34 : 46}%)` }} aria-label="Chat">
            {chat}
          </section>
          {props.showChat && <div className="sam-panel-divider" onPointerDown={resizeChat} />}
          <section className={manual ? 'sam-panel sam-watch sam-hand' : 'sam-panel sam-watch'} aria-label={manual ? 'Video editor' : 'Video'}>
            {manual ? props.manualEditor : !loaded ? null : hasCut ? (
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
