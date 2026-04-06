import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { StudioScene } from './studio-types';
import { hydrateSceneVariationPaths } from './studio-types';
import { useStudio } from './studio-store';

export const SceneCard: React.FC<{ scene: StudioScene }> = ({ scene }) => {
  const { workspaceFolder, state, dispatch } = useStudio();
  const [refineOpen, setRefineOpen] = useState(false);

  const active =
    scene.variations[scene.activeVariationIndex] ?? scene.variations[0] ?? null;

  const runGenerate = useCallback(async () => {
    if (!workspaceFolder) return;
    const api = window.electronAPI?.studio as
      | {
          generateSceneImage?: (p: {
            workspaceFolder: string;
            sceneId: string;
            studioState: unknown;
          }) => Promise<{ scene?: StudioScene }>;
        }
      | undefined;
    if (!api?.generateSceneImage) return;
    dispatch({
      type: 'patchScene',
      id: scene.id,
      patch: { status: 'generating', errorMessage: undefined },
    });
    try {
      const { scene: updated } = await api.generateSceneImage({
        workspaceFolder,
        sceneId: scene.id,
        studioState: state,
      });
      if (updated) {
        dispatch({
          type: 'patchScene',
          id: scene.id,
          patch: hydrateSceneVariationPaths(updated as StudioScene),
        });
      }
    } catch (e) {
      dispatch({
        type: 'patchScene',
        id: scene.id,
        patch: {
          status: 'error',
          errorMessage: e instanceof Error ? e.message : String(e),
        },
      });
    }
  }, [workspaceFolder, scene.id, state, dispatch]);

  const runBatch = useCallback(async () => {
    if (!workspaceFolder) return;
    const api = window.electronAPI?.studio as
      | {
          generateImageBatch?: (p: {
            workspaceFolder: string;
            sceneId: string;
            count: number;
            studioState: unknown;
          }) => Promise<{ scene?: StudioScene }>;
        }
      | undefined;
    if (!api?.generateImageBatch) return;
    dispatch({
      type: 'patchScene',
      id: scene.id,
      patch: { status: 'generating', errorMessage: undefined },
    });
    try {
      const { scene: updated } = await api.generateImageBatch({
        workspaceFolder,
        sceneId: scene.id,
        count: 4,
        studioState: state,
      });
      if (updated) {
        dispatch({
          type: 'patchScene',
          id: scene.id,
          patch: hydrateSceneVariationPaths(updated as StudioScene),
        });
      }
    } catch (e) {
      dispatch({
        type: 'patchScene',
        id: scene.id,
        patch: {
          status: 'error',
          errorMessage: e instanceof Error ? e.message : String(e),
        },
      });
    }
  }, [workspaceFolder, scene.id, state, dispatch]);

  const toggleRef = (refId: string) => {
    const has = scene.refIds.includes(refId);
    const refIds = has ? scene.refIds.filter((x) => x !== refId) : [...scene.refIds, refId];
    dispatch({ type: 'patchScene', id: scene.id, patch: { refIds } });
  };

  return (
    <div className="studio-scene-card">
      <div className="studio-scene-card__row">
        <div className="studio-scene-thumb">
          {active ? (
            <img src={active.previewUrl} alt="" />
          ) : (
            <div className="studio-scene-thumb__placeholder">
              No image yet — generate from your brief and description.
            </div>
          )}
        </div>
        <div>
          <div className="studio-field">
            <label>Scene description</label>
            <textarea
              value={scene.description}
              onChange={(e) =>
                dispatch({
                  type: 'patchScene',
                  id: scene.id,
                  patch: { description: e.target.value },
                })
              }
              rows={3}
            />
          </div>
          <div className="studio-field" style={{ marginTop: 8 }}>
            <label>Camera motion</label>
            <input
              value={scene.cameraMotion}
              onChange={(e) =>
                dispatch({
                  type: 'patchScene',
                  id: scene.id,
                  patch: { cameraMotion: e.target.value },
                })
              }
              placeholder="e.g. slow dolly in, static wide"
            />
          </div>
          <div className="studio-field" style={{ marginTop: 8 }}>
            <label>Duration (seconds)</label>
            <input
              type="number"
              min={0.5}
              max={120}
              step={0.5}
              value={scene.durationSeconds}
              onChange={(e) =>
                dispatch({
                  type: 'patchScene',
                  id: scene.id,
                  patch: { durationSeconds: Math.max(0.5, Number(e.target.value) || 4) },
                })
              }
            />
          </div>
          {state.refs.length > 0 && (
            <div className="studio-ref-chips">
              <span style={{ fontSize: 11, opacity: 0.7, width: '100%' }}>References</span>
              {state.refs.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`studio-ref-chip ${scene.refIds.includes(r.id) ? 'on' : ''}`}
                  onClick={() => toggleRef(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {scene.variations.length > 1 && (
        <div className="studio-variations" role="tablist" aria-label="Variations">
          {scene.variations.map((v, i) => (
            <button
              key={`${v.savedPath}-${i}`}
              type="button"
              className={scene.activeVariationIndex === i ? 'active' : ''}
              onClick={() =>
                dispatch({
                  type: 'patchScene',
                  id: scene.id,
                  patch: { activeVariationIndex: i, status: 'done' },
                })
              }
              title={`Variation ${i + 1}`}
            >
              <img src={v.previewUrl} alt="" />
            </button>
          ))}
        </div>
      )}

      {scene.errorMessage ? (
        <p style={{ color: '#f87171', fontSize: 12, marginTop: 8 }}>{scene.errorMessage}</p>
      ) : null}

      <div className="studio-scene-actions">
        <button
          type="button"
          className="editor-storyboard-btn editor-storyboard-btn-primary"
          disabled={!workspaceFolder || scene.status === 'generating'}
          onClick={() => void runGenerate()}
        >
          {scene.status === 'generating' ? 'Generating…' : 'Generate'}
        </button>
        <button
          type="button"
          className="editor-storyboard-btn"
          disabled={!workspaceFolder || scene.status === 'generating'}
          onClick={() => void runBatch()}
        >
          4 variations
        </button>
        <button
          type="button"
          className="editor-storyboard-btn"
          disabled={!active || !workspaceFolder}
          onClick={() => setRefineOpen(true)}
        >
          Refine…
        </button>
      </div>

      {refineOpen && active ? (
        <RefineOverlay
          sceneId={scene.id}
          imagePath={active.savedPath}
          previewUrl={active.previewUrl}
          onClose={() => setRefineOpen(false)}
        />
      ) : null}
    </div>
  );
};

function RefineOverlay({
  sceneId,
  imagePath,
  previewUrl,
  onClose,
}: {
  sceneId: string;
  imagePath: string;
  previewUrl: string;
  onClose: () => void;
}) {
  const { workspaceFolder, dispatch, state } = useStudio();
  const [instruction, setInstruction] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const [brush, setBrush] = useState(18);
  const drawing = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = maskCanvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap) return;
      const maxW = Math.min(480, wrap.clientWidth || 480);
      const scale = maxW / img.width;
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
    };
    img.src = previewUrl;
  }, [previewUrl]);

  const paint = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = maskCanvasRef.current;
    if (!canvas || !drawing.current) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = brush;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'source-over';
    const last = lastPt.current;
    if (last) {
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, brush / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    lastPt.current = { x, y };
  };

  const submit = async () => {
    if (!workspaceFolder) return;
    const canvas = maskCanvasRef.current;
    if (!canvas) return;
    const maskDataUrl = canvas.toDataURL('image/png');
    const maskBase64 = maskDataUrl.split(',')[1] ?? '';
    const api = window.electronAPI?.studio as
      | {
          refineSceneImage?: (p: {
            workspaceFolder: string;
            sceneId: string;
            imagePath: string;
            maskBase64: string;
            maskMime: string;
            instruction: string;
            studioState: unknown;
          }) => Promise<{ scene?: StudioScene }>;
        }
      | undefined;
    if (!api?.refineSceneImage) return;
    dispatch({
      type: 'patchScene',
      id: sceneId,
      patch: { status: 'generating' },
    });
    try {
      const { scene: updated } = await api.refineSceneImage({
        workspaceFolder,
        sceneId,
        imagePath,
        maskBase64,
        maskMime: 'image/png',
        instruction: instruction.trim() || 'subtle polish',
        studioState: state,
      });
      if (updated) {
        dispatch({
          type: 'patchScene',
          id: sceneId,
          patch: hydrateSceneVariationPaths(updated as StudioScene),
        });
      }
      onClose();
    } catch (e) {
      dispatch({
        type: 'patchScene',
        id: sceneId,
        patch: {
          status: 'error',
          errorMessage: e instanceof Error ? e.message : String(e),
        },
      });
    }
  };

  return (
    <div className="studio-refine-backdrop" role="dialog" aria-modal>
      <div className="studio-refine-modal">
        <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Refine image</h3>
        <p style={{ fontSize: 12, opacity: 0.75, marginBottom: 8 }}>
          Paint white on the areas to change, then describe the edit.
        </p>
        <div className="studio-refine-tools">
          <label style={{ fontSize: 12 }}>
            Brush:{' '}
            <input
              type="range"
              min={4}
              max={48}
              value={brush}
              onChange={(e) => setBrush(Number(e.target.value))}
            />
          </label>
        </div>
        <img src={previewUrl} alt="" style={{ maxWidth: '100%', borderRadius: 8, marginBottom: 8 }} />
        <div className="studio-refine-canvas-wrap" ref={wrapRef}>
          <canvas
            ref={maskCanvasRef}
            onMouseDown={(e) => {
              drawing.current = true;
              lastPt.current = null;
              paint(e);
            }}
            onMouseUp={() => {
              drawing.current = false;
              lastPt.current = null;
            }}
            onMouseLeave={() => {
              drawing.current = false;
              lastPt.current = null;
            }}
            onMouseMove={(e) => {
              if (!drawing.current) return;
              paint(e);
            }}
          />
        </div>
        <div className="studio-field">
          <label>Instruction</label>
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="e.g. change jacket to deep red"
            rows={2}
          />
        </div>
        <div className="studio-scene-actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="editor-storyboard-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="editor-storyboard-btn editor-storyboard-btn-primary"
            onClick={() => void submit()}
          >
            Apply refine
          </button>
        </div>
      </div>
    </div>
  );
}
