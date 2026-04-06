import React, { useMemo } from 'react';
import type { StudioScene } from './studio-types';
import { useStudio } from './studio-store';
import { SceneCard } from './SceneCard';

function newScene(order: number): StudioScene {
  return {
    id: `scene_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    order,
    description: '',
    imagePrompt: '',
    cameraMotion: '',
    durationSeconds: 4,
    refIds: [],
    status: 'idle',
    activeVariationIndex: 0,
    variations: [],
  };
}

export const SceneList: React.FC = () => {
  const { state, dispatch } = useStudio();
  const sorted = useMemo(
    () => [...state.scenes].sort((a, b) => a.order - b.order),
    [state.scenes]
  );

  const addScene = () => {
    const order =
      state.scenes.length === 0 ? 0 : Math.max(...state.scenes.map((s) => s.order)) + 1;
    dispatch({ type: 'setScenes', scenes: [...state.scenes, newScene(order)] });
  };

  const move = (id: string, dir: -1 | 1) => {
    const list = [...sorted];
    const idx = list.findIndex((s) => s.id === id);
    const j = idx + dir;
    if (idx < 0 || j < 0 || j >= list.length) return;
    const a = list[idx];
    const b = list[j];
    const next = state.scenes.map((s) => {
      if (s.id === a.id) return { ...s, order: b.order };
      if (s.id === b.id) return { ...s, order: a.order };
      return s;
    });
    dispatch({ type: 'setScenes', scenes: next });
  };

  return (
    <div className="studio-panel__section">
      <div className="studio-panel__section-header">
        <span>Scenes ({sorted.length})</span>
        <button type="button" className="editor-storyboard-btn editor-storyboard-btn-primary" onClick={addScene}>
          + Add scene
        </button>
      </div>
      <div className="studio-panel__section-body">
        <div className="studio-scene-list">
          {sorted.length === 0 ? (
            <p style={{ fontSize: 13, opacity: 0.6, margin: 0 }}>
              No scenes yet. Add a scene manually or use the agent in Studio mode.
            </p>
          ) : (
            sorted.map((s, i) => (
              <div key={s.id}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.8 }}>
                    Scene {i + 1}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="editor-storyboard-btn studio-scene-nudge-btn"
                      disabled={i === 0}
                      onClick={() => move(s.id, -1)}
                      title="Move up"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="editor-storyboard-btn studio-scene-nudge-btn"
                      disabled={i === sorted.length - 1}
                      onClick={() => move(s.id, 1)}
                      title="Move down"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="editor-storyboard-btn"
                      onClick={() =>
                        dispatch({
                          type: 'setScenes',
                          scenes: state.scenes.filter((x) => x.id !== s.id),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
                <SceneCard scene={s} />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
