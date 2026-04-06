import React, { useEffect, useMemo, useState } from 'react';
import type { Clip, EditSpec } from './types';
import { createDefaultTracks, getEditSpecDurationSeconds } from './spec-utils';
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

/** Human-readable duration (e.g. 1:05, 1:02:33 for long exports). */
function formatDurationClock(seconds: number): string {
  const t = Math.max(0, seconds);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const frac = Math.round((t % 1) * 100);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  const base = `${m}:${s.toString().padStart(2, '0')}`;
  return frac > 0 ? `${base}.${frac.toString().padStart(2, '0')}` : base;
}

function sourceDurationSeconds(c: Clip): number {
  return Math.max(0, c.end - c.start);
}

export const SpecPanel: React.FC<SpecPanelProps> = ({ spec, onChange }) => {
  const [text, setText] = useState(JSON.stringify(spec, null, 2));
  const [parseError, setParseError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<'readable' | 'json'>('readable');

  const trackLabel = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of spec.tracks ?? []) {
      m.set(t.id, t.name?.trim() || t.id);
    }
    return m;
  }, [spec.tracks]);

  const summary = useMemo(() => {
    const tracks = spec.tracks ?? [];
    const nVideo = tracks.filter((t) => t.type === 'video').length;
    const nAudio = tracks.filter((t) => t.type === 'audio').length;
    const nText = tracks.filter((t) => t.type === 'text').length;
    const compSec = getEditSpecDurationSeconds(spec);
    return {
      compSec,
      trackCount: tracks.length,
      nVideo,
      nAudio,
      nText,
      clipCount: spec.clips.length,
      audioClipCount: spec.audioClips?.length ?? 0,
      textClipCount: spec.textClips?.length ?? 0,
      captionCount: spec.captions.length,
      overlayCount: spec.overlays.length,
    };
  }, [spec]);

  /** No clips, audio, text, captions, or overlays — timeline is visually empty. */
  const hasNoTimelineContent =
    spec.clips.length === 0 &&
    (spec.audioClips?.length ?? 0) === 0 &&
    (spec.textClips?.length ?? 0) === 0 &&
    spec.captions.length === 0 &&
    spec.overlays.length === 0;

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
          Composition
        </h3>
        {!collapsed && (
          <div className="editor-spec-view-toggle">
            <button
              type="button"
              className={viewMode === 'readable' ? 'active' : ''}
              onClick={() => setViewMode('readable')}
            >
              <IconEye className="editor-spec-toggle-icon" />
              Summary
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
              <div className="editor-spec-summary" role="group" aria-label="Composition summary">
                <div className="editor-spec-summary-primary">
                  <span className="editor-spec-summary-label">Timeline length</span>
                  <span className="editor-spec-summary-value">{formatDurationClock(summary.compSec)}</span>
                </div>
                <ul className="editor-spec-summary-grid">
                  <li>
                    <span className="editor-spec-summary-k">Tracks</span>
                    <span className="editor-spec-summary-v">{summary.trackCount}</span>
                  </li>
                  <li>
                    <span className="editor-spec-summary-k">Video / audio / text tracks</span>
                    <span className="editor-spec-summary-v">
                      {summary.nVideo} · {summary.nAudio} · {summary.nText}
                    </span>
                  </li>
                  <li>
                    <span className="editor-spec-summary-k">Clips</span>
                    <span className="editor-spec-summary-v">{summary.clipCount}</span>
                  </li>
                  <li>
                    <span className="editor-spec-summary-k">Audio clips</span>
                    <span className="editor-spec-summary-v">{summary.audioClipCount}</span>
                  </li>
                  <li>
                    <span className="editor-spec-summary-k">Text clips</span>
                    <span className="editor-spec-summary-v">{summary.textClipCount}</span>
                  </li>
                  <li>
                    <span className="editor-spec-summary-k">Captions / overlays</span>
                    <span className="editor-spec-summary-v">
                      {summary.captionCount} · {summary.overlayCount}
                    </span>
                  </li>
                </ul>
              </div>

              {hasNoTimelineContent ? (
                <p className="editor-spec-empty editor-spec-empty--composition">
                  Timeline is empty. The JSON spec still includes default tracks and editor settings (below) — that is
                  normal until you add media.
                </p>
              ) : null}

              {(spec.tracks?.length ?? 0) > 0 &&
                (hasNoTimelineContent ? (
                  <section className="editor-spec-section">
                    <h4>Tracks</h4>
                    <p className="editor-spec-meta editor-spec-meta--block">
                      {summary.trackCount} default tracks ({summary.nVideo} video · {summary.nAudio} audio ·{' '}
                      {summary.nText} text) — no clips on the timeline yet.
                    </p>
                  </section>
                ) : (
                  <section className="editor-spec-section">
                    <h4>Tracks</h4>
                    <ul className="editor-spec-item-list">
                      {(spec.tracks ?? []).map((t) => (
                        <li key={t.id} className="editor-spec-item editor-spec-item--track">
                          <div className="editor-spec-item-row">
                            <span className="editor-spec-item-title">{t.name ?? t.id}</span>
                            <span className="editor-spec-chip editor-spec-chip--muted">{t.type}</span>
                          </div>
                          <p className="editor-spec-item-note">ID: {t.id}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}

              <section className="editor-spec-section">
                <h4>Video &amp; image clips ({spec.clips.length})</h4>
                {spec.clips.length === 0 ? (
                  <p className="editor-spec-empty">No media clips — add footage on the timeline to build a composition.</p>
                ) : (
                  <ul className="editor-spec-item-list">
                    {spec.clips.map((c) => (
                      <li key={c.id} className="editor-spec-item">
                        <div className="editor-spec-item-row">
                          <span className="editor-spec-clip-name" title={c.videoPath}>
                            {c.videoPath.split(/[/\\]/).pop()}
                          </span>
                          <span className="editor-spec-chip">
                            {c.mediaType === 'image' ? 'Image' : 'Video'}
                          </span>
                        </div>
                        <div className="editor-spec-item-meta">
                          <span>{trackLabel.get(c.trackId) ?? c.trackId}</span>
                          <span className="editor-spec-item-meta-sep" aria-hidden>
                            ·
                          </span>
                          <span>Timeline {formatTime(c.timelineStart)}</span>
                          <span className="editor-spec-item-meta-sep" aria-hidden>
                            ·
                          </span>
                          <span>Source trim {formatTime(c.start)} – {formatTime(c.end)}</span>
                          <span className="editor-spec-item-meta-sep" aria-hidden>
                            ·
                          </span>
                          <span>{formatDurationClock(sourceDurationSeconds(c))} selected</span>
                          {c.speed != null && c.speed !== 1 ? (
                            <>
                              <span className="editor-spec-item-meta-sep" aria-hidden>
                                ·
                              </span>
                              <span>{c.speed}× speed</span>
                            </>
                          ) : null}
                        </div>
                        <p className="editor-spec-item-note">Clip ID: {c.id}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {((spec.audioClips ?? []).length > 0) && (
                <section className="editor-spec-section">
                  <h4>Audio clips ({(spec.audioClips ?? []).length})</h4>
                  <ul className="editor-spec-item-list">
                    {(spec.audioClips ?? []).map((a) => (
                      <li key={a.id} className="editor-spec-item">
                        <div className="editor-spec-item-row">
                          <span className="editor-spec-clip-name" title={a.audioPath}>
                            {a.audioPath.split(/[/\\]/).pop()}
                          </span>
                          {a.linkedClipId ? (
                            <span className="editor-spec-chip">Linked</span>
                          ) : (
                            <span className="editor-spec-chip editor-spec-chip--muted">Standalone</span>
                          )}
                        </div>
                        <div className="editor-spec-item-meta">
                          <span>{trackLabel.get(a.trackId) ?? a.trackId}</span>
                          <span className="editor-spec-item-meta-sep" aria-hidden>
                            ·
                          </span>
                          <span>
                            {formatTime(a.start)} – {formatTime(a.end)} on timeline
                          </span>
                          {a.volume != null && a.volume !== 1 ? (
                            <>
                              <span className="editor-spec-item-meta-sep" aria-hidden>
                                ·
                              </span>
                              <span>Vol {Math.round(a.volume * 100)}%</span>
                            </>
                          ) : null}
                        </div>
                        <p className="editor-spec-item-note">ID: {a.id}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {((spec.textClips ?? []).length > 0) && (
                <section className="editor-spec-section">
                  <h4>Text clips ({(spec.textClips ?? []).length})</h4>
                  <ul className="editor-spec-item-list">
                    {(spec.textClips ?? []).map((tc) => (
                      <li key={tc.id} className="editor-spec-item">
                        <div className="editor-spec-item-row">
                          <span className="editor-spec-clip-name editor-spec-clip-name--multiline">
                            {tc.text.length > 120 ? `${tc.text.slice(0, 117)}…` : tc.text}
                          </span>
                          <span className="editor-spec-chip editor-spec-chip--muted">{tc.mode}</span>
                        </div>
                        <div className="editor-spec-item-meta">
                          <span>{trackLabel.get(tc.trackId) ?? tc.trackId}</span>
                          <span className="editor-spec-item-meta-sep" aria-hidden>
                            ·
                          </span>
                          <span>
                            {formatTime(tc.start)} – {formatTime(tc.end)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {spec.captions.length > 0 ? (
                <section className="editor-spec-section">
                  <h4>Captions ({spec.captions.length})</h4>
                  <ul className="editor-spec-item-list">
                    {spec.captions.map((c) => (
                      <li key={c.id} className="editor-spec-item">
                        <div className="editor-spec-item-row">
                          <span className="editor-spec-clip-name editor-spec-clip-name--multiline">
                            &ldquo;{c.text.length > 100 ? `${c.text.slice(0, 97)}…` : c.text}&rdquo;
                          </span>
                        </div>
                        <div className="editor-spec-item-meta">
                          <span>
                            {formatTime(c.start)} – {formatTime(c.end)}
                          </span>
                          {(c.position || c.align || c.fontSize) && (
                            <>
                              <span className="editor-spec-item-meta-sep" aria-hidden>
                                ·
                              </span>
                              <span className="editor-spec-meta">
                                {[c.position, c.align, c.fontSize && `${c.fontSize}px`]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {spec.overlays.length > 0 ? (
                <section className="editor-spec-section">
                  <h4>Overlays ({spec.overlays.length})</h4>
                  <ul className="editor-spec-item-list">
                    {spec.overlays.map((o) => (
                      <li key={o.id} className="editor-spec-item">
                        <div className="editor-spec-item-row">
                          <span className="editor-spec-chip editor-spec-chip--muted">{o.type}</span>
                          <span className="editor-spec-clip-name editor-spec-clip-name--multiline">
                            &ldquo;{o.text}&rdquo;
                          </span>
                        </div>
                        <div className="editor-spec-item-meta">
                          <span>
                            {formatTime(o.start)} – {formatTime(o.end)}
                          </span>
                          {(o.position || o.align || o.fontSize) && (
                            <>
                              <span className="editor-spec-item-meta-sep" aria-hidden>
                                ·
                              </span>
                              <span className="editor-spec-meta">
                                {[o.position, o.align, o.fontSize && `${o.fontSize}px`]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {spec.defaultTransition && (
                <section className="editor-spec-section">
                  <h4>{hasNoTimelineContent ? 'Editor defaults' : 'Default transition'}</h4>
                  <p className="editor-spec-meta editor-spec-meta--block">
                    {hasNoTimelineContent
                      ? `Default clip transition: ${spec.defaultTransition.type} · ${spec.defaultTransition.durationSeconds ?? 0.5}s (applies when you add clips)`
                      : `${spec.defaultTransition.type} · ${spec.defaultTransition.durationSeconds ?? 0.5}s`}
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
              {parseError && <p className="editor-spec-error">{parseError}</p>}
              <p className="editor-spec-json-hint">
                Invalid JSON will not apply. Blur the field to parse and commit changes.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
};
