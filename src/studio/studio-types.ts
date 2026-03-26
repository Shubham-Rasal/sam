import type { AspectRatioId } from '../editor/types';

export interface StudioRef {
  id: string;
  label: string;
  path: string;
  previewUrl: string;
  type: 'image' | 'video';
}

export interface VideoBrief {
  visualStyle: string;
  aspectRatio: AspectRatioId;
  platform: 'tiktok' | 'youtube' | 'instagram' | 'custom';
  durationSeconds: number;
  musicNotes: string;
  /** Visual bible from story decomposition (character consistency). */
  styleNotes?: string;
}

export type SceneStatus = 'idle' | 'generating' | 'done' | 'error';

export interface SceneVariation {
  savedPath: string;
  previewUrl: string;
}

export interface StudioScene {
  id: string;
  order: number;
  description: string;
  /** Prompt fragment for image generation. */
  imagePrompt?: string;
  cameraMotion: string;
  durationSeconds: number;
  refIds: string[];
  status: SceneStatus;
  activeVariationIndex: number;
  variations: SceneVariation[];
  errorMessage?: string;
}

export interface StudioVoiceover {
  scriptText: string;
  provider: 'gemini' | 'elevenlabs';
  voiceId: string;
  voiceName: string;
  savedPath: string | null;
  durationSeconds: number | null;
  status: SceneStatus;
  errorMessage?: string;
}

export interface StudioState {
  refs: StudioRef[];
  brief: VideoBrief;
  scenes: StudioScene[];
  voiceover: StudioVoiceover | null;
}

/** Serializable snapshot for project JSON (previewUrl omitted; rehydrated on load). */
export type StudioStatePersisted = Omit<StudioState, 'refs' | 'scenes'> & {
  refs: Array<Omit<StudioRef, 'previewUrl'>>;
  scenes: Array<Omit<StudioScene, 'variations'> & { variations: Array<Omit<SceneVariation, 'previewUrl'>> }>;
};

export function createDefaultVideoBrief(): VideoBrief {
  return {
    visualStyle: 'cinematic film',
    aspectRatio: '9:16',
    platform: 'tiktok',
    durationSeconds: 30,
    musicNotes: '',
    styleNotes: '',
  };
}

export function createDefaultStudioState(): StudioState {
  return {
    refs: [],
    brief: createDefaultVideoBrief(),
    scenes: [],
    voiceover: null,
  };
}

export function isValidStudioState(raw: unknown): raw is StudioStatePersisted {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.refs) || !Array.isArray(o.scenes)) return false;
  if (!o.brief || typeof o.brief !== 'object') return false;
  return true;
}

export function stripStudioStateForPersistence(state: StudioState): StudioStatePersisted {
  return {
    refs: state.refs.map(({ previewUrl: _p, ...r }) => r),
    brief: state.brief,
    scenes: state.scenes.map((s) => ({
      ...s,
      variations: s.variations.map(({ previewUrl: _pv, ...v }) => v),
    })),
    voiceover: state.voiceover,
  };
}

/** Fill previewUrl from disk paths after IPC (renderer only). */
export function hydrateSceneVariationPaths(scene: StudioScene): StudioScene {
  const get =
    typeof window !== 'undefined' && window.electronAPI?.getFileUrl
      ? window.electronAPI.getFileUrl.bind(window.electronAPI)
      : (p: string) => p;
  return {
    ...scene,
    variations: scene.variations.map((v) => ({
      ...v,
      previewUrl: v.previewUrl || get(v.savedPath),
    })),
  };
}

export function hydrateStudioState(
  persisted: StudioStatePersisted,
  fileUrl: (absolutePath: string) => string
): StudioState {
  return {
    refs: persisted.refs.map((r) => ({ ...r, previewUrl: fileUrl(r.path) })),
    brief: {
      ...persisted.brief,
      styleNotes: persisted.brief.styleNotes ?? '',
    },
    scenes: persisted.scenes.map((s) => ({
      ...s,
      variations: s.variations.map((v) => ({
        ...v,
        previewUrl: fileUrl(v.savedPath),
      })),
    })),
    voiceover: persisted.voiceover,
  };
}
