import React from 'react';
import type { AspectRatioId } from '../editor/types';
import type { VideoBrief } from './studio-types';
import { useStudio } from './studio-store';

const STYLES = ['Realistic film', 'Cinematic', 'Anime', 'Documentary', 'Commercial'];

export const VideoBriefPanel: React.FC<{ collapsed: boolean; onToggle: () => void }> = ({
  collapsed,
  onToggle,
}) => {
  const { state, dispatch } = useStudio();
  const b = state.brief;

  const patch = (partial: Partial<VideoBrief>) => {
    dispatch({ type: 'setBrief', brief: { ...b, ...partial } });
  };

  return (
    <div className="editor-storyboard-checklist">
      <button type="button" className="editor-storyboard-checklist-toggle" onClick={onToggle}>
        <span className="editor-storyboard-checklist-title">Video brief</span>
        <span className="editor-storyboard-checklist-chevron" aria-hidden>
          {collapsed ? '▶' : '▼'}
        </span>
      </button>
      {!collapsed && (
        <div className="studio-checklist-body">
          <div className="studio-field" style={{ marginBottom: 12 }}>
            <label htmlFor="studio-visual-style">Visual style</label>
            <input
              id="studio-visual-style"
              value={b.visualStyle}
              onChange={(e) => patch({ visualStyle: e.target.value })}
              placeholder="e.g. cinematic dusk lighting"
            />
            <div className="studio-pills" style={{ marginTop: 8 }}>
              {STYLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`studio-pill ${b.visualStyle === s ? 'active' : ''}`}
                  onClick={() => patch({ visualStyle: s })}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="studio-brief-grid">
            <div className="studio-field">
              <label>Aspect ratio</label>
              <div className="studio-pills">
                {(['9:16', '16:9', '1:1'] as AspectRatioId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`studio-pill ${b.aspectRatio === id ? 'active' : ''}`}
                    onClick={() => patch({ aspectRatio: id })}
                  >
                    {id}
                  </button>
                ))}
              </div>
            </div>
            <div className="studio-field">
              <label>Platform</label>
              <div className="studio-pills">
                {(
                  [
                    ['tiktok', 'TikTok'],
                    ['youtube', 'YouTube'],
                    ['instagram', 'Instagram'],
                    ['custom', 'Custom'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`studio-pill ${b.platform === id ? 'active' : ''}`}
                    onClick={() => patch({ platform: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="studio-field" style={{ marginTop: 12 }}>
            <label htmlFor="studio-duration">Target duration (seconds)</label>
            <input
              id="studio-duration"
              type="number"
              min={5}
              max={600}
              value={b.durationSeconds}
              onChange={(e) => patch({ durationSeconds: Math.max(5, Number(e.target.value) || 30) })}
            />
          </div>
          <div className="studio-field" style={{ marginTop: 12 }}>
            <label htmlFor="studio-music">Music / mood notes</label>
            <textarea
              id="studio-music"
              value={b.musicNotes}
              onChange={(e) => patch({ musicNotes: e.target.value })}
              placeholder="e.g. suspenseful strings, rising tempo"
            />
          </div>
          {b.styleNotes ? (
            <div className="studio-field" style={{ marginTop: 12 }}>
              <label>Style notes</label>
              <textarea value={b.styleNotes} readOnly rows={3} style={{ opacity: 0.85 }} />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
