import React, { useMemo, useState } from 'react';
import type { StoryPlan } from './types';
import { SegmentCard } from './SegmentCard';
import { AgentChat } from './AgentChat';
import type { AgentTodoItem } from './AgentChat';
import { ChatMarkdown } from './ChatMarkdown';
import { relativePathFromWorkspace } from './workspace-path-utils';

interface StoryboardViewProps {
  storyPlan: StoryPlan | null;
  /** Rendered from the single workspace storyboard `.md` file (agent or Save Plan). */
  storyboardMarkdown: string | null;
  storyboardMarkdownPath: string | null;
  onRefreshStoryboardMarkdown: () => void;
  onUpdateStoryPlan: (plan: StoryPlan) => void;
  onApplyPlan: () => void;
  onClearPlan: () => void;
  onAnalyzeScript: (script: string, dryRun?: boolean) => void;
  onSaveStoryPlan: () => void | Promise<void>;
  streamingTodos: AgentTodoItem[];
  setStreamingTodos: React.Dispatch<React.SetStateAction<AgentTodoItem[]>>;
  streamingTodosRef: React.MutableRefObject<AgentTodoItem[]>;
  onTodoTurnComplete: (todos: AgentTodoItem[]) => void;
  onAgentTurnStart: () => void;
  onAgentChatClear: () => void;
  lastTodos: AgentTodoItem[] | null;
  workspaceFolder: string | null;
  spec: unknown;
  currentTime: number;
  agentMode: 'explore' | 'edit';
  onAgentModeChange: (mode: 'explore' | 'edit') => void;
  chatWidth: number;
  onChatResizeStart: (e: React.MouseEvent) => void;
}

export const StoryboardView: React.FC<StoryboardViewProps> = ({
  storyPlan,
  storyboardMarkdown,
  storyboardMarkdownPath,
  onRefreshStoryboardMarkdown,
  onUpdateStoryPlan,
  onApplyPlan,
  onClearPlan,
  onAnalyzeScript,
  onSaveStoryPlan,
  streamingTodos,
  setStreamingTodos,
  streamingTodosRef,
  onTodoTurnComplete,
  onAgentTurnStart,
  onAgentChatClear,
  lastTodos,
  workspaceFolder,
  spec,
  currentTime,
  agentMode,
  onAgentModeChange,
  chatWidth,
  onChatResizeStart,
}) => {
  const [checklistOpen, setChecklistOpen] = useState(true);
  const storyPathLabel = useMemo(() => {
    if (!storyboardMarkdownPath) return null;
    return workspaceFolder
      ? relativePathFromWorkspace(workspaceFolder, storyboardMarkdownPath)
      : storyboardMarkdownPath;
  }, [storyboardMarkdownPath, workspaceFolder]);
  const plan = storyPlan ?? {
    title: '',
    description: '',
    segments: [],
    sourcingSummary: null,
    updatedAt: 0,
  };

  const handleUpdateSegment = (segmentId: string, updates: Partial<StoryPlan['segments'][0]>) => {
    const next = {
      ...plan,
      segments: plan.segments.map((s) => (s.id === segmentId ? { ...s, ...updates } : s)),
      updatedAt: Date.now(),
    };
    onUpdateStoryPlan(next);
  };

  const handleRemoveSegment = (segmentId: string) => {
    const next = {
      ...plan,
      segments: plan.segments.filter((s) => s.id !== segmentId),
      updatedAt: Date.now(),
    };
    onUpdateStoryPlan(next);
  };

  const hasSourcedSegments = plan.segments.some(
    (s) => s.clip && (s.clip.source === 'workspace' || s.clip.source === 'pexels')
  );

  const checklistItems =
    streamingTodos.length > 0 ? streamingTodos : lastTodos && lastTodos.length > 0 ? lastTodos : [];
  const checklistLive = streamingTodos.length > 0;
  const showChecklist = checklistItems.length > 0;

  return (
    <div className="editor-storyboard-layout" role="region" aria-label="Storyboard view">
      <div
        className="editor-storyboard-chat"
        style={{ width: chatWidth, minWidth: 240, maxWidth: 600, flexShrink: 0 }}
      >
        <div
          className="editor-chat-resize-handle"
          onMouseDown={onChatResizeStart}
          role="separator"
          aria-label="Resize chat panel"
          title="Drag to resize chat"
        />
        <AgentChat
          workspaceFolder={workspaceFolder}
          spec={spec}
          currentTime={currentTime}
          agentMode={agentMode}
          onAgentModeChange={onAgentModeChange}
          streamingTodos={streamingTodos}
          setStreamingTodos={setStreamingTodos}
          streamingTodosRef={streamingTodosRef}
          onTodoTurnComplete={onTodoTurnComplete}
          onAgentTurnStart={onAgentTurnStart}
          onAgentChatClear={onAgentChatClear}
        />
      </div>
      <div className="editor-storyboard-main">
        <div className="editor-storyboard-canvas">
          <header className="editor-storyboard-canvas-header">
            <div className="editor-storyboard-canvas-header-fields">
              <input
                type="text"
                className="editor-storyboard-title"
                placeholder="Story title"
                value={plan.title}
                onChange={(e) => onUpdateStoryPlan({ ...plan, title: e.target.value, updatedAt: Date.now() })}
              />
              <input
                type="text"
                className="editor-storyboard-description"
                placeholder="Short description — what this video is about"
                value={plan.description}
                onChange={(e) =>
                  onUpdateStoryPlan({ ...plan, description: e.target.value, updatedAt: Date.now() })
                }
              />
            </div>
            <div className="editor-storyboard-canvas-actions">
              {plan.sourcingSummary && (
                <span className="editor-storyboard-status-chip" title="Sourcing summary">
                  {plan.sourcingSummary.fromWorkspace} ws · {plan.sourcingSummary.downloadedFromPexels} stock ·{' '}
                  {plan.sourcingSummary.needsManualSourcing} manual
                </span>
              )}
              <button
                type="button"
                className="editor-storyboard-btn"
                onClick={() => void onSaveStoryPlan()}
                title="Save plan as Markdown under workspace/plans/"
              >
                Save Plan
              </button>
              <button
                type="button"
                className="editor-storyboard-btn editor-storyboard-btn-primary"
                onClick={onApplyPlan}
                disabled={!hasSourcedSegments || plan.segments.length === 0}
                title="Add all sourced segments to the timeline"
              >
                Add to Timeline
              </button>
              <button
                type="button"
                className="editor-storyboard-btn"
                onClick={onClearPlan}
                title="Remove all segments and clear the plan"
              >
                Clear Plan
              </button>
            </div>
          </header>

          <section className="editor-storyboard-doc" aria-label="Story plan document">
            <div className="editor-storyboard-doc-toolbar">
              <span className="editor-storyboard-doc-title">Story plan (markdown)</span>
              {storyPathLabel && (
                <span className="editor-storyboard-doc-path" title={storyboardMarkdownPath ?? undefined}>
                  {storyPathLabel}
                </span>
              )}
              <button
                type="button"
                className="editor-storyboard-btn editor-storyboard-btn--small"
                onClick={onRefreshStoryboardMarkdown}
                title="Reload storyboard markdown from disk"
              >
                Refresh
              </button>
            </div>
            {storyboardMarkdown && storyboardMarkdown.trim() ? (
              <div className="editor-storyboard-doc-body">
                <ChatMarkdown className="editor-storyboard-doc-md">{storyboardMarkdown}</ChatMarkdown>
              </div>
            ) : (
              <p className="editor-storyboard-doc-empty">
                No storyboard markdown file found in this workspace yet. Ask the agent to create one (often named
                <code>*-storyboard.md</code>), use <strong>Save Plan</strong>, or click Refresh after a file appears on
                disk.
              </p>
            )}
          </section>

          {showChecklist && (
            <section
              className={`editor-storyboard-checklist${checklistLive ? ' editor-storyboard-checklist--live' : ''}`}
              aria-label="Production checklist"
            >
              <button
                type="button"
                className="editor-storyboard-checklist-toggle"
                onClick={() => setChecklistOpen((o) => !o)}
                aria-expanded={checklistOpen}
              >
                <span className="editor-storyboard-checklist-title">Production checklist</span>
                {checklistLive && (
                  <span className="editor-storyboard-checklist-live-badge" title="Agent is updating tasks">
                    Live
                  </span>
                )}
                <span className="editor-storyboard-checklist-chevron">{checklistOpen ? '▼' : '▶'}</span>
              </button>
              {checklistOpen && (
                <ul className="editor-storyboard-checklist-list">
                  {checklistItems.map((item, j) => (
                    <li
                      key={item.id ?? j}
                      className={`editor-storyboard-checklist-item${
                        item.status === 'completed' ? ' editor-storyboard-checklist-item--done' : ''
                      }`}
                    >
                      <span className="editor-storyboard-checklist-mark" aria-hidden>
                        {item.status === 'completed' ? '✓' : '○'}
                      </span>
                      <span className="editor-storyboard-checklist-text">{item.content ?? ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <div className="editor-storyboard-segments editor-storyboard-segments--canvas">
            <div className="editor-storyboard-segments-header">
              <span className="editor-storyboard-segments-title">Segments ({plan.segments.length})</span>
            </div>
            <div className="editor-storyboard-segments-list">
              {plan.segments.length === 0 ? (
                <div className="editor-storyboard-empty-canvas" role="note">
                  <p className="editor-storyboard-empty-canvas-title">Your story scratchpad</p>
                  <p className="editor-storyboard-empty-canvas-text">
                    Describe your idea, paste a script, or ask the agent to plan beats in the chat. The assistant
                    fills this panel with segments, titles, and clips as you iterate.
                  </p>
                </div>
              ) : (
                plan.segments.map((seg) => (
                  <SegmentCard
                    key={seg.id}
                    segment={seg}
                    workspaceFolder={workspaceFolder}
                    onUpdate={(updates) => handleUpdateSegment(seg.id, updates)}
                    onRemove={() => handleRemoveSegment(seg.id)}
                    onReSource={() =>
                      onAnalyzeScript(
                        `Re-source segment ${seg.id} with query: ${seg.searchQuery}. Find a clip and update the plan.`
                      )
                    }
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
