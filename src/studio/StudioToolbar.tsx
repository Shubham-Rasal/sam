import React from 'react';
import { useReactFlow } from '@xyflow/react';
import { useStudioOptional } from './studio-store';

export const StudioToolbar: React.FC = () => {
  const { fitView } = useReactFlow();
  const studio = useStudioOptional();

  return (
    <div className="studio-toolbar">
      <div className="studio-toolbar__group">
        <button type="button" className="studio-toolbar__btn" onClick={() => studio?.actions.addStoryNode()}>
          + Story node
        </button>
        <button
          type="button"
          className="studio-toolbar__btn studio-toolbar__btn--accent"
          onClick={() => void studio?.actions.runAllPipeline()}
        >
          Run pipeline
        </button>
        <button type="button" className="studio-toolbar__btn" onClick={() => fitView({ padding: 0.2 })}>
          Fit view
        </button>
      </div>
      {!studio?.workspaceFolder ? (
        <p className="studio-toolbar__hint">Open a workspace to save images and assemble video.</p>
      ) : null}
    </div>
  );
};
