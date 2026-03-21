import React, { useEffect, useState } from 'react';
import type { EditSpec } from './types';
import { createDefaultTracks } from './spec-utils';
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
        onChange({
          ...parsed,
          tracks: Array.isArray(parsed.tracks) && parsed.tracks.length > 0 ? parsed.tracks : createDefaultTracks(),
          audioClips: Array.isArray(parsed.audioClips) ? parsed.audioClips : [],
        });
        setParseError(null);
      } else {
        setParseError('Spec must include clips, captions, and overlays arrays');
      }
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Invalid JSON — check syntax');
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
              {(spec.tracks?.length ?? 0) > 0 && (
                <section className="editor-spec-section">
                  <h4>Tracks ({(spec.tracks ?? []).length})</h4>
                  <ul>
                    {(spec.tracks ?? []).map((t) => (
                      <li key={t.id}>
                        {t.name ?? t.id} ({t.type})
                      </li>
                    ))}
                  </ul>
                </section>
              )}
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
                        {(c.position || c.align || c.fontSize) && (
                          <span className="editor-spec-meta">
                            {' '}
                            {[c.position, c.align, c.fontSize && `${c.fontSize}px`]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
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
                        {(o.position || o.align || o.fontSize) && (
                          <span className="editor-spec-meta">
                            {' '}
                            {[o.position, o.align, o.fontSize && `${o.fontSize}px`]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {((spec.audioClips ?? []).length > 0) && (
                <section className="editor-spec-section">
                  <h4>Audio ({(spec.audioClips ?? []).length})</h4>
                  <ul>
                    {(spec.audioClips ?? []).map((a) => (
                      <li key={a.id}>
                        <span className="editor-spec-clip-name">
                          {a.audioPath.split(/[/\\]/).pop()}
                        </span>
                        <span className="editor-spec-clip-time">
                          {formatTime(a.start)} – {formatTime(a.end)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {spec.defaultTransition && (
                <section className="editor-spec-section">
                  <h4>Transitions</h4>
                  <p className="editor-spec-meta">
                    {spec.defaultTransition.type} (
                    {spec.defaultTransition.durationSeconds ?? 0.5}s)
                  </p>
                </section>
              )}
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
