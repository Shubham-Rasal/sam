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
  const [searchPhase, setSearchPhase] = useState<string | null>(null);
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
      const userMsg: ChatMessage = { role: 'user', text: prompt };
      setMessages((prev) => [...prev, userMsg].slice(-MAX_MESSAGES));
      setIsSearching(true);
      setSearchPhase('Gemini: interpreting your request…');

      try {
        let searchQuery = prompt;
        let action: 'add_clip' | 'search_only' = 'add_clip';
        let geminiExplanation = '';
        if (window.electronAPI?.editor?.parsePrompt) {
          try {
            const parsed = await window.electronAPI.editor.parsePrompt(prompt);
            searchQuery = parsed.searchQuery || prompt;
            action = parsed.action === 'search_only' ? 'search_only' : 'add_clip';
            geminiExplanation =
              typeof parsed.explanation === 'string' ? parsed.explanation : '';
          } catch (parseErr) {
            geminiExplanation = `Parse error: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}. Using your full prompt as the search query.`;
          }
        }

        setSearchPhase(`Searching library for: "${searchQuery}"…`);
        const raw =
          (await window.electronAPI?.vlm?.search?.(searchQuery)) ?? [];
        const results: SearchResult[] = raw.filter((r: SearchResult) =>
          window.electronAPI?.isVideo?.(r.path.split(/[/\\]/).pop() ?? '')
        );

        const header =
          geminiExplanation.trim().length > 0
            ? `Interpretation (Gemini)\n${geminiExplanation.trim()}\n\nSearch: "${searchQuery}" · Planned action: ${action}\n\n`
            : `Search: "${searchQuery}" · Action: ${action}\n\n`;

        if (action === 'add_clip' && results.length > 0) {
          onAddClip(results[0].path);
          const name = results[0].path.split(/[/\\]/).pop() ?? 'clip';
          const restCount = results.length - 1;
          const text =
            header +
            (restCount > 0
              ? `Added "${name}" to the timeline. Also found ${restCount} other match(es) — click a card to add another.`
              : `Added "${name}" to the timeline.`);
          const sysMsg: ChatMessage = { role: 'system', text, results };
          setMessages((prev) => [...prev, sysMsg].slice(-MAX_MESSAGES));
        } else {
          const sysMsg: ChatMessage = {
            role: 'system',
            text:
              header +
              (results.length > 0
                ? `Found ${results.length} video(s). Pick one to add to the timeline.`
                : 'No videos matched this search.'),
            results,
          };
          setMessages((prev) => [...prev, sysMsg].slice(-MAX_MESSAGES));
        }
      } catch (err) {
        const errMsg: ChatMessage = {
          role: 'system',
          text: `Search failed: ${err instanceof Error ? err.message : String(err)}`,
        };
        setMessages((prev) => [...prev, errMsg].slice(-MAX_MESSAGES));
      } finally {
        setIsSearching(false);
        setSearchPhase(null);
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
          <div className="editor-prompt-message editor-prompt-message-system editor-prompt-search-status">
            {searchPhase ?? 'Working…'}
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
