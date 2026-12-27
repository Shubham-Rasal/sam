import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface PopoverProps {
  anchor: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Which edge of the anchor it lines up with. */
  align?: 'start' | 'end';
  width: number;
  label: string;
  children: React.ReactNode;
}

const GAP = 6;
const EDGE = 8;

/** A small panel that floats above everything, so no panel edge can cut it off. */
export function Popover({ anchor, onClose, align = 'start', width, label, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });

  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      if (!a) return;
      const above = a.top - GAP - EDGE;
      const below = window.innerHeight - a.bottom - GAP - EDGE;
      const up = below < Math.min(ref.current?.scrollHeight ?? 0, 240) && above > below;
      const left = align === 'start' ? a.left : a.right - width;
      setStyle({
        left: Math.max(EDGE, Math.min(left, window.innerWidth - width - EDGE)),
        maxHeight: Math.max(120, up ? above : below),
        ...(up ? { bottom: window.innerHeight - a.top + GAP } : { top: a.bottom + GAP }),
      });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor, align, width]);

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !anchor.current?.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        anchor.current?.focus();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
      const rows = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
      if (!rows.length) return;
      e.preventDefault();
      e.stopPropagation();
      const at = rows.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : at + (e.key === 'ArrowDown' ? 1 : -1);
      rows[(next + rows.length) % rows.length]?.focus();
    };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div ref={ref} className="sam-popover" role="dialog" aria-label={label} style={{ width, ...style }}>
      {children}
    </div>,
    document.body
  );
}
