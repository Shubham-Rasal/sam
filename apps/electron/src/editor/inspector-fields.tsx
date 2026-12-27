import React, { useRef, useState } from 'react';
import type { ClipCrop } from './types';

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const toPixels = (percent: number, size: number) => Math.round((percent / 100) * size);

export const toPercent = (pixels: number, size: number) => clamp((pixels / size) * 100, 0, 100);

interface InspectorSectionProps {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  defaultCollapsed?: boolean;
}

export const InspectorSection: React.FC<InspectorSectionProps> = ({ title, action, children, defaultCollapsed = false }) => {
  const storageKey = `inspector-section-collapsed:${title}`;
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      return stored !== null ? stored === 'true' : defaultCollapsed;
    } catch {
      return defaultCollapsed;
    }
  });

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(storageKey, String(next)); } catch {}
  };

  return (
    <section className="editor-inspector-group">
      <div
        className="editor-inspector-group-header"
        onClick={toggle}
        style={{ cursor: 'pointer', userSelect: 'none' }}
      >
        <h5 className="editor-inspector-group-title">{title}</h5>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {action}
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            style={{
              transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
              transition: 'transform 0.15s ease',
              opacity: 0.5,
              flexShrink: 0,
            }}
          >
            <path d="M1 3 L5 7 L9 3" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
      {!collapsed && <div className="editor-inspector-group-body">{children}</div>}
    </section>
  );
};

interface ClipPropertyRowProps {
  label: string;
  value: number | string;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  decimals?: number;
  disabled?: boolean;
  onChange?: (next: number) => void;
}

export const ClipPropertyRow: React.FC<ClipPropertyRowProps> = ({
  label,
  value,
  unit,
  step = 1,
  min,
  max,
  decimals = 0,
  disabled = false,
  onChange,
}) => {
  const numeric = typeof value === 'number';
  const editable = numeric && !disabled && onChange != null;
  /** Text being typed. Applied on Enter or blur, so half-typed numbers never reach the timeline. */
  const [draft, setDraft] = useState<string | null>(null);
  const scrub = useRef<{ x: number; from: number } | null>(null);
  const displayValue = typeof value === 'number' ? value.toFixed(decimals) : value;

  const apply = (next: number) => {
    if (!editable || Number.isNaN(next)) return;
    const rounded = Number(clamp(next, min ?? -Infinity, max ?? Infinity).toFixed(Math.max(decimals, 2)));
    if (rounded.toFixed(decimals) !== displayValue) onChange(rounded);
  };
  const applyDraft = () => {
    if (draft != null) apply(parseFloat(draft));
    setDraft(null);
  };

  return (
    <div className={`editor-property-row ${disabled ? 'is-disabled' : ''}`}>
      <div
        className={`editor-property-row-label${editable ? ' is-scrubbable' : ''}`}
        title={editable ? 'Drag to change' : undefined}
        onPointerDown={(e) => {
          if (!editable) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub.current = { x: e.clientX, from: value };
        }}
        onPointerMove={(e) => {
          if (scrub.current) apply(scrub.current.from + (e.clientX - scrub.current.x) * step * (e.shiftKey ? 10 : 1));
        }}
        onPointerUp={() => (scrub.current = null)}
        onPointerCancel={() => (scrub.current = null)}
      >
        {label}
      </div>
      <div className="editor-property-row-control">
        <div className="editor-property-input-shell">
          <input
            type="text"
            inputMode="decimal"
            aria-label={label}
            className="editor-property-input"
            value={draft ?? displayValue}
            disabled={!editable}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={applyDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                applyDraft();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setDraft(null);
              } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && numeric) {
                e.preventDefault();
                const typed = parseFloat(draft ?? '');
                const from = Number.isNaN(typed) ? value : typed;
                setDraft(null);
                apply(from + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
              }
            }}
          />
          {unit ? <span className="editor-property-unit">{unit}</span> : null}
        </div>
      </div>
    </div>
  );
};

const CROP_SIDES = ['left', 'right', 'top', 'bottom'] as const;

export const CropSection: React.FC<{ crop: ClipCrop | undefined; onChange: (crop: ClipCrop) => void }> = ({
  crop,
  onChange,
}) => {
  const full = { left: 0, right: 0, top: 0, bottom: 0, ...crop };
  return (
    <InspectorSection
      title="Crop"
      action={
        CROP_SIDES.some((side) => full[side] > 0) ? (
          <button
            type="button"
            className="editor-inspector-reset-btn"
            onClick={() => onChange({ left: 0, right: 0, top: 0, bottom: 0 })}
          >
            Reset
          </button>
        ) : null
      }
    >
      {CROP_SIDES.map((side) => (
        <ClipPropertyRow
          key={side}
          label={side[0].toUpperCase() + side.slice(1)}
          value={full[side]}
          unit="%"
          decimals={1}
          step={0.5}
          min={0}
          max={45}
          onChange={(next) => onChange({ ...full, [side]: clamp(next, 0, 45) })}
        />
      ))}
    </InspectorSection>
  );
};
