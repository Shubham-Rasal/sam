import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ToolbarPanel } from '../ToolbarPanel';
import { TransportBar } from '../TransportBar';
import { DEFAULT_EDITOR_LAYOUT_PANEL_VISIBILITY } from '../editor-layout-visibility';
import { EditorLayout } from '../EditorLayout';
import {
  EditorProjectProvider,
  EditorPlaybackProvider,
  EditorSelectionProvider,
} from '../EditorContext';
import { createDefaultTracks } from '../spec-utils';
import type { EditSpec } from '../types';

const mockSpec: EditSpec = {
  tracks: createDefaultTracks(),
  clips: [],
  captions: [],
  overlays: [],
};

const mockProject = {
  spec: mockSpec,
  commit: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  canUndo: true,
  canRedo: false,
};

describe('extracted editor panels', () => {
  it('ToolbarPanel renders undo/redo inside project context', () => {
    render(
      <EditorProjectProvider value={mockProject}>
        <ToolbarPanel
          workspaceFolder="/tmp/proj"
          isSaving={false}
          lastSavedAt={null}
          onSave={vi.fn()}
          onOpenSettings={vi.fn()}
          onOpenSpec={vi.fn()}
        />
      </EditorProjectProvider>
    );
    expect(screen.getByTitle(/Undo/i)).toBeInTheDocument();
    expect(screen.getByTitle(/Redo/i)).toBeInTheDocument();
  });

  it('TransportBar renders timecode and playback controls', () => {
    render(
      <TransportBar
        currentTime={12.5}
        formatTimeDisplay={(s) => `t:${s}`}
        isEditingTimecode={false}
        timecodeInput=""
        onTimecodeChange={vi.fn()}
        onTimecodeKeyDown={vi.fn()}
        onTimecodeBlur={vi.fn()}
        onTimecodeClick={vi.fn()}
        isPlaying={false}
        onPlayPause={vi.fn()}
        onPrevFrame={vi.fn()}
        onNextFrame={vi.fn()}
        onSplitAtPlayhead={vi.fn()}
        onDuplicateClip={vi.fn()}
        canSplitAtPlayhead
        selectedClipId="c1"
        totalDuration={60}
        timelineZoom={1}
        onTimelineZoom={vi.fn()}
        onFitTimeline={vi.fn()}
        timelineZoomMin={0.25}
        timelineZoomMax={4}
        outputAudioGain={1}
        onOutputAudioGainChange={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /t:12\.5/ })).toBeInTheDocument();
    expect(screen.getByTitle(/Play \(Space\)/)).toBeInTheDocument();
  });

  it('EditorLayout renders with dockview and exposes panel content', () => {
    const { container } = render(
      <EditorPlaybackProvider
        value={{
          currentTime: 0,
          isPlaying: false,
          seek: vi.fn(),
          playPause: vi.fn(),
        }}
      >
        <EditorSelectionProvider
          value={{
            selectedClipId: null,
            selectedClipIds: new Set(),
            selectedTextClipId: null,
            selectedAudioClipId: null,
            selectedTrackId: null,
          }}
        >
          <EditorProjectProvider value={mockProject}>
            <EditorLayout
              panelVisibility={DEFAULT_EDITOR_LAYOUT_PANEL_VISIBILITY}
              chatColumnStyle={{ width: 200 }}
              topRowStyle={{ gridTemplateColumns: '1fr' }}
              onLeftPanelResizeStart={vi.fn()}
              onChatResizeStart={vi.fn()}
              onTimelineResizeStart={vi.fn()}
              bottomAreaStyle={{ height: 200 }}
              leftPanel={<div data-testid="left">L</div>}
              centerPanel={<div data-testid="center">C</div>}
              agentPanel={<div data-testid="agent">Agent</div>}
              propertiesPanel={<div data-testid="properties">Properties</div>}
              toolbar={<div data-testid="tb">toolbar</div>}
              transport={<div data-testid="tr">transport</div>}
              timeline={<div data-testid="tl">timeline</div>}
            />
          </EditorProjectProvider>
        </EditorSelectionProvider>
      </EditorPlaybackProvider>
    );
    // DockView root is rendered
    expect(container.querySelector('.editor-dock-root')).toBeTruthy();
    expect(screen.getByTestId('tb')).toHaveTextContent('toolbar');
    expect(screen.getByTestId('tr')).toHaveTextContent('transport');
    expect(screen.getByTestId('tl')).toHaveTextContent('timeline');
  });
});
