import React, { useCallback, useEffect, useRef, useState } from 'react';

interface PermissionRequest {
  permissionId: string;
  sessionId: string;
  title: string;
  type: string;
  metadata: Record<string, unknown>;
}

interface ToolActivity {
  tool: string;
  status: string;
  title: string;
}

interface TodoItem {
  id?: string;
  content?: string;
  status?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant' | 'tool';
  kind?: 'user' | 'assistant' | 'reasoning' | 'tool' | 'todo';
  text: string;
  toolName?: string;
  toolStatus?: string;
  toolInput?: Record<string, unknown>;
  todoItems?: TodoItem[];
}

interface AgentChatProps {
  workspaceFolder: string | null;
  spec?: unknown;
  currentTime?: number;
}

function MessageBlock({ msg }: { msg: ChatMessage }) {
  const kind = msg.kind ?? msg.role;
  if (kind === 'reasoning') {
    return (
      <details className="editor-prompt-message editor-prompt-message-reasoning">
        <summary>Thinking</summary>
        <pre className="editor-agent-reasoning-content">{msg.text}</pre>
      </details>
    );
  }
  if (kind === 'todo' && msg.todoItems?.length) {
    return (
      <div className="editor-prompt-message editor-prompt-message-todo">
        <div className="editor-agent-todos-title">To-do</div>
        <ul className="editor-agent-todos-list">
          {msg.todoItems.map((item, j) => (
            <li key={item.id ?? j}>
              <span className={item.status === 'completed' ? 'editor-agent-todo-done' : ''}>
                {item.status === 'completed' ? '✓' : '○'} {item.content ?? ''}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (kind === 'tool') {
    return (
      <div className="editor-prompt-message editor-prompt-message-tool">
        <span className="editor-agent-tool-badge">✓ {msg.toolName ?? msg.text}</span>
        {msg.toolInput && Object.keys(msg.toolInput).length > 0 && (
          <pre className="editor-agent-tool-input">{JSON.stringify(msg.toolInput, null, 2)}</pre>
        )}
      </div>
    );
  }
  return (
    <div
      className={`editor-prompt-message editor-prompt-message-${msg.role}${msg.role === 'tool' ? ' editor-prompt-message-tool' : ''}`}
    >
      {msg.text}
    </div>
  );
}

const AgentChatInner: React.FC<AgentChatProps> = ({ workspaceFolder, spec = {}, currentTime = 0 }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [streamingReasoning, setStreamingReasoning] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [pendingPermission, setPendingPermission] = useState<PermissionRequest | null>(null);
  const [activeTools, setActiveTools] = useState<ToolActivity[]>([]);
  const [streamingTodos, setStreamingTodos] = useState<TodoItem[]>([]);
  const sessionIdRef = useRef(`session_${Date.now()}`);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, streamingReasoning, activeTools, streamingTodos]);

  // Load chat history from OpenCode session on mount
  useEffect(() => {
    const api = window.electronAPI?.agent;
    if (!api?.fetchHistory) return;
    api.fetchHistory(workspaceFolder).then(({ messages }) => {
      setMessages(
        messages.map((m) => ({
          role: m.role,
          kind: m.role === 'tool' ? 'tool' : undefined,
          text: m.text,
          toolName: m.toolName,
        }))
      );
    }).catch(() => {
      // No history or error — start with empty chat
    });
  }, [workspaceFolder]);

  useEffect(() => {
    const api = window.electronAPI?.agent;
    if (!api) return;

    const unsubDelta = api.onStreamDelta?.((data) => {
      const delta = data.delta ?? data.text ?? '';
      if (data.kind === 'reasoning') {
        setStreamingReasoning((prev) => prev + delta);
      } else {
        setStreamingText((prev) => prev + delta);
      }
    });

    const unsubPart = api.onPart?.((data) => {
      if (data.type === 'reasoning' && data.text) {
        setMessages((m) => [...m, { role: 'assistant', kind: 'reasoning', text: data.text! }]);
      }
    });

    const unsubTodo = api.onTodo?.((data) => {
      if (data.items?.length) {
        setStreamingTodos(data.items);
      }
    });

    const unsubDone = api.onDone?.(() => {
      setIsRunning(false);
      setActiveTools([]);
      setStreamingReasoning((prev) => {
        if (prev) {
          setMessages((m) => [...m, { role: 'assistant', kind: 'reasoning', text: prev }]);
        }
        return '';
      });
      setStreamingTodos((prev) => {
        if (prev.length) {
          setMessages((m) => [...m, { role: 'assistant', kind: 'todo', text: '', todoItems: prev }]);
        }
        return [];
      });
      setStreamingText((prev) => {
        if (prev) {
          setMessages((m) => [...m, { role: 'assistant', text: prev }]);
        }
        return '';
      });
    });

    const unsubError = api.onError?.((data) => {
      setIsRunning(false);
      setActiveTools([]);
      setStreamingTodos([]);
      setMessages((m) => [...m, { role: 'assistant', text: `Error: ${data.error}` }]);
      setStreamingText('');
      setStreamingReasoning('');
    });

    const unsubTool = api.onTool?.((data) => {
      if (data.status === 'running') {
        setActiveTools((prev) => {
          const existing = prev.findIndex((t) => t.tool === data.tool);
          if (existing >= 0) {
            const next = [...prev];
            next[existing] = { tool: data.tool, status: data.status, title: data.title };
            return next;
          }
          return [...prev, { tool: data.tool, status: data.status, title: data.title }];
        });
      } else if (data.status === 'completed' || data.status === 'error') {
        setActiveTools((prev) => prev.filter((t) => t.tool !== data.tool));
        if (data.status === 'completed') {
          setMessages((m) => [
            ...m,
            { role: 'tool', kind: 'tool', text: `✓ ${data.title}`, toolName: data.tool, toolStatus: 'completed', toolInput: data.input },
          ]);
        }
      }
    });

    const unsubPermission = api.onPermissionPending?.((data) => {
      setPendingPermission(data);
    });

    return () => {
      unsubDelta?.();
      unsubPart?.();
      unsubTodo?.();
      unsubDone?.();
      unsubError?.();
      unsubTool?.();
      unsubPermission?.();
    };
  }, []);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const prompt = inputRef.current?.value?.trim() ?? '';
      if (!prompt || prompt.length < 2) return;
      if (!window.electronAPI?.agent?.send) return;

      if (inputRef.current) inputRef.current.value = '';
      setMessages((prev) => [...prev, { role: 'user', text: prompt }]);
      setStreamingText('');
      setStreamingReasoning('');
      setStreamingTodos([]);
      setActiveTools([]);
      setIsRunning(true);

      try {
        await window.electronAPI.agent.send({
          prompt,
          sessionId: sessionIdRef.current,
          spec,
          currentTime,
          workspaceFolder,
        });
      } catch (err) {
        setIsRunning(false);
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: `Failed: ${err instanceof Error ? err.message : String(err)}` },
        ]);
      } finally {
        setIsRunning(false);
      }
    },
    [workspaceFolder, spec, currentTime]
  );

  const handleNewChat = useCallback(() => {
    sessionIdRef.current = `session_${Date.now()}`;
    window.electronAPI?.agent?.newSession?.(sessionIdRef.current);
    setMessages([]);
    setStreamingText('');
    setStreamingReasoning('');
    setStreamingTodos([]);
    setActiveTools([]);
    setPendingPermission(null);
  }, []);

  const handleCancel = useCallback(() => {
    window.electronAPI?.agent?.cancel?.();
  }, []);

  const handlePermissionResponse = useCallback(
    (response: 'once' | 'always' | 'reject') => {
      if (!pendingPermission) return;
      window.electronAPI?.agent?.permissionResponse?.({
        sessionId: pendingPermission.sessionId,
        permissionId: pendingPermission.permissionId,
        response,
      });
      setPendingPermission(null);
    },
    [pendingPermission]
  );

  return (
    <div className="editor-prompt-chat editor-agent-chat">
      <div className="editor-prompt-header">
        <span className="editor-prompt-title">OpenCode Agent</span>
        <div className="editor-prompt-header-actions">
          <button type="button" className="editor-prompt-header-btn" title="New chat" onClick={handleNewChat}>
            +
          </button>
          {isRunning && (
            <button type="button" className="editor-prompt-header-btn" title="Cancel" onClick={handleCancel}>
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="editor-prompt-messages">
        {messages.length === 0 && !isRunning && (
          <div className="editor-prompt-message editor-prompt-message-system editor-agent-empty-hint">
            Describe what you want. Examples: &quot;add a random clip&quot;, &quot;add a caption&quot;, &quot;download a video from Pexels&quot;
          </div>
        )}

        {messages.map((msg, i) => (
          <MessageBlock key={i} msg={msg} />
        ))}

        {/* Active tool calls */}
        {activeTools.map((t) => (
          <div key={t.tool} className="editor-prompt-message editor-prompt-message-tool editor-prompt-message-tool-running">
            ⚙ {t.title || t.tool}…
          </div>
        ))}

        {/* Streaming reasoning (thinking) */}
        {streamingReasoning && (
          <div className="editor-prompt-message editor-prompt-message-reasoning editor-prompt-message-streaming">
            <details className="editor-agent-reasoning-details" open>
              <summary>Thinking</summary>
              <pre className="editor-agent-reasoning-content">{streamingReasoning}</pre>
            </details>
          </div>
        )}

        {/* Streaming todos */}
        {streamingTodos.length > 0 && (
          <div className="editor-prompt-message editor-prompt-message-todo">
            <div className="editor-agent-todos-title">To-do</div>
            <ul className="editor-agent-todos-list">
              {streamingTodos.map((item, j) => (
                <li key={item.id ?? j}>
                  <span className={item.status === 'completed' ? 'editor-agent-todo-done' : ''}>
                    {item.status === 'completed' ? '✓' : '○'} {item.content ?? ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Streaming text */}
        {streamingText && (
          <div className="editor-prompt-message editor-prompt-message-assistant editor-prompt-message-streaming">
            {streamingText}
            <span className="editor-prompt-streaming-cursor" aria-hidden="true" />
          </div>
        )}

        {/* Thinking/working indicator */}
        {isRunning && !streamingText && !streamingReasoning && activeTools.length === 0 && (
          <div className="editor-prompt-message editor-prompt-message-system editor-prompt-message-working">
            Working…
          </div>
        )}

        {/* Permission approval */}
        {pendingPermission && (
          <div className="editor-agent-permission">
            <div className="editor-agent-permission-title">Permission required</div>
            <div className="editor-agent-permission-desc">{pendingPermission.title}</div>
            <div className="editor-agent-permission-actions">
              <button
                type="button"
                className="editor-agent-permission-btn editor-agent-permission-btn-allow"
                onClick={() => handlePermissionResponse('once')}
              >
                Allow once
              </button>
              <button
                type="button"
                className="editor-agent-permission-btn editor-agent-permission-btn-always"
                onClick={() => handlePermissionResponse('always')}
              >
                Always allow
              </button>
              <button
                type="button"
                className="editor-agent-permission-btn editor-agent-permission-btn-deny"
                onClick={() => handlePermissionResponse('reject')}
              >
                Deny
              </button>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="editor-prompt-form">
        <input
          ref={inputRef}
          type="text"
          className="editor-prompt-input"
          placeholder="Describe what you want to create…"
          disabled={isRunning || !!pendingPermission}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
      </form>
    </div>
  );
};

export const AgentChat = React.memo(AgentChatInner);
