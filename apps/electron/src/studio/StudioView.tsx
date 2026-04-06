import React from 'react';
import type { EditSpec } from '../editor/types';
import type { AspectRatioId } from '../editor/types';
import { AgentChat, type AgentTodoItem } from '../editor/AgentChat';
import { StudioPanel } from './StudioPanel';
import './studio.css';

export const StudioView: React.FC<{
  workspaceFolder: string | null;
  spec: EditSpec;
  studioContext: unknown;
  onApplyStudioToTimeline: (next: EditSpec) => void;
  onAspectRatioFromStudio: (id: AspectRatioId) => void;
  chatWidth: number;
  onChatResizeStart: (e: React.MouseEvent) => void;
  currentTime: number;
  agentMode: 'explore' | 'edit' | 'studio';
  onAgentModeChange: (mode: 'explore' | 'edit' | 'studio') => void;
  streamingTodos: AgentTodoItem[];
  setStreamingTodos: React.Dispatch<React.SetStateAction<AgentTodoItem[]>>;
  streamingTodosRef: React.MutableRefObject<AgentTodoItem[]>;
  onTodoTurnComplete: (todos: AgentTodoItem[]) => void;
  onAgentTurnStart: () => void;
  onAgentChatClear: () => void;
  onWorkspaceMediaImport: () => void;
}> = ({
  workspaceFolder,
  spec,
  studioContext,
  onApplyStudioToTimeline,
  onAspectRatioFromStudio,
  chatWidth,
  onChatResizeStart,
  currentTime,
  agentMode,
  onAgentModeChange,
  streamingTodos,
  setStreamingTodos,
  streamingTodosRef,
  onTodoTurnComplete,
  onAgentTurnStart,
  onAgentChatClear,
  onWorkspaceMediaImport,
}) => {
  return (
    <div className="editor-storyboard-layout" role="region" aria-label="AI Studio">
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
          studioContext={studioContext}
          onWorkspaceMediaImport={onWorkspaceMediaImport}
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
          <StudioPanel
            spec={spec}
            onApplyToTimeline={onApplyStudioToTimeline}
            onAspectRatioChange={onAspectRatioFromStudio}
          />
        </div>
      </div>
    </div>
  );
};
