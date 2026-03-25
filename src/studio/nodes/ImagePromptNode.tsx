import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { ImagePromptNodeData } from '../studio-types';
import { useStudioOptional } from '../studio-store';

export function ImagePromptNode({ id, data, selected }: NodeProps) {
  const studio = useStudioOptional();
  const d = data as ImagePromptNodeData;

  return (
    <div className={`studio-node studio-node--prompt ${selected ? 'studio-node--selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" className="studio-handle" />
      <div className="studio-node__header">
        <span className="studio-node__title">Image prompt</span>
        {d.status === 'loading' ? <span className="studio-node__badge">Imagen…</span> : null}
        {d.status === 'error' ? <span className="studio-node__badge studio-node__badge--error">Error</span> : null}
      </div>
      <textarea
        className="studio-node__textarea"
        rows={10}
        value={d.promptText}
        onChange={(e) => studio?.updateNodeData(id, { promptText: e.target.value })}
        spellCheck
      />
      {d.errorMessage ? <p className="studio-node__error">{d.errorMessage}</p> : null}
      <div className="studio-node__actions">
        <button
          type="button"
          className="studio-node__btn studio-node__btn--primary"
          disabled={d.status === 'loading' || !d.promptText.trim()}
          onClick={() => void studio?.actions.generateImageForPrompt(id)}
        >
          Generate image
        </button>
      </div>
      <Handle type="source" position={Position.Right} id="out" className="studio-handle" />
    </div>
  );
}
