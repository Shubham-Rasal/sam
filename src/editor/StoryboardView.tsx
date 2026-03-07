import React from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

const initialNodes: Node[] = [
  {
    id: 'coming-soon',
    type: 'default',
    position: { x: 250, y: 150 },
    data: { label: 'Coming soon' },
    style: {
      padding: '16px 24px',
      fontSize: '1rem',
      background: '#1e1e24',
      border: '1px solid #3f3f46',
      borderRadius: '8px',
      color: '#a1a1aa',
    },
  },
];

const initialEdges: Edge[] = [];

export const StoryboardView: React.FC = () => {
  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, , onEdgesChange] = useEdgesState(initialEdges);

  return (
    <div className="editor-storyboard">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.5}
        maxZoom={2}
      >
        <Background color="#2a2a2e" gap={16} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
};
