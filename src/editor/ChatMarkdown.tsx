import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const components = {
  p: ({ children }) => <p className="editor-chat-md-p">{children}</p>,
  ul: ({ children }) => <ul className="editor-chat-md-ul">{children}</ul>,
  ol: ({ children }) => <ol className="editor-chat-md-ol">{children}</ol>,
  li: ({ children }) => <li className="editor-chat-md-li">{children}</li>,
  code: ({ className, children, ...props }) => {
    const content = typeof children === 'string' ? children : String(children);
    const isBlock = (className?.startsWith('language-') ?? false) || content.includes('\n');
    if (isBlock) {
      return (
        <pre className="editor-chat-md-pre">
          <code className={className ?? ''} {...props}>
            {children}
          </code>
        </pre>
      );
    }
    return (
      <code className="editor-chat-md-inline" {...props}>
        {children}
      </code>
    );
  },
  pre: ({ children }) => <>{children}</>,
  strong: ({ children }) => <strong className="editor-chat-md-strong">{children}</strong>,
  em: ({ children }) => <em className="editor-chat-md-em">{children}</em>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="editor-chat-md-link">
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote className="editor-chat-md-blockquote">{children}</blockquote>
  ),
  h1: ({ children }) => <h1 className="editor-chat-md-h1">{children}</h1>,
  h2: ({ children }) => <h2 className="editor-chat-md-h2">{children}</h2>,
  h3: ({ children }) => <h3 className="editor-chat-md-h3">{children}</h3>,
  table: ({ children }) => (
    <div className="editor-chat-md-table-wrap">
      <table className="editor-chat-md-table">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="editor-chat-md-thead">{children}</thead>,
  tbody: ({ children }) => <tbody className="editor-chat-md-tbody">{children}</tbody>,
  tr: ({ children }) => <tr className="editor-chat-md-tr">{children}</tr>,
  th: ({ children }) => <th className="editor-chat-md-th">{children}</th>,
  td: ({ children }) => <td className="editor-chat-md-td">{children}</td>,
};

/** Normalize concatenated table rows (agent may output without newlines) */
function normalizeTableMarkdown(text: string): string {
  // Insert newline before separator row: | |----- -> |\n|-----
  let out = text.replace(/\|\s*\|(?=-)/g, '|\n|');
  // Insert newline after separator row: |-----|-----| | -> |-----|-----|\n|
  out = out.replace(/(\|(?:[-\s:]+\|)+)\s*\|/g, '$1\n|');
  return out;
}

interface ChatMarkdownProps {
  children: string;
  className?: string;
}

const ChatMarkdownInner: React.FC<ChatMarkdownProps> = ({ children, className }) => {
  const raw = typeof children === 'string' ? children : String(children ?? '');
  const text = normalizeTableMarkdown(raw);
  if (!text.trim()) return null;
  return (
    <div className={`editor-chat-md ${className ?? ''}`.trim()}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{text}</ReactMarkdown>
    </div>
  );
};

export const ChatMarkdown = React.memo(ChatMarkdownInner);
