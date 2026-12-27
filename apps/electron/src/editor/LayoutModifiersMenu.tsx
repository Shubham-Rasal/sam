import React, { useCallback, useRef, useState } from 'react';
import { IconCheck, IconLayoutGrid } from './EditorIcons';
import { Popover } from './Popover';
import {
  DEFAULT_EDITOR_LAYOUT_PANEL_VISIBILITY,
  type EditorLayoutPanelVisibility,
  type LayoutPanelKey,
} from './editor-layout-visibility';

const PANELS: { key: LayoutPanelKey; label: string }[] = [
  { key: 'ai', label: 'Chat' },
  { key: 'media', label: 'Media' },
  { key: 'transcript', label: 'Inspector' },
  { key: 'timeline', label: 'Timeline' },
];

export interface LayoutModifiersMenuProps {
  visibility: EditorLayoutPanelVisibility;
  onVisibilityChange: React.Dispatch<React.SetStateAction<EditorLayoutPanelVisibility>>;
  onResetDockLayout: () => void;
}

export function LayoutModifiersMenu({ visibility, onVisibilityChange, onResetDockLayout }: LayoutModifiersMenuProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="sam-icon-btn"
        title="Editor panels"
        aria-label="Editor panels"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <IconLayoutGrid />
      </button>
      {open && (
        <Popover anchor={trigger} onClose={close} align="end" width={190} label="Editor panels">
          <div className="sam-menu sam-panels-menu">
            {PANELS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={visibility[key]}
                onClick={() => onVisibilityChange((current) => ({ ...current, [key]: !current[key] }))}
              >
                {label}
                {visibility[key] && <IconCheck aria-hidden />}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onVisibilityChange({ ...DEFAULT_EDITOR_LAYOUT_PANEL_VISIBILITY });
                onResetDockLayout();
                close();
                trigger.current?.focus();
              }}
            >
              Reset layout
            </button>
          </div>
        </Popover>
      )}
    </>
  );
}
