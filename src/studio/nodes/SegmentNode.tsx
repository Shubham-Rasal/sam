import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { SegmentNodeData } from '../studio-types';
import { useStudioOptional } from '../studio-store';

export function SegmentNode({ id, data, selected }: NodeProps) {
  const studio = useStudioOptional();
  const d = data as SegmentNodeData;

  return (
    <div className={`studio-node studio-node--segment ${selected ? 'studio-node--selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" className="studio-handle" />
      <div className="studio-node__header">
        <span className="studio-node__title">{d.title || 'Scene'}</span>
      </div>
      <p className="studio-node__body">{d.description}</p>
      <div className="studio-node__actions">
        <button type="button" className="studio-node__btn" onClick={() => studio?.actions.spawnPromptFromSegment(id)}>
          Add prompt node
        </button>
      </div>
      <Handle type="source" position={Position.Right} id="out" className="studio-handle" />
    </div>
  );
}
