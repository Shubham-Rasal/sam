import React, { useCallback, useEffect, useRef, useState } from 'react';

interface PermissionRequest {
  permissionId: string;
  sessionId: string;
  title: string;
  type: string;
  metadata: Record<string, unknown>;
  promptBody?: string;
}

function extractQuestionTextFromToolInput(
  tool: string,
  input: Record<string, unknown> | undefined
): string {
  const i = input ?? {};
  const keys = ['question', 'message', 'prompt', 'text', 'title', 'body'] as const;
  for (const k of keys) {
    const v = i[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  const strVals = Object.values(i).filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );
  if (strVals.length === 1) return strVals[0].trim();
  return '';
}

function isQuestionLikeTool(tool: string | undefined): boolean {
  if (!tool) return false;
  const t = tool.toLowerCase();
  return t === 'question' || t.includes('question');
}

interface ToolActivity {
  tool: string;
  status: 'running' | 'pending' | string;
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
      <details className="editor-agent-reasoning">
        <summary className="editor-agent-reasoning-summary">Reasoning</summary>
        <pre className="editor-agent-reasoning-body">{msg.text}</pre>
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
  const [agentQuestionText, setAgentQuestionText] = useState<string | null>(null);
  const [activeTools, setActiveTools] = useState<ToolActivity[]>([]);
  const [streamingTodos, setStreamingTodos] = useState<TodoItem[]>([]);
  const completedToolsThisTurnRef = useRef<ChatMessage[]>([]);
  const completedReasoningPartsRef = useRef<ChatMessage[]>([]);
  const streamingReasoningRef = useRef('');
  const streamingTodosRef = useRef<TodoItem[]>([]);
  const streamingTextRef = useRef('');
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
        setStreamingReasoning((prev) => {
          const next = prev + delta;
          streamingReasoningRef.current = next;
          return next;
        });
      } else {
        setStreamingText((prev) => {
          const next = prev + delta;
          streamingTextRef.current = next;
          return next;
        });
      }
    });

    const unsubPart = api.onPart?.((data) => {
      if (data.type === 'reasoning' && data.text) {
        completedReasoningPartsRef.current.push({ role: 'assistant', kind: 'reasoning', text: data.text });
      }
    });

    const unsubTodo = api.onTodo?.((data) => {
      if (data.items?.length) {
        streamingTodosRef.current = data.items;
        setStreamingTodos(data.items);
      }
    });

    const unsubDone = api.onDone?.(() => {
      setIsRunning(false);
      setActiveTools([]);
      setAgentQuestionText(null);
      const reasoning = streamingReasoningRef.current;
      const todos = streamingTodosRef.current;
      const text = streamingTextRef.current;
      setStreamingReasoning('');
      setStreamingTodos([]);
      setStreamingText('');
      streamingReasoningRef.current = '';
      streamingTodosRef.current = [];
      streamingTextRef.current = '';
      setMessages((m) => {
        const next = [...m];
        for (const msg of completedToolsThisTurnRef.current) {
          next.push(msg);
        }
        completedToolsThisTurnRef.current = [];
        if (todos.length) {
          next.push({ role: 'assistant', kind: 'todo', text: '', todoItems: todos });
        }
        if (text) {
          next.push({ role: 'assistant', text });
        }
        for (const msg of completedReasoningPartsRef.current) {
          next.push(msg);
        }
        completedReasoningPartsRef.current = [];
        if (reasoning) {
          next.push({ role: 'assistant', kind: 'reasoning', text: reasoning });
        }
        return next;
      });
    });

    const unsubError = api.onError?.((data) => {
      setIsRunning(false);
      setActiveTools([]);
      setAgentQuestionText(null);
      setStreamingTodos([]);
      setStreamingText('');
      setStreamingReasoning('');
      completedToolsThisTurnRef.current = [];
      completedReasoningPartsRef.current = [];
      streamingReasoningRef.current = '';
      streamingTodosRef.current = [];
      streamingTextRef.current = '';
      setMessages((m) => [...m, { role: 'assistant', text: `Error: ${data.error}` }]);
    });

    const unsubTool = api.onTool?.((data) => {
      if (isQuestionLikeTool(data.tool)) {
        if (data.status === 'running' || data.status === 'pending') {
          const q = extractQuestionTextFromToolInput(data.tool, data.input);
          setAgentQuestionText(q || data.title || null);
        } else {
          setAgentQuestionText(null);
        }
      }
      if (data.status === 'running' || data.status === 'pending') {
        setActiveTools((prev) => {
          const existing = prev.findIndex((t) => t.tool === data.tool);
          const row = { tool: data.tool, status: data.status, title: data.title };
          if (existing >= 0) {
            const next = [...prev];
            next[existing] = row;
            return next;
          }
          return [...prev, row];
        });
      } else if (data.status === 'completed' || data.status === 'error') {
        setActiveTools((prev) => prev.filter((t) => t.tool !== data.tool));
        if (data.status === 'completed') {
          completedToolsThisTurnRef.current.push({
            role: 'tool',
            kind: 'tool',
            text: `✓ ${data.title}`,
            toolName: data.tool,
            toolStatus: 'completed',
            toolInput: data.input,
          });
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
      completedToolsThisTurnRef.current = [];
      completedReasoningPartsRef.current = [];
      streamingReasoningRef.current = '';
      streamingTodosRef.current = [];
      streamingTextRef.current = '';
      setIsRunning(true);
      setAgentQuestionText(null);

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
    setAgentQuestionText(null);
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

  // Allow input when agent is waiting for a question answer (question tool running/pending)
  const isWaitingForQuestion =
    !!agentQuestionText ||
    activeTools.some(
      (t) =>
        (t.status === 'running' || t.status === 'pending') && isQuestionLikeTool(t.tool)
    );
  const inputDisabled = (isRunning && !isWaitingForQuestion) || !!pendingPermission;

  return (
    <div className="editor-prompt-chat editor-agent-chat">
      <div className="editor-prompt-header">
        <span className="editor-prompt-title">Editor Agent</span>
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

        {streamingReasoning && (
          <details className="editor-agent-reasoning">
            <summary className="editor-agent-reasoning-summary">Reasoning</summary>
            <pre className="editor-agent-reasoning-body">{streamingReasoning}</pre>
          </details>
        )}

        {agentQuestionText && (
          <div className="editor-agent-question-card" role="status">
            <div className="editor-agent-question-label">The assistant is asking</div>
            <div className="editor-agent-question-text">{agentQuestionText}</div>
            <div className="editor-agent-question-hint">Reply in the box below.</div>
          </div>
        )}

        {/* Active tool calls - after reasoning */}
        {activeTools.map((t) => (
          <div key={t.tool} className="editor-prompt-message editor-prompt-message-tool editor-prompt-message-tool-running">
            ⚙ {t.title || t.tool}…
          </div>
        ))}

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

        {/* Streaming text (final answer) - last */}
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
            {pendingPermission.promptBody?.trim() && (
              <pre className="editor-agent-permission-body">{pendingPermission.promptBody}</pre>
            )}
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
          placeholder={isWaitingForQuestion ? 'Answer the question…' : 'Describe what you want to create…'}
          disabled={inputDisabled}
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
