import React, { createContext, useContext } from 'react';
import type { CommitOptions } from './edit-store';
import type { EditSpec } from './types';

export interface EditorProjectValue {
  spec: EditSpec;
  commit: (updater: EditSpec | ((prev: EditSpec) => EditSpec), options?: CommitOptions) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

const EditorProjectContext = createContext<EditorProjectValue | null>(null);

export function EditorProjectProvider({
  value,
  children,
}: {
  value: EditorProjectValue;
  children: React.ReactNode;
}) {
  return <EditorProjectContext.Provider value={value}>{children}</EditorProjectContext.Provider>;
}

export function useEditorProject(): EditorProjectValue {
  const ctx = useContext(EditorProjectContext);
  if (!ctx) {
    throw new Error('useEditorProject must be used within EditorProjectProvider');
  }
  return ctx;
}

const PlaygroundProjectContext = createContext<EditorProjectValue | null>(null);

export function PlaygroundProjectProvider({
  value,
  children,
}: {
  value: EditorProjectValue;
  children: React.ReactNode;
}) {
  return (
    <PlaygroundProjectContext.Provider value={value}>{children}</PlaygroundProjectContext.Provider>
  );
}

export function usePlaygroundProject(): EditorProjectValue {
  const ctx = useContext(PlaygroundProjectContext);
  if (!ctx) {
    throw new Error('usePlaygroundProject must be used within PlaygroundProjectProvider');
  }
  return ctx;
}

/** Playback transport: time, play state, seek. */
export interface EditorPlaybackValue {
  currentTime: number;
  isPlaying: boolean;
  seek: (t: number) => void;
  playPause: () => void;
}

const EditorPlaybackContext = createContext<EditorPlaybackValue | null>(null);

export function EditorPlaybackProvider({
  value,
  children,
}: {
  value: EditorPlaybackValue;
  children: React.ReactNode;
}) {
  return <EditorPlaybackContext.Provider value={value}>{children}</EditorPlaybackContext.Provider>;
}

export function useEditorPlayback(): EditorPlaybackValue {
  const ctx = useContext(EditorPlaybackContext);
  if (!ctx) {
    throw new Error('useEditorPlayback must be used within EditorPlaybackProvider');
  }
  return ctx;
}

/** Timeline / inspector selection. */
export interface EditorSelectionValue {
  selectedClipId: string | null;
  selectedClipIds: ReadonlySet<string>;
  selectedTextClipId: string | null;
  selectedAudioClipId: string | null;
  selectedTrackId: string | null;
}

const EditorSelectionContext = createContext<EditorSelectionValue | null>(null);

export function EditorSelectionProvider({
  value,
  children,
}: {
  value: EditorSelectionValue;
  children: React.ReactNode;
}) {
  return <EditorSelectionContext.Provider value={value}>{children}</EditorSelectionContext.Provider>;
}

export function useEditorSelection(): EditorSelectionValue {
  const ctx = useContext(EditorSelectionContext);
  if (!ctx) {
    throw new Error('useEditorSelection must be used within EditorSelectionProvider');
  }
  return ctx;
}
