import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { StoryInputNodeData } from '../studio-types';
import { useStudioOptional } from '../studio-store';

export function StoryInputNode({ id, data, selected }: NodeProps) {
  const studio = useStudioOptional();
  const d = data as StoryInputNodeData;

  return (
    <div className={`studio-node studio-node--story ${selected ? 'studio-node--selected' : ''}`}>
      <div className="studio-node__header">
        <span className="studio-node__title">Story</span>
        {d.status === 'loading' ? <span className="studio-node__badge">Generating…</span> : null}
        {d.status === 'error' ? <span className="studio-node__badge studio-node__badge--error">Error</span> : null}
      </div>
      <textarea
        className="studio-node__textarea"
        rows={8}
        value={d.storyText}
        placeholder="e.g. Tom and Jerry short: …"
        onChange={(e) => studio?.updateNodeData(id, { storyText: e.target.value })}
        spellCheck
      />
      {d.errorMessage ? <p className="studio-node__error">{d.errorMessage}</p> : null}
      <div className="studio-node__actions">
        <button
          type="button"
          className="studio-node__btn studio-node__btn--primary"
          disabled={d.status === 'loading' || !d.storyText.trim()}
          onClick={() => void studio?.actions.decomposeStory(id)}
        >
          Decompose story
        </button>
      </div>
      <Handle type="source" position={Position.Right} id="out" className="studio-handle" />
    </div>
  );
}
