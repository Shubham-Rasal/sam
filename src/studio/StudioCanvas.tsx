import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  type Connection,
  ReactFlowProvider,
  type Edge,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './studio.css';

import { StudioContext, type StudioActions } from './studio-store';
import type {
  StudioEdge,
  StudioNode,
  StudioNodeData,
  StoryInputNodeData,
  SegmentNodeData,
  ImagePromptNodeData,
  ImageResultNodeData,
} from './studio-types';
import { StoryInputNode } from './nodes/StoryInputNode';
import { SegmentNode } from './nodes/SegmentNode';
import { ImagePromptNode } from './nodes/ImagePromptNode';
import { ImageResultNode } from './nodes/ImageNode';
import { VideoOutputNode } from './nodes/VideoOutputNode';
import { StudioToolbar } from './StudioToolbar';
import {
  createDefaultStudioNodes,
  hydrateStudioPaths,
  type StudioPersistedGraph,
} from './studio-persist';

const nodeTypes = {
  storyInput: StoryInputNode,
  segment: SegmentNode,
  imagePrompt: ImagePromptNode,
  imageResult: ImageResultNode,
  videoOutput: VideoOutputNode,
} satisfies NodeTypes;

const COL = 380;
const ROW = 240;

function buildInitialGraph(initial: StudioPersistedGraph | null | undefined): {
  nodes: StudioNode[];
  edges: StudioEdge[];
  characterNotes: string;
} {
  const getFileUrl = (p: string) =>
    typeof window !== 'undefined' && window.electronAPI?.getFileUrl
      ? window.electronAPI.getFileUrl(p)
      : '';
  if (initial?.nodes?.length) {
    return {
      nodes: hydrateStudioPaths(initial.nodes, getFileUrl),
      edges: initial.edges ?? [],
      characterNotes: initial.characterNotes ?? '',
    };
  }
  return {
    nodes: createDefaultStudioNodes(),
    edges: [],
    characterNotes: '',
  };
}

/** prompt-foo -> img-foo (paired nodes from decomposition / spawn) */
function promptIdToImageId(promptId: string): string {
  return promptId.replace(/^prompt/, 'img');
}

function StudioCanvasInner({
  workspaceFolder,
  initialGraph,
  onGraphChange,
}: {
  workspaceFolder: string | null;
  /** From project load only — not updated on every keystroke (see VideoEditor). */
  initialGraph: StudioPersistedGraph | null;
  onGraphChange?: (g: StudioPersistedGraph) => void;
}) {
  const init = useMemo(() => buildInitialGraph(initialGraph), [initialGraph]);
  const characterNotesRef = useRef(init.characterNotes);
  const nodesRef = useRef<StudioNode[]>([]);
  const edgesRef = useRef<StudioEdge[]>([]);
  /** Synchronous image payloads for pipeline save (avoids stale nodes after setState). */
  const latestImagePayloadRef = useRef<Map<string, { base64: string; mimeType: string }>>(new Map());
  /** Ignore first nodes/edges effect run (mount) so we do not mark the project dirty before any edit. */
  const graphChangeGenerationRef = useRef(0);

  const [nodes, setNodes, onNodesChange] = useNodesState<StudioNode>(init.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<StudioEdge>(init.edges);

  nodesRef.current = nodes;
  edgesRef.current = edges;

  useEffect(() => {
    if (!onGraphChange) return;
    graphChangeGenerationRef.current += 1;
    if (graphChangeGenerationRef.current < 2) return;
    const t = window.setTimeout(() => {
      onGraphChange({
        nodes,
        edges,
        characterNotes: characterNotesRef.current,
      });
    }, 450);
    return () => clearTimeout(t);
  }, [nodes, edges, onGraphChange]);

  const updateNodeData = useCallback(
    (id: string, patch: Partial<StudioNodeData>) => {
      setNodes((nds) =>
        nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } as StudioNodeData } : n))
      );
    },
    [setNodes]
  );

  const onConnect = useCallback(
    (params: Connection) => {
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            id: `e-${params.source}-${params.target}-${params.sourceHandle ?? 's'}-${params.targetHandle ?? 't'}`,
          },
          eds
        )
      );
    },
    [setEdges]
  );

  const decomposeStory = useCallback(
    async (nodeId: string): Promise<string[]> => {
      const api = window.electronAPI?.studio;
      if (!api) {
        updateNodeData(nodeId, {
          status: 'error',
          errorMessage: 'Studio API unavailable (Electron preload).',
        });
        return [];
      }

      const storyNode = nodesRef.current.find((n) => n.id === nodeId);
      if (!storyNode || storyNode.type !== 'storyInput') return [];
      const text = (storyNode.data as StoryInputNodeData).storyText.trim();
      if (!text) return [];

      updateNodeData(nodeId, { status: 'loading', errorMessage: undefined });

      try {
        const result = await api.generateStory(text);
        characterNotesRef.current = result.characterNotes ?? '';

        const base = Date.now();
        const segments = result.segments ?? [];

        const newNodes: StudioNode[] = [];
        const newEdges: Edge[] = [];
        const promptIds: string[] = [];

        segments.forEach((seg, i) => {
          const segId = `seg-${base}-${i}`;
          const promptId = `prompt-${base}-${i}`;
          const imgId = `img-${base}-${i}`;
          promptIds.push(promptId);

          newNodes.push(
            {
              id: segId,
              type: 'segment',
              position: { x: 40 + COL, y: 40 + i * ROW },
              data: {
                label: seg.title || `Scene ${i + 1}`,
                title: seg.title,
                description: seg.description,
                imagePrompt: seg.imagePrompt,
                status: 'idle',
              },
            },
            {
              id: promptId,
              type: 'imagePrompt',
              position: { x: 40 + COL * 2, y: 40 + i * ROW },
              data: {
                label: `Prompt ${i + 1}`,
                promptText: seg.imagePrompt,
                status: 'idle',
              },
            },
            {
              id: imgId,
              type: 'imageResult',
              position: { x: 40 + COL * 3, y: 40 + i * ROW },
              data: {
                label: `Image ${i + 1}`,
                previewUrl: null,
                mimeType: 'image/png',
                base64: null,
                savedPath: null,
                status: 'idle',
              },
            }
          );

          newEdges.push(
            { id: `e-${nodeId}-${segId}`, source: nodeId, target: segId, sourceHandle: 'out', targetHandle: 'in' },
            { id: `e-${segId}-${promptId}`, source: segId, target: promptId, sourceHandle: 'out', targetHandle: 'in' },
            { id: `e-${promptId}-${imgId}`, source: promptId, target: imgId, sourceHandle: 'out', targetHandle: 'in' }
          );
        });

        const videoId = `video-${base}`;
        const videoY = Math.max(40, ((segments.length - 1) * ROW) / 2 + 40);
        newNodes.push({
          id: videoId,
          type: 'videoOutput',
          position: { x: 40 + COL * 4, y: videoY },
          data: {
            label: 'Output',
            outputPath: null,
            previewUrl: null,
            status: 'idle',
          },
        });

        for (let i = 0; i < segments.length; i++) {
          const imgId = `img-${base}-${i}`;
          newEdges.push({
            id: `e-${imgId}-${videoId}`,
            source: imgId,
            target: videoId,
            sourceHandle: 'out',
            targetHandle: 'in',
          });
        }

        setNodes((prev) => {
          const stories = prev.filter((n) => n.type === 'storyInput');
          const updated = stories.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  data: {
                    ...(n.data as StoryInputNodeData),
                    status: 'done' as const,
                    errorMessage: undefined,
                  },
                }
              : n
          );
          return [...updated, ...newNodes] as StudioNode[];
        });

        setEdges(newEdges);
        return promptIds;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        updateNodeData(nodeId, { status: 'error', errorMessage: msg });
        return [];
      }
    },
    [setNodes, setEdges, updateNodeData]
  );

  const spawnPromptFromSegment = useCallback(
    (segmentId: string) => {
      const seg = nodesRef.current.find((n) => n.id === segmentId);
      if (!seg || seg.type !== 'segment') return;
      const d = seg.data as SegmentNodeData;
      const suffix = Date.now();
      const promptId = `prompt-extra-${suffix}`;
      const imgId = `img-extra-${suffix}`;
      setNodes((ns) => [
        ...ns,
        {
          id: promptId,
          type: 'imagePrompt',
          position: { x: seg.position.x + COL, y: seg.position.y + ROW },
          data: {
            label: 'Prompt',
            promptText: d.imagePrompt,
            status: 'idle',
          },
        },
        {
          id: imgId,
          type: 'imageResult',
          position: { x: seg.position.x + COL * 2, y: seg.position.y + ROW },
          data: {
            label: 'Image',
            previewUrl: null,
            mimeType: 'image/png',
            base64: null,
            savedPath: null,
            status: 'idle',
          },
        },
      ]);
      setEdges((es) => [
        ...es,
        {
          id: `e-${segmentId}-${promptId}`,
          source: segmentId,
          target: promptId,
          sourceHandle: 'out',
          targetHandle: 'in',
        },
        {
          id: `e-${promptId}-${imgId}`,
          source: promptId,
          target: imgId,
          sourceHandle: 'out',
          targetHandle: 'in',
        },
      ]);
    },
    [setNodes, setEdges]
  );

  const generateImageForPrompt = useCallback(
    async (promptNodeId: string) => {
      const api = window.electronAPI?.studio;
      if (!api) return;

      const promptNode = nodesRef.current.find((n) => n.id === promptNodeId);
      if (!promptNode || promptNode.type !== 'imagePrompt') return;
      const pdata = promptNode.data as ImagePromptNodeData;
      const promptText = pdata.promptText.trim();
      if (!promptText) return;

      const fromEdge = edgesRef.current.find((e) => e.source === promptNodeId)?.target;
      const imageNodeId = fromEdge ?? promptIdToImageId(promptNodeId);
      const imgNode = nodesRef.current.find((n) => n.id === imageNodeId);
      if (!imgNode || imgNode.type !== 'imageResult') {
        updateNodeData(promptNodeId, { status: 'error', errorMessage: 'Connect an image node to the right.' });
        return;
      }

      updateNodeData(promptNodeId, { status: 'loading', errorMessage: undefined });
      updateNodeData(imageNodeId, { status: 'loading', errorMessage: undefined });

      try {
        const styleRef = characterNotesRef.current;
        const { base64, mimeType } = await api.generateImage(promptText, styleRef || undefined);
        const previewUrl = `data:${mimeType};base64,${base64}`;
        updateNodeData(promptNodeId, { status: 'done' });
        latestImagePayloadRef.current.set(imageNodeId, { base64, mimeType });
        updateNodeData(imageNodeId, {
          status: 'done',
          base64,
          mimeType,
          previewUrl,
          errorMessage: undefined,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        updateNodeData(promptNodeId, { status: 'error', errorMessage: msg });
        updateNodeData(imageNodeId, { status: 'error', errorMessage: msg });
      }
    },
    [updateNodeData]
  );

  const saveImageToWorkspace = useCallback(
    async (imageNodeId: string) => {
      const api = window.electronAPI?.studio;
      if (!api || !workspaceFolder) return;

      const node = nodesRef.current.find((n) => n.id === imageNodeId);
      if (!node || node.type !== 'imageResult') return;
      const fromRef = latestImagePayloadRef.current.get(imageNodeId);
      const d = node.data as ImageResultNodeData;
      const base64 = fromRef?.base64 ?? d.base64;
      const mimeType = fromRef?.mimeType ?? d.mimeType;
      if (!base64) return;

      try {
        const { path: savedPath } = await api.writeStudioImage({
          workspaceFolder,
          base64,
          mimeType,
          fileName: `${node.id}.png`,
        });
        updateNodeData(imageNodeId, { savedPath });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        updateNodeData(imageNodeId, { status: 'error', errorMessage: msg });
      }
    },
    [workspaceFolder, updateNodeData]
  );

  const assembleVideo = useCallback(
    async (videoNodeId: string) => {
      const api = window.electronAPI?.studio;
      const editor = window.electronAPI?.editor;
      if (!api || !editor?.selectOutputPath) return;

      const incoming = edgesRef.current.filter((e) => e.target === videoNodeId);
      const imageIds = incoming.map((e) => e.source).filter(Boolean);

      const imageNodes = imageIds
        .map((id) => nodesRef.current.find((n) => n.id === id))
        .filter((n): n is StudioNode => !!n && n.type === 'imageResult')
        .sort((a, b) => a.position.y - b.position.y);

      updateNodeData(videoNodeId, { status: 'loading', errorMessage: undefined });

      try {
        const paths: string[] = [];
        for (const img of imageNodes) {
          const d = img.data as ImageResultNodeData;
          const fromRef = latestImagePayloadRef.current.get(img.id);
          let p = d.savedPath;
          const base64 = fromRef?.base64 ?? d.base64;
          const mimeType = fromRef?.mimeType ?? d.mimeType;
          if (!p && base64 && workspaceFolder) {
            const r = await api.writeStudioImage({
              workspaceFolder,
              base64,
              mimeType,
              fileName: `${img.id}.png`,
            });
            p = r.path;
            updateNodeData(img.id, { savedPath: p });
          }
          if (!p) {
            throw new Error('Each image needs generated pixels (and workspace to save) before export.');
          }
          paths.push(p);
        }

        if (paths.length === 0) {
          throw new Error('Connect at least one image node to the video node.');
        }

        const out = await editor.selectOutputPath();
        if (!out) {
          updateNodeData(videoNodeId, { status: 'idle' });
          return;
        }

        await api.assembleVideo(paths, out, { secondsPerImage: 3 });
        const previewUrl = window.electronAPI?.getFileUrl ? window.electronAPI.getFileUrl(out) : undefined;
        updateNodeData(videoNodeId, {
          status: 'done',
          outputPath: out,
          previewUrl: previewUrl ?? null,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        updateNodeData(videoNodeId, { status: 'error', errorMessage: msg });
      }
    },
    [workspaceFolder, updateNodeData]
  );

  const showVideoInFolder = useCallback(async (filePath: string) => {
    await window.electronAPI?.editor?.showItemInFolder?.(filePath);
  }, []);

  const addStoryNode = useCallback(() => {
    const id = `story-${Date.now()}`;
    setNodes((ns) => [
      ...ns,
      {
        id,
        type: 'storyInput',
        position: { x: 40 + Math.random() * 80, y: 40 + Math.random() * 80 },
        data: { label: 'Story', storyText: '', status: 'idle' },
      },
    ]);
  }, [setNodes]);

  const runAllPipeline = useCallback(async () => {
    const story = nodesRef.current.find((n) => n.type === 'storyInput');
    if (!story) return;

    const promptIds = await decomposeStory(story.id);
    if (promptIds.length === 0) return;

    for (const pid of promptIds) {
      await generateImageForPrompt(pid);
    }

    if (workspaceFolder) {
      for (const pid of promptIds) {
        await saveImageToWorkspace(promptIdToImageId(pid));
      }
    }

    const video = nodesRef.current.find((n) => n.type === 'videoOutput');
    if (video) {
      await assembleVideo(video.id);
    }
  }, [decomposeStory, generateImageForPrompt, saveImageToWorkspace, assembleVideo, workspaceFolder]);

  const actions: StudioActions = useMemo(
    () => ({
      decomposeStory,
      spawnPromptFromSegment,
      generateImageForPrompt,
      saveImageToWorkspace,
      assembleVideo,
      showVideoInFolder,
      addStoryNode,
      runAllPipeline,
    }),
    [
      decomposeStory,
      spawnPromptFromSegment,
      generateImageForPrompt,
      saveImageToWorkspace,
      assembleVideo,
      showVideoInFolder,
      addStoryNode,
      runAllPipeline,
    ]
  );

  const contextValue = useMemo(
    () => ({
      workspaceFolder,
      nodes,
      edges,
      setNodes,
      setEdges,
      onNodesChange,
      onEdgesChange,
      updateNodeData,
      characterNotesRef,
      actions,
    }),
    [
      workspaceFolder,
      nodes,
      edges,
      setNodes,
      setEdges,
      onNodesChange,
      onEdgesChange,
      updateNodeData,
      actions,
    ]
  );

  return (
    <StudioContext.Provider value={contextValue}>
      <div className="studio-canvas-root">
        <StudioToolbar />
        <div className="studio-flow">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            fitView
            minZoom={0.2}
            maxZoom={1.5}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} color="#333" />
            <Controls />
            <MiniMap maskColor="rgba(0,0,0,0.15)" className="studio-minimap" />
          </ReactFlow>
        </div>
      </div>
    </StudioContext.Provider>
  );
}

export const StudioCanvas: React.FC<{
  workspaceFolder: string | null;
  /** Set once per project load (parent remounts with `key`); live edits use internal state. */
  initialGraph: StudioPersistedGraph | null;
  onGraphChange?: (g: StudioPersistedGraph) => void;
}> = ({ workspaceFolder, initialGraph, onGraphChange }) => (
  <ReactFlowProvider>
    <StudioCanvasInner
      workspaceFolder={workspaceFolder}
      initialGraph={initialGraph}
      onGraphChange={onGraphChange}
    />
  </ReactFlowProvider>
);
