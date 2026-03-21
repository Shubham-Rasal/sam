import React from 'react';
import {
  IconUndo,
  IconRedo,
  IconLayers,
  IconHeart,
  IconHome,
  IconSettings,
  IconCode,
} from './EditorIcons';
import { useEditorProject } from './EditorContext';

interface ToolbarPanelProps {
  workspaceFolder: string | null;
  isSaving: boolean;
  lastSavedAt: Date | null;
  onSave: () => void;
  onOpenSettings: () => void;
  onOpenSpec: () => void;
}

export const ToolbarPanel: React.FC<ToolbarPanelProps> = ({
  workspaceFolder,
  isSaving,
  lastSavedAt,
  onSave,
  onOpenSettings,
  onOpenSpec,
}) => {
  const { canUndo, canRedo, undo, redo } = useEditorProject();

  return (
    <div className="editor-toolbar">
      <button
        type="button"
        className="editor-toolbar-btn"
        title="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={undo}
      >
        <IconUndo className="editor-toolbar-icon" />
      </button>
      <button
        type="button"
        className="editor-toolbar-btn"
        title="Redo (Ctrl+Shift+Z)"
        disabled={!canRedo}
        onClick={redo}
      >
        <IconRedo className="editor-toolbar-icon" />
      </button>
      <button type="button" className="editor-toolbar-btn" title="Composition (coming soon)" disabled>
        <IconLayers className="editor-toolbar-icon" />
      </button>
      <button
        type="button"
        className="editor-toolbar-btn"
        title={
          workspaceFolder
            ? `Save (Ctrl+S)${lastSavedAt ? ` — Saved ${lastSavedAt.toLocaleTimeString()}` : ''}`
            : 'Open a project to save'
        }
        disabled={!workspaceFolder || isSaving}
        onClick={onSave}
      >
        <IconHeart className={`editor-toolbar-icon ${lastSavedAt ? 'editor-toolbar-icon-saved' : ''}`} />
      </button>
      <button type="button" className="editor-toolbar-btn" title="Home (coming soon)" disabled>
        <IconHome className="editor-toolbar-icon" />
      </button>
      <button
        type="button"
        className="editor-toolbar-btn"
        title="Settings (Ctrl+,)"
        onClick={onOpenSettings}
      >
        <IconSettings className="editor-toolbar-icon" />
      </button>
      <button
        type="button"
        className="editor-toolbar-btn"
        title="Spec & render"
        onClick={onOpenSpec}
      >
        <IconCode className="editor-toolbar-icon" />
      </button>
    </div>
  );
};
