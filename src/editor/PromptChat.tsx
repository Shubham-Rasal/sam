import React, { useCallback, useRef, useState } from 'react';
import type { SearchResult } from './types';

interface PromptChatProps {
  onAddClip: (path: string) => void;
}

interface ChatMessage {
  role: 'user' | 'system';
  text: string;
  results?: SearchResult[];
}

const MAX_MESSAGES = 8;

const QUICK_ACTIONS = [
  'Generate rough cuts',
  'Generate image',
  'Generate video',
  'Synthesize speech',
  'Generate music',
] as const;

export const PromptChat: React.FC<PromptChatProps> = ({ onAddClip }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [agentEnabled, setAgentEnabled] = useState(true);
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [duration, setDuration] = useState('5s');
  const [audioEnabled, setAudioEnabled] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const prompt = inputRef.current?.value?.trim() ?? '';
      if (!prompt || prompt.length < 2) return;

      if (inputRef.current) inputRef.current.value = '';
      setMessages((prev) => [...prev, { role: 'user', text: prompt }].slice(-MAX_MESSAGES));
      setIsSearching(true);

      try {
        let searchQuery = prompt;
        let action: 'add_clip' | 'search_only' = 'add_clip';
        if (window.electronAPI?.editor?.parsePrompt) {
          try {
            const parsed = await window.electronAPI.editor.parsePrompt(prompt);
            searchQuery = parsed.searchQuery || prompt;
            action = parsed.action === 'search_only' ? 'search_only' : 'add_clip';
          } catch {
            searchQuery = prompt;
          }
        }

        const raw =
          (await window.electronAPI?.vlm?.search?.(searchQuery)) ?? [];
        const results = raw.filter(
          (r) =>
            window.electronAPI?.isVideo?.(r.path.split(/[/\\]/).pop() ?? '')
        );

        if (action === 'add_clip' && results.length > 0) {
          onAddClip(results[0].path);
          const name = results[0].path.split(/[/\\]/).pop() ?? 'clip';
          const restCount = results.length - 1;
          const text =
            restCount > 0
              ? `Added "${name}" to timeline. Also found ${restCount} other match(es).`
              : `Added "${name}" to timeline.`;
          setMessages((prev) => [
            ...prev,
            { role: 'system', text, results },
          ].slice(-MAX_MESSAGES));
        } else {
          setMessages((prev) => [
            ...prev,
            {
              role: 'system',
              text: results.length > 0 ? `Found ${results.length} video(s)` : 'No videos found',
              results,
            },
          ].slice(-MAX_MESSAGES));
        }
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'system',
            text: `Search failed: ${err instanceof Error ? err.message : String(err)}`,
          },
        ].slice(-MAX_MESSAGES));
      } finally {
        setIsSearching(false);
      }
    },
    [onAddClip]
  );

  const handleAddFromResult = useCallback(
    (path: string) => {
      onAddClip(path);
    },
    [onAddClip]
  );

  const handleQuickAction = useCallback(
    (action: string) => {
      if (inputRef.current) {
        inputRef.current.value = action;
        inputRef.current.focus();
      }
    },
    []
  );

  const displayMessages = messages.slice(-MAX_MESSAGES);

  return (
    <div className="editor-prompt-chat">
      <div className="editor-prompt-header">
        <span className="editor-prompt-title">New Chat</span>
        <div className="editor-prompt-header-actions">
          <button type="button" className="editor-prompt-header-btn" title="New chat">
            +
          </button>
          <button type="button" className="editor-prompt-header-btn" title="History">
            ↻
          </button>
          <button type="button" className="editor-prompt-header-btn" title="Close">
            ×
          </button>
        </div>
      </div>
      <button type="button" className="editor-prompt-add-context">
        Add context
      </button>
      <div className="editor-prompt-messages">
        {displayMessages.map((msg, i) => (
          <div key={i}>
            <div
              className={`editor-prompt-message editor-prompt-message-${msg.role}`}
            >
              {msg.text}
            </div>
            {msg.results && msg.results.length > 0 && (
              <div className="editor-prompt-results">
                {msg.results.map((r) => (
                  <button
                    key={r.path}
                    type="button"
                    className="editor-prompt-result-card"
                    onClick={() => handleAddFromResult(r.path)}
                  >
                    <div className="editor-prompt-result-thumb" />
                    <span title={r.path}>
                      {r.path.split(/[/\\]/).pop() ?? r.path}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {isSearching && (
          <div className="editor-prompt-message editor-prompt-message-system">
            Searching…
          </div>
        )}
      </div>
      <form onSubmit={handleSubmit} className="editor-prompt-form">
        <input
          ref={inputRef}
          type="text"
          className="editor-prompt-input"
          placeholder="Generate or compose assets. Navigate prompt history with [ALT + Arrow Keys]"
          disabled={isSearching}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <div className="editor-prompt-settings">
          <label className="editor-prompt-setting">
            <span>Agent</span>
            <button
              type="button"
              role="switch"
              aria-checked={agentEnabled}
              className={`editor-prompt-toggle ${agentEnabled ? 'on' : ''}`}
              onClick={() => setAgentEnabled((a) => !a)}
            />
          </label>
          <label className="editor-prompt-setting">
            <span>16:9</span>
            <button
              type="button"
              role="switch"
              aria-checked={aspectRatio === '16:9'}
              className={`editor-prompt-toggle ${aspectRatio === '16:9' ? 'on' : ''}`}
              onClick={() => setAspectRatio('16:9')}
            />
          </label>
          <label className="editor-prompt-setting">
            <span>5s</span>
            <button
              type="button"
              role="switch"
              aria-checked={duration === '5s'}
              className={`editor-prompt-toggle ${duration === '5s' ? 'on' : ''}`}
              onClick={() => setDuration('5s')}
            />
          </label>
          <label className="editor-prompt-setting">
            <span>On</span>
            <button
              type="button"
              role="switch"
              aria-checked={audioEnabled}
              className={`editor-prompt-toggle ${audioEnabled ? 'on' : ''}`}
              onClick={() => setAudioEnabled((a) => !a)}
            />
          </label>
        </div>
        <div className="editor-prompt-quick-actions">
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action}
              type="button"
              className="editor-prompt-quick-btn"
              onClick={() => handleQuickAction(action)}
            >
              {action}
            </button>
          ))}
        </div>
      </form>
      <div className="editor-prompt-past-chats">
        <h4 className="editor-prompt-past-title">Past chats</h4>
        <button type="button" className="editor-prompt-past-item">
          Educational Documentary Video Production Guide
        </button>
        <button type="button" className="editor-prompt-past-link">
          View all
        </button>
      </div>
    </div>
  );
};
