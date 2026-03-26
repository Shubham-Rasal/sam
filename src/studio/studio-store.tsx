import React, { createContext, useCallback, useContext } from 'react';
import type { StudioState, StudioScene, VideoBrief, StudioRef, StudioVoiceover } from './studio-types';
import { createDefaultStudioState } from './studio-types';

export type StudioPatch = Partial<StudioState> & {
  scenes?: StudioScene[];
};

export type StudioAction =
  | { type: 'replace'; state: StudioState }
  | { type: 'merge'; patch: StudioPatch }
  | { type: 'setRefs'; refs: StudioRef[] }
  | { type: 'setBrief'; brief: VideoBrief }
  | { type: 'setScenes'; scenes: StudioScene[] }
  | { type: 'patchScene'; id: string; patch: Partial<StudioScene> }
  | { type: 'setVoiceover'; voiceover: StudioVoiceover | null };

export function studioReducer(state: StudioState, action: StudioAction): StudioState {
  switch (action.type) {
    case 'replace':
      return action.state;
    case 'merge': {
      const p = action.patch;
      return {
        refs: p.refs ?? state.refs,
        brief: p.brief ? { ...state.brief, ...p.brief } : state.brief,
        scenes: p.scenes ?? state.scenes,
        voiceover: p.voiceover !== undefined ? p.voiceover : state.voiceover,
      };
    }
    case 'setRefs':
      return { ...state, refs: action.refs };
    case 'setBrief':
      return { ...state, brief: action.brief };
    case 'setScenes':
      return { ...state, scenes: action.scenes };
    case 'patchScene':
      return {
        ...state,
        scenes: state.scenes.map((s) => (s.id === action.id ? { ...s, ...action.patch } : s)),
      };
    case 'setVoiceover':
      return { ...state, voiceover: action.voiceover };
    default:
      return state;
  }
}

export { createDefaultStudioState };

const StudioStateContext = createContext<StudioState | null>(null);
const StudioDispatchContext = createContext<React.Dispatch<StudioAction> | null>(null);
const WorkspaceFolderContext = createContext<string | null>(null);

export function StudioContextProvider({
  workspaceFolder,
  state,
  dispatch,
  children,
}: {
  workspaceFolder: string | null;
  state: StudioState;
  dispatch: React.Dispatch<StudioAction>;
  children: React.ReactNode;
}) {
  return (
    <WorkspaceFolderContext.Provider value={workspaceFolder}>
      <StudioDispatchContext.Provider value={dispatch}>
        <StudioStateContext.Provider value={state}>{children}</StudioStateContext.Provider>
      </StudioDispatchContext.Provider>
    </WorkspaceFolderContext.Provider>
  );
}

export interface StudioContextValue {
  workspaceFolder: string | null;
  state: StudioState;
  dispatch: React.Dispatch<StudioAction>;
  mergeFromServer: (patch: StudioPatch) => void;
}

export function useStudio(): StudioContextValue {
  const state = useContext(StudioStateContext);
  const dispatch = useContext(StudioDispatchContext);
  const workspaceFolder = useContext(WorkspaceFolderContext);
  const mergeFromServer = useCallback((patch: StudioPatch) => {
    dispatch?.({ type: 'merge', patch });
  }, [dispatch]);
  if (state == null || dispatch == null) {
    throw new Error('useStudio must be used within StudioContextProvider');
  }
  return { state, dispatch, mergeFromServer, workspaceFolder };
}

export function useStudioOptional(): StudioContextValue | null {
  const state = useContext(StudioStateContext);
  const dispatch = useContext(StudioDispatchContext);
  const workspaceFolder = useContext(WorkspaceFolderContext);
  const mergeFromServer = useCallback((patch: StudioPatch) => {
    dispatch?.({ type: 'merge', patch });
  }, [dispatch]);
  if (state == null || dispatch == null) return null;
  return { state, dispatch, mergeFromServer, workspaceFolder };
}
