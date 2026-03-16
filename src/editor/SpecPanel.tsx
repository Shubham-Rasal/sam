import React, { useEffect, useState } from 'react';
import type { EditSpec } from './types';
import { IconChevronDown, IconChevronRight, IconEye, IconCode } from './EditorIcons';

interface SpecPanelProps {
  spec: EditSpec;
  onChange: (spec: EditSpec) => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const SpecPanel: React.FC<SpecPanelProps> = ({ spec, onChange }) => {
  const [text, setText] = useState(JSON.stringify(spec, null, 2));
  const [parseError, setParseError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<'readable' | 'json'>('readable');

  useEffect(() => {
    setText(JSON.stringify(spec, null, 2));
  }, [spec]);

  const handleBlur = () => {
    try {
      const parsed = JSON.parse(text) as EditSpec;
      if (
        Array.isArray(parsed.clips) &&
        Array.isArray(parsed.captions) &&
        Array.isArray(parsed.overlays)
      ) {
        onChange(parsed);
        setParseError(null);
      } else {
        setParseError('Invalid structure: need clips, captions, overlays arrays');
      }
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Invalid JSON');
    }
  };

  return (
    <div className="editor-spec-panel">
      <div className="editor-spec-header">
        <h3
          className="editor-panel-title editor-panel-title-collapsible"
          onClick={() => setCollapsed((c) => !c)}
        >
          <span className="editor-spec-chevron">
            {collapsed ? <IconChevronRight /> : <IconChevronDown />}
          </span>
          Spec
        </h3>
        {!collapsed && (
          <div className="editor-spec-view-toggle">
            <button
              type="button"
              className={viewMode === 'readable' ? 'active' : ''}
              onClick={() => setViewMode('readable')}
            >
              <IconEye className="editor-spec-toggle-icon" />
              View
            </button>
            <button
              type="button"
              className={viewMode === 'json' ? 'active' : ''}
              onClick={() => setViewMode('json')}
            >
              <IconCode className="editor-spec-toggle-icon" />
              JSON
            </button>
          </div>
        )}
      </div>
      {!collapsed && (
        <>
          {viewMode === 'readable' ? (
            <div className="editor-spec-readable">
              <section className="editor-spec-section">
                <h4>Clips ({spec.clips.length})</h4>
                {spec.clips.length === 0 ? (
                  <p className="editor-spec-empty">No clips</p>
                ) : (
                  <ul>
                    {spec.clips.map((c) => (
                      <li key={c.id}>
                        <span className="editor-spec-clip-name">
                          {c.videoPath.split(/[/\\]/).pop()}
                        </span>
                        <span className="editor-spec-clip-time">
                          {formatTime(c.start)} – {formatTime(c.end)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="editor-spec-section">
                <h4>Captions ({spec.captions.length})</h4>
                {spec.captions.length === 0 ? (
                  <p className="editor-spec-empty">No captions</p>
                ) : (
                  <ul>
                    {spec.captions.map((c) => (
                      <li key={c.id}>
                        &quot;{c.text}&quot; ({formatTime(c.start)} – {formatTime(c.end)})
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="editor-spec-section">
                <h4>Overlays ({spec.overlays.length})</h4>
                {spec.overlays.length === 0 ? (
                  <p className="editor-spec-empty">No overlays</p>
                ) : (
                  <ul>
                    {spec.overlays.map((o) => (
                      <li key={o.id}>
                        {o.type}: &quot;{o.text}&quot; ({formatTime(o.start)} – {formatTime(o.end)})
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          ) : (
            <>
              <textarea
                className="editor-spec-textarea"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onBlur={handleBlur}
                spellCheck={false}
              />
              {parseError && (
                <p className="editor-spec-error">{parseError}</p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
