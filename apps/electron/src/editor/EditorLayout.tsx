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
  loadSavedDockLayout,
  saveDockLayout,
} from './dock-layout-persistence';
import type { EditorLayoutPanelVisibility } from './editor-layout-visibility';

// ─── Panel content context ────────────────────────────────────────────────────

interface PanelSlots {
  leftPanel: React.ReactNode;
  centerPanel: React.ReactNode;
  agentPanel: React.ReactNode;
  propertiesPanel: React.ReactNode;
  toolbar: React.ReactNode;
  transport: React.ReactNode;
  timeline: React.ReactNode;
  playgroundPanel: React.ReactNode;
}

const PanelSlotsContext = createContext<PanelSlots>({
  leftPanel: null,
  centerPanel: null,
  agentPanel: null,
  propertiesPanel: null,
  toolbar: null,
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

const AgentPanelComponent: React.FC<IDockviewPanelProps> = () => {
  const { agentPanel } = useContext(PanelSlotsContext);
  return (
    <div className="dv-editor-panel dv-editor-panel--agent">
      <div className="editor-chat-wrapper">{agentPanel}</div>
    </div>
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
  const { toolbar, transport, timeline } = useContext(PanelSlotsContext);
  return (
    <div className="dv-editor-panel dv-editor-panel--timeline">
      {toolbar}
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
  agent: AgentPanelComponent,
  properties: PropertiesPanelComponent,
  timeline: TimelinePanelComponent,
  playground: PlaygroundPanelComponent,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseInitialChatWidth(style?: React.CSSProperties): number {
  if (!style) return 280;
  const w = style.width;
  if (typeof w === 'number') return w;
  if (typeof w === 'string') {
    const n = parseInt(w, 10);
    if (!isNaN(n)) return n;
  }
  return 280;
}

/** Split legacy single “chat column” width into Agent + Properties dock panels. */
function splitSideColumnWidth(total: number): { agent: number; properties: number } {
  if (total <= 0) return { agent: 200, properties: 200 };
  const left = Math.floor(total / 2);
  const right = total - left;
  return {
    agent: Math.max(120, left),
    properties: Math.max(120, right),
  };
}

function parseInitialLeftPanelWidth(style?: React.CSSProperties): number {
  if (!style) return 220;
  const cols = style.gridTemplateColumns;
  if (typeof cols === 'string') {
    const n = parseInt(cols, 10);
    if (!isNaN(n)) return n;
  }
  return 220;
}

function parseInitialTimelineHeight(style?: React.CSSProperties): number {
  if (!style) return 200;
  const h = style.height;
  if (typeof h === 'number') return h;
  if (typeof h === 'string') {
    const n = parseInt(h, 10);
    if (!isNaN(n)) return n;
  }
  return 200;
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface EditorLayoutProps {
  leftPanel: React.ReactNode;
  centerPanel: React.ReactNode;
  agentPanel: React.ReactNode;
  propertiesPanel: React.ReactNode;
  toolbar: React.ReactNode;
  transport: React.ReactNode;
  timeline: React.ReactNode;
  /** Secondary scratch timeline — toggled via parent; not part of default layout. */
  playgroundPanel?: React.ReactNode;
  /** Fires when Dockview API is ready (e.g. to add optional panels). */
  onDockApiReady?: (api: DockviewApi) => void;

  /** Show/hide dock regions: AI (agent), Media (clips), Transcript (properties), Timeline. */
  panelVisibility: EditorLayoutPanelVisibility;

  // Legacy style props – used only to read initial panel sizes.
  /** Grid columns for media + preview row (e.g. `220px 1fr`). */
  topRowStyle?: React.CSSProperties;
  /** Combined width of Agent + Properties columns (split 50/50 initially). */
  chatColumnStyle?: React.CSSProperties;
  bottomAreaStyle?: React.CSSProperties;

  // Legacy no-op resize callbacks kept for API compatibility.
  onLeftPanelResizeStart?: (e: React.MouseEvent) => void;
  onChatResizeStart?: (e: React.MouseEvent) => void;
  onTimelineResizeStart?: (e: React.MouseEvent) => void;

  /** Increment (e.g. parent `setSeq(s => s + 1)`) to clear DockView and restore default panels. */
  layoutResetSeq?: number;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function EditorLayout({
  leftPanel,
  centerPanel,
  agentPanel,
  propertiesPanel,
  toolbar,
  transport,
  timeline,
  playgroundPanel = null,
  onDockApiReady,
  panelVisibility,
  topRowStyle,
  chatColumnStyle,
  bottomAreaStyle,
  layoutResetSeq = 0,
}: EditorLayoutProps) {
  const slots: PanelSlots = {
    leftPanel,
    centerPanel,
    agentPanel,
    propertiesPanel,
    toolbar,
    transport,
    timeline,
    playgroundPanel,
  };

  const initialChatTotalRef = useRef(parseInitialChatWidth(chatColumnStyle));
  const initialSplitRef = useRef(splitSideColumnWidth(initialChatTotalRef.current));
  const initialClipBinWidthRef = useRef(parseInitialLeftPanelWidth(topRowStyle));
  const initialTimelineHeightRef = useRef(parseInitialTimelineHeight(bottomAreaStyle));

  const dockApiRef = useRef<DockviewApi | null>(null);
  const suppressPersistUntilRef = useRef(0);
  const agentWidthRef = useRef(initialSplitRef.current.agent);
  const propertiesWidthRef = useRef(initialSplitRef.current.properties);
  const clipbinWidthRef = useRef(initialClipBinWidthRef.current);
  const timelineHeightRestoreRef = useRef(initialTimelineHeightRef.current);
  const panelVisibilityRef = useRef(panelVisibility);
  panelVisibilityRef.current = panelVisibility;
  const [layoutReady, setLayoutReady] = useState(false);

  const markLayoutHydrating = useCallback((ms = 1200) => {
    suppressPersistUntilRef.current = Date.now() + ms;
  }, []);

  const applyEditorPanels = useCallback((api: DockviewApi) => {
    const v = panelVisibilityRef.current;
    const split = splitSideColumnWidth(initialChatTotalRef.current);

    // Root grid is horizontal: first cell uses initialWidth (not initialHeight only).
    // Without width + follow-up layout(), the timeline row can end up with no space for tracks.
    const dockW = api.width;
    const th = initialTimelineHeightRef.current;
    const cw = initialClipBinWidthRef.current;
    api.addPanel({
      id: 'timeline',
      component: 'timeline',
      title: 'Timeline',
      initialHeight: v.timeline ? th : 0,
      initialWidth: dockW > 0 ? dockW : undefined,
      minimumHeight: v.timeline ? 160 : 0,
    });

    api.addPanel({
      id: 'player',
      component: 'player',
      title: 'Player',
      position: { direction: 'above', referencePanel: 'timeline' },
    });

    api.addPanel({
      id: 'clipbin',
      component: 'clipbin',
      title: 'Clips',
      position: { direction: 'left', referencePanel: 'player' },
      initialWidth: v.media ? cw : 0,
    });

    api.addPanel({
      id: 'properties',
      component: 'properties',
      title: 'Properties',
      position: { direction: 'left', referencePanel: 'clipbin' },
      initialWidth: v.transcript ? split.properties : 0,
    });

    api.addPanel({
      id: 'agent',
      component: 'agent',
      title: 'Agent',
      position: { direction: 'left', referencePanel: 'properties' },
      initialWidth: v.ai ? split.agent : 0,
    });

    const timeline = api.getPanel('timeline');
    const clipbin = api.getPanel('clipbin');
    const agent = api.getPanel('agent');
    const properties = api.getPanel('properties');
    if (!v.timeline && timeline) timeline.group.api.setSize({ height: 0 });
    if (!v.media && clipbin) clipbin.group.api.setSize({ width: 0 });
    if (!v.ai && agent) agent.group.api.setSize({ width: 0 });
    if (!v.transcript && properties) properties.group.api.setSize({ width: 0 });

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
          queueMicrotask(() => {
            api.layout(api.width, api.height);
            requestAnimationFrame(() => {
              api.layout(api.width, api.height);
              markLayoutHydrating();
            });
          });
        } catch {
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
    if (layoutResetSeq === 0) return;
    const api = dockApiRef.current;
    if (!api) return;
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
          saveDockLayout(api.toJSON());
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

  // Sync panel visibility → dock group sizes (clipbin / agent / properties widths, timeline height).
  useEffect(() => {
    if (!layoutReady || !dockApiRef.current) return;
    const api = dockApiRef.current;
    const clipbin = api.getPanel('clipbin');
    const agent = api.getPanel('agent');
    const properties = api.getPanel('properties');
    const timeline = api.getPanel('timeline');
    if (!clipbin || !agent || !properties || !timeline) return;

    const v = panelVisibility;
    const split = splitSideColumnWidth(initialChatTotalRef.current);

    if (v.media) {
      clipbin.group.api.setSize({ width: clipbinWidthRef.current || initialClipBinWidthRef.current });
    } else {
      clipbinWidthRef.current = clipbin.group.width || clipbinWidthRef.current;
      clipbin.group.api.setSize({ width: 0 });
    }

    if (v.ai) {
      agent.group.api.setSize({ width: agentWidthRef.current || split.agent });
    } else {
      agentWidthRef.current = agent.group.width || agentWidthRef.current;
      agent.group.api.setSize({ width: 0 });
    }

    if (v.transcript) {
      properties.group.api.setSize({ width: propertiesWidthRef.current || split.properties });
    } else {
      propertiesWidthRef.current = properties.group.width || propertiesWidthRef.current;
      properties.group.api.setSize({ width: 0 });
    }

    if (v.timeline) {
      timeline.group.api.setSize({
        height: timelineHeightRestoreRef.current || initialTimelineHeightRef.current,
      });
    } else {
      timelineHeightRestoreRef.current = timeline.group.height || timelineHeightRestoreRef.current;
      timeline.group.api.setSize({ height: 0 });
    }

    requestAnimationFrame(() => {
      api.layout(api.width, api.height);
    });
  }, [panelVisibility, layoutReady]);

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
