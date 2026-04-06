import React, { useCallback, useState } from 'react';
import type { StudioRef } from './studio-types';
import { useStudio } from './studio-store';

function getLocalPathForFile(file: File): string {
  const api = window.electronAPI as { getPathForFile?: (f: File) => string } | undefined;
  if (typeof api?.getPathForFile === 'function') return api.getPathForFile(file);
  return (file as File & { path?: string }).path ?? '';
}

function generateRefId(): string {
  return `ref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const ReferencesPanel: React.FC<{ collapsed: boolean; onToggle: () => void }> = ({
  collapsed,
  onToggle,
}) => {
  const { workspaceFolder, state, dispatch } = useStudio();
  const [dragOver, setDragOver] = useState(false);

  const addPaths = useCallback(
    async (paths: string[]) => {
      if (!workspaceFolder || paths.length === 0) return;
      const api = window.electronAPI?.studio as
        | {
            saveReference?: (p: {
              workspaceFolder: string;
              sourcePath: string;
            }) => Promise<{ path: string; type: 'image' | 'video' }>;
          }
        | undefined;
      if (!api?.saveReference) return;
      const next: StudioRef[] = [...state.refs];
      for (const sourcePath of paths) {
        try {
          const res = await api.saveReference({ workspaceFolder, sourcePath });
          const base = sourcePath.split(/[/\\]/).pop() ?? 'ref';
          const label = base.replace(/\.[^.]+$/, '') || 'Reference';
          const url =
            typeof window.electronAPI?.getFileUrl === 'function'
              ? window.electronAPI.getFileUrl(res.path)
              : res.path;
          next.push({
            id: generateRefId(),
            label,
            path: res.path,
            previewUrl: url,
            type: res.type,
          });
        } catch (e) {
          console.warn('[ReferencesPanel] saveReference failed', e);
        }
      }
      dispatch({ type: 'setRefs', refs: next });
    },
    [workspaceFolder, state.refs, dispatch]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const files = Array.from(e.dataTransfer.files);
      const paths: string[] = [];
      for (const f of files) {
        const p = getLocalPathForFile(f);
        if (p) paths.push(p);
      }
      if (paths.length) void addPaths(paths);
    },
    [addPaths]
  );

  return (
    <div className="editor-storyboard-checklist">
      <button type="button" className="editor-storyboard-checklist-toggle" onClick={onToggle}>
        <span className="editor-storyboard-checklist-title">References ({state.refs.length})</span>
        <span className="editor-storyboard-checklist-chevron" aria-hidden>
          {collapsed ? '▶' : '▼'}
        </span>
      </button>
      {!collapsed && (
        <div className="studio-checklist-body">
          <div
            className={`studio-dropzone ${dragOver ? 'studio-dropzone--active' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
          >
            Drop images or video here, or paste paths from disk (Electron).
          </div>
          {state.refs.length > 0 && (
            <div className="studio-refs-grid" style={{ marginTop: 12 }}>
              {state.refs.map((r) => (
                <div key={r.id} className="studio-ref-card">
                  <button
                    type="button"
                    className="studio-ref-card__del"
                    title="Remove"
                    aria-label="Remove reference"
                    onClick={() =>
                      dispatch({
                        type: 'setRefs',
                        refs: state.refs.filter((x) => x.id !== r.id),
                      })
                    }
                  >
                    ×
                  </button>
                  {r.type === 'video' ? (
                    <video className="studio-ref-card__thumb" src={r.previewUrl} muted playsInline />
                  ) : (
                    <img className="studio-ref-card__thumb" src={r.previewUrl} alt="" />
                  )}
                  <input
                    className="studio-ref-card__label"
                    value={r.label}
                    onChange={(e) =>
                      dispatch({
                        type: 'setRefs',
                        refs: state.refs.map((x) =>
                          x.id === r.id ? { ...x, label: e.target.value } : x
                        ),
                      })
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
