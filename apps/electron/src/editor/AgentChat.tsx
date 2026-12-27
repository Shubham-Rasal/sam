import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { AgentTodo, ChatItem } from '../shared/agent-chat';
import { describeWhen, readMessage, type SentComment } from '../shared/timed-comments';
import { AgentPicker } from './AgentPicker';
import { AgentMark, AgentSetup } from './AgentSetup';
import { groupSteps, isPlan } from './agent-steps';
import { ChatMarkdown } from './ChatMarkdown';
import { MediaViewerProvider } from './ChatMedia';
import { CopyButton, effortName, Pictures, PlanCard, QuestionCard, Queue, UsageMeter } from './ChatParts';
import { Steps } from './ChatSteps';
import {
  IconArrowUp,
  IconChevronDown,
  IconClose,
  IconHistory,
  IconPaperclip,
  IconPlus,
  IconStop,
  IconUndo,
} from './EditorIcons';
import { Popover } from './Popover';
import { AGENT_NAMES, useAgentChat } from './useAgentChat';

const IDEAS = ['Cut out the silences', 'Add captions to the speech', 'Suggest a tighter cut'];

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

function UserMessage({
  item,
  onShow,
  onRewind,
}: {
  item: Extract<ChatItem, { kind: 'user' }>;
  onShow: (comment: SentComment) => void;
  onRewind?: () => void;
}) {
  const { text, comments } = useMemo(() => readMessage(item.text), [item.text]);
  return (
    <div className="sam-msg-user">
      {onRewind && (
        <button
          type="button"
          className="sam-icon-btn sam-rewind"
          title="Go back to before this message"
          aria-label="Go back to before this message"
          onClick={onRewind}
        >
          <IconUndo />
        </button>
      )}
      <Pictures images={item.images ?? []} />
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
  onRewind,
  onStartPlan,
}: {
  item: ChatItem;
  live: boolean;
  onShow: (comment: SentComment) => void;
  /** Set when the video and the chat can go back to before this message. */
  onRewind?: () => void;
  /** Set on a plan that can still be started. */
  onStartPlan?: () => void;
}) {
  switch (item.kind) {
    case 'user':
      return <UserMessage item={item} onShow={onShow} onRewind={onRewind} />;
    case 'text':
      return (
        <div className="sam-msg-agent">
          <ChatMarkdown className="sam-msg-text">{item.text}</ChatMarkdown>
          {!live && <CopyButton text={item.text} />}
        </div>
      );
    // Every other step and thought is in a group.
    case 'reasoning':
      return null;
    case 'tool': {
      const { title, steps } = item.input ?? {};
      return isPlan(item) ? <PlanCard title={String(title ?? 'Plan')} steps={(steps as unknown[]).map(String)} onStart={onStartPlan} /> : null;
    }
    case 'answers':
      return (
        <dl className="sam-answers">
          {item.answers.map((a, i) => (
            <div key={i}>
              <dt>{a.question}</dt>
              <dd>{a.answer || 'No answer'}</dd>
            </div>
          ))}
        </dl>
      );
    case 'notice':
      return <div className="sam-msg-note">{item.text}</div>;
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

function Chat({ workspaceFolder, agentMode, onAgentModeChange, onAddFiles }: AgentChatProps) {
  const chat = useAgentChat();
  const { items, draft, setDraft, running, permission, question, status, review, images, send, rewind, canRewind } = chat;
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
  const written = draft.trim().length > 0 || comments.length > 0 || images.length > 0;
  const canSend = (ready || running) && written;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && items.length && follow.current) el.scrollTop = el.scrollHeight;
  }, [items, permission, question, running, status?.state]);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const submit = () => {
    if (!canSend) return;
    follow.current = true;
    send(draft);
    setDraft('');
  };

  // Claude looks its tools up before using them. That says nothing about the video.
  // Its questions have a form of their own, and the answers are shown after it.
  const shown = useMemo(
    () => items.filter((item) => !(item.kind === 'tool' && /^(toolsearch|askuserquestion|question)$/i.test(item.name) && item.status !== 'error')),
    [items]
  );
  const last = shown[shown.length - 1];
  const waiting = running && !permission && !question && !(last?.kind === 'text' || last?.kind === 'reasoning' || (last?.kind === 'tool' && last.status === 'running'));
  const startPlan = useCallback(() => {
    follow.current = true;
    onAgentModeChange('edit');
    send('Go ahead with this plan.', 'edit');
  }, [onAgentModeChange, send]);
  const goBack = useCallback(
    (index: number) => {
      const sure = window.confirm(
        'Go back to before this message?\n\nThe video returns to how it was then, and this message and everything after it leaves the chat. Undo brings the video back, but not the chat.'
      );
      if (sure) void rewind(index);
    },
    [rewind]
  );
  const list = useMemo(() => {
    let message = -1;
    const lastUser = shown.map((i) => i.kind).lastIndexOf('user');
    return groupSteps(shown).map((block) => {
      if ('steps' in block) {
        const { index } = block.steps[block.steps.length - 1]!;
        return <Steps key={block.steps[0]!.index} steps={block.steps} live={running && index === shown.length - 1} />;
      }
      const { item, index: i } = block;
      const index = item.kind === 'user' ? ++message : -1;
      const back = !running && item.kind === 'user' && item.before !== undefined && canRewind(index);
      // Once something else was asked, the plan may no longer fit.
      const canStart = !running && item.kind === 'tool' && item.name === 'propose_plan' && i > lastUser;
      return (
        <Item
          key={i}
          item={item}
          live={running && i === shown.length - 1}
          onShow={review.show}
          onRewind={back ? () => goBack(index) : undefined}
          onStartPlan={canStart ? startPlan : undefined}
        />
      );
    });
  }, [shown, running, review.show, canRewind, goBack, startPlan]);
  const headline = [chat.modelLabel, chat.options.effort && effortName(chat.options.effort), chat.options.fast && 'Fast'].filter(Boolean).join(' · ');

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
          <AgentMark kind={chat.provider} />
          <span>{AGENT_NAMES[chat.provider]}</span>
          {headline && <small>{headline}</small>}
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
              hidden={chat.hidden}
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
        {question && <QuestionCard key={question.id} question={question} onAnswer={chat.answerQuestion} />}
        {waiting && <div className="sam-msg-note sam-working">{chat.stopping ? 'Stopping…' : 'Working…'}</div>}
      </div>

      <Queue />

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
        {chat.imageProblem && (
          <div className="sam-composer-notice" role="alert">
            {chat.imageProblem}
          </div>
        )}
        <Pictures images={images} onRemove={chat.removeImage} />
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
            running
              ? 'Write the next one; it waits its turn'
              : comments.length
              ? 'Add anything else, or just send'
              : agentMode === 'edit'
                ? 'Describe an edit'
                : 'Ask for ideas or a plan'
          }
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            const pictures = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
            if (!pictures.length) return;
            e.preventDefault();
            void chat.addImages(pictures);
          }}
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
          <UsageMeter />
          {running && (
            <button type="button" className={`sam-send${written ? ' sam-send--quiet' : ''}`} title="Stop (Esc)" aria-label="Stop" disabled={chat.stopping} onClick={chat.stop}>
              <IconStop />
            </button>
          )}
          {(!running || written) && (
            <button
              type="submit"
              className="sam-send"
              title={running ? 'Send when the agent is done' : 'Send'}
              aria-label={running ? 'Send when the agent is done' : 'Send'}
              disabled={!canSend}
            >
              <IconArrowUp />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

export const AgentChat = React.memo(function AgentChat(props: AgentChatProps) {
  return (
    <MediaViewerProvider>
      <Chat {...props} />
    </MediaViewerProvider>
  );
});
