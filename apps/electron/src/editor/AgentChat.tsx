import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { AgentTodo, ChatItem } from '../shared/agent-chat';
import { describeWhen, readMessage, type SentComment } from '../shared/timed-comments';
import { AgentSetup } from './AgentSetup';
import { describeStep } from './agent-steps';
import { ChatMarkdown } from './ChatMarkdown';
import {
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClose,
  IconHistory,
  IconPaperclip,
  IconPlus,
  IconStop,
} from './EditorIcons';
import { Popover } from './Popover';
import { AGENT_NAMES, useAgentChat } from './useAgentChat';

const IDEAS = ['Cut out the silences', 'Add captions to the speech', 'Suggest a tighter cut'];

type ToolItem = Extract<ChatItem, { kind: 'tool' }>;

function Step({ item }: { item: ToolItem }) {
  const [open, setOpen] = useState(false);
  const label = describeStep(item.name, item.input, item.status !== 'running');
  const command = typeof item.input?.command === 'string' ? item.input.command : null;
  const input = command ?? (item.input ? JSON.stringify(item.input, null, 2) : '');
  const result = item.error ?? item.output;
  const hasDetails = Boolean(input || result);
  return (
    <div className={`sam-step sam-step--${item.status}`}>
      <button type="button" aria-expanded={open} disabled={!hasDetails} onClick={() => setOpen((o) => !o)}>
        <span className="sam-step-mark" aria-hidden>
          {item.status === 'completed' ? <IconCheck /> : item.status === 'error' ? '!' : null}
        </span>
        <span className="sam-step-label">
          {label}
          {item.status === 'error' && <em> · failed</em>}
        </span>
        {hasDetails && <IconChevronRight className="sam-step-chevron" />}
      </button>
      {open && (
        <div className="sam-step-details">
          {input && <pre>{input}</pre>}
          {result && <pre>{result}</pre>}
        </div>
      )}
    </div>
  );
}

function Todos({ todos }: { todos: AgentTodo[] }) {
  return (
    <ul className="sam-todos">
      {todos.map((t, i) => (
        <li key={i} className={/complete/.test(t.status) ? 'is-done' : /progress/.test(t.status) ? 'is-now' : ''}>
          {t.content}
        </li>
      ))}
    </ul>
  );
}

function UserMessage({ message, onShow }: { message: string; onShow: (comment: SentComment) => void }) {
  const { text, comments } = useMemo(() => readMessage(message), [message]);
  return (
    <div className="sam-msg-user">
      {text}
      {comments.length > 0 && (
        <ul className="sam-sent-comments">
          {comments.map((c, i) => (
            <li key={i}>
              <button type="button" className="sam-when" title="Go to this moment" onClick={() => onShow(c)}>
                {describeWhen(c)}
              </button>{' '}
              {c.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const Item = React.memo(function Item({
  item,
  live,
  onShow,
}: {
  item: ChatItem;
  live: boolean;
  onShow: (comment: SentComment) => void;
}) {
  switch (item.kind) {
    case 'user':
      return <UserMessage message={item.text} onShow={onShow} />;
    case 'text':
      return <ChatMarkdown className="sam-msg-text">{item.text}</ChatMarkdown>;
    case 'reasoning':
      return (
        <details className="sam-thought">
          <summary>{live ? 'Thinking…' : 'Thought about it'}</summary>
          <ChatMarkdown>{item.text}</ChatMarkdown>
        </details>
      );
    case 'tool':
      return <Step item={item} />;
    case 'todo':
      return <Todos todos={item.todos} />;
    case 'stopped':
      return <div className="sam-msg-note">Stopped</div>;
    case 'error':
      return (
        <div className="sam-msg-error" role="alert">
          {item.text}
        </div>
      );
  }
});

function AgentPicker({ onClose, anchor }: { onClose: () => void; anchor: React.RefObject<HTMLElement | null> }) {
  const chat = useAgentChat();
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState('');
  const models = chat.models ?? [];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const main = models.filter((m) => !m.more || m.id === chat.model);
  const shown = words.length
    ? models.filter((m) => words.every((w) => `${m.label} ${m.note ?? ''}`.toLowerCase().includes(w)))
    : showAll
      ? models
      : main;
  const rows = words.length
    ? shown
    : [{ id: '', label: 'Default', note: `Whatever ${AGENT_NAMES[chat.provider]} is set to` }, ...shown];
  // OpenCode offers the same model from several services; the name alone does not tell them apart.
  const showNotes = chat.provider === 'opencode';
  return (
    <Popover anchor={anchor} onClose={onClose} width={288} label="Agent and model">
      <AgentSetup
        statuses={chat.statuses}
        current={chat.provider}
        checking={chat.checking}
        disabled={chat.running}
        onChoose={chat.chooseProvider}
        onCheckAgain={chat.checkAgain}
      />
      {chat.status?.state === 'ready' && (
        <div className="sam-models" role="radiogroup" aria-label="Model">
          <h4>Model</h4>
          {models.length > 15 && (
            <input
              type="search"
              value={search}
              placeholder="Search models"
              aria-label="Search models"
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          {!chat.models && <p>Loading…</p>}
          {words.length > 0 && rows.length === 0 && <p>No model matches “{search.trim()}”.</p>}
          {chat.models &&
            rows.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={m.id === chat.model}
                title={m.note}
                onClick={() => {
                  chat.chooseModel(m.id);
                  onClose();
                }}
              >
                <span>
                  {m.label}
                  {showNotes && m.id && <small>{m.note}</small>}
                </span>
                {m.id === chat.model && <IconCheck />}
              </button>
            ))}
          {!showAll && !words.length && models.length > main.length && (
            <button type="button" className="sam-models-more" onClick={() => setShowAll(true)}>
              {models.length - main.length} older models
            </button>
          )}
        </div>
      )}
    </Popover>
  );
}

function HistoryMenu({ onClose, anchor }: { onClose: () => void; anchor: React.RefObject<HTMLElement | null> }) {
  const { sessions, sessionId, refreshSessions, openSession } = useAgentChat();
  useEffect(() => void refreshSessions(), [refreshSessions]);
  return (
    <Popover anchor={anchor} onClose={onClose} align="end" width={272} label="Earlier chats">
      <div className="sam-sessions">
        {!sessions && <p>Loading…</p>}
        {sessions?.length === 0 && <p>No earlier chats in this project.</p>}
        {sessions?.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={s.id === sessionId || undefined}
            onClick={() => {
              void openSession(s.id);
              onClose();
            }}
          >
            <span>{s.title}</span>
            <small>
              {new Date(s.updatedAt).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </small>
          </button>
        ))}
      </div>
    </Popover>
  );
}

/** Adds files to the project's media library, from the paperclip or dropped on the message box. */
function useMediaImport(onAddFiles: (paths: string[]) => Promise<string>) {
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const importPaths = useCallback(
    async (paths: string[]) => {
      if (!paths.length || busy) return;
      setBusy(true);
      try {
        setNotice(await onAddFiles(paths));
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'The files could not be added.');
      } finally {
        setBusy(false);
      }
    },
    [onAddFiles, busy]
  );

  const pick = async () => importPaths((await window.electronAPI.workspace.pickMediaFiles()) ?? []);
  const drop = (e: React.DragEvent) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    void importPaths(Array.from(e.dataTransfer.files, (f) => window.electronAPI.getPathForFile(f)).filter(Boolean));
  };
  return { notice, busy, pick, drop };
}

interface AgentChatProps {
  workspaceFolder: string | null;
  agentMode: 'explore' | 'edit';
  onAgentModeChange: (mode: 'explore' | 'edit') => void;
  /** Puts files in the project and answers with what happened, in a sentence. */
  onAddFiles: (paths: string[]) => Promise<string>;
}

export const AgentChat = React.memo(function AgentChat({
  workspaceFolder,
  agentMode,
  onAgentModeChange,
  onAddFiles,
}: AgentChatProps) {
  const chat = useAgentChat();
  const { items, draft, setDraft, running, permission, status, review } = chat;
  const { comments } = review;
  const media = useMediaImport(onAddFiles);
  const [menu, setMenu] = useState<'agent' | 'history' | null>(null);
  const agentButton = useRef<HTMLButtonElement>(null);
  const historyButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  /** Follow the conversation unless the person has scrolled up to read. */
  const follow = useRef(true);
  const closeMenu = useCallback(() => setMenu(null), []);

  const ready = status?.state === 'ready';
  const canSend = ready && !running && (draft.trim().length > 0 || comments.length > 0);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && items.length && follow.current) el.scrollTop = el.scrollHeight;
  }, [items, permission, running, status?.state]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const submit = () => {
    if (!canSend) return;
    follow.current = true;
    void chat.send(draft);
    setDraft('');
  };

  // Claude looks its tools up before using them. That says nothing about the video.
  const shown = useMemo(() => items.filter((item) => !(item.kind === 'tool' && item.name.toLowerCase() === 'toolsearch')), [items]);
  const last = shown[shown.length - 1];
  const waiting = running && !permission && !(last?.kind === 'text' || last?.kind === 'reasoning' || (last?.kind === 'tool' && last.status === 'running'));
  const list = useMemo(
    () => shown.map((item, i) => <Item key={i} item={item} live={running && i === shown.length - 1} onShow={review.show} />),
    [shown, running, review.show]
  );

  return (
    <div className="sam-chat">
      <header className="sam-chat-head">
        <button
          ref={agentButton}
          type="button"
          className="sam-chat-agent"
          aria-haspopup="dialog"
          aria-expanded={menu === 'agent'}
          title="Choose agent and model"
          onClick={() => setMenu((m) => (m === 'agent' ? null : 'agent'))}
        >
          <span>{AGENT_NAMES[chat.provider]}</span>
          {chat.modelLabel && <small>{chat.modelLabel}</small>}
          <IconChevronDown />
        </button>
        <button
          ref={historyButton}
          type="button"
          className="sam-icon-btn"
          title="Earlier chats"
          aria-label="Earlier chats"
          aria-haspopup="dialog"
          aria-expanded={menu === 'history'}
          disabled={!ready || running}
          onClick={() => setMenu((m) => (m === 'history' ? null : 'history'))}
        >
          <IconHistory />
        </button>
        <button
          type="button"
          className="sam-icon-btn"
          title="New chat"
          aria-label="New chat"
          disabled={running || items.length === 0}
          onClick={() => {
            chat.newChat();
            input.current?.focus();
          }}
        >
          <IconPlus />
        </button>
      </header>
      {menu === 'agent' && <AgentPicker anchor={agentButton} onClose={closeMenu} />}
      {menu === 'history' && <HistoryMenu anchor={historyButton} onClose={closeMenu} />}

      <div
        ref={scroller}
        className="sam-chat-body"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {items.length === 0 && ready && !chat.loading && (
          <div className="sam-chat-empty">
            <h3>What should change?</h3>
            <p>Describe the edit. You can undo anything the agent does.</p>
            <div className="sam-ideas">
              {IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => {
                    setDraft(idea);
                    input.current?.focus();
                  }}
                >
                  {idea}
                </button>
              ))}
            </div>
          </div>
        )}
        {list}
        {status && !ready && !running && (
          <div className="sam-chat-empty">
            <h3>{items.length ? `${AGENT_NAMES[chat.provider]} needs attention` : 'Connect an agent'}</h3>
            <p>
              {items.length
                ? 'Fix it, or carry on with another agent.'
                : 'SAM edits with the agent you already use, on your own account.'}
            </p>
            <AgentSetup
              statuses={chat.statuses}
              current={chat.provider}
              checking={chat.checking}
              onChoose={chat.chooseProvider}
              onCheckAgain={chat.checkAgain}
            />
          </div>
        )}
        {permission && (
          <div className="sam-permission" role="alertdialog" aria-label={permission.title}>
            <strong>{permission.title}</strong>
            {permission.detail && <pre>{permission.detail}</pre>}
            <div>
              <button type="button" className="is-primary" onClick={() => chat.answerPermission('once')}>
                Allow
              </button>
              <button type="button" onClick={() => chat.answerPermission('always')}>
                Always
              </button>
              <button type="button" onClick={() => chat.answerPermission('reject')}>
                Don’t allow
              </button>
            </div>
          </div>
        )}
        {waiting && <div className="sam-msg-note sam-working">{chat.stopping ? 'Stopping…' : 'Working…'}</div>}
      </div>

      <form
        className="sam-composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
        onDrop={media.drop}
      >
        {media.notice && (
          <div className="sam-composer-notice" role="status">
            {media.notice}
          </div>
        )}
        {comments.length > 0 && (
          <ul className="sam-pending-comments" aria-label="Comments that go with this message">
            {comments.map((c) => (
              <li key={c.id}>
                <button type="button" title="Show it in the video" onClick={() => review.open(c)}>
                  <span className="sam-when">{describeWhen(c)}</span>
                  <span>{c.text}</span>
                </button>
                <button
                  type="button"
                  className="sam-icon-btn"
                  title="Remove comment"
                  aria-label={`Remove comment at ${describeWhen(c)}`}
                  onClick={() => review.remove(c.id)}
                >
                  <IconClose />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={input}
          value={draft}
          rows={2}
          aria-label="Message"
          placeholder={
            comments.length
              ? 'Add anything else, or just send'
              : agentMode === 'edit'
                ? 'Describe an edit'
                : 'Ask for ideas or a plan'
          }
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && running) {
              e.preventDefault();
              chat.stop();
            }
            // Enter also confirms a word in Japanese, Chinese and Korean keyboards; that must not send.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="sam-composer-bar">
          <div className="sam-mode" role="radiogroup" aria-label="What the agent may do">
            <button
              type="button"
              role="radio"
              aria-checked={agentMode === 'explore'}
              title="Looks and suggests, changes nothing"
              onClick={() => onAgentModeChange('explore')}
            >
              Plan
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={agentMode === 'edit'}
              title="Changes the timeline"
              onClick={() => onAgentModeChange('edit')}
            >
              Edit
            </button>
          </div>
          <button
            type="button"
            className="sam-icon-btn"
            title="Add media to the library"
            aria-label="Add media to the library"
            disabled={!workspaceFolder || media.busy}
            onClick={() => void media.pick()}
          >
            <IconPaperclip />
          </button>
          {running ? (
            <button type="button" className="sam-send" title="Stop (Esc)" aria-label="Stop" disabled={chat.stopping} onClick={chat.stop}>
              <IconStop />
            </button>
          ) : (
            <button type="submit" className="sam-send" title="Send" aria-label="Send" disabled={!canSend}>
              <IconArrowUp />
            </button>
          )}
        </div>
      </form>
    </div>
  );
});
