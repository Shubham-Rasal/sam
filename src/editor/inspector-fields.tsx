import React from 'react';

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const toPixels = (percent: number, size: number) => Math.round((percent / 100) * size);

export const toPercent = (pixels: number, size: number) => clamp((pixels / size) * 100, 0, 100);

interface InspectorSectionProps {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}

export const InspectorSection: React.FC<InspectorSectionProps> = ({ title, action, children }) => (
  <section className="editor-inspector-group">
    <div className="editor-inspector-group-header">
      <h5 className="editor-inspector-group-title">{title}</h5>
      {action}
    </div>
    <div className="editor-inspector-group-body">{children}</div>
  </section>
);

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
  const displayValue = typeof value === 'number' ? value.toFixed(decimals) : value;

  return (
    <div className={`editor-property-row ${disabled ? 'is-disabled' : ''}`}>
      <div className="editor-property-row-label">{label}</div>
      <div className="editor-property-row-control">
        <div className="editor-property-input-shell">
          <input
            type={numeric ? 'number' : 'text'}
            className="editor-property-input"
            value={displayValue}
            min={min}
            max={max}
            step={step}
            disabled={disabled || !onChange || !numeric}
            onChange={(e) => {
              if (!numeric || !onChange) return;
              const next = parseFloat(e.target.value);
              if (!Number.isNaN(next)) onChange(next);
            }}
          />
          {unit ? <span className="editor-property-unit">{unit}</span> : null}
        </div>
        <div className="editor-property-actions" aria-hidden="true">
          <button type="button" className="editor-property-action-btn" disabled>
            ‹
          </button>
          <button type="button" className="editor-property-action-btn editor-property-action-btn-diamond" disabled>
            <span className="editor-property-diamond" />
          </button>
          <button type="button" className="editor-property-action-btn" disabled>
            ›
          </button>
        </div>
      </div>
    </div>
  );
};
