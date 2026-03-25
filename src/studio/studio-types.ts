import type { Edge, Node } from '@xyflow/react';

export type StudioNodeType =
  | 'storyInput'
  | 'segment'
  | 'imagePrompt'
  | 'imageResult'
  | 'videoOutput';

export type NodeStatus = 'idle' | 'loading' | 'done' | 'error';

export interface StoryInputNodeData extends Record<string, unknown> {
  label: string;
  storyText: string;
  status: NodeStatus;
  errorMessage?: string;
}

export interface SegmentNodeData extends Record<string, unknown> {
  label: string;
  title: string;
  description: string;
  /** From decomposition — may feed image prompt node */
  imagePrompt: string;
  status: NodeStatus;
  errorMessage?: string;
}

export interface ImagePromptNodeData extends Record<string, unknown> {
  label: string;
  promptText: string;
  status: NodeStatus;
  errorMessage?: string;
}

export interface ImageResultNodeData extends Record<string, unknown> {
  label: string;
  /** data URL or empty before generation */
  previewUrl: string | null;
  mimeType: string;
  base64: string | null;
  savedPath: string | null;
  status: NodeStatus;
  errorMessage?: string;
}

export interface VideoOutputNodeData extends Record<string, unknown> {
  label: string;
  outputPath: string | null;
  previewUrl: string | null;
  status: NodeStatus;
  errorMessage?: string;
}

export type StudioNodeData =
  | StoryInputNodeData
  | SegmentNodeData
  | ImagePromptNodeData
  | ImageResultNodeData
  | VideoOutputNodeData;

export type StudioNode = Node<StudioNodeData, StudioNodeType>;

export type StudioEdge = Edge;
