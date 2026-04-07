import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconEye,
  IconEyeOff,
  IconFileText,
  IconFolder,
  IconLayoutGrid,
  IconLayers,
  IconRotateCcw,
  IconSparkles,
} from './EditorIcons';
import type { EditorLayoutPanelVisibility, LayoutPanelKey } from './editor-layout-visibility';
import { DEFAULT_EDITOR_LAYOUT_PANEL_VISIBILITY } from './editor-layout-visibility';

const MENU_MIN_W = 196;

const ROWS: { key: LayoutPanelKey; label: string; Icon: React.FC<React.SVGProps<SVGSVGElement>> }[] = [
  { key: 'ai', label: 'AI', Icon: IconSparkles },
  { key: 'media', label: 'Media', Icon: IconFolder },
  { key: 'transcript', label: 'Transcript', Icon: IconFileText },
  { key: 'timeline', label: 'Timeline', Icon: IconLayers },
];

export interface LayoutModifiersMenuProps {
  visibility: EditorLayoutPanelVisibility;
  onVisibilityChange: (next: EditorLayoutPanelVisibility) => void;
  /** Restore default DockView arrangement (splitters). */
  onResetDockLayout: () => void;
}

export function LayoutModifiersMenu({
  visibility,
  onVisibilityChange,
  onResetDockLayout,
}: LayoutModifiersMenuProps) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuPortalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    const trigger = triggerRef.current;
    if (!trigger) return;
    const r = trigger.getBoundingClientRect();
    const left = Math.min(r.right - MENU_MIN_W, window.innerWidth - MENU_MIN_W - 8);
    setMenuPos({ top: r.bottom + 6, left: Math.max(8, left) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t) || menuPortalRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const toggle = useCallback(
    (key: LayoutPanelKey) => {
      onVisibilityChange({ ...visibility, [key]: !visibility[key] });
    },
    [visibility, onVisibilityChange]
  );

  const resetAll = useCallback(() => {
    onVisibilityChange({ ...DEFAULT_EDITOR_LAYOUT_PANEL_VISIBILITY });
    onResetDockLayout();
    setOpen(false);
  }, [onVisibilityChange, onResetDockLayout]);

  const menu =
    open &&
    menuPos &&
    createPortal(
      <div
        ref={menuPortalRef}
        className="editor-layout-modifiers-menu editor-layout-modifiers-menu--fixed"
        style={{
          position: 'fixed',
          top: menuPos.top,
          left: menuPos.left,
          minWidth: MENU_MIN_W,
          zIndex: 12000,
        }}
        role="menu"
        aria-label="Layout modifiers"
      >
        <ul className="editor-layout-modifiers-list">
          {ROWS.map(({ key, label, Icon }) => {
            const on = visibility[key];
            return (
              <li key={key} className="editor-layout-modifiers-row">
                <button
                  type="button"
                  className="editor-layout-modifiers-eye"
                  role="menuitemcheckbox"
                  aria-checked={on}
                  title={on ? `Hide ${label}` : `Show ${label}`}
                  onClick={() => toggle(key)}
                >
                  {on ? (
                    <IconEye className="editor-layout-modifiers-eye-icon" />
                  ) : (
                    <IconEyeOff className="editor-layout-modifiers-eye-icon" />
                  )}
                </button>
                <span className="editor-layout-modifiers-cat-icon" aria-hidden>
                  <Icon className="editor-layout-modifiers-cat-svg" />
                </span>
                <span className="editor-layout-modifiers-label">{label}</span>
              </li>
            );
          })}
        </ul>
        <div className="editor-layout-modifiers-sep" role="separator" />
        <button type="button" className="editor-layout-modifiers-reset" onClick={resetAll}>
          <IconRotateCcw className="editor-layout-modifiers-reset-icon" />
          <span>Reset to default</span>
        </button>
      </div>,
      document.body
    );

  return (
    <div className="editor-layout-modifiers-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`editor-nav-icon-btn ${open ? 'editor-layout-modifiers-trigger--open' : ''}`}
        title="Layout & panels"
        aria-label="Layout and panel visibility"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
      >
        <IconLayoutGrid className="editor-nav-icon" />
      </button>
      {menu}
    </div>
  );
}
