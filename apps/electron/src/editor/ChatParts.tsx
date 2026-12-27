/** The pieces of the chat around the conversation: what waits, what the agent asks, what it proposes. */
import React, { useRef, useState } from 'react';

import type { AgentAnswers, AgentQuestion } from '../shared/agent-chat';
import { describeWhen } from '../shared/timed-comments';
import { fileName, useOpenMedia } from './ChatMedia';
import { IconArrowUp, IconCheck, IconClose, IconCopy, IconPen, IconPlus } from './EditorIcons';
import { Popover } from './Popover';
import { useAgentChat } from './useAgentChat';

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="sam-icon-btn sam-copy"
      title={copied ? 'Copied' : 'Copy'}
      aria-label={copied ? 'Copied' : 'Copy this answer'}
      onClick={() =>
        void navigator.clipboard.writeText(text.trim()).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? <IconCheck /> : <IconCopy />}
    </button>
  );
}

/** Pictures in a message. With `onRemove` they are still in the box and can be taken out. */
export function Pictures({ images, onRemove }: { images: string[]; onRemove?: (path: string) => void }) {
  const open = useOpenMedia();
  if (!images.length) return null;
  return (
    <ul className="sam-pictures">
      {images.map((image, i) => (
        <li key={image}>
          <button
            type="button"
            className="sam-picture"
            title="Open"
            aria-label={`Open picture ${image.startsWith('data:') ? i + 1 : fileName(image)}`}
            onClick={() => open(images.map((path) => ({ path, kind: 'image', step: '' })), i)}
          >
            <img src={image.startsWith('data:') ? image : window.electronAPI.getFileUrl(image)} alt="" />
          </button>
          {onRemove && (
            <button type="button" title="Remove picture" aria-label={`Remove picture ${fileName(image)}`} onClick={() => onRemove(image)}>
              <IconClose />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Messages that wait until the agent is done. */
export function Queue() {
  const { queue, held, running, stopping, handing, currentMode, sendNow, editQueued, removeQueued, resumeQueue } = useAgentChat();
  if (!queue.length) return null;
  const waits = held && !running;
  return (
    <section className="sam-queue" aria-label="Waiting messages">
      <header>
        <span>{waits ? 'On hold' : 'Up next'}</span>
        {waits && (
          <button type="button" className="sam-link" onClick={resumeQueue}>
            {queue.length === 1 ? 'Send it' : `Send all ${queue.length}`}
          </button>
        )}
      </header>
      <ol>
        {queue.map((m) => {
          const pictures = m.images.length ? `${m.images.length} picture${m.images.length === 1 ? '' : 's'}` : '';
          const comments = m.comments.length
            ? `${m.comments.length} comment${m.comments.length === 1 ? '' : 's'}, ${m.comments.map(describeWhen).join(', ')}`
            : '';
          const extra = [m.mode === 'explore' ? 'Plan' : '', comments, pictures].filter(Boolean).join(' · ');
          return (
            <li key={m.id} aria-busy={handing === m.id}>
              <button type="button" title="Change this message" disabled={handing === m.id} onClick={() => editQueued(m.id)}>
                <span>{m.text.trim() || m.comments[0]?.text || 'Picture'}</span>
                {extra && <small>{extra}</small>}
              </button>
              {/* A plan must not slip into a turn that may change things, or the other way round. */}
              {running && !stopping && m.mode === currentMode && (
                <button
                  type="button"
                  className="sam-icon-btn"
                  title="Tell the agent now, while it works"
                  aria-label="Send now"
                  disabled={handing !== null}
                  onClick={() => void sendNow(m.id)}
                >
                  <IconArrowUp />
                </button>
              )}
              <button
                type="button"
                className="sam-icon-btn"
                title="Change"
                aria-label="Change this message"
                disabled={handing === m.id}
                onClick={() => editQueued(m.id)}
              >
                <IconPen />
              </button>
              <button
                type="button"
                className="sam-icon-btn"
                title="Remove"
                aria-label="Remove this message"
                disabled={handing === m.id}
                onClick={() => removeQueued(m.id)}
              >
                <IconClose />
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Choices the agent leaves to the person, one question at a time. */
export function QuestionCard({ question, onAnswer }: { question: AgentQuestion; onAnswer: (answers: AgentAnswers) => void }) {
  const { questions } = question;
  const [at, setAt] = useState(0);
  const [chosen, setChosen] = useState<string[][]>(() => questions.map(() => []));
  const [typed, setTyped] = useState<string[]>(() => questions.map(() => ''));
  const q = questions[at];
  if (!q) return null;

  const isLast = at === questions.length - 1;
  const answersWith = (picks: string[][]) => questions.map((_, i) => [...picks[i]!, ...(typed[i]!.trim() ? [typed[i]!.trim()] : [])]);
  const goOn = (picks = chosen) => (isLast ? onAnswer(answersWith(picks)) : setAt(at + 1));
  const pick = (label: string) => {
    const now = chosen[at]!;
    const next = q.multiple ? (now.includes(label) ? now.filter((l) => l !== label) : [...now, label]) : [label];
    const all = chosen.map((c, i) => (i === at ? next : c));
    setChosen(all);
    if (!q.multiple) goOn(all);
  };
  const hasAnswer = chosen[at]!.length > 0 || typed[at]!.trim() !== '';

  return (
    <form
      className="sam-question"
      aria-label={q.question}
      onSubmit={(e) => {
        e.preventDefault();
        if (hasAnswer) goOn();
      }}
    >
      <strong>{q.question}</strong>
      <div role={q.multiple ? 'group' : 'radiogroup'} aria-label={q.header || q.question}>
        {q.options.map((o) => {
          const on = chosen[at]!.includes(o.label);
          return (
            <button key={o.label} type="button" role={q.multiple ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => pick(o.label)}>
              <span>
                {o.label}
                {o.description && <small>{o.description}</small>}
              </span>
              {on && <IconCheck />}
            </button>
          );
        })}
      </div>
      <input
        type="text"
        value={typed[at]}
        placeholder={q.options.length ? 'Something else' : 'Your answer'}
        aria-label="Your own answer"
        onChange={(e) => setTyped(typed.map((t, i) => (i === at ? e.target.value : t)))}
      />
      <footer>
        {questions.length > 1 && (
          <small>
            {at + 1} of {questions.length}
          </small>
        )}
        {at > 0 && (
          <button type="button" className="sam-link" onClick={() => setAt(at - 1)}>
            Back
          </button>
        )}
        <button type="button" className="sam-link" onClick={() => onAnswer(null)}>
          You decide
        </button>
        <button type="submit" className="is-primary" disabled={!hasAnswer}>
          {isLast ? 'Answer' : 'Next'}
        </button>
      </footer>
    </form>
  );
}

/** A plan from Plan mode. Only the newest one can still be started. */
export function PlanCard({ title, steps, onStart }: { title: string; steps: string[]; onStart?: () => void }) {
  return (
    <section className="sam-plan" aria-label={`Plan: ${title}`}>
      <strong>{title}</strong>
      <ol>
        {steps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
      {onStart && (
        <button type="button" className="is-primary" onClick={onStart}>
          Do it
        </button>
      )}
    </section>
  );
}

const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/** How full the agent's memory of this chat is. */
export function UsageMeter() {
  const { usage, newChat, running } = useAgentChat();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const share = usage?.used && usage.max ? Math.min(1, usage.used / usage.max) : null;
  const limits = usage?.limits ?? [];
  if (share === null && !limits.length) return null;
  const percent = share === null ? null : Math.max(1, Math.round(share * 100));
  const full = (share ?? 0) > 0.8 || limits.some((l) => l.usedPercent >= 90);
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`sam-icon-btn sam-meter${full ? ' is-full' : ''}`}
        title={percent === null ? 'Usage' : `Chat memory ${percent}% full`}
        aria-label={percent === null ? 'Usage' : `Chat memory ${percent}% full`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 20 20" aria-hidden>
          <circle cx="10" cy="10" r="7" pathLength="100" />
          <circle cx="10" cy="10" r="7" pathLength="100" strokeDasharray={`${percent ?? limits[0]?.usedPercent ?? 0} 100`} />
        </svg>
      </button>
      {open && (
        <Popover anchor={button} onClose={() => setOpen(false)} align="end" width={248} label="Usage">
          <dl className="sam-usage">
            {percent !== null && (
              <div>
                <dt>Chat memory</dt>
                <dd>
                  {percent}% <small>{short(usage!.used!)} of {short(usage!.max!)}</small>
                </dd>
              </div>
            )}
            {limits.map((l) => (
              <div key={l.label}>
                <dt>{l.label.charAt(0).toUpperCase() + l.label.slice(1)}</dt>
                <dd>
                  {Math.round(l.usedPercent)}%{' '}
                  {l.resetsAt && (
                    <small>
                      resets {new Date(l.resetsAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}
                    </small>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {(share ?? 0) > 0.5 && !running && (
            <button
              type="button"
              className="sam-link"
              onClick={() => {
                setOpen(false);
                newChat();
              }}
            >
              Start a new chat to free it
            </button>
          )}
        </Popover>
      )}
    </>
  );
}

const EFFORT_NAMES: Record<string, string> = { xhigh: 'Extra high', max: 'Maximum' };
export const effortName = (id: string) => EFFORT_NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);

/** How hard and how fast the chosen model works. Shows only what that model can do. */
export function ModelOptions() {
  const { modelInfo, options, setOptions } = useAgentChat();
  const efforts = modelInfo?.efforts ?? [];
  if (!efforts.length && !modelInfo?.fast && !modelInfo?.thinkingOff) return null;
  const value = options.thinking === false ? 'off' : (options.effort ?? '');
  const usual = modelInfo?.defaultEffort;
  return (
    <div className="sam-options">
      {(efforts.length > 0 || modelInfo?.thinkingOff) && (
        <label>
          <span>Thinking</span>
          <select
            value={value}
            title={efforts.find((e) => e.id === options.effort)?.note}
            onChange={(e) => {
              const id = e.target.value;
              setOptions({ effort: id && id !== 'off' ? id : undefined, thinking: id === 'off' ? false : undefined });
            }}
          >
            <option value="">{usual ? `Default (${effortName(usual).toLowerCase()})` : 'Default'}</option>
            {modelInfo?.thinkingOff && <option value="off">Off</option>}
            {efforts.map((e) => (
              <option key={e.id} value={e.id}>
                {effortName(e.id)}
              </option>
            ))}
          </select>
        </label>
      )}
      {modelInfo?.fast && (
        <label>
          <span>
            Fast<small>Uses more of your plan or may cost extra.</small>
          </span>
          <input type="checkbox" role="switch" checked={options.fast === true} onChange={(e) => setOptions({ fast: e.target.checked || undefined })} />
        </label>
      )}
    </div>
  );
}

/** For a model that is newer than the agent's own list. */
export function AddModel({ onAdded }: { onAdded: () => void }) {
  const { addModel } = useAgentChat();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open) {
    return (
      <button type="button" className="sam-models-more" onClick={() => setOpen(true)}>
        <IconPlus /> Add a model by name
      </button>
    );
  }
  return (
    <form
      className="sam-add-model"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        addModel(name.trim());
        onAdded();
      }}
    >
      <input autoFocus value={name} placeholder="Model name" aria-label="Model name" spellCheck={false} onChange={(e) => setName(e.target.value)} />
      <button type="submit" disabled={!name.trim()}>
        Add
      </button>
    </form>
  );
}
