import type {
  ImageResultNodeData,
  StudioEdge,
  StudioNode,
  VideoOutputNodeData,
} from './studio-types';

export interface StudioPersistedGraph {
  nodes: StudioNode[];
  edges: StudioEdge[];
  /** Visual bible from last decomposition — restored for image continuity */
  characterNotes?: string;
}

/** Default graph when none is saved */
export function createDefaultStudioNodes(): StudioNode[] {
  return [
    {
      id: 'story-root',
      type: 'storyInput',
      position: { x: 40, y: 120 },
      data: {
        label: 'Story',
        storyText: '',
        status: 'idle',
      },
    },
  ];
}

/** Remove large / ephemeral fields before JSON project save */
export function stripStudioGraphForPersistence(g: StudioPersistedGraph): StudioPersistedGraph {
  return {
    characterNotes: g.characterNotes,
    edges: g.edges,
    nodes: g.nodes.map((node) => {
      if (node.type === 'imageResult') {
        const d = node.data as ImageResultNodeData;
        return {
          ...node,
          data: {
            ...d,
            base64: null,
            previewUrl: null,
          },
        };
      }
      if (node.type === 'videoOutput') {
        const d = node.data as VideoOutputNodeData;
        return {
          ...node,
          data: {
            ...d,
            previewUrl: null,
          },
        };
      }
      return node;
    }),
  };
}

/** Restore asset:// preview URLs from absolute paths after load */
export function hydrateStudioPaths(
  nodes: StudioNode[],
  getFileUrl: (absPath: string) => string
): StudioNode[] {
  return nodes.map((node) => {
    if (node.type === 'imageResult') {
      const d = node.data as ImageResultNodeData;
      if (d.savedPath) {
        try {
          return {
            ...node,
            data: {
              ...d,
              previewUrl: getFileUrl(d.savedPath),
              base64: null,
              status: d.status === 'loading' ? 'idle' : d.status,
            },
          };
        } catch {
          return node;
        }
      }
    }
    if (node.type === 'videoOutput') {
      const d = node.data as VideoOutputNodeData;
      if (d.outputPath) {
        try {
          return {
            ...node,
            data: {
              ...d,
              previewUrl: getFileUrl(d.outputPath),
              status: d.status === 'loading' ? 'idle' : d.status,
            },
          };
        } catch {
          return node;
        }
      }
    }
    return node;
  });
}

export function isValidPersistedGraph(raw: unknown): raw is StudioPersistedGraph {
  if (!raw || typeof raw !== 'object') return false;
  const g = raw as StudioPersistedGraph;
  return Array.isArray(g.nodes) && Array.isArray(g.edges);
}
