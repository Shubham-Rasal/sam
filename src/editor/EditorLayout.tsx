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
}: EditorLayoutProps) {
  return (
    <div className="editor-body-with-chat">
      <div className="editor-chat-column" style={chatColumnStyle}>
        <div
          className="editor-chat-resize-handle"
          onMouseDown={onChatResizeStart}
          role="separator"
          aria-label="Resize chat panel"
          title="Drag to resize chat panel"
        />
        <div className="editor-chat-panel-inner">{chatPanel}</div>
      </div>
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
