import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { ImageResultNodeData } from '../studio-types';
import { useStudioOptional } from '../studio-store';

export function ImageResultNode({ id, data, selected }: NodeProps) {
  const studio = useStudioOptional();
  const d = data as ImageResultNodeData;

  return (
    <div className={`studio-node studio-node--image ${selected ? 'studio-node--selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" className="studio-handle" />
      <div className="studio-node__header">
        <span className="studio-node__title">Image</span>
        {d.status === 'loading' ? <span className="studio-node__badge">Rendering…</span> : null}
        {d.status === 'done' ? <span className="studio-node__badge studio-node__badge--ok">Ready</span> : null}
        {d.status === 'error' ? <span className="studio-node__badge studio-node__badge--error">Error</span> : null}
      </div>
      <div className="studio-node__image-wrap">
        {d.previewUrl ? (
          <img src={d.previewUrl} alt="" className="studio-node__image" />
        ) : (
          <div className="studio-node__placeholder">No image yet</div>
        )}
      </div>
      {d.savedPath ? (
        <p className="studio-node__path" title={d.savedPath}>
          {d.savedPath.split(/[/\\]/).pop()}
        </p>
      ) : null}
      {d.errorMessage ? <p className="studio-node__error">{d.errorMessage}</p> : null}
      <div className="studio-node__actions">
        <button
          type="button"
          className="studio-node__btn"
          disabled={!d.base64 || !studio?.workspaceFolder}
          onClick={() => void studio?.actions.saveImageToWorkspace(id)}
        >
          Save to workspace
        </button>
      </div>
      <Handle type="source" position={Position.Right} id="out" className="studio-handle" />
    </div>
  );
}
