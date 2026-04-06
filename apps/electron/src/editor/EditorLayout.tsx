import React from 'react';

export interface EditorLayoutProps {
  /** Grid columns for media + preview row only (e.g. `220px 1fr`). */
  topRowStyle: React.CSSProperties;
  /** Width of the full-height chat column (left). */
  chatColumnStyle: React.CSSProperties;
  onLeftPanelResizeStart: (e: React.MouseEvent) => void;
  onChatResizeStart: (e: React.MouseEvent) => void;
  onTimelineResizeStart: (e: React.MouseEvent) => void;
  bottomAreaStyle: React.CSSProperties;
  leftPanel: React.ReactNode;
  centerPanel: React.ReactNode;
  /** Agent + properties; left column above the timeline. */
  chatPanel: React.ReactNode;
  toolbar: React.ReactNode;
  transport: React.ReactNode;
  timeline: React.ReactNode;
  chatCollapsed: boolean;
  onToggleChatCollapsed: () => void;
}

export function EditorLayout({
  topRowStyle,
  chatColumnStyle,
  onLeftPanelResizeStart,
  onChatResizeStart,
  onTimelineResizeStart,
  bottomAreaStyle,
  leftPanel,
  centerPanel,
  chatPanel,
  toolbar,
  transport,
  timeline,
  chatCollapsed,
  onToggleChatCollapsed,
}: EditorLayoutProps) {
  return (
    <div className="editor-body-with-chat">
      {/* Chat column — hidden when collapsed */}
      <div
        className={`editor-chat-column${chatCollapsed ? ' editor-chat-column--collapsed' : ''}`}
        style={chatCollapsed ? { width: 0, minWidth: 0 } : chatColumnStyle}
      >
        <div
          className="editor-chat-resize-handle"
          onMouseDown={onChatResizeStart}
          role="separator"
          aria-label="Resize chat panel"
          title="Drag to resize chat panel"
        />
        <div className="editor-chat-panel-inner">{chatPanel}</div>
      </div>

      {/* Toggle button — sits at the boundary between chat and main columns */}
      <button
        type="button"
        className={`editor-chat-toggle-btn${chatCollapsed ? ' editor-chat-toggle-btn--collapsed' : ''}`}
        onClick={onToggleChatCollapsed}
        title={chatCollapsed ? 'Show chat panel' : 'Hide chat panel'}
        aria-label={chatCollapsed ? 'Show chat panel' : 'Hide chat panel'}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          {chatCollapsed ? (
            /* chevron right → open */
            <path d="M4 2l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          ) : (
            /* chevron left → close */
            <path d="M8 2L4 6l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          )}
        </svg>
      </button>

      <div className="editor-main-column">
        <div className="editor-top-row" style={topRowStyle}>
          <div className="editor-left-panel editor-left-panel-resizable">
            <div
              className="editor-left-panel-resize-handle"
              onMouseDown={onLeftPanelResizeStart}
              role="separator"
              aria-label="Resize preview"
              title="Drag to resize preview"
            />
            {leftPanel}
          </div>
          <div className="editor-center-panel">{centerPanel}</div>
        </div>
        <div
          className="editor-timeline-resize-handle"
          onMouseDown={onTimelineResizeStart}
          role="separator"
          aria-label="Resize timeline"
          title="Drag to resize timeline"
        />
        <div className="editor-bottom-area" style={bottomAreaStyle}>
          {toolbar}
          {transport}
          {timeline}
        </div>
      </div>
    </div>
  );
}
