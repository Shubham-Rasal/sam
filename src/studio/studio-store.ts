import React, { createContext, useContext } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { OnEdgesChange, OnNodesChange } from '@xyflow/react';
import type { StudioEdge, StudioNode, StudioNodeData } from './studio-types';

export interface StudioActions {
  decomposeStory: (nodeId: string) => Promise<string[]>;
  spawnPromptFromSegment: (segmentId: string) => void;
  generateImageForPrompt: (promptNodeId: string) => Promise<void>;
  saveImageToWorkspace: (imageNodeId: string) => Promise<void>;
  assembleVideo: (videoNodeId: string) => Promise<void>;
  showVideoInFolder: (filePath: string) => Promise<void>;
  addStoryNode: () => void;
  runAllPipeline: () => Promise<void>;
}

export interface StudioContextValue {
  workspaceFolder: string | null;
  nodes: StudioNode[];
  edges: StudioEdge[];
  setNodes: Dispatch<SetStateAction<StudioNode[]>>;
  setEdges: Dispatch<SetStateAction<StudioEdge[]>>;
  onNodesChange: OnNodesChange<StudioNode>;
  onEdgesChange: OnEdgesChange<StudioEdge>;
  updateNodeData: (id: string, patch: Partial<StudioNodeData>) => void;
  characterNotesRef: React.MutableRefObject<string>;
  actions: StudioActions;
}

export const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const v = useContext(StudioContext);
  if (!v) {
    throw new Error('useStudio must be used within StudioProvider');
  }
  return v;
}

export function useStudioOptional(): StudioContextValue | null {
  return useContext(StudioContext);
}
