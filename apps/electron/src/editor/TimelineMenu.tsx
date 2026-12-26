import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type MenuEntry =
  | { type: 'item'; label: string; keys?: string; disabled?: boolean; danger?: boolean; run: () => void }
  | { type: 'choices'; label: string; choices: { label: string; active: boolean; run: () => void }[] }
  | { type: 'separator' };

interface TimelineMenuProps {
  x: number;
  y: number;
  entries: MenuEntry[];
  onClose: () => void;
}

/** Right-click menu. Rendered on the body so no panel can clip it, and kept inside the window. */
export function TimelineMenu({ x, y, entries, onClose }: TimelineMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({
      left: Math.max(4, Math.min(x, window.innerWidth - width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - height - 4)),
    });
  }, [x, y, entries.length]);

  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('mousedown', outside, true);
    window.addEventListener('wheel', outside, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('mousedown', outside, true);
      window.removeEventListener('wheel', outside, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  const pick = (run: () => void) => () => {
    onClose();
    run();
  };

  return createPortal(
    <div ref={ref} className="editor-timeline-context-menu" role="menu" aria-label="Timeline actions" style={pos}>
      {entries.map((entry, i) => {
        if (entry.type === 'separator') return <div key={i} className="editor-timeline-menu-separator" role="separator" />;
        if (entry.type === 'choices') {
          return (
            <div key={i} className="editor-timeline-menu-choices">
              <span>{entry.label}</span>
              {entry.choices.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  role="menuitemradio"
                  aria-checked={c.active}
                  className={c.active ? 'is-active' : ''}
                  onClick={pick(c.run)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          );
        }
        return (
          <button
            key={i}
            type="button"
            role="menuitem"
            className={entry.danger ? 'is-danger' : ''}
            disabled={entry.disabled}
            onClick={pick(entry.run)}
          >
            <span>{entry.label}</span>
            {entry.keys && <kbd>{entry.keys}</kbd>}
          </button>
        );
      })}
    </div>,
    document.body
  );
}
