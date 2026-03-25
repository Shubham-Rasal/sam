import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { VideoOutputNodeData } from '../studio-types';
import { useStudioOptional } from '../studio-store';

export function VideoOutputNode({ id, data, selected }: NodeProps) {
  const studio = useStudioOptional();
  const d = data as VideoOutputNodeData;

  return (
    <div className={`studio-node studio-node--video ${selected ? 'studio-node--selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" className="studio-handle" isConnectable />
      <div className="studio-node__header">
        <span className="studio-node__title">Video output</span>
        {d.status === 'loading' ? <span className="studio-node__badge">FFmpeg…</span> : null}
        {d.status === 'done' ? <span className="studio-node__badge studio-node__badge--ok">Done</span> : null}
        {d.status === 'error' ? <span className="studio-node__badge studio-node__badge--error">Error</span> : null}
      </div>
      <div className="studio-node__video-wrap">
        {d.previewUrl ? (
          <video className="studio-node__video" src={d.previewUrl} controls muted playsInline />
        ) : (
          <div className="studio-node__placeholder">Connect image nodes, then assemble</div>
        )}
      </div>
      {d.outputPath ? (
        <p className="studio-node__path" title={d.outputPath}>
          {d.outputPath.split(/[/\\]/).pop()}
        </p>
      ) : null}
      {d.errorMessage ? <p className="studio-node__error">{d.errorMessage}</p> : null}
      <div className="studio-node__actions studio-node__actions--stack">
        <button
          type="button"
          className="studio-node__btn studio-node__btn--primary"
          disabled={d.status === 'loading'}
          onClick={() => void studio?.actions.assembleVideo(id)}
        >
          Assemble video
        </button>
        {d.outputPath ? (
          <button
            type="button"
            className="studio-node__btn"
            onClick={() => void studio?.actions.showVideoInFolder(d.outputPath!)}
          >
            Show in folder
          </button>
        ) : null}
      </div>
    </div>
  );
}
