import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { DockviewReadyEvent, IDockviewPanelProps, DockviewApi } from 'dockview';
import { DockviewReact } from 'dockview';
import 'dockview/dist/styles/dockview.css';

import {
  clearSavedDockLayout,
  loadAppliedSizes,
  loadSavedDockLayout,
  saveDockLayout,
} from './dock-layout-persistence';
import type { EditorLayoutPanelVisibility } from './editor-layout-visibility';

// ─── Panel content context ────────────────────────────────────────────────────

interface PanelSlots {
  leftPanel: React.ReactNode;
  centerPanel: React.ReactNode;
  propertiesPanel: React.ReactNode;
  transport: React.ReactNode;
  timeline: React.ReactNode;
  playgroundPanel: React.ReactNode;
}

const PanelSlotsContext = createContext<PanelSlots>({
  leftPanel: null,
  centerPanel: null,
  propertiesPanel: null,
  transport: null,
  timeline: null,
  playgroundPanel: null,
});

// ─── Panel components ─────────────────────────────────────────────────────────

const ClipBinPanel: React.FC<IDockviewPanelProps> = () => {
  const { leftPanel } = useContext(PanelSlotsContext);
  return (
    <div className="dv-editor-panel dv-editor-panel--clipbin">{leftPanel}</div>
  );
};

const PlayerPanelComponent: React.FC<IDockviewPanelProps> = () => {
  const { centerPanel } = useContext(PanelSlotsContext);
  return (
    <div className="dv-editor-panel dv-editor-panel--player">{centerPanel}</div>
  );
};

const PropertiesPanelComponent: React.FC<IDockviewPanelProps> = () => {
  const { propertiesPanel } = useContext(PanelSlotsContext);
  return (
    <div className="dv-editor-panel dv-editor-panel--properties">
      <div className="editor-properties-wrapper">{propertiesPanel}</div>
    </div>
  );
};
const TimelinePanelComponent: React.FC<IDockviewPanelProps> = () => {
  const { transport, timeline } = useContext(PanelSlotsContext);
  return (
    <div className="dv-editor-panel dv-editor-panel--timeline">
      {transport}
      <div className="dv-editor-timeline-inner">{timeline}</div>
    </div>
  );
};

const PlaygroundPanelComponent: React.FC<IDockviewPanelProps> = () => {
  const { playgroundPanel } = useContext(PanelSlotsContext);
  return (
    <div className="dv-editor-panel dv-editor-panel--playground">{playgroundPanel}</div>
  );
};

const dockComponents: Record<string, React.FC<IDockviewPanelProps>> = {
  clipbin: ClipBinPanel,
  player: PlayerPanelComponent,
  // Older dock snapshots still contain this panel. The shell now owns chat.
  agent: () => null,
  properties: PropertiesPanelComponent,
  timeline: TimelinePanelComponent,
  playground: PlaygroundPanelComponent,
};

// ─── Props ────────────────────────────────────────────────────────────────────

export interface EditorLayoutProps {
  leftPanel: React.ReactNode;
  centerPanel: React.ReactNode;
  propertiesPanel: React.ReactNode;
  transport: React.ReactNode;
  timeline: React.ReactNode;
  /** Secondary scratch timeline — toggled via parent; not part of default layout. */
  playgroundPanel?: React.ReactNode;
  /** Fires when Dockview API is ready (e.g. to add optional panels). */
  onDockApiReady?: (api: DockviewApi) => void;

  panelVisibility: EditorLayoutPanelVisibility;
  /** From Settings. Applied when they change; in between, dividers stay where they were dragged. */
  mediaWidth: number;
  timelineHeight: number;
  /** Increment to apply both again, over dividers moved by hand. */
  sizesResetSeq?: number;

  /** Increment (e.g. parent `setSeq(s => s + 1)`) to clear DockView and restore default panels. */
  layoutResetSeq?: number;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function EditorLayout({
  leftPanel,
  centerPanel,
  propertiesPanel,
  transport,
  timeline,
  playgroundPanel = null,
  onDockApiReady,
  panelVisibility,
  mediaWidth,
  timelineHeight,
  sizesResetSeq = 0,
  layoutResetSeq = 0,
}: EditorLayoutProps) {
  const slots: PanelSlots = {
    leftPanel,
    centerPanel,
    propertiesPanel,
    transport,
    timeline,
    playgroundPanel,
  };

  const initialSizes = useRef({ mediaWidth, timelineHeight });
  initialSizes.current = { mediaWidth, timelineHeight };
  const [initialAppliedSizes] = useState(loadAppliedSizes);
  const appliedSizes = useRef(initialAppliedSizes);
  const appliedSizesResetSeq = useRef(sizesResetSeq);
  const appliedResetSeq = useRef(layoutResetSeq);
  const dockApiRef = useRef<DockviewApi | null>(null);
  const suppressPersistUntilRef = useRef(0);
  const [layoutReady, setLayoutReady] = useState(false);

  const markLayoutHydrating = useCallback((ms = 1200) => {
    suppressPersistUntilRef.current = Date.now() + ms;
  }, []);

  const applyEditorPanels = useCallback((api: DockviewApi) => {
    const { mediaWidth, timelineHeight } = initialSizes.current;
    // The first panel gets the whole height, whatever is asked for here, so both are set again once it is built.
    appliedSizes.current = {};
    api.addPanel({
      id: 'timeline',
      component: 'timeline',
      title: 'Timeline',
      initialHeight: timelineHeight,
      initialWidth: api.width || undefined,
      minimumHeight: 178,
    });

    api.addPanel({
      id: 'player',
      component: 'player',
      title: 'Preview',
      minimumWidth: 190,
      position: { direction: 'above', referencePanel: 'timeline' },
    });

    api.addPanel({
      id: 'clipbin',
      component: 'clipbin',
      title: 'Media',
      position: { direction: 'left', referencePanel: 'player' },
      initialWidth: mediaWidth,
      minimumWidth: 140,
      maximumWidth: 320,
    });

    api.addPanel({
      id: 'properties',
      component: 'properties',
      title: 'Inspector',
      position: { direction: 'right', referencePanel: 'player' },
      initialWidth: 190,
      minimumWidth: 160,
      maximumWidth: 280,
    });

    // createDockview() already called layout() before onReady; adding panels does not.
    queueMicrotask(() => {
      api.layout(api.width, api.height);
      requestAnimationFrame(() => {
        api.layout(api.width, api.height);
        suppressPersistUntilRef.current = Date.now() + 1200;
      });
    });
  }, []);

  const onReady = useCallback(
    (event: DockviewReadyEvent) => {
      const api = event.api;
      dockApiRef.current = api;
      onDockApiReady?.(api);
      markLayoutHydrating();

      const saved = loadSavedDockLayout();
      if (saved) {
        try {
          api.fromJSON(saved);
          api.getPanel('agent')?.api.close();
          api.getPanel('player')?.api.setTitle('Preview');
          api.getPanel('clipbin')?.api.setTitle('Media');
          api.getPanel('properties')?.api.setTitle('Inspector');
          queueMicrotask(() => {
            api.layout(api.width, api.height);
            requestAnimationFrame(() => {
              api.layout(api.width, api.height);
              markLayoutHydrating();
            });
          });
        } catch {
          api.clear();
          applyEditorPanels(api);
        }
      } else {
        applyEditorPanels(api);
      }

      setLayoutReady(true);
    },
    [applyEditorPanels, markLayoutHydrating, onDockApiReady]
  );

  useEffect(() => {
    if (layoutResetSeq === appliedResetSeq.current) return;
    const api = dockApiRef.current;
    if (!api) return;
    appliedResetSeq.current = layoutResetSeq;
    markLayoutHydrating();
    clearSavedDockLayout();
    api.clear();
    applyEditorPanels(api);
  }, [layoutResetSeq, applyEditorPanels, markLayoutHydrating]);

  /** Persist dock arrangement (splitter positions, group geometry) after user-driven changes. */
  useEffect(() => {
    if (!layoutReady) return;
    const api = dockApiRef.current;
    if (!api) return;

    let debounceTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleSave = () => {
      if (Date.now() < suppressPersistUntilRef.current) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (Date.now() < suppressPersistUntilRef.current) return;
        try {
          saveDockLayout(api.toJSON(), appliedSizes.current);
        } catch {
          /* ignore */
        }
      }, 450);
    };

    const disposable = api.onDidLayoutChange(() => {
      scheduleSave();
    });

    return () => {
      disposable.dispose();
      clearTimeout(debounceTimer);
    };
  }, [layoutReady]);

  const { media, transcript, timeline: showTimeline } = panelVisibility;
  useEffect(() => {
    const api = dockApiRef.current;
    if (!layoutReady || !api) return;
    const visibility: Record<string, boolean> = {
      clipbin: media,
      properties: transcript,
      timeline: showTimeline,
    };
    for (const group of api.groups) {
      const visible = group.panels.filter((panel) => visibility[panel.id] !== false);
      group.api.setVisible(visible.length > 0);
      if (visible.length && group.activePanel && !visible.includes(group.activePanel)) {
        visible[0].api.setActive();
      }
    }
  }, [layoutReady, layoutResetSeq, media, transcript, showTimeline]);

  /** A hidden panel cannot be resized, so its size waits until it is shown. */
  useEffect(() => {
    const api = dockApiRef.current;
    if (!layoutReady || !api) return;
    if (appliedSizesResetSeq.current !== sizesResetSeq) {
      appliedSizesResetSeq.current = sizesResetSeq;
      appliedSizes.current = {};
    }
    if (showTimeline && appliedSizes.current.timelineHeight !== timelineHeight) {
      api.getPanel('timeline')?.group.api.setSize({ height: timelineHeight });
      appliedSizes.current = { ...appliedSizes.current, timelineHeight };
    }
    if (media && appliedSizes.current.mediaWidth !== mediaWidth) {
      api.getPanel('clipbin')?.group.api.setSize({ width: mediaWidth });
      appliedSizes.current = { ...appliedSizes.current, mediaWidth };
    }
  }, [layoutReady, layoutResetSeq, sizesResetSeq, media, showTimeline, mediaWidth, timelineHeight]);

  return (
    <PanelSlotsContext.Provider value={slots}>
      <div className="editor-dock-root">
        <DockviewReact
          className="editor-dockview"
          components={dockComponents}
          onReady={onReady}
        />
      </div>
    </PanelSlotsContext.Provider>
  );
}
